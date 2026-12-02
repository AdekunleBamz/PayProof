export type AcceptOption = 'any' | 'usdc' | 'sol';

export interface PaymentRecord {
  signature: string;
  paidAt: string; // ISO time of the block
  payer: string;
  inputMint: string;
  inputSymbol: string;
  inputAmount: number; // in token units (UI amount)
  usdcReceived: number; // UI amount of USDC that reached the payee
  rate: number; // price of 1 USDC in the invoice currency at block time (CoinGecko)
  rateSource: 'historical' | 'current';
  bookedAmount: number; // usdcReceived * rate, in the invoice currency
}

export interface Invoice {
  id: string;
  number: string; // e.g. INV-0007
  payee: string; // freelancer's Solana wallet
  payeeName: string;
  clientName: string;
  description: string;
  amount: number; // in `currency`
  currency: string; // lower-case CoinGecko vs_currency, e.g. "eur"
  dueDate: string; // YYYY-MM-DD
  accept: AcceptOption;
  createdAt: string;
  status: 'pending' | 'paid';
  payment?: PaymentRecord;
}

export interface WalletToken {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  decimals: number;
  balance: number; // UI amount
  priceUsd: number | null;
  valueUsd: number | null;
  liquidityUsd: number | null;
  liquidity: 'deep' | 'thin' | 'unknown';
}

export interface StatementRow {
  id: string;
  number: string;
  clientName: string;
  description: string;
  paidAt: string;
  inputSymbol: string;
  inputAmount: number;
  usdcReceived: number;
  rate: number;
  value: number; // in statement currency
  signature: string;
}

export interface Statement {
  wallet: string;
  currency: string;
  from: string;
  to: string;
  total: number;
  totalUsdc: number;
  count: number;
  clients: number;
  rows: StatementRow[];
}
