'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Attribution, Brand } from '@/components/Brand';
import { IconCheck, IconCopy, IconDownload, IconExternal } from '@/components/Icons';
import { api, copyText, formatDate } from '@/lib/client';
import { formatMoney, formatToken, shortAddress } from '@/lib/fiat';
import type { Invoice } from '@/lib/types';

export default function ReceiptPage({ params }: { params: { id: string } }) {
  const { publicKey } = useWallet();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api<{ invoice: Invoice }>(`/api/invoices/${params.id}`)
      .then((r) => setInvoice(r.invoice))
      .catch((e) => setError(e.message));
  }, [params.id]);

  const p = invoice?.payment;
  const isPayee = publicKey?.toBase58() === invoice?.payee;

  return (
    <div className="glow-bg" style={{ padding: '20px clamp(16px, 4vw, 48px) 48px' }}>
      <div className="between no-print" style={{ maxWidth: 560, margin: '0 auto 24px' }}>
        <Brand />
        {isPayee && <Link href="/" className="small">Back to dashboard</Link>}
      </div>
      <div className="narrow stack gap-16">
        {error && <div className="notice notice-error">{error}</div>}
        {!invoice && !error && <div className="skeleton" style={{ height: 420 }} />}
        {invoice && invoice.status !== 'paid' && (
          <div className="card center stack gap-12" style={{ padding: 32 }}>
            <h1 style={{ fontSize: 24 }}>Not paid yet</h1>
            <p className="muted" style={{ margin: 0 }}>{invoice.number} is still waiting for payment.</p>
            <Link className="btn btn-primary" href={`/pay/${invoice.id}`}>Open payment page</Link>
          </div>
        )}
        {invoice && p && (
          <>
            <div className="print-only"><h2>PayProof payment receipt</h2></div>
            <div className="center stack gap-8">
              <div className="success-ring no-print"><div><IconCheck size={36} /></div></div>
              <div className="accent small mt-16" style={{ fontWeight: 600 }}>Payment confirmed on Solana</div>
              <div className="big-number">{formatMoney(p.bookedAmount, invoice.currency)}</div>
              <div style={{ color: '#b7c0ce' }}>
                {invoice.payeeName} received {formatToken(p.usdcReceived, 2)} USDC from {invoice.clientName}
              </div>
            </div>
            <div className="card" style={{ padding: '6px 18px' }}>
              <div className="kv"><span>Invoice</span><span>{invoice.number} · {invoice.description}</span></div>
              <div className="kv"><span>Invoiced amount</span><span>{formatMoney(invoice.amount, invoice.currency)}</span></div>
              <div className="kv"><span>Paid at</span><span>{formatDate(p.paidAt, true)}</span></div>
              <div className="kv"><span>Client paid</span><span>{formatToken(p.inputAmount)} {p.inputSymbol}</span></div>
              <div className="kv"><span>USDC received</span><span>{formatToken(p.usdcReceived, 2)} USDC</span></div>
              <div className="kv"><span>Rate at payment time</span><span>1 USDC = {formatMoney(p.rate, invoice.currency)}</span></div>
              <div className="kv"><span>Booked as income</span><span style={{ fontWeight: 600 }}>{formatMoney(p.bookedAmount, invoice.currency)}</span></div>
              <div className="kv"><span>Paid from</span><span className="mono">{shortAddress(p.payer, 6)}</span></div>
              <div className="kv">
                <span>Transaction</span>
                <a className="mono row gap-4" href={`https://solscan.io/tx/${p.signature}`} target="_blank" rel="noreferrer">
                  {shortAddress(p.signature, 6)} <IconExternal />
                </a>
              </div>
            </div>
            <p className="tiny faint" style={{ margin: 0 }}>
              {p.rateSource === 'historical'
                ? 'Rate from CoinGecko at the block time of this transaction.'
                : 'Historical rate was unavailable, so the CoinGecko rate at confirmation time was used.'}{' '}
              Anyone can check the transaction on-chain.
            </p>
            <div className="grid no-print" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
              <button className="btn" onClick={() => window.print()}><IconDownload /> Download PDF</button>
              <button className="btn" onClick={async () => { if (await copyText(window.location.href)) { setCopied(true); setTimeout(() => setCopied(false), 1800); } }}>
                <IconCopy /> {copied ? 'Link copied' : 'Share receipt'}
              </button>
            </div>
            {isPayee && <Link href="/statement" className="btn btn-primary btn-block no-print">View income statement</Link>}
            <Attribution className="center" />
          </>
        )}
      </div>
    </div>
  );
}
