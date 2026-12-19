'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Building2, CalendarPlus, FileImage, GalleryHorizontalEnd, Megaphone, MoonStar, PenLine, Search, SquarePen, type LucideIcon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { api } from '@/lib/api';
import { MODULES } from '@/lib/modules';
import { useSession } from '@/lib/session';
import { CompanyMark } from './company-mark';
import { cn } from './ui';

interface Item { id: string; label: string; sub?: string; icon?: LucideIcon; mark?: any; run: () => void; section: string; keys?: string }
interface Hit { kind: 'post' | 'campaign' | 'design' | 'media' | 'knowledge' | 'company'; id: string; workspaceId: string; title: string; sub: string }
const HIT_ICON: Record<Hit['kind'], LucideIcon> = { post: SquarePen, campaign: Megaphone, design: GalleryHorizontalEnd, media: FileImage, knowledge: BookOpen, company: Building2 };

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { orgId, companies, companyId, setCompanyId, can } = useSession();
  const { resolvedTheme, setTheme } = useTheme();
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [at, setAt] = useState(0);

  useEffect(() => {
    if (open && !ref.current?.open) { ref.current?.showModal(); setQ(''); setHits([]); setAt(0); }
    if (!open && ref.current?.open) ref.current.close();
  }, [open]);
  useEffect(() => {
    setAt(0);
    if (!open || q.trim().length < 2 || !orgId) { setHits([]); return; }
    let stale = false;
    const t = setTimeout(() => api<{ results: Hit[] }>(`/orgs/${orgId}/search?q=${encodeURIComponent(q.trim())}`).then((r) => { if (!stale) setHits(r.results); }).catch(() => undefined), 180);
    return () => { stale = true; clearTimeout(t); };
  }, [q, open, orgId]);

  const items = useMemo<Item[]>(() => {
    const go = (href: string, ws?: string) => () => { if (ws) setCompanyId(ws); router.push(href); };
    const open2 = (h: Hit) => ({ post: `/content?post=${h.id}`, campaign: `/content?campaign=${h.id}`, design: `/carousels/${h.id}`, media: `/media?q=${encodeURIComponent(h.title)}`, knowledge: `/companies/${h.workspaceId}?tab=knowledge`, company: `/companies/${h.workspaceId}` })[h.kind];
    const base: Item[] = [
      ...(can('content.write') ? [
        { id: 'a1', section: 'Create', label: 'New campaign with AI', icon: PenLine, run: go('/generate'), keys: 'ai generate post banao' },
        { id: 'a2', section: 'Create', label: 'New post', icon: SquarePen, run: go('/content?new=1'), keys: 'write likho' },
        { id: 'a3', section: 'Create', label: 'New carousel', icon: GalleryHorizontalEnd, run: go('/carousels?new=1'), keys: 'slides' },
      ] : []),
      { id: 'a4', section: 'Create', label: 'Open the calendar', icon: CalendarPlus, run: go('/calendar'), keys: 'schedule plan' },
      { id: 'a5', section: 'Create', label: `Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`, icon: MoonStar, run: () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'), keys: 'theme' },
      ...companies.filter((c) => c.id !== companyId).map((c) => ({ id: `c${c.id}`, section: 'Switch company', label: c.name, mark: c, run: () => setCompanyId(c.id) })),
      ...MODULES.map((m) => ({ id: m.slug, section: 'Go to', label: m.name, sub: m.status === 'pending' ? 'Not built yet' : undefined, icon: m.icon, run: go(m.href) })),
    ];
    const needle = q.trim().toLowerCase();
    const shown = needle ? base.filter((i) => `${i.label} ${i.keys ?? ''} ${i.section}`.toLowerCase().includes(needle)) : base;
    const names = Object.fromEntries(companies.map((c) => [c.id, c.name]));
    return [...hits.map((h) => ({ id: h.kind + h.id, section: 'Results', label: h.title, sub: [names[h.workspaceId], h.sub.replace(/_/g, ' ')].filter(Boolean).join(', '), icon: HIT_ICON[h.kind], run: go(open2(h), h.workspaceId) })), ...shown];
  }, [q, hits, companies, companyId, can, resolvedTheme, setTheme, router, setCompanyId]);

  const pick = (i?: Item) => { if (!i) return; onClose(); i.run(); };
  useEffect(() => { document.getElementById(`cmd-${at}`)?.scrollIntoView({ block: 'nearest' }); }, [at]);

  return (
    <dialog ref={ref} aria-label="Search and commands" onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}
      className="mx-auto mb-auto mt-[12vh] w-[calc(100%-2rem)] max-w-xl rounded-xl bg-white p-0 text-zinc-900 shadow-pop dark:bg-ink-900 dark:text-zinc-100">
      <div className="flex items-center gap-3 border-b border-zinc-200 px-4 dark:border-ink-700">
        <Search className="h-4 w-4 text-zinc-400" />
        <input
          autoFocus role="combobox" aria-expanded aria-controls="cmd-list" aria-activedescendant={`cmd-${at}`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search posts, companies and pages"
          className="h-13 w-full bg-transparent text-[15px] outline-none placeholder:text-zinc-400"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(items.length - 1, a + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(0, a - 1)); }
            if (e.key === 'Enter') { e.preventDefault(); pick(items[at]); }
          }}
        />
      </div>
      <div id="cmd-list" role="listbox" className="scroll-thin max-h-[52vh] overflow-y-auto p-2">
        {items.length === 0 && <p className="px-3 py-8 text-center text-sm text-zinc-500">Nothing found for “{q}”.</p>}
        {items.map((i, n) => (
          <div key={i.id}>
            {i.section !== items[n - 1]?.section && <p className="px-3 pb-1 pt-3 text-xs font-medium text-zinc-500">{i.section}</p>}
            <div id={`cmd-${n}`} role="option" aria-selected={n === at} onMouseMove={() => setAt(n)} onClick={() => pick(i)}
              className={cn('flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm', n === at && 'bg-brand-50 text-brand-800 dark:bg-brand-500/20 dark:text-white')}>
              {i.mark ? <CompanyMark company={i.mark} size="xs" /> : i.icon && <i.icon className="h-4 w-4 shrink-0 text-zinc-400" />}
              <span className="min-w-0 flex-1 truncate">{i.label}</span>
              {i.sub && <span className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">{i.sub}</span>}
            </div>
          </div>
        ))}
      </div>
    </dialog>
  );
}
