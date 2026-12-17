import { expect as baseExpect, test, type BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { ONCE } from "./once";
import { SUPABASE_URL, createCustomer, createUser, deleteUsers, localSkipReason, service, testEmail, totp } from "../support/local-supabase.mjs";

/*
 * The CRM and client portal end to end, on a LOCAL Supabase stack (real auth, real RLS, real mail
 * catcher). Needs the server started with the local stack's env (see docs/PORTAL.md); skipped
 * otherwise, so it never runs against a hosted project.
 *
 * Client: signs in through the real login form and the emailed link (Mailpit), messages the team,
 * requests a call, edits their details, and later sees the team's reply, update and progress.
 * Admin: an aal1 session (cookies written by @supabase/ssr itself) is sent to the real MFA page,
 * enrols an authenticator and verifies a TOTP code, then works the customer record and an enquiry.
 */

const skip = localSkipReason();
// Server Actions on a cold dev server can take several seconds; a production build is far quicker.
const expect = baseExpect.configure({ timeout: 15_000 });
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

test.describe.configure({ mode: "serial" });

test.describe("client portal and CRM", ONCE, () => {
  test.skip(Boolean(skip), skip ?? "");

  const created: string[] = [];
  const clientEmail = testEmail("portal-client");
  const adminEmail = testEmail("portal-admin");
  let customerId = "";
  let enquiryId = "";

  test.beforeAll(async () => {
    const user = await createUser(clientEmail);
    created.push(user.id);
    customerId = user.id;
    await createCustomer(user, { company_name: "Journey Test Co", full_name: "Jo Journey", website: "journey.example" });
    const { data, error } = await service()
      .from("enquiries")
      .insert({ name: "Pat Prospect", email: "pat@example.test", company: "Prospect Ltd test", need: "Automation & workflows", message: "Can you automate our invoicing?" })
      .select("id")
      .single();
    if (error) throw error;
    enquiryId = data.id;
  });

  test.afterAll(async () => {
    await deleteUsers(created);
    if (enquiryId) await service().from("enquiries").delete().eq("id", enquiryId);
  });

  test("signed-out visitors are sent to sign in", async ({ page }) => {
    await page.goto("/dashboard/messages");
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/admin/customers");
    await expect(page).toHaveURL(/\/login/);
  });

  test("a client signs in by email link and messages the team", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email address").fill(clientEmail);
    await page.getByRole("button", { name: "Send sign-in link" }).click();
    await expect(page.getByText(`Check ${clientEmail}`)).toBeVisible();

    await page.goto(await magicLinkFor(clientEmail));
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1, name: "Welcome back, Jo" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Client portal" })).toBeVisible();

    await page.getByRole("link", { name: "Request a strategy call" }).click();
    await expect(page).toHaveURL(/\/dashboard\/messages\?topic=call/);
    await expect(page.getByLabel("Your message")).toHaveValue(/book a strategy call/);

    await page.getByLabel("Your message").fill("Hello team, can we review the keyword plan?");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByText("Message sent.")).toBeVisible();
    await expect(page.getByText("Hello team, can we review the keyword plan?")).toBeVisible();
    // The call template doesn't come back after sending.
    await expect(page.getByLabel("Your message")).toHaveValue("");

    await page.getByRole("link", { name: "Account" }).click();
    await page.getByLabel("Phone").fill("+44 20 7946 0001");
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByText("Your details have been saved.")).toBeVisible();
    await page.getByLabel("Phone").fill("not a phone");
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByText("Enter a valid phone number.")).toBeVisible();

    await page.getByRole("link", { name: "Billing" }).click();
    await expect(page.getByText("There’s no billing account linked yet.")).toBeVisible();
  });

  test("an administrator passes MFA and works the customer record", async ({ page, context }) => {
    const user = await createUser(adminEmail);
    created.push(user.id);
    await service().from("admin_users").insert({ user_id: user.id });

    // The SEO audit tool saves every submission and marks the team's own runs.
    // Hosts under example.com never resolve, so each run ends at once as "unreachable".
    const auditRun = async (host: string) => {
      const response = await page.request.post("/api/seo-audit", { data: { url: `https://${host}/` } });
      await response.text();
      const { data } = await service().from("seo_audit_submissions").select("detail").eq("host", host);
      return (data ?? []).map((row) => String(row.detail).startsWith("signed-in admin"));
    };
    expect(await auditRun(`visitor-${Date.now()}.example.com`)).toEqual([false]);

    await injectSession(context, adminEmail);
    expect(await auditRun(`team-${Date.now()}.example.com`)).toEqual([true]);

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/mfa/);
    await page.getByRole("button", { name: "Set up authenticator app" }).click();
    const secret = (await page.locator("code").first().textContent())?.trim() ?? "";
    expect(secret).toMatch(/^[A-Z2-7]+=*$/);
    await page.getByLabel("Six-digit code").fill(totp(secret));
    await page.getByRole("button", { name: "Verify" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Admin" });
    await expect(nav.getByRole("link", { name: /Customers.*unread/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Pat Prospect/ })).toBeVisible();

    // The table has no delete grant, so each run leaves its row in the local database under its own host.
    const auditHost = `audit-${Date.now()}.example`;
    await service().from("seo_audit_submissions").insert({ url: `https://www.${auditHost}/`, host: `www.${auditHost}`, outcome: "completed", score: 72 });
    await nav.getByRole("link", { name: "Audits" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Audits" })).toBeVisible();
    await expect(page.getByRole("link", { name: auditHost })).toBeVisible();

    await nav.getByRole("link", { name: /Customers/ }).click();
    await page.getByLabel("Search").fill("journey");
    await page.getByRole("button", { name: "Filter" }).click();
    await expect(page.getByText("1 of")).toBeVisible();
    await page.getByRole("link", { name: "Journey Test Co" }).click();
    await page.waitForURL(/\/admin\/customers\/[0-9a-f-]{36}$/);

    await expect(page.getByText("Hello team, can we review the keyword plan?")).toBeVisible();
    await page.getByLabel("Reply to Journey Test Co").fill("Of course — Thursday at 10:00?");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(page.getByText(/Reply sent/)).toBeVisible();

    const updates = page.locator("#updates");
    await updates.getByLabel("Title").fill("November report");
    await updates.getByLabel("Kind").selectOption("report");
    await updates.getByLabel("Body").fill("Rankings up for the priority terms.");
    await updates.getByLabel("Link (optional, https)").fill("https://example.com/november");
    await updates.getByRole("button", { name: "Post" }).click();
    await expect(page.getByText(/Posted, and the client has been emailed/)).toBeVisible();

    const progress = page.locator("#progress");
    await progress.getByLabel("Label").last().fill("Content assets");
    await progress.getByLabel("Total steps").last().fill("15");
    await progress.getByLabel("Completed").last().fill("6");
    await progress.getByRole("button", { name: "Add item" }).click();
    await expect(page.getByText("Progress item added.")).toBeVisible();
    await expect(page.getByText("Shown as: 6 / 15 completed, 40% complete")).toBeVisible();

    const notes = page.locator("#notes");
    await notes.getByLabel("Add a note").fill("Prefers calls on Thursdays.");
    await notes.getByRole("button", { name: "Add note" }).click();
    await expect(notes.getByText("Prefers calls on Thursdays.")).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await notes.getByRole("button", { name: "Delete note" }).click();
    // The card (and its status line) leaves with the note.
    await expect(notes.getByText("Prefers calls on Thursdays.")).toHaveCount(0);

    await nav.getByRole("link", { name: /Enquiries/ }).click();
    await page.waitForURL(/\/admin\/enquiries$/);
    const card = page.locator(`#enquiry-${enquiryId}`);
    await card.getByLabel("Stage").selectOption("contacted");
    await card.getByLabel("Notes").fill("Called, sending a proposal.");
    await card.getByRole("button", { name: "Save" }).click();
    await expect(card.getByText("Enquiry saved.")).toBeVisible();
    const { data } = await service().from("enquiries").select("status, notes").eq("id", enquiryId).single();
    expect(data).toEqual({ status: "contacted", notes: "Called, sending a proposal." });

    // Team: make the client an administrator from the database-backed team page, then remove them.
    await nav.getByRole("link", { name: "Team" }).click();
    await page.waitForURL(/\/admin\/team$/);
    await expect(page.getByText(`${adminEmail} (you)`)).toBeVisible();
    await page.getByLabel("Email address").fill(clientEmail);
    await page.getByRole("button", { name: "Add administrator" }).click();
    await expect(page.getByText(/^Added\./)).toBeVisible();
    const team = page.getByRole("region", { name: "Administrators" });
    await expect(team.getByText(clientEmail, { exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Recent changes" }).getByText(clientEmail)).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: `Remove ${clientEmail}` }).click();
    await expect(team.getByText(clientEmail, { exact: true })).toHaveCount(0);
    const { data: stillAdmin } = await service().from("admin_users").select("user_id").eq("user_id", customerId);
    expect(stillAdmin).toEqual([]);
  });

  test("the client sees the reply, the report and the progress", async ({ page, context }) => {
    await injectSession(context, clientEmail);
    await page.goto("/dashboard");
    await expect(page.getByText("1 new message and 1 new update")).toBeVisible();
    await expect(page.getByText("Content assets: 6 / 15 completed")).toBeVisible();

    await page.getByRole("link", { name: /Messages.*unread/ }).click();
    await expect(page.getByText("Of course — Thursday at 10:00?")).toBeVisible();
    await expect(page.getByRole("link", { name: /Messages.*unread/ })).toHaveCount(0);

    await page.getByRole("link", { name: /Updates & reports/ }).click();
    await expect(page.getByRole("heading", { name: "November report" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Open the report/ })).toHaveAttribute("href", "https://example.com/november");
    const filters = page.getByRole("navigation", { name: "Filter updates" });
    await filters.getByRole("link", { name: "Reports", exact: true }).click();
    await page.waitForURL(/kind=report/);
    await expect(page.getByRole("heading", { name: "November report" })).toBeVisible();
    await filters.getByRole("link", { name: "Milestones", exact: true }).click();
    await page.waitForURL(/kind=milestone/);
    await expect(page.getByText("Nothing of this kind yet.")).toBeVisible();

    const { data } = await service().from("customer_messages").select("read_at").eq("customer_id", customerId).eq("author_kind", "team");
    expect(data?.[0]?.read_at).toBeTruthy();
  });

  test("a client cannot open the admin, and lands on their own portal", async ({ page, context }) => {
    await injectSession(context, clientEmail);
    await page.goto("/admin/customers");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1, name: "Customers" })).toHaveCount(0);
  });
});

/** The sign-in link from the newest email to `email` in Mailpit. */
async function magicLinkFor(email: string): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`).then((r) => r.json());
    const id = search.messages?.[0]?.ID;
    if (id) {
      const message = await fetch(`${MAILPIT}/api/v1/message/${id}`).then((r) => r.json());
      const link = /https?:\/\/[^\s"<>]+\/auth\/v1\/verify[^\s"<>]+/.exec(`${message.HTML ?? ""}\n${message.Text ?? ""}`)?.[0];
      if (link) return link.replace(/&amp;/g, "&");
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("no sign-in email arrived");
}

/** Signs `email` in (magic-link token, no email sent) and writes the session cookies the way the site's server client does. */
async function injectSession(context: BrowserContext, email: string) {
  const jar = new Map<string, string>();
  const client = createServerClient(SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => cookies.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  });
  const { data, error } = await service().auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const verified = await client.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: "magiclink" });
  if (verified.error) throw verified.error;
  await context.clearCookies();
  const base = new URL(test.info().project.use.baseURL ?? "http://localhost:3000");
  await context.addCookies([...jar].map(([name, value]) => ({ name, value, domain: base.hostname, path: "/", httpOnly: true, sameSite: "Lax" as const })));
}
