import { ok, fail, errorMessage } from '@/lib/http';
import { quotePayment } from '@/lib/solana';
import { getInvoice } from '@/lib/store';

export const dynamic = 'force-dynamic';

// GET /api/quote?invoice=<id>&mint=<token mint> -> what the payer would spend
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const inv = await getInvoice(sp.get('invoice') || '');
  if (!inv) return fail('Invoice not found', 404);
  const mint = sp.get('mint') || '';
  try {
    return ok({ quote: await quotePayment(inv, mint) });
  } catch (e) {
    return fail(errorMessage(e), 422);
  }
}
