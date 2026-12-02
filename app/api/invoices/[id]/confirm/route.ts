import { ok, fail, errorMessage } from '@/lib/http';
import { verifyAndRecord } from '@/lib/solana';
import { getInvoice } from '@/lib/store';

export const dynamic = 'force-dynamic';

// POST /api/invoices/:id/confirm { signature } -> verify on-chain and record the payment
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const inv = await getInvoice(params.id);
  if (!inv) return fail('Invoice not found', 404);
  let body: any = {};
  try {
    body = await req.json();
  } catch {}
  const signature = String(body.signature || '');
  if (!/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(signature)) return fail('Invalid transaction signature');
  try {
    const invoice = await verifyAndRecord(inv, signature);
    return ok({ invoice });
  } catch (e) {
    // 409 = not verifiable yet (e.g. still confirming); client may retry
    return fail(errorMessage(e), 409);
  }
}
