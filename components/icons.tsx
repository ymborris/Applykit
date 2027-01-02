import type { ReactNode, SVGProps } from 'react';

export type IconName =
  | 'logo'
  | 'cv'
  | 'pdf'
  | 'image'
  | 'passport'
  | 'seller'
  | 'sparkles'
  | 'upload'
  | 'shield'
  | 'credits'
  | 'file'
  | 'word'
  | 'arrow'
  | 'check'
  | 'alert'
  | 'template'
  | 'document'
  | 'zip'
  | 'merge'
  | 'split'
  | 'compress'
  | 'rotate'
  | 'organize'
  | 'watermark'
  | 'pageNumbers'
  | 'redact'
  | 'protect'
  | 'sign'
  | 'ocr'
  | 'text'
  | 'tracker'
  | 'ats'
  | 'background'
  | 'brand'
  | 'billing'
  | 'account'
  | 'dashboard'
  | 'crop'
  | 'menu'
  | 'close'
  | 'back'
  | 'home'
  | 'grid'
  | 'translate';

const paths: Record<IconName, ReactNode> = {
  logo: <><path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></>,
  cv: <><rect x="5" y="3" width="14" height="18" rx="2" /><text x="12" y="14" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="Arial, sans-serif" fontSize="8" fontWeight="700">CV</text><path d="M9 18h6" /></>,
  pdf: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h4" /><text x="12" y="16" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="Arial, sans-serif" fontSize="6" fontWeight="700">PDF</text></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8" cy="9" r="1.5" /><path d="m4 17 5-5 4 4 3-3 5 5" /></>,
  passport: <><rect x="5" y="3" width="14" height="18" rx="2" /><circle cx="12" cy="10" r="3" /><path d="M8 17h8M9 20h6" /></>,
  seller: <><path d="M4 9h16l-1 11H5z" /><path d="M8 9V6a4 4 0 0 1 8 0v3M9 13h6" /></>,
  sparkles: <><path d="m12 3 1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z" /><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8zM5 3l.7 2.3L8 6l-2.3.7L5 9l-.7-2.3L2 6l2.3-.7z" /></>,
  upload: <><path d="M12 16V4m-4 4 4-4 4 4" /><path d="M4 15v5h16v-5" /></>,
  shield: <><path d="M12 3 20 6v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z" /><path d="m8 12 2.5 2.5L16 9" /></>,
  credits: <><circle cx="12" cy="12" r="9" /><path d="M15 8.5c-.7-.7-1.7-1-3-1-1.7 0-3 .8-3 2s1.1 1.8 3 2.2 3 1 3 2.3-1.3 2-3 2c-1.3 0-2.4-.4-3.2-1.2M12 5v14" /></>,
  file: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h4M9 13h6M9 17h4" /></>,
  word: <><path d="M5 4h14v16H5z" /><text x="12" y="16" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="Arial, sans-serif" fontSize="12" fontWeight="700">W</text></>,
  arrow: <><path d="M4 12h15m-5-5 5 5-5 5" /></>,
  check: <><path d="m5 12 4 4L19 6" /></>,
  alert: <><path d="M12 3 22 20H2z" /><path d="M12 9v5M12 17h.01" /></>,
  template: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M9 9v11" /></>,
  document: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v5h4" /><text x="12" y="16" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="Arial, sans-serif" fontSize="5.5" fontWeight="700">DOC</text></>,
  zip: <><path d="M7 3h10v18H7z" /><path d="M10 3v3h4V3M10 9h4M10 14h4" /><path d="m10 18 2 2 2-2" /></>,
  merge: <><path d="M4 5h6v14H4zM14 5h6v14h-6z" /><path d="M10 12h4m-2-2 2 2-2 2" /></>,
  split: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h4M9 12l6 6m0-6-6 6" /></>,
  compress: <><path d="M8 3h8v18H8z" /><path d="m4 8 4 4-4 4m16-8-4 4 4 4M12 7v10m-3-3 3 3 3-3" /></>,
  rotate: <><path d="M20 11a8 8 0 1 0-2 6" /><path d="M20 4v7h-7" /></>,
  organize: <><rect x="4" y="4" width="12" height="16" rx="1" /><rect x="8" y="8" width="12" height="16" rx="1" /><path d="M12 16h8m-3-3 3 3-3 3" /></>,
  watermark: <><path d="M12 3s6 6 6 11a6 6 0 0 1-12 0c0-5 6-11 6-11z" /><path d="M9 14h6M9 17h4" /></>,
  pageNumbers: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h4M9 13h6M9 17h6" /><text x="12" y="11" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="Arial, sans-serif" fontSize="7" fontWeight="700">#</text></>,
  redact: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h4" /><rect x="9" y="12" width="7" height="4" fill="currentColor" stroke="none" /></>,
  protect: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></>,
  sign: <><path d="M5 3h9l4 4v14H5z" /><path d="M14 3v5h4M8 16c2-4 4 2 6-2s3 1 4-1" /></>,
  ocr: <><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" /><path d="M8 9h8M8 13h8M8 17h5" /></>,
  text: <><path d="M5 3h14v18H5z" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
  tracker: <><rect x="4" y="5" width="16" height="16" rx="2" /><path d="M8 3v4M16 3v4M4 10h16M8 14l2 2 4-4M8 18h8" /></>,
  ats: <><rect x="4" y="3" width="12" height="18" rx="2" /><path d="M8 8h4M8 12h4M8 16h3" /><circle cx="17" cy="16" r="4" /><path d="m20 19 3 3" /></>,
  background: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8" cy="9" r="1.5" /><path d="m4 18 5-5 4 4 3-3 4 4M15 3l6 6" /></>,
  brand: <><path d="M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h4a4 4 0 0 0 4-4c0-3-4-6-9-6z" /><circle cx="7.5" cy="10" r="1" /><circle cx="10" cy="6.5" r="1" /><circle cx="15" cy="7" r="1" /></>,
  billing: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M7 15h4" /></>,
  account: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  dashboard: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  crop: <><path d="M6 3v15h15M3 6h15v15" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
  back: <><path d="M20 12H5m5-5-5 5 5 5" /></>,
  home: <><path d="m3 11 9-8 9 8" /><path d="M5 10v10h14V10M9 20v-6h6v6" /></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  translate: <><path d="M4 5h10M9 3v2M11 5c-1 5-4 8-7 9M6 9c2 3 5 5 8 5" /><path d="m13 21 4-10 4 10M14.5 17h5" /></>,
};

export function Icon({ name, ...props }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" data-icon={name} {...props}>
      {paths[name]}
    </svg>
  );
}
