'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useWallet } from '@solana/wallet-adapter-react';
import AppShell from '@/components/AppShell';
import { Attribution } from '@/components/Brand';
import WalletButton from '@/components/WalletButton';
import { IconArrow, IconCopy, IconExternal, IconShare } from '@/components/Icons';
import { api, appUrl, copyText, useLocal } from '@/lib/client';
import { CURRENCIES, formatMoney, formatToken } from '@/lib/fiat';
import type { AcceptOption, Invoice } from '@/lib/types';

function defaultDue() {
  const d = new Date(Date.now() + 7 * 86400_000);
  return d.toISOString().slice(0, 10);
}

export default function NewInvoicePage() {
  const { publicKey } = useWallet();
  const wallet = publicKey?.toBase58() || '';
  const [homeCurrency] = useLocal('pp_currency', 'usd');
  const [myName, setMyName] = useLocal('pp_name', '');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('usd');
  const [clientName, setClientName] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(defaultDue());
  const [accept, setAccept] = useState<AcceptOption>('any');
  const [rate, setRate] = useState<{ rate: number; updatedAt: string } | null>(null);
  const [rateError, setRateError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<Invoice | null>(null);

  useEffect(() => setCurrency(homeCurrency), [homeCurrency]);

  useEffect(() => {
    let alive = true;
    setRate(null);
    setRateError('');
    const load = () =>
      api<{ rate: number; updatedAt: string }>(`/api/rate?currency=${currency}`)
        .then((r) => alive && setRate(r))
        .catch((e) => alive && setRateError(e.message));
    load();
    const t = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [currency]);

  const amountNum = Number(amount.replace(/,/g, ''));
  const usdcPreview = rate && amountNum > 0 ? amountNum / rate.rate : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { invoice } = await api<{ invoice: Invoice }>('/api/invoices', {
        method: 'POST',
        body: JSON.stringify({ payee: wallet, payeeName: myName, clientName, description, amount: amountNum, currency, dueDate, accept }),
      });
      setCreated(invoice);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (!wallet) {
    return (
      <AppShell>
        <div className="narrow card center stack gap-16" style={{ padding: 32 }}>
          <h1 style={{ fontSize: 26 }}>Connect the wallet that gets paid</h1>
          <p className="muted" style={{ margin: 0 }}>Payments land as USDC in this wallet. Phantom, Solflare and Backpack all work.</p>
          <div className="row" style={{ justifyContent: 'center' }}><WalletButton cta /></div>
        </div>
      </AppShell>
    );
  }

  if (created) return <AppShell><Created invoice={created} onNew={() => { setCreated(null); setAmount(''); setClientName(''); setDescription(''); }} /></AppShell>;

  return (
    <AppShell>
      <form onSubmit={submit} className="narrow stack gap-16">
        <div className="between">
          <h1 style={{ fontSize: 26 }}>New invoice</h1>
        </div>

        <div>
          <label className="label" htmlFor="amount">Amount</label>
          <div className="amount-box">
            <input id="amount" className="amount-input" inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))} required />
            <select className="select" style={{ width: 'auto', height: 40, borderRadius: 20 }} value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label="Currency">
              {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code.toUpperCase()}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-auto" style={{ gap: 12 }}>
          <div>
            <label className="label" htmlFor="myname">Your name (shown to the client)</label>
            <input id="myname" className="input" value={myName} onChange={(e) => setMyName(e.target.value)} placeholder="e.g. Lena Ortiz" maxLength={80} />
          </div>
          <div>
            <label className="label" htmlFor="client">Client</label>
            <input id="client" className="input" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="e.g. Studio Nordlicht" required maxLength={80} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="desc">What it's for</label>
          <input id="desc" className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Logo refresh, round 2" required maxLength={160} />
        </div>
        <div>
          <label className="label" htmlFor="due">Due date</label>
          <input id="due" type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>

        <div>
          <div className="label">Client can pay with</div>
          <div className="row wrap gap-8">
            {([['any', 'Any token'], ['usdc', 'USDC only'], ['sol', 'SOL only']] as [AcceptOption, string][]).map(([v, l]) => (
              <button type="button" key={v} className={`chip ${accept === v ? 'on' : ''}`} onClick={() => setAccept(v)}>{l}</button>
            ))}
          </div>
        </div>

        <div className="card card-blue">
          <div className="between">
            <span className="small" style={{ color: '#c7cfdc' }}>Live preview</span>
            <span className="tiny muted row gap-8"><span className="dot" /> CoinGecko rate, refreshes every 30s</span>
          </div>
          <div className="kv mt-8"><span>You receive</span><span style={{ fontWeight: 600 }}>{usdcPreview ? `≈ ${formatToken(usdcPreview, 2)} USDC` : '—'}</span></div>
          <div className="kv"><span>Rate now</span><span>{rate ? `1 USDC = ${formatMoney(rate.rate, currency)}` : rateError ? 'unavailable' : '…'}</span></div>
          <div className="kv"><span>Rate locked</span><span>at the moment your client pays</span></div>
          {rateError && <div className="notice notice-error mt-8">{rateError}</div>}
          <Attribution className="mt-8" />
        </div>

        {error && <div className="notice notice-error">{error}</div>}
        <button type="submit" className="btn btn-primary btn-block" disabled={submitting || !(amountNum > 0)}>
          {submitting ? <span className="spinner" /> : null} Create payment link <IconArrow size={18} />
        </button>
        <p className="center faint small" style={{ margin: 0 }}>Share by link, QR code or a Blink on X</p>
      </form>
    </AppShell>
  );
}

