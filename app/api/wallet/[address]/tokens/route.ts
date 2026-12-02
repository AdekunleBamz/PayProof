import { PublicKey } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { ok, fail, errorMessage } from '@/lib/http';
import { getSolanaTokens } from '@/lib/coingecko';
import { connection, isValidAddress, USDC_MINT, WSOL_MINT } from '@/lib/solana';
import type { WalletToken } from '@/lib/types';

export const dynamic = 'force-dynamic';

const SOL_FEE_RESERVE = 0.01; // keep some SOL for fees and account rent
const DEEP_LIQUIDITY_USD = 50_000;

// GET /api/wallet/:address/tokens -> spendable tokens with CoinGecko prices and liquidity
export async function GET(_req: Request, { params }: { params: { address: string } }) {
  if (!isValidAddress(params.address)) return fail('Invalid wallet address');
  try {
    const owner = new PublicKey(params.address);
    const conn = connection();
    const [lamports, classic, t22] = await Promise.all([
      conn.getBalance(owner),
      conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
      conn.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID }).catch(() => ({ value: [] as any[] })),
    ]);

    const balances = new Map<string, { amount: number; decimals: number }>();
    for (const acc of [...classic.value, ...t22.value]) {
      const info = (acc.account.data as any)?.parsed?.info;
      const amt = info?.tokenAmount;
      if (!info?.mint || !amt || Number(amt.uiAmount) <= 0) continue;
      const prev = balances.get(info.mint);
      balances.set(info.mint, { amount: (prev?.amount || 0) + Number(amt.uiAmount), decimals: amt.decimals });
    }
    const sol = Math.max(0, lamports / 1e9 - SOL_FEE_RESERVE);
    if (sol > 0) balances.set(WSOL_MINT.toBase58(), { amount: sol, decimals: 9 });

    const meta = await getSolanaTokens(Array.from(balances.keys()));
    const tokens: WalletToken[] = [];
    for (const [mint, b] of Array.from(balances.entries())) {
      const m = meta[mint];
      const isSol = mint === WSOL_MINT.toBase58();
      const isUsdc = mint === USDC_MINT.toBase58();
      const priceUsd = m?.priceUsd ?? (isUsdc ? 1 : null);
      const valueUsd = priceUsd != null ? priceUsd * b.amount : null;
      const liquidityUsd = m?.liquidityUsd ?? null;
      tokens.push({
        mint,
        symbol: isSol ? 'SOL' : (m?.symbol || 'TOKEN').toUpperCase(),
        name: isSol ? 'Solana' : m?.name || 'Unknown token',
        image: m?.image || null,
        decimals: b.decimals,
        balance: b.amount,
        priceUsd,
        valueUsd,
        liquidityUsd,
        liquidity: isSol || isUsdc ? 'deep' : liquidityUsd == null ? 'unknown' : liquidityUsd >= DEEP_LIQUIDITY_USD ? 'deep' : 'thin',
      });
    }
    const list = tokens
      .filter((t) => t.valueUsd != null && t.valueUsd >= 0.5)
      .sort((a, b) => (b.valueUsd || 0) - (a.valueUsd || 0))
      .slice(0, 15);
    return ok({ tokens: list });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
