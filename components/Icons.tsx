type P = { size?: number };
const base = (size = 20) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
});

export const IconCheck = ({ size }: P) => (<svg {...base(size)} strokeWidth={2.6}><path d="M5 12l4 4 10-10" /></svg>);
export const IconHome = ({ size }: P) => (<svg {...base(size)}><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>);
export const IconInvoice = ({ size }: P) => (<svg {...base(size)}><path d="M6 3h9l4 4v14H6z" /><path d="M9 12h7M9 16h5" /></svg>);
export const IconChart = ({ size }: P) => (<svg {...base(size)}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>);
export const IconPlus = ({ size }: P) => (<svg {...base(size)} strokeWidth={2.4}><path d="M12 5v14M5 12h14" /></svg>);
export const IconBack = ({ size }: P) => (<svg {...base(size)} strokeWidth={2.2}><path d="M15 18l-6-6 6-6" /></svg>);
export const IconArrow = ({ size }: P) => (<svg {...base(size)} strokeWidth={2.4}><path d="M5 12h14M13 6l6 6-6 6" /></svg>);
export const IconExternal = ({ size = 14 }: P) => (<svg {...base(size)}><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" /></svg>);
export const IconCopy = ({ size = 16 }: P) => (<svg {...base(size)}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h8" /></svg>);
export const IconQr = ({ size = 16 }: P) => (<svg {...base(size)}><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><path d="M14 14h3v3h-3zM20 14v7h-6" /></svg>);
export const IconLock = ({ size = 18 }: P) => (<svg {...base(size)}><rect x="3" y="11" width="18" height="10" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>);
export const IconShield = ({ size = 20 }: P) => (<svg {...base(size)}><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M9 12l2 2 4-4" /></svg>);
export const IconDownload = ({ size = 16 }: P) => (<svg {...base(size)}><path d="M12 4v12M6 10l6 6 6-6M4 20h16" /></svg>);
export const IconShare = ({ size = 16 }: P) => (<svg {...base(size)}><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>);
