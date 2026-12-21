'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTheme } from 'next-themes';
import { Bell, Check, Sparkles, ChevronsUpDown, LogOut, Menu, Moon, OctagonAlert, PanelLeftClose, PanelLeftOpen, Plus, Search, Sun, X } from 'lucide-react';
import { api, timeAgo } from '@/lib/api';
import { GROUPS, MODULES } from '@/lib/modules';
import { stored, store, useSession } from '@/lib/session';
import { CommandPalette } from './command-palette';
import { CompanyMark, OrbitMark } from './company-mark';
import { ClaudePanel } from './claude-panel';
import { Alert, Button, FeedbackHost, IconButton, cn } from './ui';

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === 'dark';
  return <IconButton label={dark ? 'Use light mode' : 'Use dark mode'} onClick={() => setTheme(dark ? 'light' : 'dark')}>{dark ? <Sun /> : <Moon />}</IconButton>;
}

/** Closes when the person clicks elsewhere or presses Escape. */
function Popover({ trigger, children, align = 'left', width = 'w-72' }: { trigger: (p: { open: boolean; toggle: () => void }) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; width?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={ref} className="relative min-w-0">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && <div className={cn('absolute top-full z-50 mt-2 max-w-[calc(100vw-2rem)] animate-rise overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-pop dark:border-ink-700 dark:bg-ink-900', width, align === 'right' ? 'right-0' : 'left-0')}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

function CompanySwitcher() {
  const { companies, companyId, company, setCompanyId, me, orgId, org, setOrgId, can } = useSession();
  return (
    <Popover
      trigger={({ open, toggle }) => (
        <button type="button" aria-expanded={open} aria-label="Switch company" onClick={toggle} className="flex h-10 min-w-0 max-w-[min(16rem,100%)] items-center gap-2.5 rounded-lg border border-zinc-200 bg-white pl-1.5 pr-2 text-left transition hover:border-zinc-300 focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-ink-700 dark:bg-ink-900 dark:hover:border-ink-600">
          <CompanyMark company={company} />
          <span className="min-w-0 truncate text-sm font-medium">{company?.name ?? 'No company yet'}</span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
        </button>
      )}
    >
      {(close) => (
        <div className="p-1.5">
          {companies.map((c) => (
            <button key={c.id} type="button" onClick={() => { setCompanyId(c.id); close(); }} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-zinc-100 dark:hover:bg-ink-800">
              <CompanyMark company={c} size="md" />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.name}</span><span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{c.industry ?? 'No industry set'}</span></span>
              {c.id === companyId && <Check className="h-4 w-4 text-brand-600 dark:text-brand-300" />}
            </button>
          ))}
          {companies.length === 0 && <p className="px-2 py-3 text-sm text-zinc-500">No companies yet.</p>}
          {can('workspace.create') && <Link href="/companies" onClick={close} className="mt-1 flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-ink-800"><Plus className="h-4 w-4" /> Add a company</Link>}
          {me && me.orgs.length > 1 && (
            <div className="mt-1 border-t border-zinc-200 pt-1 dark:border-ink-700">
              <p className="px-2 py-1 text-xs text-zinc-500">Organization</p>
              {me.orgs.map((o) => <button key={o.id} type="button" onClick={() => { setOrgId(o.id); close(); }} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-zinc-100 dark:hover:bg-ink-800">{o.name}{o.id === orgId && <Check className="h-4 w-4 text-brand-600" />}</button>)}
            </div>
          )}
          {me && me.orgs.length === 1 && <p className="border-t border-zinc-200 px-2 pb-1 pt-2 text-xs text-zinc-500 dark:border-ink-700">{org?.name} organization</p>}
        </div>
      )}
    </Popover>
  );
}

interface Note { id: number; title: string; body: string | null; link: string | null; createdAt: string; read: boolean; workspaceId: string }
function Notifications() {
  const { orgId, companies, mfaRequired } = useSession();
  const router = useRouter();
  const [data, setData] = useState<{ unread: number; notifications: Note[] }>({ unread: 0, notifications: [] });
  const load = useCallback(() => {
    if (orgId && !mfaRequired) api<typeof data>(`/orgs/${orgId}/notifications`).then(setData).catch(() => undefined);
  }, [orgId, mfaRequired]);
  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 30_000);
    return () => clearInterval(t);
  }, [load]);
  const read = async (ids?: number[]) => { await api(`/orgs/${orgId}/notifications/read`, { body: ids ? { ids } : {} }).catch(() => undefined); load(); };
  return (
    <Popover align="right" width="w-96"
      trigger={({ open, toggle }) => (
        <span className="relative inline-flex">
          <IconButton label={data.unread ? `${data.unread} unread notifications` : 'Notifications'} aria-expanded={open} onClick={toggle}><Bell /></IconButton>
          {data.unread > 0 && <span className="pointer-events-none absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-brand-600 px-1 text-center text-[10px] font-semibold leading-4 text-white">{data.unread > 99 ? '99+' : data.unread}</span>}
        </span>
      )}
    >
      {(close) => (
        <>
          <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-ink-700">
            <p className="text-sm font-semibold">Notifications</p>
            {data.unread > 0 && <button type="button" className="text-xs font-medium text-brand-700 hover:underline dark:text-brand-300" onClick={() => read()}>Mark all read</button>}
          </div>
          <div className="scroll-thin max-h-96 overflow-y-auto">
            {data.notifications.length === 0 && <p className="px-4 py-8 text-center text-sm text-zinc-500">Nothing yet. Approvals and publishing reminders appear here.</p>}
            {data.notifications.map((n) => (
              <button key={n.id} type="button" onClick={() => { void read([n.id]); close(); if (n.link) router.push(n.link); }} className="flex w-full gap-3 px-4 py-3 text-left hover:bg-zinc-50 dark:hover:bg-ink-850">
                <CompanyMark company={companies.find((c) => c.id === n.workspaceId)} />
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-sm', !n.read && 'font-semibold')}>{n.title}</span>
                  {n.body && <span className="mt-0.5 block text-xs text-zinc-500 dark:text-zinc-400">{n.body}</span>}
                  <span className="mt-0.5 block text-xs text-zinc-400">{timeAgo(n.createdAt)}</span>
                </span>
                {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500"><span className="sr-only">Unread</span></span>}
              </button>
            ))}
          </div>
        </>
      )}
    </Popover>
  );
}

function Sidebar({ collapsed, onNavigate, onToggle }: { collapsed?: boolean; onNavigate?: () => void; onToggle?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex h-full flex-col text-zinc-300">
      <div className={cn('flex h-16 shrink-0 items-center gap-2.5', collapsed ? 'justify-center' : 'px-5')}>
        <OrbitMark className="h-8 w-8 shrink-0" />
        {!collapsed && <p className="text-[17px] font-semibold tracking-tight text-white">Orbit <span className="text-ai-300">AI</span></p>}
      </div>
      <div className="scroll-thin flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4">
        {GROUPS.map((g, gi) => (
          <div key={g} className={cn(gi > 0 && 'mt-4')}>
            {collapsed ? gi > 0 && <div className="mx-2 mb-3 border-t border-white/10" /> : <p className="px-2.5 pb-1 text-xs text-zinc-400">{g}</p>}
            {MODULES.filter((m) => m.group === g).map((m) => {
              const active = pathname === m.href || pathname.startsWith(`${m.href}/`);
              const Icon = m.icon;
              return (
                <Link key={m.slug} href={m.href} onClick={onNavigate} aria-current={active ? 'page' : undefined} title={collapsed ? `${m.name}${m.status === 'pending' ? ' (not built yet)' : ''}` : undefined}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg text-sm transition focus-visible:outline-2 focus-visible:outline-brand-400',
                    collapsed ? 'h-9 justify-center' : 'px-2.5 py-[7px]',
                    active ? 'bg-white/10 font-medium text-white' : 'hover:bg-white/5 hover:text-white',
                    !active && m.status === 'pending' && 'text-zinc-400',
                  )}
                >
                  <Icon className={cn('h-[17px] w-[17px] shrink-0', active ? 'text-brand-300' : 'text-zinc-400')} />
                  {collapsed ? <span className="sr-only">{m.name}</span> : <span className="truncate">{m.name}</span>}
                  {!collapsed && m.status === 'pending' && <span className="ml-auto shrink-0 text-[11px] text-zinc-400">Later</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
      {onToggle && (
        <button type="button" onClick={onToggle} aria-label={collapsed ? 'Open sidebar' : 'Collapse sidebar'} className={cn('flex h-11 shrink-0 items-center gap-2.5 border-t border-white/10 text-sm text-zinc-400 hover:text-white', collapsed ? 'justify-center' : 'px-5')}>
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" /> Collapse</>}
        </button>
      )}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { me, org, roleLabel, mfaRequired } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [palette, setPalette] = useState(false);
  const [claude, setClaude] = useState(false); // the Claude panel, for the owner on this PC
  const full = /^\/carousels\/[^/]+/.test(pathname); // the editor uses the whole window

  useEffect(() => setCollapsed(stored('orbit.sidebar') === 'small'), []);
  useEffect(() => { // other pages can open the assistant with a message ready to send
    const show = () => setClaude(true);
    window.addEventListener('orbit-assistant', show);
    return () => window.removeEventListener('orbit-assistant', show);
  }, []);
  const toggle = useCallback(() => setCollapsed((c) => { store('orbit.sidebar', c ? 'wide' : 'small'); return !c; }), []);
  useEffect(() => {
    let g = 0;
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      if (e.key === '/') { e.preventDefault(); setPalette(true); }
      if (full) return; // the editor has its own single-key shortcuts
      if (e.key === '[') toggle();
      const to = ({ o: '/overview', c: '/calendar', n: '/generate', a: '/approvals', m: '/media', q: '/queue' } as Record<string, string>)[e.key];
      if (Date.now() - g < 900 && to) router.push(to);
      g = e.key === 'g' ? Date.now() : 0;
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [router, toggle, full]);

  const logout = async () => {
    await api('/auth/logout', { method: 'POST', body: {} }).catch(() => undefined);
    router.replace('/login');
  };

  if (full) return <>{children}<FeedbackHost /><CommandPalette open={palette} onClose={() => setPalette(false)} /></>;
  return (
    <div className="flex min-h-screen">
      <aside className={cn('sticky top-0 hidden h-screen shrink-0 bg-ink-950 transition-[width] duration-200 lg:block dark:border-r dark:border-ink-800', collapsed ? 'w-[68px]' : 'w-60')}>
        <Sidebar collapsed={collapsed} onToggle={toggle} />
      </aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-ink-950 shadow-pop">
            <button type="button" className="absolute right-2 top-3 p-2.5 text-zinc-300" aria-label="Close menu" onClick={() => setOpen(false)}><X className="h-5 w-5" /></button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-zinc-200 bg-zinc-50/90 px-4 backdrop-blur lg:px-8 dark:border-ink-800 dark:bg-ink-950/85">
          <button type="button" className="-ml-2 rounded-lg p-2 lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></button>
          <CompanySwitcher />
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {org?.autopilotStopped && <Link href="/settings?tab=system" className="hidden items-center gap-1.5 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white sm:flex"><OctagonAlert className="h-3.5 w-3.5" /> Emergency stop is on</Link>}
            <button type="button" onClick={() => setPalette(true)} aria-label="Search" className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm text-zinc-500 hover:bg-zinc-100 md:border md:border-zinc-200 md:bg-white md:pr-1.5 dark:text-zinc-400 dark:hover:bg-ink-800 md:dark:border-ink-700 md:dark:bg-ink-900">
              <Search className="h-4 w-4" /><span className="hidden w-28 text-left md:inline">Search</span><kbd className="hidden rounded bg-zinc-100 px-1.5 py-0.5 font-sans text-[11px] md:inline dark:bg-ink-800">Ctrl K</kbd>
            </button>
            {org?.role === 'owner' && <Button size="sm" variant="ai" aria-label="Orbit AI Assistant" aria-expanded={claude} onClick={() => setClaude(!claude)}><Sparkles className="h-3.5 w-3.5" /><span className="hidden sm:inline">AI Assistant</span></Button>}
            <Notifications />
            <ThemeToggle />
            <Popover align="right" width="w-56"
              trigger={({ open: o, toggle: t }) => <button type="button" aria-label="Your account" aria-expanded={o} onClick={t} className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-ink-800 text-xs font-semibold text-white dark:bg-brand-700">{(me?.user.name ?? '?').slice(0, 1).toUpperCase()}</button>}
            >
              {(close) => (
                <div className="p-1.5 text-sm">
                  <div className="px-2 py-2"><p className="truncate font-medium">{me?.user.name}</p><p className="text-xs text-zinc-500 dark:text-zinc-400">{roleLabel}</p></div>
                  <Link href="/settings" onClick={close} className="block rounded-lg px-2 py-2 hover:bg-zinc-100 dark:hover:bg-ink-800">Settings and security</Link>
                  <button type="button" onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-zinc-100 dark:hover:bg-ink-800"><LogOut className="h-4 w-4" /> Sign out</button>
                </div>
              )}
            </Popover>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-7 lg:px-8">
          {mfaRequired && <div className="mb-6"><Alert tone="amber" title="Turn on two-factor authentication">Owners and admins need it before they can manage this organization. <Link className="font-medium underline" href="/settings?tab=security">Set it up</Link></Alert></div>}
          {children}
        </main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <ClaudePanel open={claude} onClose={() => setClaude(false)} />
      <FeedbackHost />
    </div>
  );
}
