'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useTheme } from 'next-themes';
import { LogOut, Menu, Moon, OctagonAlert, Sparkles, Sun, X } from 'lucide-react';
import { api } from '@/lib/api';
import { GROUPS, MODULES } from '@/lib/modules';
import { useSession } from '@/lib/session';
import { Alert, Select, cn } from './ui';

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <div className="h-9 w-9" />;
  const dark = resolvedTheme === 'dark';
  return (
    <button
      aria-label="Toggle theme"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-ink-800 dark:hover:text-zinc-100"
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-700 shadow-md shadow-brand-600/30">
          <Sparkles className="h-4 w-4 text-white" />
        </div>
        <div className="leading-tight">
          <p className="text-sm font-semibold">AI Social OS</p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Marketing operating system</p>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-3 pb-6">
        {GROUPS.map((g) => (
          <div key={g} className="mt-4">
            <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">{g}</p>
            {MODULES.filter((m) => m.group === g).map((m) => {
              const active = pathname === m.href || pathname.startsWith(`${m.href}/`);
              const Icon = m.icon;
              return (
                <Link
                  key={m.slug}
                  href={m.href}
                  onClick={onNavigate}
                  className={cn(
                    'group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition',
                    active
                      ? 'bg-brand-50 font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-200'
                      : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-ink-800 dark:hover:text-zinc-100',
                  )}
                >
                  <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-brand-600 dark:text-brand-300' : 'text-zinc-400 group-hover:text-zinc-600 dark:group-hover:text-zinc-300')} />
                  <span className="truncate">{m.name}</span>
                  {m.status === 'pending' && <span className="ml-auto text-[10px] text-zinc-400 dark:text-zinc-500">{m.milestone}</span>}
                  {m.status === 'partial' && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-amber-400" title="Partly live" />}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { me, org, orgId, setOrgId, companies, companyId, setCompanyId, mfaRequired } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const logout = async () => {
    await api('/auth/logout', { method: 'POST', body: {} }).catch(() => undefined);
    router.replace('/login');
  };

  return (
    <div className="app-grid-bg flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-zinc-200/80 bg-white/70 backdrop-blur lg:block dark:border-ink-800 dark:bg-ink-900/60">
        <Sidebar />
      </aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-white shadow-xl dark:bg-ink-900">
            <button className="absolute right-3 top-4 p-2" aria-label="Close menu" onClick={() => setOpen(false)}>
              <X className="h-4 w-4" />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-zinc-200/80 bg-white/70 px-4 backdrop-blur lg:px-8 dark:border-ink-800 dark:bg-ink-950/60">
          <button className="rounded-lg p-2 lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}>
            <Menu className="h-5 w-5" />
          </button>
          {me && me.orgs.length > 1 && (
            <Select aria-label="Organization" className="h-9 w-44" value={orgId ?? ''} onChange={(e) => setOrgId(e.target.value)}>
              {me.orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          )}
          {me && me.orgs.length === 1 && <span className="hidden text-sm font-medium sm:inline">{org?.name}</span>}
          <span className="text-zinc-300 dark:text-ink-700">/</span>
          <Select aria-label="Company" className="h-9 w-52" value={companyId ?? ''} onChange={(e) => setCompanyId(e.target.value)} disabled={companies.length === 0}>
            {companies.length === 0 && <option value="">No companies yet</option>}
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <div className="ml-auto flex items-center gap-2">
            {org?.autopilotStopped && (
              <span className="hidden items-center gap-1 rounded-full bg-red-600 px-2.5 py-1 text-xs font-medium text-white sm:flex">
                <OctagonAlert className="h-3.5 w-3.5" /> Emergency stop active
              </span>
            )}
            <ThemeToggle />
            <div className="hidden text-right text-xs sm:block">
              <p className="font-medium">{me?.user.name}</p>
              <p className="text-zinc-500 dark:text-zinc-400">{org?.role}</p>
            </div>
            <button onClick={logout} aria-label="Sign out" className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-ink-800">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 lg:px-8">
          {mfaRequired && (
            <div className="mb-6">
              <Alert tone="amber" title="Two-factor authentication required">
                Owners and admins must turn on 2FA before managing this organization.{' '}
                <Link className="font-medium underline" href="/settings?tab=security">
                  Set it up in Settings → Security
                </Link>
                .
              </Alert>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
