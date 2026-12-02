import { ok, fail, errorMessage } from '@/lib/http';
import { syncPending, usdcDue } from '@/lib/solana';
import { getInvoice } from '@/lib/store';

export const dynamic = 'force-dynamic';

// GET /api/invoices/:id -> invoice, plus the live USDC amount due if still pending
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const found = await getInvoice(params.id);
  if (!found) return fail('Invoice not found', 404);
  const sync = new URL(req.url).searchParams.get('sync') !== '0';
  try {
    const [invoice] = sync ? await syncPending([found]) : [found];
    let due = null;
    if (invoice.status === 'pending') {
      try {
        const d = await usdcDue(invoice);
        due = { rate: d.rate, usdc: d.usdcUi, updatedAt: new Date().toISOString() };
      } catch (e) {
        due = { error: errorMessage(e) };
      }
    }
    return ok({ invoice, due });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
