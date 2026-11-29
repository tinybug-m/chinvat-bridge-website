import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { Button, ButtonLink } from "@/components/system/Button";
import { Container } from "@/components/system/Container";
import { EmailLink } from "@/components/atoms/EmailLink";
import { CheckoutStepper } from "@/components/molecules/CheckoutStepper";
import { CheckoutShell } from "@/components/templates/CheckoutShell";
import { StatusPage } from "@/components/templates/StatusPage";
import { getStripeClient } from "@/lib/stripe";
import { getPlanById } from "@/data/pricing";
import { bindingMatches, checkoutBindingCookieName, isBindingToken, isCheckoutSessionId } from "@/lib/checkout-login";
import { clientAddress } from "@/lib/client-address";
import { isRateLimited } from "@/lib/rate-limit";

/** Each lookup is a Stripe API call; a real customer reloads this page a handful of times at most. */
const RATE_WINDOWS = [
  { name: "10m", limit: 20, windowSeconds: 10 * 60 },
  { name: "1d", limit: 100, windowSeconds: 24 * 60 * 60 },
];

export const metadata: Metadata = {
  title: "Subscription Confirmed",
  robots: { index: false, follow: false },
};

interface SubscribeSuccessPageProps {
  searchParams: Promise<{ session_id?: string }>;
}

/**
 * Details are shown only to the browser that started this checkout (its binding cookie matches
 * the session). Anyone else holding the URL, such as a link preview, gets the generic page and a
 * normal sign-in link, never the customer's email or plan.
 */
async function getConfirmedEngagement(sessionId: string | undefined) {
  if (!isCheckoutSessionId(sessionId)) return null;

  try {
    const bindingToken = (await cookies()).get(checkoutBindingCookieName(process.env.NODE_ENV === "production"))?.value;
    // Without this browser's binding cookie the answer is the generic page, so Stripe is not asked.
    if (!isBindingToken(bindingToken)) return null;
    const headerList = await headers();
    if (await isRateLimited("checkout-success", clientAddress((name) => headerList.get(name), process.env), RATE_WINDOWS)) {
      return null;
    }
    const stripe = getStripeClient();
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (!bindingMatches(session.metadata, bindingToken)) return null;
    const plan = session.metadata?.planId ? await getPlanById(session.metadata.planId) : undefined;

    return {
      sessionId,
      plan,
      email: session.customer_details?.email ?? session.customer_email ?? undefined,
    };
  } catch {
    return null;
  }
}

export default async function SubscribeSuccessPage({ searchParams }: SubscribeSuccessPageProps) {
  const { session_id: sessionId } = await searchParams;
  const engagement = await getConfirmedEngagement(sessionId);

  return (
    <CheckoutShell>
      <Container className="pt-8 lg:pt-10">
        <CheckoutStepper currentStep={4} />
      </Container>
      <StatusPage
        bare
        tone="celebratory"
        eyebrow="Subscription confirmed"
        title="Welcome to Chinvat Bridge."
        description={
          engagement?.plan
            ? `Your ${engagement.plan.name} plan (${engagement.plan.priceLabel}${engagement.plan.billingPeriod}) is now active. We'll be in touch${
                engagement.email ? ` at ${engagement.email}` : ""
              } to begin onboarding.`
            : "Your subscription is active. We'll be in touch at the email you provided during checkout to kick off the work."
        }
        contactNote={
          <>
            Questions in the meantime? <EmailLink />
          </>
        }
        actions={
          engagement ? (
            <>
              {/* POST, so a GET (link preview, scanner, history) never signs anyone in. */}
              <form method="post" action="/auth/checkout-login" className="w-full sm:w-auto">
                <input type="hidden" name="session_id" value={engagement.sessionId} />
                <Button type="submit" size="lg" arrow="right" className="w-full sm:w-auto">
                  Go to your client portal
                </Button>
              </form>
              <ButtonLink href="/" variant="secondary" size="lg" className="w-full sm:w-auto">
                Back to home
              </ButtonLink>
            </>
          ) : (
            <>
              <ButtonLink href="/login" size="lg" arrow="right" className="w-full sm:w-auto">
                Sign in to your client portal
              </ButtonLink>
              <ButtonLink href="/" variant="secondary" size="lg" className="w-full sm:w-auto">
                Back to home
              </ButtonLink>
            </>
          )
        }
      />
    </CheckoutShell>
  );
}
