// Solana Action (Blink) + Solana Pay transaction request for an invoice.
// GET  -> metadata (title, icon, buttons). POST { account } -> unsigned transaction.
import { NextResponse } from 'next/server';
import { ACTION_HEADERS, baseUrl, errorMessage } from '@/lib/http';
import { formatMoney } from '@/lib/fiat';
import { buildPaymentTransaction, USDC_MINT, WSOL_MINT } from '@/lib/solana';
import { getInvoice } from '@/lib/store';

export const dynamic = 'force-dynamic';

function json(data: any, status = 200) {
  return NextResponse.json(data, { status, headers: ACTION_HEADERS });
}

export async function OPTIONS() {
  return new NextResponse(null, { headers: ACTION_HEADERS });
}

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const inv = await getInvoice(params.id);
  const base = baseUrl(req);
  const icon = `${base}/icon.png`;
  if (!inv) return json({ type: 'action', icon, title: 'PayProof', description: 'Invoice not found.', label: 'Not found', disabled: true });

  const amount = formatMoney(inv.amount, inv.currency);
  const paid = inv.status === 'paid';
  const actionPath = `/api/actions/pay/${inv.id}`;
  const buttons = [];
  if (inv.accept !== 'sol') buttons.push({ type: 'transaction', label: 'Pay with USDC', href: `${actionPath}?mint=${USDC_MINT.toBase58()}` });
  if (inv.accept !== 'usdc') buttons.push({ type: 'transaction', label: 'Pay with SOL', href: `${actionPath}?mint=${WSOL_MINT.toBase58()}` });

  return json({
    type: 'action',
    icon,
    title: `${inv.payeeName} · ${amount}`,
    description: paid
      ? `Invoice ${inv.number} is already paid.`
      : `${inv.description}. ${inv.payeeName} receives USDC at CoinGecko's live rate. Price data by CoinGecko.`,
    label: paid ? 'Paid' : `Pay ${amount}`,
    disabled: paid,
    links: paid ? undefined : { actions: buttons },
  });
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const inv = await getInvoice(params.id);
  if (!inv) return json({ message: 'Invoice not found' }, 404);
  const mint = new URL(req.url).searchParams.get('mint') || (inv.accept === 'sol' ? WSOL_MINT.toBase58() : USDC_MINT.toBase58());
  let body: any = {};
  try {
    body = await req.json();
  } catch {}
  try {
    const built = await buildPaymentTransaction(inv, String(body.account || ''), mint);
    return json({
      type: 'transaction',
      transaction: built.transaction,
      message: `Paying ${formatMoney(inv.amount, inv.currency)} to ${inv.payeeName} (${inv.number})`,
    });
  } catch (e) {
    return json({ message: errorMessage(e) }, 400);
  }
}
