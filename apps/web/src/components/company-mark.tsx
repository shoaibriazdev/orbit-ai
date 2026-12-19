'use client';

import { cn } from './ui';

const SIZES = { xs: 'h-5 w-5 rounded text-[9px]', sm: 'h-7 w-7 rounded-md text-[11px]', md: 'h-9 w-9 rounded-lg text-xs', lg: 'h-14 w-14 rounded-xl text-lg' };

/** The company's official icon on white, or its initials when no icon is saved. */
export function CompanyMark({ company, size = 'sm', className }: { company: { name: string; iconUrl?: string | null; primaryColor?: string | null } | null | undefined; size?: keyof typeof SIZES; className?: string }) {
  const base = cn('inline-flex shrink-0 items-center justify-center overflow-hidden font-semibold', SIZES[size], className);
  if (company?.iconUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <span className={cn(base, 'bg-white ring-1 ring-black/10')}><img src={company.iconUrl} alt="" className="h-full w-full object-contain p-[8%]" /></span>;
  }
  return (
    <span aria-hidden className={cn(base, 'text-white')} style={{ background: company?.primaryColor ?? '#36456d' }}>
      {(company?.name ?? '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
    </span>
  );
}

/** Orbit's own mark: a planet with one small moon on its path. */
export function OrbitMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="16" cy="16" r="6.5" fill="#3d66ff" />
      <ellipse cx="16" cy="16" rx="14" ry="6" fill="none" stroke="#9f80ff" strokeWidth="2" transform="rotate(-28 16 16)" strokeDasharray="30 8 40" />
      <circle cx="27.2" cy="8.2" r="2.6" fill="#fff" stroke="#9f80ff" strokeWidth="1.4" />
    </svg>
  );
}
