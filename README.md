# PayProof

**Get paid in crypto. Prove it in your currency.**

PayProof lets freelancers and remote workers anywhere send an invoice in their own currency (EUR, NGN, PHP, INR, USD and more). Clients pay with **any Solana token they hold**, the freelancer always receives **exact USDC**, and every payment is valued with **CoinGecko's rate at the exact time it was paid**. The result is a monthly, quarterly or tax-year income statement, backed by on-chain transactions, that works for taxes, landlords, loans and visa applications.

Built for the CoinGecko × Superteam **Long Tail: Consumer Apps** track (December 2026). All code was written during the hackathon, starting 2 Dec 2026.

> Live demo: `https://<your-vercel-app>.vercel.app` · Demo video: `<link>`

---

## The flow

1. **Invoice in your currency.** Connect your wallet, enter `€300 · Logo refresh`, and get a payment link, a QR code and a Blink.
2. **Client pays with any token.** The client connects Phantom, Solflare or Backpack. PayProof lists their tokens, flags any with thin liquidity, quotes the exact amount needed, and they sign once. Mobile users can scan a Solana Pay QR instead.
3. **Exact USDC lands.** USDC is sent directly; any other token is swapped through Jupiter in **exact-out** mode, so the freelancer receives exactly the USDC due, not a slippage-reduced amount.
4. **Income you can prove.** The payment is verified on-chain and valued with CoinGecko's historical USDC rate at the block time. Statements export as PDF or CSV, or as a shareable proof link where every line links to its Solscan transaction.

## Screenshots

> Add 2 to 4 screenshots or GIFs here before submitting, e.g. `docs/home.png`, `docs/pay.png`, `docs/receipt.png`, `docs/statement.png`.

---

## How CoinGecko API is used

CoinGecko data drives every number in the product. All calls happen server-side, so the API key never reaches the browser (`lib/coingecko.ts`).

| Feature | Endpoint | Why |
| --- | --- | --- |
| Invoice preview and live amount due | `GET /simple/price?ids=usd-coin&vs_currencies=<fiat>` | Converts an invoice in EUR, NGN, PHP etc. into the exact USDC amount due at the moment of payment |
| Booking income at the exact payment time | `GET /coins/usd-coin/market_chart/range?vs_currency=<fiat>&from&to` | Values each received payment with the USDC/fiat rate closest to the transaction's block time; also used to re-value statements in another currency |
| Client's token list, prices and liquidity check | `GET /onchain/networks/solana/tokens/multi/{addresses}` | Names, logos, USD prices and total pool liquidity (`total_reserve_in_usd`) for every token in the payer's wallet; tokens with thin liquidity are blocked from paying so nobody overpays on a bad swap |
| Paid-in token label | `GET /onchain/networks/solana/tokens/multi/{address}` | Shows which token the client actually spent on receipts and statements |

CoinGecko is credited wherever its data appears ("Price data by CoinGecko"), following the attribution guide.

## How Solana is used

- **Wallets:** Phantom, Solflare, Backpack and other Wallet Standard wallets via `@solana/wallet-adapter`. The freelancer's wallet is their payout address; the client signs the payment.
- **Payments:** the server builds an unsigned versioned transaction (`lib/solana.ts`):
  - USDC: `createAssociatedTokenAccountIdempotent` + `transferChecked` to the freelancer.
  - Any other token: a **Jupiter exact-out swap** whose output goes straight into the freelancer's USDC account.
  - Every transaction carries an SPL **Memo** (`payproof:<invoiceId>:<usdcAmount>`) that ties it to the invoice.
- **Verification:** `getParsedTransaction` checks that the transaction succeeded, carries the right memo, and moved at least the promised USDC into the freelancer's account. `getSignaturesForAddress` on the freelancer's USDC account finds payments made through QR codes or Blinks.
- **Solana Pay:** the QR code is a Solana Pay transaction request (`solana:<url>`), so any mobile wallet can scan and pay.
- **Solana Actions / Blinks:** `GET/POST /api/actions/pay/:id` plus `/actions.json`, so a shared invoice link can unfurl as a Blink with "Pay with USDC" and "Pay with SOL" buttons.

---

## Run it locally

Requirements: Node.js 18.18+ and a CoinGecko API key (the hackathon Analyst key is a Pro key).

```bash
git clone https://github.com/AdekunleBamz/PayProof.git
cd PayProof
npm install
cp .env.example .env.local   # then fill in COINGECKO_API_KEY (and ideally a mainnet RPC URL)
npm run dev
```

Open http://localhost:3000, connect a wallet, and create an invoice. To try paying, open the payment link in a browser with a **different** wallet (you can't pay your own invoice).

> PayProof runs on **Solana mainnet** because Jupiter routes and CoinGecko prices only exist there. Test with small amounts, e.g. a $1 invoice.

### Environment variables

See [`.env.example`](.env.example).

| Variable | Required | Notes |
| --- | --- | --- |
| `COINGECKO_API_KEY` | yes | Your CoinGecko key |
| `COINGECKO_API_PLAN` | yes | `pro` for Analyst/paid keys, `demo` for free Demo keys |
| `SOLANA_RPC_URL` | recommended | A mainnet RPC (Helius, QuickNode, Triton). The public RPC is heavily rate-limited |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | recommended | RPC used by the browser wallet to send transactions |
| `JUPITER_API_URL` / `JUPITER_API_KEY` | no | Defaults to the free `lite-api.jup.ag` |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | on Vercel | Invoice storage. Without them, data is saved to `./.data/db.json` locally |
| `NEXT_PUBLIC_APP_URL` | on Vercel | Your public URL, used for Blinks and QR codes |

### Deploy to Vercel

1. Import the repo in Vercel.
2. Add a free **Upstash Redis** database from the Vercel Marketplace (it fills the Redis variables for you; `KV_REST_API_URL`/`KV_REST_API_TOKEN` also work).
3. Add the CoinGecko, RPC and app URL variables, then deploy.

---

## Project structure

```
app/
  page.tsx                  Dashboard (income this month, 6-month chart, invoices)
  invoices/new/page.tsx     Create invoice + share link, QR, Blink
  pay/[id]/page.tsx         Client payment page (wallet or Solana Pay QR)
  receipt/[id]/page.tsx     Payment receipt (print to PDF)
  statement/page.tsx        Income statement (PDF, CSV, shareable proof link)
  api/
    invoices/…              Create, list, read, confirm invoices
    quote/                  Exact-out quote for a chosen token
    tx/                     Build the unsigned payment transaction
    wallet/[address]/tokens Wallet tokens with CoinGecko prices and liquidity
    statement/              Statement JSON / CSV
    rate/                   Live USDC rate in a fiat currency
    actions/pay/[id]/       Solana Action (Blink) + Solana Pay transaction request
  actions.json/             Blink URL mapping
lib/
  coingecko.ts  jupiter.ts  solana.ts  statement.ts  store.ts  fiat.ts
```

## Security notes

- API keys live only in server environment variables. `.env*` files are gitignored; `.env.example` has no real values.
- The server never holds funds or private keys. It only builds unsigned transactions that the payer signs in their own wallet.
- Payments are only marked paid after on-chain verification of the memo and the USDC actually received.

## License

MIT
