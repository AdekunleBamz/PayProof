'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { VersionedTransaction } from '@solana/web3.js';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { Attribution, Brand } from '@/components/Brand';
import WalletButton from '@/components/WalletButton';
import { IconCheck, IconLock, IconQr } from '@/components/Icons';
import { api, appUrl, base64ToBytes, formatDate, initials } from '@/lib/client';
import { formatMoney, formatToken } from '@/lib/fiat';
import type { Invoice, WalletToken } from '@/lib/types';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const WSOL = 'So11111111111111111111111111111111111111112';

type Due = { rate: number; usdc: number; updatedAt: string } | { error: string } | null;
type Quote = { inputAtomic: string; inputEstimateAtomic: string; priceImpactPct: number; direct: boolean; usdcUi: number };

export default function PayPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const payer = publicKey?.toBase58() || '';

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [due, setDue] = useState<Due>(null);
  const [notFound, setNotFound] = useState(false);
  const [tokens, setTokens] = useState<WalletToken[] | null>(null);
  const [tokensError, setTokensError] = useState('');
  const [mint, setMint] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [quoting, setQuoting] = useState(false);
  const [stage, setStage] = useState<'idle' | 'building' | 'signing' | 'confirming'>('idle');
  const [payError, setPayError] = useState('');
  const [mode, setMode] = useState<'wallet' | 'qr'>('wallet');
  const [here, setHere] = useState('');
  useEffect(() => setHere(window.location.href), []);

  const loadInvoice = useCallback(async () => {
    try {
      const r = await api<{ invoice: Invoice; due: Due }>(`/api/invoices/${params.id}`);
      setInvoice(r.invoice);
      setDue(r.due);
    } catch (e: any) {
      if (String(e.message).includes('not found')) setNotFound(true);
    }
  }, [params.id]);

  useEffect(() => {
    loadInvoice();
  }, [loadInvoice]);

  // Refresh the live amount every 30s; poll faster while waiting for a QR payment.
  useEffect(() => {
    if (!invoice || invoice.status === 'paid') return;
    const t = setInterval(loadInvoice, mode === 'qr' ? 5_000 : 30_000);
    return () => clearInterval(t);
  }, [invoice, mode, loadInvoice]);

  useEffect(() => {
    if (invoice?.status === 'paid' && stage === 'idle' && mode === 'qr') router.push(`/receipt/${invoice.id}`);
  }, [invoice, stage, mode, router]);

  const usdcDue = due && 'usdc' in due ? due.usdc : null;

  useEffect(() => {
    if (!payer) {
      setTokens(null);
      return;
    }
    setTokensError('');
    api<{ tokens: WalletToken[] }>(`/api/wallet/${payer}/tokens`)
      .then((r) => setTokens(r.tokens))
      .catch((e) => {
        setTokens([]);
        setTokensError(e.message);
      });
  }, [payer]);

  const options = useMemo(() => {
    if (!tokens || !invoice) return [];
    const allowed = tokens.filter((t) => (invoice.accept === 'usdc' ? t.mint === USDC : invoice.accept === 'sol' ? t.mint === WSOL : true));
    return allowed.map((t) => {
      const enough = usdcDue == null || t.valueUsd == null ? true : t.valueUsd >= usdcDue * 1.01;
      return { ...t, enough, usable: enough && t.liquidity !== 'thin' };
    });
  }, [tokens, invoice, usdcDue]);

  // Pick a sensible default: USDC if it covers the bill, otherwise the biggest usable token.
  useEffect(() => {
    if (!options.length || (mint && options.some((o) => o.mint === mint && o.usable))) return;
    const usdc = options.find((o) => o.mint === USDC && o.usable);
    const first = usdc || options.find((o) => o.usable);
    setMint(first?.mint || '');
  }, [options, mint]);

  useEffect(() => {
    if (!mint || !invoice || invoice.status !== 'pending') {
      setQuote(null);
      return;
    }
    let alive = true;
    const run = () => {
      setQuoting(true);
      setQuoteError('');
      api<{ quote: Quote }>(`/api/quote?invoice=${invoice.id}&mint=${mint}`)
        .then((r) => alive && setQuote(r.quote))
        .catch((e) => {
          if (!alive) return;
          setQuote(null);
          setQuoteError(e.message);
        })
        .finally(() => alive && setQuoting(false));
    };
    run();
    const t = setInterval(run, 20_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [mint, invoice?.id, invoice?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = options.find((o) => o.mint === mint);
  const spendUi = selected && quote ? Number(quote.inputEstimateAtomic) / 10 ** selected.decimals : null;
  const maxUi = selected && quote ? Number(quote.inputAtomic) / 10 ** selected.decimals : null;

  async function pay() {
    if (!invoice || !publicKey || !mint) return;
    setPayError('');
    try {
      setStage('building');
      const built = await api<{ transaction: string }>('/api/tx', {
        method: 'POST',
        body: JSON.stringify({ invoiceId: invoice.id, mint, account: payer }),
      });
      const tx = VersionedTransaction.deserialize(base64ToBytes(built.transaction));
      setStage('signing');
      const signature = await sendTransaction(tx, connection, { maxRetries: 3 });
      setStage('confirming');
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 2500));
        try {
          await api(`/api/invoices/${invoice.id}/confirm`, { method: 'POST', body: JSON.stringify({ signature }) });
          router.push(`/receipt/${invoice.id}`);
          return;
        } catch (e: any) {
          if (!/not found yet|confirming/i.test(e.message) || i === 39) throw e;
        }
      }
    } catch (e: any) {
      setPayError(/rejected|declined|cancel/i.test(e?.message || '') ? 'You cancelled the transaction in your wallet.' : e?.message || 'Payment failed');
      setStage('idle');
    }
  }

  if (notFound) {
    return (
      <PayFrame>
        <div className="narrow card center" style={{ padding: 32 }}>
          <h1 style={{ fontSize: 24 }}>Invoice not found</h1>
          <p className="muted">Check the link with the person who sent it.</p>
        </div>
      </PayFrame>
    );
  }
  if (!invoice) {
    return (
      <PayFrame>
        <div className="narrow stack gap-16"><div className="skeleton" style={{ height: 160 }} /><div className="skeleton" style={{ height: 240 }} /></div>
      </PayFrame>
    );
  }

  if (invoice.status === 'paid') {
    return (
      <PayFrame>
        <div className="narrow card center stack gap-16" style={{ padding: 32 }}>
          <div className="success-ring"><div><IconCheck size={36} /></div></div>
          <h1 style={{ fontSize: 26 }}>This invoice is paid</h1>
          <p className="muted" style={{ margin: 0 }}>{formatMoney(invoice.amount, invoice.currency)} to {invoice.payeeName} · {invoice.number}</p>
          <Link className="btn btn-primary" href={`/receipt/${invoice.id}`}>View receipt</Link>
        </div>
      </PayFrame>
    );
  }

  const busy = stage !== 'idle';
  const stageLabel = stage === 'building' ? 'Preparing transaction…' : stage === 'signing' ? 'Approve in your wallet…' : stage === 'confirming' ? 'Confirming on Solana…' : '';

  return (
    <PayFrame>
      <div className="pay-layout">
        <section className="left card" style={{ padding: 'clamp(20px, 3vw, 32px)' }}>
          <div className="row gap-12">
            <div className="avatar" style={{ width: 52, height: 52, borderRadius: 16, background: 'linear-gradient(135deg, #7c9cff, #4fe3b0)', color: '#0a0c10', fontWeight: 700 }}>{initials(invoice.payeeName)}</div>
            <div>
              <div style={{ fontWeight: 600 }}>{invoice.payeeName}</div>
              <div className="muted small">Invoice {invoice.number}{invoice.dueDate ? ` · due ${formatDate(invoice.dueDate)}` : ''}</div>
            </div>
          </div>
          <div className="muted mt-24">{invoice.description}</div>
          <div className="big-number mt-8" style={{ fontSize: 'clamp(40px, 7vw, 60px)' }}>{formatMoney(invoice.amount, invoice.currency)}</div>
          <div className="faint small mt-8">Billed to {invoice.clientName}</div>

          <div className="segment mt-24 no-print" role="tablist">
            <button className={mode === 'wallet' ? 'on' : ''} onClick={() => setMode('wallet')}>Pay from this device</button>
            <button className={mode === 'qr' ? 'on' : ''} onClick={() => setMode('qr')}><span className="row gap-8" style={{ justifyContent: 'center' }}><IconQr /> Scan with phone</span></button>
          </div>

          {mode === 'wallet' && (
            <div className="mt-16">
              {!payer && (
                <div className="stack gap-12">
                  <p className="muted small" style={{ margin: 0 }}>Connect a Solana wallet to see which of your tokens can pay this invoice.</p>
                  <WalletButton cta />
                  <a
                    className="small"
                    href={`https://phantom.app/ul/browse/${encodeURIComponent(here)}?ref=${encodeURIComponent(here ? new URL(here).origin : '')}`}
                  >
                    On a phone without a wallet extension? Open this page in Phantom
                  </a>
                </div>
              )}
              {payer && tokens === null && [0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 62, marginBottom: 8 }} />)}
              {payer && tokensError && <div className="notice notice-error">{tokensError}</div>}
              {payer && tokens && options.length === 0 && !tokensError && (
                <div className="notice notice-info">No tokens in this wallet can pay this invoice{invoice.accept !== 'any' ? ` (it accepts ${invoice.accept.toUpperCase()} only)` : ''}.</div>
              )}
              {payer && options.length > 0 && (
                <div className="stack gap-8">
                  <div className="between"><span className="section-title" style={{ fontSize: 15 }}>Pay with</span><span className="faint tiny">from your wallet</span></div>
                  {options.map((t) => (
                    <button key={t.mint} className={`token-btn ${mint === t.mint ? 'on' : ''}`} disabled={!t.usable || busy} onClick={() => setMint(t.mint)}>
                      <span className="avatar" style={{ width: 38, height: 38, borderRadius: 19 }}>{t.image ? <img src={t.image} alt="" /> : t.symbol.slice(0, 4)}</span>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontWeight: 600 }}>{t.symbol}</span>
                        <span className="tiny muted">Balance {formatToken(t.balance)}{t.valueUsd != null ? ` · $${formatToken(t.valueUsd, 2)}` : ''}</span>
                      </span>
                      {!t.enough ? <span className="badge badge-red">Not enough</span>
                        : t.liquidity === 'thin' ? <span className="badge badge-amber">Too thin to swap</span>
                        : t.mint === USDC ? <span className="badge badge-green">Direct</span>
                        : <span className="badge badge-green">{t.liquidity === 'deep' ? 'Deep liquidity' : 'Checking route'}</span>}
                    </button>
                  ))}
                  <p className="tiny faint" style={{ margin: '4px 0 0' }}>Liquidity from CoinGecko pool data. Thin tokens are blocked so you never overpay on a bad swap.</p>
                </div>
              )}
            </div>
          )}

          {mode === 'qr' && <QrPanel invoice={invoice} />}
        </section>

        <section className="right card-hero stack gap-16" style={{ alignSelf: 'flex-start' }}>
          <div>
            <div className="kv"><span>{invoice.payeeName} receives</span><span style={{ fontWeight: 600 }}>{usdcDue != null ? `${formatToken(usdcDue, 2)} USDC` : '…'}</span></div>
            <div className="kv"><span>Rate</span><span>{due && 'rate' in due ? `1 USDC = ${formatMoney(due.rate, invoice.currency)}` : '…'}</span></div>
            {mode === 'wallet' && (
              <>
                <div className="kv"><span>You pay</span><span style={{ fontWeight: 600 }}>{quoting && !quote ? 'Quoting…' : spendUi != null && selected ? `≈ ${formatToken(spendUi)} ${selected.symbol}` : '—'}</span></div>
                {quote && !quote.direct && selected && (
                  <div className="kv"><span>Max incl. 1% slippage</span><span>{formatToken(maxUi || 0)} {selected.symbol}</span></div>
                )}
                {quote && !quote.direct && (
                  <div className="kv"><span>Price impact</span><span className={quote.priceImpactPct > 1 ? 'amber' : 'accent'}>{quote.priceImpactPct.toFixed(2)}%</span></div>
                )}
                <div className="kv"><span>Network fee</span><span>&lt; $0.01</span></div>
              </>
            )}
          </div>
          {due && 'error' in due && <div className="notice notice-error">{due.error}</div>}
          {quoteError && mode === 'wallet' && <div className="notice notice-error">{quoteError}</div>}
          {payError && <div className="notice notice-error">{payError}</div>}
          {mode === 'wallet' && (
            <button className="btn btn-primary btn-block" disabled={!payer || !quote || busy} onClick={pay}>
              {busy ? <><span className="spinner" /> {stageLabel}</> : <><IconLock /> Pay {formatMoney(invoice.amount, invoice.currency)}</>}
            </button>
          )}
          <p className="tiny faint" style={{ margin: 0 }}>
            The rate is locked when you pay. {invoice.payeeName} receives exactly the USDC shown, and the payment is recorded on Solana.
          </p>
          <Attribution />
        </section>
      </div>
    </PayFrame>
  );
}

function PayFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="glow-bg" style={{ padding: '20px clamp(16px, 4vw, 48px) 48px' }}>
      <div className="between" style={{ maxWidth: 1040, margin: '0 auto 28px' }}>
        <Brand />
        <WalletButton />
      </div>
      {children}
    </div>
  );
}

function QrPanel({ invoice }: { invoice: Invoice }) {
  const [token, setToken] = useState<'usdc' | 'sol'>(invoice.accept === 'sol' ? 'sol' : 'usdc');
  const [qr, setQr] = useState('');
  const mint = token === 'usdc' ? USDC : WSOL;
  const link = `${appUrl()}/api/actions/pay/${invoice.id}?mint=${mint}`;
  const solanaPayUrl = `solana:${encodeURIComponent(link)}`;

  useEffect(() => {
    QRCode.toDataURL(solanaPayUrl, { margin: 1, width: 440, color: { dark: '#0a0c10', light: '#ffffff' } }).then(setQr).catch(() => setQr(''));
  }, [solanaPayUrl]);

  return (
    <div className="stack gap-16 mt-16">
      {invoice.accept === 'any' && (
        <div className="row gap-8">
          <button className={`chip ${token === 'usdc' ? 'on' : ''}`} onClick={() => setToken('usdc')}>Pay in USDC</button>
          <button className={`chip ${token === 'sol' ? 'on' : ''}`} onClick={() => setToken('sol')}>Pay in SOL</button>
        </div>
      )}
      {qr ? <div className="qr"><img src={qr} alt="Solana Pay QR code" /></div> : <div className="qr skeleton" />}
      <p className="small muted center" style={{ margin: 0 }}>
        Scan with Phantom, Solflare or any Solana Pay wallet. This page updates by itself once the payment lands.
      </p>
      <div className="row gap-8" style={{ justifyContent: 'center' }}><span className="spinner" style={{ color: 'var(--accent)' }} /><span className="small muted">Waiting for payment…</span></div>
    </div>
  );
}
