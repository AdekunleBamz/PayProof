import { getUsdcRateAt } from './coingecko';
import type { Invoice, Statement, StatementRow } from './types';

/** Values every paid invoice in the period in `currency`, using CoinGecko's USDC rate at the exact payment time. */
export async function buildStatement(
  wallet: string,
  invoices: Invoice[],
  currency: string,
  from: Date,
  to: Date,
): Promise<Statement> {
  const cur = currency.toLowerCase();
  const paid = invoices
    .filter((i) => i.status === 'paid' && i.payment)
    .filter((i) => {
      const t = new Date(i.payment!.paidAt).getTime();
      return t >= from.getTime() && t < to.getTime();
    })
    .sort((a, b) => (a.payment!.paidAt < b.payment!.paidAt ? 1 : -1));

  const rows: StatementRow[] = [];
  for (const inv of paid) {
    const p = inv.payment!;
    let rate = p.rate;
    let value = p.bookedAmount;
    if (inv.currency !== cur) {
      rate = await getUsdcRateAt(cur, Math.floor(new Date(p.paidAt).getTime() / 1000));
      value = Math.round(p.usdcReceived * rate * 100) / 100;
    }
    rows.push({
      id: inv.id,
      number: inv.number,
      clientName: inv.clientName,
      description: inv.description,
      paidAt: p.paidAt,
      inputSymbol: p.inputSymbol,
      inputAmount: p.inputAmount,
      usdcReceived: p.usdcReceived,
      rate,
      value,
      signature: p.signature,
    });
  }
  const total = Math.round(rows.reduce((s, r) => s + r.value, 0) * 100) / 100;
  const totalUsdc = Math.round(rows.reduce((s, r) => s + r.usdcReceived, 0) * 1e6) / 1e6;
  return {
    wallet,
    currency: cur,
    from: from.toISOString(),
    to: to.toISOString(),
    total,
    totalUsdc,
    count: rows.length,
    clients: new Set(rows.map((r) => r.clientName.trim().toLowerCase())).size,
    rows,
  };
}

export function periodRange(period: string, ref = new Date()): { from: Date; to: Date; label: string } {
  const y = ref.getUTCFullYear();
  const m = ref.getUTCMonth();
  if (period === 'year') {
    return { from: new Date(Date.UTC(y, 0, 1)), to: new Date(Date.UTC(y + 1, 0, 1)), label: `${y} tax year` };
  }
  if (period === 'last6') {
    return { from: new Date(Date.UTC(y, m - 5, 1)), to: new Date(Date.UTC(y, m + 1, 1)), label: 'Last 6 months' };
  }
  if (period === 'quarter') {
    const q = Math.floor(m / 3);
    return { from: new Date(Date.UTC(y, q * 3, 1)), to: new Date(Date.UTC(y, q * 3 + 3, 1)), label: `Q${q + 1} ${y}` };
  }
  const label = new Date(Date.UTC(y, m, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return { from: new Date(Date.UTC(y, m, 1)), to: new Date(Date.UTC(y, m + 1, 1)), label };
}

export function toCsv(s: Statement): string {
  const head = ['Invoice', 'Paid at (UTC)', 'Client', 'Description', 'Paid in', 'Amount paid', 'USDC received', `Rate (1 USDC in ${s.currency.toUpperCase()})`, `Income (${s.currency.toUpperCase()})`, 'Transaction'];
  const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = s.rows.map((r) =>
    [r.number, r.paidAt, r.clientName, r.description, r.inputSymbol, r.inputAmount, r.usdcReceived, r.rate, r.value, `https://solscan.io/tx/${r.signature}`]
      .map(esc)
      .join(','),
  );
  lines.push(['TOTAL', '', '', '', '', '', s.totalUsdc, '', s.total, ''].map(esc).join(','));
  lines.push(esc('Price data by CoinGecko (https://www.coingecko.com)'));
  return [head.map(esc).join(','), ...lines].join('\n');
}
