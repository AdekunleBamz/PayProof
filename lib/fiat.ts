// Fiat currencies supported by CoinGecko's vs_currencies that PayProof offers.
export const CURRENCIES: { code: string; label: string; symbol: string }[] = [
  { code: 'usd', label: 'US Dollar', symbol: '$' },
  { code: 'eur', label: 'Euro', symbol: '€' },
  { code: 'gbp', label: 'British Pound', symbol: '£' },
  { code: 'cad', label: 'Canadian Dollar', symbol: 'CA$' },
  { code: 'aud', label: 'Australian Dollar', symbol: 'A$' },
  { code: 'ngn', label: 'Nigerian Naira', symbol: '₦' },
  { code: 'php', label: 'Philippine Peso', symbol: '₱' },
  { code: 'inr', label: 'Indian Rupee', symbol: '₹' },
  { code: 'brl', label: 'Brazilian Real', symbol: 'R$' },
  { code: 'zar', label: 'South African Rand', symbol: 'R' },
  { code: 'mxn', label: 'Mexican Peso', symbol: 'MX$' },
  { code: 'jpy', label: 'Japanese Yen', symbol: '¥' },
  { code: 'myr', label: 'Malaysian Ringgit', symbol: 'RM' },
];

export function isSupportedCurrency(code: string): boolean {
  return CURRENCIES.some((c) => c.code === (code || '').toLowerCase());
}

export function formatMoney(amount: number, currency: string): string {
  const code = (currency || 'usd').toUpperCase();
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: code === 'JPY' ? 0 : 2,
      maximumFractionDigits: code === 'JPY' ? 0 : 2,
    }).format(amount || 0);
  } catch {
    return `${(amount || 0).toFixed(2)} ${code}`;
  }
}

export function formatToken(amount: number, maxDecimals = 4): string {
  if (amount === null || amount === undefined || isNaN(amount)) return '—';
  const abs = Math.abs(amount);
  const decimals = abs >= 1000 ? 2 : abs >= 1 ? Math.min(4, maxDecimals) : maxDecimals + 2;
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: decimals }).format(amount);
}

export function shortAddress(addr: string, n = 4): string {
  if (!addr) return '';
  return `${addr.slice(0, n)}…${addr.slice(-n)}`;
}
