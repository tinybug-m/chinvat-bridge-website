import "server-only";
import { getStripeClient } from "@/lib/stripe";

export interface InvoiceRow {
  id: string;
  number: string | null;
  created: string;
  amount: number;
  currency: string;
  status: string | null;
  hostedUrl: string | null;
  pdfUrl: string | null;
}

/**
 * The customer's recent invoices from Stripe, newest first. `null` means Stripe could not be
 * reached (the page says so instead of showing an empty list); drafts are left out.
 */
export async function listInvoices(stripeCustomerId: string, limit = 12): Promise<InvoiceRow[] | null> {
  try {
    const invoices = await getStripeClient().invoices.list({ customer: stripeCustomerId, limit });
    return invoices.data
      .filter((invoice) => invoice.status !== "draft")
      .map((invoice) => ({
        id: invoice.id ?? "",
        number: invoice.number,
        created: new Date(invoice.created * 1000).toISOString(),
        amount: invoice.status === "paid" ? invoice.amount_paid : invoice.amount_due,
        currency: invoice.currency,
        status: invoice.status,
        hostedUrl: invoice.hosted_invoice_url ?? null,
        pdfUrl: invoice.invoice_pdf ?? null,
      }));
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String((error as { code?: unknown }).code) : "unknown";
    console.error(`[portal] invoice list failed (code=${code})`);
    return null;
  }
}
