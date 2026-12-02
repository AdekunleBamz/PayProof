// Server-only CoinGecko API client. The API key never reaches the browser.

const PLAN = (process.env.COINGECKO_API_PLAN || 'pro').toLowerCase();
const BASE = PLAN === 'demo' ? 'https://api.coingecko.com/api/v3' : 'https://pro-api.coingecko.com/api/v3';
const KEY_HEADER = PLAN === 'demo' ? 'x-cg-demo-api-key' : 'x-cg-pro-api-key';

export const USDC_COINGECKO_ID = 'usd-coin';

type CacheEntry = { at: number; value: any };
const cache = new Map<string, CacheEntry>();

async function cgFetch(path: string, ttlMs = 30_000): Promise<any> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error('COINGECKO_API_KEY is not set. Add it to .env.local');
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;

  const res = await fetch(`${BASE}${path}`, {
    headers: { accept: 'application/json', [KEY_HEADER]: key },
    cache: 'no-store',
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`CoinGecko ${res.status} on ${path.split('?')[0]}: ${body.slice(0, 200)}`);
  }
  const json = await res.json();
  cache.set(path, { at: Date.now(), value: json });
  return json;
}

/** Live price of 1 USDC in a fiat currency (e.g. eur -> 0.947). */
export async function getUsdcRate(currency: string): Promise<number> {
  const cur = currency.toLowerCase();
  const json = await cgFetch(`/simple/price?ids=${USDC_COINGECKO_ID}&vs_currencies=${cur}&precision=8`, 30_000);
  const rate = json?.[USDC_COINGECKO_ID]?.[cur];
  if (!rate || typeof rate !== 'number') throw new Error(`No USDC rate for ${cur}`);
  return rate;
}

/**
 * Price of 1 USDC in `currency` at a past unix time (seconds), from CoinGecko
 * market_chart/range. Picks the data point closest to the timestamp.
 */
export async function getUsdcRateAt(currency: string, unixSec: number): Promise<number> {
  const cur = currency.toLowerCase();
  // Bucket to the hour so repeated lookups share a cache entry.
  const from = Math.floor(unixSec / 3600) * 3600 - 3600;
  const to = from + 3 * 3600;
  const json = await cgFetch(
    `/coins/${USDC_COINGECKO_ID}/market_chart/range?vs_currency=${cur}&from=${from}&to=${to}&precision=8`,
    24 * 3600_000,
  );
  const prices: [number, number][] = json?.prices || [];
  if (!prices.length) throw new Error('No historical USDC price returned');
  const targetMs = unixSec * 1000;
  let best = prices[0];
  for (const p of prices) if (Math.abs(p[0] - targetMs) < Math.abs(best[0] - targetMs)) best = p;
  return best[1];
}

export interface OnchainTokenInfo {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  image: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
}

/**
 * Token metadata, USD price and total pool liquidity for up to 30 Solana
 * token addresses per call (CoinGecko onchain /tokens/multi).
 */
export async function getSolanaTokens(addresses: string[]): Promise<Record<string, OnchainTokenInfo>> {
  const out: Record<string, OnchainTokenInfo> = {};
  const unique = Array.from(new Set(addresses));
  for (let i = 0; i < unique.length; i += 30) {
    const chunk = unique.slice(i, i + 30);
    try {
      const json = await cgFetch(`/onchain/networks/solana/tokens/multi/${chunk.join(',')}`, 60_000);
      for (const item of json?.data || []) {
        const a = item.attributes || {};
        const image = a.image_url && !String(a.image_url).includes('missing') ? a.image_url : null;
        out[a.address] = {
          address: a.address,
          name: a.name || 'Unknown token',
          symbol: a.symbol || '???',
          decimals: Number(a.decimals ?? 0),
          image,
          priceUsd: a.price_usd != null ? Number(a.price_usd) : null,
          liquidityUsd: a.total_reserve_in_usd != null ? Number(a.total_reserve_in_usd) : null,
        };
      }
    } catch (e) {
      console.error('[coingecko] tokens/multi failed', e);
    }
  }
  return out;
}