function Created({ invoice, onNew }: { invoice: Invoice; onNew: () => void }) {
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState('');
  const payUrl = `${appUrl()}/pay/${invoice.id}`;
  const actionUrl = `${appUrl()}/api/actions/pay/${invoice.id}`;
  const blinkUrl = `https://dial.to/?action=solana-action:${encodeURIComponent(actionUrl)}`;
  const tweet = `https://x.com/intent/post?text=${encodeURIComponent(`Invoice ${invoice.number}: ${formatMoney(invoice.amount, invoice.currency)}. Pay with any Solana token 👇`)}&url=${encodeURIComponent(payUrl)}`;

  useEffect(() => {
    QRCode.toDataURL(payUrl, { margin: 1, width: 440, color: { dark: '#0a0c10', light: '#ffffff' } }).then(setQr).catch(() => setQr(''));
  }, [payUrl]);

  async function copy(text: string, what: string) {
    if (await copyText(text)) {
      setCopied(what);
      setTimeout(() => setCopied(''), 1800);
    }
  }

  return (
    <div className="narrow stack gap-16">
      <div className="center stack gap-8">
        <span className="badge badge-green" style={{ alignSelf: 'center' }}><span className="dot" /> Invoice created</span>
        <h1 style={{ fontSize: 30 }}>{formatMoney(invoice.amount, invoice.currency)}</h1>
        <div className="muted">{invoice.number} · {invoice.clientName} · {invoice.description}</div>
      </div>
      <div className="card stack gap-16">
        {qr ? <div className="qr"><img src={qr} alt="QR code that opens the payment page" /></div> : <div className="qr skeleton" />}
        <div className="row" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '10px 12px' }}>
          <span className="mono" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{payUrl}</span>
          <button className="btn btn-small" onClick={() => copy(payUrl, 'link')}><IconCopy /> {copied === 'link' ? 'Copied' : 'Copy'}</button>
        </div>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          <a className="btn" href={tweet} target="_blank" rel="noreferrer"><IconShare /> Share on X</a>
          <a className="btn" href={blinkUrl} target="_blank" rel="noreferrer"><IconExternal /> Open as Blink</a>
        </div>
        <p className="tiny faint" style={{ margin: 0 }}>
          Posting the payment link on X shows a Blink in supported wallets, so your client can pay without leaving the feed.
        </p>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        <Link className="btn" href={`/pay/${invoice.id}`}>Preview client page</Link>
        <button className="btn btn-primary" onClick={onNew}>Create another</button>
      </div>
    </div>
  );
}
