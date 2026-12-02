import Link from 'next/link';
import { IconCheck } from './Icons';

export function Brand({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="brand" aria-label="PayProof home">
      <span className="brand-mark"><IconCheck size={18} /></span>
      PayProof
    </Link>
  );
}

export function Attribution({ className = '' }: { className?: string }) {
  return (
    <p className={`tiny faint ${className}`}>
      Price data by{' '}
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
        CoinGecko
      </a>
    </p>
  );
}
