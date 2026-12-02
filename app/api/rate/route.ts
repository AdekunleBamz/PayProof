import { ok, fail, errorMessage } from '@/lib/http';
import { getUsdcRate } from '@/lib/coingecko';
import { isSupportedCurrency } from '@/lib/fiat';

export const dynamic = 'force-dynamic';

// GET /api/rate?currency=eur -> live price of 1 USDC in that currency
export async function GET(req: Request) {
  const currency = (new URL(req.url).searchParams.get('currency') || 'usd').toLowerCase();
  if (!isSupportedCurrency(currency)) return fail('Unsupported currency');
  try {
    return ok({ currency, rate: await getUsdcRate(currency), updatedAt: new Date().toISOString() });
  } catch (e) {
    return fail(errorMessage(e), 502);
  }
}
