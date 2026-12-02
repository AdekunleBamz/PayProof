import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { getSolanaTokens, getUsdcRate, getUsdcRateAt } from './coingecko';
import { getSwapInstructions, quoteExactOut, JupInstruction } from './jupiter';
import { getInvoice, saveInvoice } from './store';
import type { Invoice, PaymentRecord } from './types';

export const USDC_MINT = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
export const WSOL_MINT = new PublicKey('So11111111111111111111111111111111111111112');
export const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
export const USDC_DECIMALS = 6;
const MAX_PRICE_IMPACT_PCT = 5;

let _conn: Connection | null = null;
export function connection(): Connection {
  if (!_conn) {
    _conn = new Connection(process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', 'confirmed');
  }
  return _conn;
}

export function isValidAddress(addr: string): boolean {
  try {
    new PublicKey(addr);
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
  } catch {
    return false;
  }
}

export function payeeUsdcAccount(payee: string): PublicKey {
  return getAssociatedTokenAddressSync(USDC_MINT, new PublicKey(payee), true);
}

/** How much USDC settles this invoice right now, priced by CoinGecko. */
export async function usdcDue(inv: Invoice): Promise<{ rate: number; usdcAtomic: bigint; usdcUi: number }> {
  const rate = await getUsdcRate(inv.currency); // 1 USDC = `rate` units of the invoice currency
  const usdcUi = inv.amount / rate;
  const usdcAtomic = BigInt(Math.ceil(usdcUi * 10 ** USDC_DECIMALS));
  return { rate, usdcAtomic, usdcUi: Number(usdcAtomic) / 10 ** USDC_DECIMALS };
}

export function mintAllowed(inv: Invoice, mint: string): boolean {
  if (inv.accept === 'usdc') return mint === USDC_MINT.toBase58();
  if (inv.accept === 'sol') return mint === WSOL_MINT.toBase58();
  return true;
}

function memoText(inv: Invoice, usdcAtomic: bigint) {
  return `payproof:${inv.id}:${usdcAtomic.toString()}`;
}

function toIx(ix: JupInstruction): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programId),
    keys: ix.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })),
    data: Buffer.from(ix.data, 'base64'),
  });
}

export interface PaymentQuote {
  mint: string;
  usdcAtomic: string;
  usdcUi: number;
  rate: number;
  inputAtomic: string; // max the payer may spend (incl. slippage) for swaps; exact for USDC
  inputEstimateAtomic: string;
  priceImpactPct: number;
  direct: boolean;
}

export async function quotePayment(inv: Invoice, mint: string): Promise<PaymentQuote> {
  if (inv.status !== 'pending') throw new Error('This invoice is already paid.');
  if (!mintAllowed(inv, mint)) throw new Error('This invoice does not accept that token.');
  const due = await usdcDue(inv);
  if (mint === USDC_MINT.toBase58()) {
    return {
      mint,
      usdcAtomic: due.usdcAtomic.toString(),
      usdcUi: due.usdcUi,
      rate: due.rate,
      inputAtomic: due.usdcAtomic.toString(),
      inputEstimateAtomic: due.usdcAtomic.toString(),
      priceImpactPct: 0,
      direct: true,
    };
  }
  const q = await quoteExactOut(mint, USDC_MINT.toBase58(), due.usdcAtomic);
  return {
    mint,
    usdcAtomic: due.usdcAtomic.toString(),
    usdcUi: due.usdcUi,
    rate: due.rate,
    inputAtomic: q.otherAmountThreshold,
    inputEstimateAtomic: q.inAmount,
    priceImpactPct: Number(q.priceImpactPct || 0) * 100,
    direct: false,
  };
}

/**
 * Builds an unsigned transaction where `payer` pays the invoice with `mint`.
 * The freelancer always receives the exact USDC amount: directly for USDC,
 * or through a Jupiter exact-out swap for any other token. A memo tags the
 * invoice so the payment can be found and verified on-chain later.
 */
