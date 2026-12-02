import { NextResponse } from 'next/server';
import { ok, fail, errorMessage } from '@/lib/http';
import { isSupportedCurrency } from '@/lib/fiat';
import { isValidAddress, syncPending } from '@/lib/solana';
import { buildStatement, periodRange, toCsv } from '@/lib/statement';
import { listInvoices } from '@/lib/store';

export const dynamic = 'force-dynamic';

// GET /api/statement?wallet=&currency=eur&period=month|quarter|year[&format=csv]
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const wallet = sp.get('wallet') || '';
  const currency = (sp.get('currency') || 'usd').toLowerCase();
  const period = sp.get('period') || 'month';
  if (!isValidAddress(wallet)) return fail('Valid wallet address required');
  if (!isSupportedCurrency(currency)) return fail('Unsupported currency');
  try {
    const invoices = await syncPending(await listInvoices(wallet));
    const range = periodRange(period);
    const statement = await buildStatement(wallet, invoices, currency, range.from, range.to);
    if (sp.get('format') === 'csv') {
      return new NextResponse(toCsv(statement), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="payproof-${period}-${currency}.csv"`,
        },
      });
    }
    return ok({ statement, label: range.label });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
