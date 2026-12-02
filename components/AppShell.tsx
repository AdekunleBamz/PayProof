'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Brand } from './Brand';
import { IconChart, IconHome, IconInvoice } from './Icons';
import WalletButton from './WalletButton';

const NAV = [
  { href: '/', label: 'Home', Icon: IconHome },
  { href: '/invoices/new', label: 'New invoice', Icon: IconInvoice },
  { href: '/statement', label: 'Statement', Icon: IconChart },
];

export default function AppShell({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  const path = usePathname();
  const isActive = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));
  return (
    <div className="glow-bg">
      <div className="shell">
        <aside className="sidebar">
          <div style={{ marginBottom: 22 }}><Brand /></div>
          {NAV.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className={`nav-link ${isActive(href) ? 'active' : ''}`}>
              <Icon size={19} /> {label}
            </Link>
          ))}
          <div style={{ marginTop: 'auto' }} className="card small muted">
            Clients pay with any Solana token. You always receive USDC, valued in your currency at the exact payment time.
          </div>
        </aside>
        <main className="main">
          <div className="topbar">
            <div className="mobile-brand"><Brand /></div>
            <div className="row wrap" style={{ marginLeft: 'auto' }}>
              {actions}
              <WalletButton />
            </div>
          </div>
          {children}
        </main>
      </div>
      <nav className="bottom-nav" aria-label="Main">
        {NAV.map(({ href, label, Icon }) => (
          <Link key={href} href={href} className={isActive(href) ? 'active' : ''}>
            <Icon size={21} />
            {label === 'New invoice' ? 'Invoice' : label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
