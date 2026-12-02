'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useWallet } from '@solana/wallet-adapter-react';
import AppShell from '@/components/AppShell';
import { Attribution } from '@/components/Brand';
import WalletButton from '@/components/WalletButton';
import { IconCopy, IconDownload, IconExternal, IconShield } from '@/components/Icons';
import { api, copyText, formatDate, useLocal } from '@/lib/client';
import { CURRENCIES, formatMoney, formatToken, shortAddress } from '@/lib/fiat';
import type { Statement } from '@/lib/types';

const PERIODS = [
  { id: 'month', label: 'Month' },
  { id: 'quarter', label: 'Quarter' },
  { id: 'year', label: 'Year' },
];

export default function StatementPage() {
  return (
    <Suspense fallback={null}>
      <StatementInner />
    </Suspense>
  );
}

function StatementInner() {
  const sp = useSearchParams();
  const { publicKey } = useWallet();
  const [homeCurrency, setHomeCurrency] = useLocal('pp_currency', 'usd');
  const sharedWallet = sp.get('wallet') || '';
  const wallet = sharedWallet || publicKey?.toBase58() || '';
  const [period, setPeriod] = useState(sp.get('period') || 'month');
  const currency = sp.get('currency') && sharedWallet ? sp.get('currency')! : homeCurrency;
  const [data, setData] = useState<{ statement: Statement; label: string } | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!wallet) return;
    setData(null);
    setError('');
    api<{ statement: Statement; label: string }>(`/api/statement?wallet=${wallet}&currency=${currency}&period=${period}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [wallet, currency, period]);

  if (!wallet) {
    return (
      <AppShell>
        <div className="narrow card center stack gap-16" style={{ padding: 32 }}>
          <h1 style={{ fontSize: 26 }}>Your income statement</h1>
          <p className="muted" style={{ margin: 0 }}>Connect the wallet you get paid to.</p>
          <div className="row" style={{ justifyContent: 'center' }}><WalletButton cta /></div>
        </div>
      </AppShell>
    );
  }

  const s = data?.statement;
  const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/statement?wallet=${wallet}&currency=${currency}&period=${period}` : '';
  const csvUrl = `/api/statement?wallet=${wallet}&currency=${currency}&period=${period}&format=csv`;

  return (
    <AppShell
      actions={
        !sharedWallet ? (
          <select className="select" style={{ width: 'auto', height: 44 }} value={homeCurrency} onChange={(e) => setHomeCurrency(e.target.value)} aria-label="Statement currency">
            {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code.toUpperCase()}</option>)}
          </select>
        ) : undefined
      }
    >
      <div className="stack gap-16">
        <div className="print-only">
          <h2>PayProof income statement</h2>
          <p>Wallet {wallet}</p>
        </div>
        <div className="between wrap">
          <div>
            <div className="muted small">{sharedWallet ? `Shared statement · ${shortAddress(wallet, 6)}` : 'Income statement'}</div>
            <h1 style={{ fontSize: 28 }}>{data?.label || '…'}</h1>
          </div>
          <div className="segment no-print" style={{ minWidth: 280 }}>
            {PERIODS.map((p) => (
              <button key={p.id} className={period === p.id ? 'on' : ''} onClick={() => setPeriod(p.id)}>{p.label}</button>
            ))}
          </div>
        </div>

        {error && <div className="notice notice-error">{error}</div>}

        <div className="card-hero">
          <div className="between small" style={{ color: '#b7c0ce' }}><span>Total income</span><span>{currency.toUpperCase()}</span></div>
          {s ? <div className="big-number mt-8">{formatMoney(s.total, currency)}</div> : <div className="skeleton mt-8" style={{ height: 48, width: 240 }} />}
          <div className="grid mt-16" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <div><div className="tiny muted">Payments</div><div style={{ fontWeight: 600 }}>{s?.count ?? '…'}</div></div>
            <div><div className="tiny muted">Clients</div><div style={{ fontWeight: 600 }}>{s?.clients ?? '…'}</div></div>
            <div><div className="tiny muted">Received</div><div style={{ fontWeight: 600 }}>{s ? `${formatToken(s.totalUsdc, 2)} USDC` : '…'}</div></div>
          </div>
        </div>

        <div className="card">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Paid at (UTC)</th><th>Client</th><th>Paid in</th><th className="num">USDC</th><th className="num">Rate</th><th>Transaction</th><th className="num">Income ({currency.toUpperCase()})</th>
                </tr>
              </thead>
              <tbody>
                {!s && [0, 1, 2].map((i) => <tr key={i}><td colSpan={7}><div className="skeleton" style={{ height: 22 }} /></td></tr>)}
                {s && s.rows.length === 0 && (
                  <tr><td colSpan={7} className="center muted" style={{ padding: 28 }}>No payments in this period yet.</td></tr>
                )}
                {s?.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="muted">{formatDate(r.paidAt, true)}</td>
                    <td><div style={{ fontWeight: 500 }}>{r.clientName}</div><div className="tiny faint">{r.number} · {r.description}</div></td>
                    <td>{formatToken(r.inputAmount)} {r.inputSymbol}</td>
                    <td className="num">{formatToken(r.usdcReceived, 2)}</td>
                    <td className="num muted">{formatToken(r.rate, 4)}</td>
                    <td><a className="mono row gap-4" href={`https://solscan.io/tx/${r.signature}`} target="_blank" rel="noreferrer">{shortAddress(r.signature, 4)} <IconExternal /></a></td>
                    <td className="num" style={{ fontWeight: 600 }}>{formatMoney(r.value, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card card-blue row gap-12">
          <span style={{ color: '#9db3ff' }}><IconShield /></span>
          <span className="small" style={{ color: '#c7cfdc' }}>
            Every line links to its Solana transaction. Each payment is valued with CoinGecko's USDC rate at the exact time it was paid.
          </span>
        </div>

        <div className="grid no-print" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
          <button className="btn btn-primary" onClick={() => window.print()}><IconDownload /> Download PDF</button>
          <a className="btn" href={csvUrl}><IconDownload /> Export CSV</a>
          <button className="btn" onClick={async () => { if (await copyText(shareUrl)) { setCopied(true); setTimeout(() => setCopied(false), 1800); } }}>
            <IconCopy /> {copied ? 'Link copied' : 'Share proof link'}
          </button>
        </div>
        <Attribution />
      </div>
    </AppShell>
  );
}
