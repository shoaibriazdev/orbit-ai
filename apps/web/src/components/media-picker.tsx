'use client';

import { useRef, useState } from 'react';
import { ImageIcon, Upload } from 'lucide-react';
import { api, upload } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { Button, Empty, Input, Modal, Skeleton, Tabs, toastError } from './ui';

export interface Asset {
  id: string; filename: string; mime: string; kind: 'video' | 'image' | 'audio' | 'font' | 'document'; sizeBytes: number; license: string | null; sourceUrl: string | null; tags?: string[]; origin: string; width: number | null; height: number | null; url: string; thumbUrl: string | null;
  metadata: Record<string, any>; probeStatus: 'pending' | 'done' | 'failed'; probeError: string | null; createdAt: string; status?: string;
}
export interface StockPhoto { id: string; title: string; creator: string | null; license: string; thumb: string; width: number; height: number; page: string }

/** Openly licensed pictures. Importing one saves its author and licence with the file. */
export function StockSearch({ workspaceId, onImported }: { workspaceId: string; onImported: (a: Asset) => void }) {
  const { orgId } = useSession();
  const [q, setQ] = useState('');
  const [res, setRes] = useState<StockPhoto[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const search = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy('search');
    try { setRes((await api<{ results: StockPhoto[] }>(`/orgs/${orgId}/workspaces/${workspaceId}/stock?q=${encodeURIComponent(q)}`)).results); } catch (err) { toastError(err); } finally { setBusy(null); }
  };
  const add = async (p: StockPhoto) => {
    setBusy(p.id);
    try { onImported((await api<{ asset: Asset }>(`/orgs/${orgId}/workspaces/${workspaceId}/stock/import`, { body: { id: p.id } })).asset); } catch (err) { toastError(err); } finally { setBusy(null); }
  };
  return (
    <div>
      <form onSubmit={search} className="flex gap-2"><Input aria-label="Search free pictures" required minLength={2} placeholder="Search in English, for example: clinic desk" value={q} onChange={(e) => setQ(e.target.value)} /><Button type="submit" loading={busy === 'search'}>Search</Button></form>
      <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Pictures from Openverse that allow commercial use and changes. Most need credit to the author, which is saved with the file.</p>
      {res?.length === 0 && <p className="py-8 text-center text-sm text-zinc-500">No pictures found. Try a simpler word.</p>}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {res?.map((p) => (
          <button key={p.id} type="button" disabled={!!busy} onClick={() => add(p)} className="group relative overflow-hidden rounded-lg bg-zinc-100 text-left disabled:opacity-60 dark:bg-ink-800">
            <img src={p.thumb} alt={p.title ?? ''} loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full object-cover" />{/* eslint-disable-line @next/next/no-img-element */}
            <span className="block truncate px-2 py-1.5 text-xs">{busy === p.id ? 'Adding…' : `${p.license}${p.creator ? `, ${p.creator}` : ''}`}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Choose a picture of this company: library, upload or free stock. */
export function MediaPicker({ open, onClose, workspaceId, onPick, kind = 'image', title = 'Choose a picture' }: { open: boolean; onClose: () => void; workspaceId: string; onPick: (a: Asset) => void; kind?: 'image' | 'font' | 'video' | 'audio'; title?: string }) {
  const { orgId, can } = useSession();
  const [tab, setTab] = useState<'library' | 'stock'>('library');
  const [q, setQ] = useState('');
  const list = useApi<{ assets: Asset[] }>(open && orgId ? `/orgs/${orgId}/workspaces/${workspaceId}/media?kind=${kind}${q.length > 1 ? `&q=${encodeURIComponent(q)}` : ''}` : null);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const send = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    const fd = new FormData(); fd.append('license', 'Own content'); fd.append('file', f);
    try { onPick((await upload<{ asset: Asset }>(`/orgs/${orgId}/workspaces/${workspaceId}/media`, fd)).asset); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={title} size="lg">
      {kind === 'image' && can('media.upload') && <Tabs value={tab} onChange={setTab} tabs={[{ id: 'library', label: 'Library' }, { id: 'stock', label: 'Free pictures' }]} />}
      {tab === 'stock' ? <StockSearch workspaceId={workspaceId} onImported={onPick} /> : (
        <>
          <div className="mb-4 flex gap-2">
            <Input aria-label="Search" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} />
            {can('media.upload') && <Button variant="secondary" loading={busy} onClick={() => file.current?.click()}><Upload className="h-4 w-4" /> Upload</Button>}
            <input ref={file} type="file" hidden accept={{ font: '.woff2,.ttf,.otf', image: '.jpg,.jpeg,.png,.webp', video: '.mp4,.m4v,.mov,.webm,.mkv', audio: '.mp3,.wav,.m4a' }[kind]} onChange={(e) => { void send(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          {!list.data && <Skeleton className="h-48" />}
          {list.data?.assets.length === 0 && <Empty icon={<ImageIcon />} title={q ? 'Nothing matches' : 'Nothing here yet'}>Upload a file{kind === 'image' ? ' or look in Free pictures' : ''}.</Empty>}
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
            {list.data?.assets.map((a) => (
              <button key={a.id} type="button" title={a.filename} onClick={() => onPick(a)} className="overflow-hidden rounded-lg border border-zinc-200 text-left transition hover:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-ink-700">
                {a.thumbUrl ? <img src={a.thumbUrl} alt="" loading="lazy" className="checker aspect-square w-full object-contain" /> : <span className="flex aspect-square items-center justify-center text-2xl font-semibold">{kind === 'font' ? 'Aa' : kind === 'video' ? '▶' : '♪'}</span>}{/* eslint-disable-line @next/next/no-img-element */}
                <span className="block truncate px-2 py-1 text-xs">{a.filename}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
