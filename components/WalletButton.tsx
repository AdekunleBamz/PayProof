'use client';

import dynamic from 'next/dynamic';

// Rendered on the client only, so the button never mismatches the server HTML.
const WalletMultiButton = dynamic(
  async () => (await import('@solana/wallet-adapter-react-ui')).WalletMultiButton,
  { ssr: false, loading: () => <div className="skeleton" style={{ width: 150, height: 44, borderRadius: 22 }} /> },
);

export default function WalletButton({ cta = false }: { cta?: boolean }) {
  return (
    <div className={cta ? 'wallet-cta' : ''}>
      <WalletMultiButton />
    </div>
  );
}
