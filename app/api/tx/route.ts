import { ok, fail, errorMessage } from '@/lib/http';
import { buildPaymentTransaction } from '@/lib/solana';
import { getInvoice } from '@/lib/store';

export const dynamic = 'force-dynamic';

// POST /api/tx { invoiceId, mint, account } -> unsigned base64 transaction for the payer's wallet to sign
export async function POST(req: Request) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON');
  }
  const inv = await getInvoice(String(body.invoiceId || ''));
  if (!inv) return fail('Invoice not found', 404);
  try {
    const built = await buildPaymentTransaction(inv, String(body.account || ''), String(body.mint || ''));
    return ok(built);
  } catch (e) {
    return fail(errorMessage(e), 422);
  }
}
