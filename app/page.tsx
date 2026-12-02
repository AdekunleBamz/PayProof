'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import AppShell from '@/components/AppShell';
import { Attribution } from '@/components/Brand';
import WalletButton from '@/components/WalletButton';
import { IconArrow, IconLock, IconPlus, IconShield } from '@/components/Icons';
import { api, formatDate, initials, useLocal } from '@/lib/client';
import { CURRENCIES, formatMoney } from '@/lib/fiat';
import type { Invoice, Statement } from '@/lib/types';

export default function HomePage() {
  const { publicKey } = useWallet();
  const wallet = publicKey?.toBase58() || '';
  const [currency, setCurrency] = useLocal('pp_currency', 'usd');

  const currencyPicker = (
    <select className="select" style={{ width: 'auto', height: 44 }} value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label="Display currency">
      {CURRENCIES.map((c) => (
        <option key={c.code} value={c.code}>{c.code.toUpperCase()}</option>
      ))}
    </select>
  );

  return (
    <AppShell actions={wallet ? currencyPicker : undefined}>
      {wallet ? <Dashboard wallet={wallet} currency={currency} /> : <Landing />}
    </AppShell>
  );
}

function Landing() {
  return (
    <div className="stack gap-24" style={{ maxWidth: 760, paddingTop: 24 }}>
      <span className="badge badge-green" style={{ alignSelf: 'flex-start' }}><span className="dot" /> Built on Solana · Price data by CoinGecko</span>
      <h1 style={{ fontSize: 'clamp(38px, 7vw, 64px)', lineHeight: 1.02 }}>
        Get paid in crypto.<br />Prove it in your currency.
      </h1>
      <p className="muted" style={{ fontSize: 18, maxWidth: 580 }}>
        Send an invoice in euros, naira, pesos or dollars. Your client pays with any Solana token they hold. You receive USDC, and every payment is valued at the exact moment it landed, ready for taxes, landlords and visa applications.
      </p>
      <div><WalletButton cta /></div>
      <div className="grid grid-auto mt-16">
        {[
          { t: '1. Invoice in your currency', d: 'Set the amount in EUR, NGN, PHP or 10 other currencies. Share a link, a QR code or a Blink.' },
          { t: '2. Client pays with any token', d: 'SOL, JUP or USDC. Liquidity is checked first and the swap lands as exact USDC in your wallet.' },
          { t: '3. Income you can prove', d: 'Monthly, quarterly and tax-year statements valued with CoinGecko rates at each payment time.' },
        ].map((s) => (
          <div key={s.t} className="card">
            <div className="section-title">{s.t}</div>
            <p className="muted small mt-8" style={{ marginBottom: 0 }}>{s.d}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Dashboard({ wallet, currency }: { wallet: string; currency: string }) {
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [recent6, setRecent6] = useState<Statement | null>(null);
  const [year, setYear] = useState<Statement | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [inv, s6, sy] = await Promise.all([
        api<{ invoices: Invoice[] }>(`/api/invoices?wallet=${wallet}`),
        api<{ statement: Statement }>(`/api/statement?wallet=${wallet}&currency=${currency}&period=last6`),
        api<{ statement: Statement }>(`/api/statement?wallet=${wallet}&currency=${currency}&period=year`),
      ]);
      setInvoices(inv.invoices);
      setRecent6(s6.statement);
      setYear(sy.statement);
    } catch (e: any) {
      setError(e.message);
      setInvoices((v) => v || []);
    }
  }, [wallet, currency]);

  useEffect(() => {
    load();
  }, [load]);

  const months = useMemo(() => {
    const now = new Date();
    const list = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1));
      return { key: `${d.getUTCFullYear()}-${d.getUTCMonth()}`, label: d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }), total: 0 };
    });
    for (const r of recent6?.rows || []) {
      const d = new Date(r.paidAt);
      const m = list.find((x) => x.key === `${d.getUTCFullYear()}-${d.getUTCMonth()}`);
      if (m) m.total += r.value;
    }
    return list;
  }, [recent6]);
  const thisMonth = months[5]?.total || 0;
  const thisMonthCount = (recent6?.rows || []).filter((r) => {
    const d = new Date(r.paidAt);
    const n = new Date();
    return d.getUTCMonth() === n.getUTCMonth() && d.getUTCFullYear() === n.getUTCFullYear();
  }).length;
  const maxMonth = Math.max(...months.map((m) => m.total), 1);
  const pending = (invoices || []).filter((i) => i.status === 'pending');
  const pendingSameCur = pending.filter((i) => i.currency === currency).reduce((s, i) => s + i.amount, 0);
  const monthName = new Date().toLocaleString('en-US', { month: 'long' });

  return (
    <div className="stack gap-16">
      <div className="between wrap">
        <div>
          <div className="muted small">Your income</div>
          <h1 style={{ fontSize: 28 }}>{monthName} at a glance</h1>
        </div>
        <Link href="/invoices/new" className="btn btn-primary"><IconPlus size={18} /> New invoice</Link>
      </div>

      {error && <div className="notice notice-error">{error}</div>}

      <div className="grid grid-auto">
        <div className="card-hero" style={{ gridColumn: '1 / -1' }}>
          <div className="between wrap gap-24" style={{ alignItems: 'flex-end' }}>
            <div>
              <div className="small" style={{ color: '#b7c0ce' }}>Income this month</div>
              {recent6 ? <div className="big-number mt-8">{formatMoney(thisMonth, currency)}</div> : <div className="skeleton mt-8" style={{ height: 48, width: 220 }} />}
              <div className="small mt-8" style={{ color: '#b7c0ce' }}>
                {thisMonthCount} payment{thisMonthCount === 1 ? '' : 's'} · received as USDC · valued at payment time
              </div>
            </div>
            <div style={{ flex: '1 1 220px', maxWidth: 340 }}>
              <div className="bars">
                {months.map((m, i) => (
                  <div key={m.key} className={`bar ${i === 5 ? 'current' : ''}`} style={{ height: `${Math.max(5, (m.total / maxMonth) * 100)}%` }} title={formatMoney(m.total, currency)} />
                ))}
              </div>
              <div className="bar-labels">{months.map((m) => <span key={m.key}>{m.label}</span>)}</div>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="muted small">Pending</div>
          <div className="mid-number amber mt-8">{pendingSameCur > 0 ? formatMoney(pendingSameCur, currency) : `${pending.length}`}</div>
          <div className="faint small">{pending.length} invoice{pending.length === 1 ? '' : 's'} waiting</div>
        </div>
        <div className="card">
          <div className="muted small">{new Date().getUTCFullYear()} tax year</div>
          <div className="mid-number mt-8">{year ? formatMoney(year.total, currency) : '…'}</div>
          <div className="faint small">{year?.count ?? 0} payments · {year?.clients ?? 0} clients</div>
        </div>
      </div>

      <div className="card">
        <div className="between">
          <span className="section-title">Invoices</span>
          <Link href="/statement" className="small">See statement</Link>
        </div>
        <div className="mt-8">
          {invoices === null && [0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 52, margin: '10px 0' }} />)}
          {invoices?.length === 0 && (
            <div className="center" style={{ padding: '28px 0' }}>
              <p className="muted">No invoices yet. Create one and share the link with your client.</p>
              <Link href="/invoices/new" className="btn btn-primary mt-8"><IconPlus size={18} /> Create your first invoice</Link>
            </div>
          )}
          {invoices?.map((inv) => (
            <Link key={inv.id} href={inv.status === 'paid' ? `/receipt/${inv.id}` : `/pay/${inv.id}`} className="list-row">
              <div className="avatar">{initials(inv.clientName)}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 500, fontSize: 14 }}>{inv.clientName}</div>
                <div className="faint tiny" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {inv.number} · {inv.status === 'paid' ? `Paid in ${inv.payment?.inputSymbol} · ${formatDate(inv.payment!.paidAt)}` : inv.dueDate ? `Due ${formatDate(inv.dueDate)}` : inv.description}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{formatMoney(inv.amount, inv.currency)}</div>
                <span className={`badge ${inv.status === 'paid' ? 'badge-green' : 'badge-amber'}`}>{inv.status === 'paid' ? 'Paid' : 'Pending'}</span>
              </div>
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-auto">
        <div className="card card-blue row gap-12">
          <span style={{ color: '#9db3ff' }}><IconShield /></span>
          <span className="small" style={{ color: '#c7cfdc' }}>Every payment is matched to its Solana transaction and valued with CoinGecko's USDC rate at that block time.</span>
        </div>
        <Link href="/statement" className="card row gap-12" style={{ color: 'var(--text)' }}>
          <span className="accent"><IconLock /></span>
          <span className="small" style={{ flex: 1 }}>Download your income statement as PDF or CSV</span>
          <IconArrow size={18} />
        </Link>
      </div>
      <Attribution />
    </div>
  );
}
