import { randomBytes } from 'crypto';
import { ok, fail, errorMessage } from '@/lib/http';
import { isSupportedCurrency } from '@/lib/fiat';
import { isValidAddress, syncPending } from '@/lib/solana';
import { listInvoices, nextInvoiceNumber, saveInvoice } from '@/lib/store';
import type { AcceptOption, Invoice } from '@/lib/types';

export const dynamic = 'force-dynamic';

const ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newId(len = 12) {
  const bytes = randomBytes(len);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

// GET /api/invoices?wallet=<address>  -> the freelancer's invoices (pending ones are re-checked on-chain)
export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get('wallet') || '';
  if (!isValidAddress(wallet)) return fail('Valid wallet address required');
  try {
    const invoices = await syncPending(await listInvoices(wallet));
    return ok({ invoices });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}

// POST /api/invoices -> create an invoice
export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON');
  }
  const payee = String(body.payee || '').trim();
  const amount = Number(body.amount);
  const currency = String(body.currency || '').toLowerCase();
  const accept: AcceptOption = ['any', 'usdc', 'sol'].includes(body.accept) ? body.accept : 'any';
  const clientName = String(body.clientName || '').trim().slice(0, 80);
  const description = String(body.description || '').trim().slice(0, 160);
  const payeeName = String(body.payeeName || '').trim().slice(0, 80);
  const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate || '') ? body.dueDate : '';

  if (!isValidAddress(payee)) return fail('Connect the wallet that should receive the money.');
  if (!isFinite(amount) || amount <= 0 || amount > 10_000_000) return fail('Enter an amount greater than zero.');
  if (!isSupportedCurrency(currency)) return fail('Unsupported currency.');
  if (!clientName) return fail('Add the client name.');
  if (!description) return fail('Say what the invoice is for.');

  try {
    const invoice: Invoice = {
      id: newId(),
      number: await nextInvoiceNumber(payee),
      payee,
      payeeName: payeeName || 'Freelancer',
      clientName,
      description,
      amount: Math.round(amount * 100) / 100,
      currency,
      dueDate,
      accept,
      createdAt: new Date().toISOString(),
      status: 'pending',
    };
    await saveInvoice(invoice);
    return ok({ invoice }, { status: 201 });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