export async function buildPaymentTransaction(inv: Invoice, payerStr: string, mint: string) {
  if (inv.status !== 'pending') throw new Error('This invoice is already paid.');
  if (!isValidAddress(payerStr)) throw new Error('Invalid payer wallet.');
  if (payerStr === inv.payee) throw new Error('You cannot pay your own invoice.');
  if (!mintAllowed(inv, mint)) throw new Error('This invoice does not accept that token.');

  const conn = connection();
  const payer = new PublicKey(payerStr);
  const payee = new PublicKey(inv.payee);
  const payeeAta = payeeUsdcAccount(inv.payee);
  const due = await usdcDue(inv);
  const memo = new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [],
    data: Buffer.from(memoText(inv, due.usdcAtomic), 'utf8'),
  });
  const createPayeeAta = createAssociatedTokenAccountIdempotentInstruction(payer, payeeAta, payee, USDC_MINT);

  let instructions: TransactionInstruction[] = [];
  let lookupTables: AddressLookupTableAccount[] = [];
  let priceImpactPct = 0;

  if (mint === USDC_MINT.toBase58()) {
    const payerAta = getAssociatedTokenAddressSync(USDC_MINT, payer, true);
    const bal = await conn.getTokenAccountBalance(payerAta).catch(() => null);
    if (!bal || BigInt(bal.value.amount) < due.usdcAtomic) throw new Error('Not enough USDC in this wallet.');
    instructions = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 120_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 50_000 }),
      createPayeeAta,
      createTransferCheckedInstruction(payerAta, USDC_MINT, payeeAta, payer, due.usdcAtomic, USDC_DECIMALS),
      memo,
    ];
  } else {
    const quote = await quoteExactOut(mint, USDC_MINT.toBase58(), due.usdcAtomic);
    priceImpactPct = Number(quote.priceImpactPct || 0) * 100;
    if (priceImpactPct > MAX_PRICE_IMPACT_PCT) {
      throw new Error(`Liquidity too thin: this swap would move the price ${priceImpactPct.toFixed(1)}%.`);
    }
    const swap = await getSwapInstructions(quote, payerStr, payeeAta.toBase58());
    // Keep Jupiter's priority fee, but set our own compute limit to cover the extra instructions.
    const priceIxs = (swap.computeBudgetInstructions || [])
      .filter((ix) => Buffer.from(ix.data, 'base64')[0] === 3)
      .map(toIx);
    instructions = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 600_000 }),
      ...priceIxs,
      createPayeeAta,
      ...(swap.setupInstructions || []).map(toIx),
      toIx(swap.swapInstruction),
      ...(swap.cleanupInstruction ? [toIx(swap.cleanupInstruction)] : []),
      ...(swap.otherInstructions || []).map(toIx),
      memo,
    ];
    const alts = await Promise.all(
      (swap.addressLookupTableAddresses || []).map((a) => conn.getAddressLookupTable(new PublicKey(a))),
    );
    lookupTables = alts.map((r) => r.value).filter((v): v is AddressLookupTableAccount => Boolean(v));
  }

  const { blockhash } = await conn.getLatestBlockhash('confirmed');
  const message = new TransactionMessage({
    payerKey: payer,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message(lookupTables);
  const tx = new VersionedTransaction(message);
  return {
    transaction: Buffer.from(tx.serialize()).toString('base64'),
    usdcUi: due.usdcUi,
    rate: due.rate,
    priceImpactPct,
  };
}

// ---------------- Verification ----------------

function extractMemo(tx: any): string | null {
  const ixs = tx?.transaction?.message?.instructions || [];
  for (const ix of ixs) {
    if (ix.program === 'spl-memo' && typeof ix.parsed === 'string') return ix.parsed;
  }
  for (const line of tx?.meta?.logMessages || []) {
    const m = String(line).match(/payproof:[A-Za-z0-9_-]+:\d+/);
    if (m) return m[0];
  }
  return null;
}

function tokenDelta(tx: any, owner: string, mint: string): bigint {
  const find = (list: any[]) =>
    (list || []).find((b) => b.owner === owner && b.mint === mint)?.uiTokenAmount?.amount || '0';
  return BigInt(find(tx.meta.postTokenBalances)) - BigInt(find(tx.meta.preTokenBalances));
}

/** Checks a transaction really paid this invoice, then records it with CoinGecko's rate at block time. */
export async function verifyAndRecord(inv: Invoice, signature: string): Promise<Invoice> {
  if (inv.status === 'paid') return inv;
  const conn = connection();
  const tx: any = await conn.getParsedTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
  if (!tx) throw new Error('Transaction not found yet. It may still be confirming.');
  if (tx.meta?.err) throw new Error('This transaction failed on-chain.');

  const memo = extractMemo(tx) || '';
  const m = memo.match(/payproof:([A-Za-z0-9_-]+):(\d+)/);
  if (!m || m[1] !== inv.id) throw new Error('This transaction is not a payment for this invoice.');
  const promised = BigInt(m[2]);

  const received = tokenDelta(tx, inv.payee, USDC_MINT.toBase58());
  if (received < promised) throw new Error('The USDC received is less than the amount due.');

  const blockTime: number = tx.blockTime || Math.floor(Date.now() / 1000);
  let rate: number;
  let rateSource: 'historical' | 'current' = 'historical';
  try {
    rate = await getUsdcRateAt(inv.currency, blockTime);
  } catch {
    rate = await getUsdcRate(inv.currency);
    rateSource = 'current';
  }
  const usdcReceived = Number(received) / 10 ** USDC_DECIMALS;
  // Guard against a hand-made transaction that promised too little.
  if (usdcReceived * rate < inv.amount * 0.97) throw new Error('Payment is below the invoice amount.');

  // Work out what the payer spent.
  const keys = tx.transaction.message.accountKeys || [];
  const payer: string = (keys[0]?.pubkey?.toBase58?.() || keys[0]?.pubkey || keys[0] || '').toString();
  let inputMint = WSOL_MINT.toBase58();
  let inputAmount = 0;
  const payerBalances = [...(tx.meta.preTokenBalances || []), ...(tx.meta.postTokenBalances || [])].filter(
    (b: any) => b.owner === payer,
  );
  const mints = Array.from(new Set(payerBalances.map((b: any) => b.mint))) as string[];
  let mostNegative = 0;
  for (const mint of mints) {
    if (mint === WSOL_MINT.toBase58()) continue;
    const delta = tokenDelta(tx, payer, mint);
    const dec = payerBalances.find((b: any) => b.mint === mint)?.uiTokenAmount?.decimals ?? 0;
    const ui = Number(delta) / 10 ** dec;
    if (delta < BigInt(0) && (mostNegative === 0 || ui < mostNegative)) {
      mostNegative = ui;
      inputMint = mint;
      inputAmount = -ui;
    }
  }
  if (inputAmount === 0) {
    const lamports = (tx.meta.preBalances[0] || 0) - (tx.meta.postBalances[0] || 0) - (tx.meta.fee || 0);
    inputAmount = Math.max(0, lamports) / 1e9;
    inputMint = WSOL_MINT.toBase58();
  }
  let inputSymbol = inputMint === USDC_MINT.toBase58() ? 'USDC' : inputMint === WSOL_MINT.toBase58() ? 'SOL' : '';
  if (!inputSymbol) {
    const info = await getSolanaTokens([inputMint]).catch(() => ({}));
    inputSymbol = (info as any)[inputMint]?.symbol?.toUpperCase() || 'TOKEN';
  }

  const payment: PaymentRecord = {
    signature,
    paidAt: new Date(blockTime * 1000).toISOString(),
    payer,
    inputMint,
    inputSymbol,
    inputAmount,
    usdcReceived,
    rate,
    rateSource,
    bookedAmount: Math.round(usdcReceived * rate * 100) / 100,
  };
  // Re-read to avoid double-recording if two requests race.
  const fresh = (await getInvoice(inv.id)) || inv;
  if (fresh.status === 'paid') return fresh;
  const updated: Invoice = { ...fresh, status: 'paid', payment };
  await saveInvoice(updated);
  return updated;
}

/**
 * Finds payments for pending invoices by scanning the payee's USDC account
 * for PayProof memos (works for web, Solana Pay QR and Blink payments).
 */
export async function syncPending(invoices: Invoice[]): Promise<Invoice[]> {
  const pending = invoices.filter((i) => i.status === 'pending');
  if (!pending.length) return invoices;
  const byPayee = new Map<string, Invoice[]>();
  for (const inv of pending) byPayee.set(inv.payee, [...(byPayee.get(inv.payee) || []), inv]);

  const updated = new Map<string, Invoice>();
  for (const [payee, list] of Array.from(byPayee.entries())) {
    let sigs: any[] = [];
    try {
      sigs = await connection().getSignaturesForAddress(payeeUsdcAccount(payee), { limit: 50 });
    } catch (e) {
      console.error('[sync] signature lookup failed', e);
      continue;
    }
    for (const inv of list) {
      const hit = sigs.find((s) => !s.err && typeof s.memo === 'string' && s.memo.includes(`payproof:${inv.id}:`));
      if (!hit) continue;
      try {
        updated.set(inv.id, await verifyAndRecord(inv, hit.signature));
      } catch (e) {
        console.error('[sync] verify failed', inv.id, e);
      }
    }
  }
  return invoices.map((i) => updated.get(i.id) || i);
}
