'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, FileAudio, FolderOpen, Search, Upload } from 'lucide-react';
import { StockSearch, type Asset } from '@/components/media-picker';
import { Alert, Badge, Button, cn, Empty, Field, Input, Modal, PageHeader, Select, Skeleton, toast, toastError } from '@/components/ui';
import { api, formatBytes, timeAgo, upload } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

const ACCEPT = '.mp4,.m4v,.mov,.webm,.mkv,.jpg,.jpeg,.png,.webp,.mp3,.wav,.m4a,.woff2,.ttf,.otf';
const ORIGIN: Record<string, string> = { upload: 'Uploaded', ai: 'Made with AI', stock: 'Free stock', export: 'Export', edit: 'Edited', site: 'From the website' };

export default function MediaPage() {
  const { orgId, companyId, company, can } = useSession();
  const base = orgId && companyId ? `/orgs/${orgId}/workspaces/${companyId}/media` : null;
  const [kind, setKind] = useState('');
  const [origin, setOrigin] = useState('');
  const [q, setQ] = useState('');
  const [old, setOld] = useState(false);
  const list = useApi<{ assets: Asset[] }>(base && `${base}?includeArchived=${old}${kind && `&kind=${kind}`}${origin && `&origin=${origin}`}${q.length > 1 ? `&q=${encodeURIComponent(q)}` : ''}`);
  const [sending, setSending] = useState<{ name: string; pct: number } | null>(null);
  const [pending, setPending] = useState<File[]>([]);
  const [license, setLicense] = useState('Own content');
  const [drag, setDrag] = useState(false);
  const [stock, setStock] = useState(false);
  const [open, setOpen] = useState<Asset | null>(null);
  const [edit, setEdit] = useState({ filename: '', license: '', tags: '' });
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { setQ(new URLSearchParams(location.search).get('q') ?? ''); }, []);
  const waiting = list.data?.assets.some((a) => a.probeStatus === 'pending');
  useEffect(() => { if (!waiting) return; const t = setInterval(() => void list.reload(), 5000); return () => clearInterval(t); }, [waiting, list.reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = useCallback(async () => {
    const files = pending; setPending([]);
    let ok = 0;
    for (const file of files) {
      setSending({ name: file.name, pct: 0 });
      const fd = new FormData(); fd.append('license', license); fd.append('file', file);
      try { await upload(base!, fd, (pct) => setSending({ name: file.name, pct })); ok++; } catch (e) { toast(`${file.name}: ${(e as Error).message}`, 'error'); }
    }
    setSending(null);
    if (ok) toast(`${ok} ${ok === 1 ? 'file' : 'files'} uploaded`);
    await list.reload();
  }, [pending, license, base, list.reload]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!base || !company) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;
  const show = (a: Asset) => { setOpen(a); setEdit({ filename: a.filename, license: a.license ?? '', tags: (a.tags ?? []).join(', ') }); };
  const save = async () => { try { await api(`${base}/${open!.id}`, { method: 'PATCH', body: { filename: edit.filename, license: edit.license || null, tags: edit.tags.split(',').map((t) => t.trim()).filter(Boolean) } }); setOpen(null); await list.reload(); toast('Saved'); } catch (e) { toastError(e); } };
  const archive = async (a: Asset, archived: boolean) => { try { await api(`${base}/${a.id}/archive`, { body: { archived } }); setOpen(null); await list.reload(); toast(archived ? 'Archived' : 'Back in the library', 'ok', archived ? { label: 'Undo', run: () => void archive(a, false) } : undefined); } catch (e) { toastError(e); } };
  const assets = list.data?.assets;
  return (
    <div onDragOver={(e) => { if (can('media.upload') && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrag(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }} onDrop={(e) => { e.preventDefault(); setDrag(false); if (can('media.upload')) setPending([...e.dataTransfer.files]); }} className={cn('min-h-[70vh] rounded-xl', drag && 'outline-2 outline-dashed outline-offset-8 outline-brand-500')}>
      <PageHeader title="Media Library" description={`Files of ${company.name}, each with its licence. Drop files anywhere on this page.`} actions={can('media.upload') && <><Button variant="secondary" onClick={() => setStock(true)}><Search className="h-4 w-4" /> Free pictures</Button><Button onClick={() => input.current?.click()}><Upload className="h-4 w-4" /> Upload</Button><input ref={input} hidden type="file" multiple accept={ACCEPT} onChange={(e) => { setPending([...(e.target.files ?? [])]); e.target.value = ''; }} /></>} />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Input aria-label="Search files" className="h-9 w-56" placeholder="Search name, tag or prompt" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label="Type" className="h-9 w-36" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">All types</option><option value="image">Pictures</option><option value="video">Videos</option><option value="audio">Audio</option><option value="font">Fonts</option></Select>
        <Select aria-label="Source" className="h-9 w-40" value={origin} onChange={(e) => setOrigin(e.target.value)}><option value="">Any source</option>{Object.entries(ORIGIN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <label className="flex items-center gap-2 text-[13px] text-zinc-600 dark:text-zinc-400"><input type="checkbox" className="accent-brand-600" checked={old} onChange={(e) => setOld(e.target.checked)} /> Show archived</label>
        {sending && <span role="status" className="ml-auto text-[13px] tabular-nums text-zinc-600 dark:text-zinc-400">Uploading {sending.name}, {sending.pct}%</span>}
      </div>
      {list.error && <Alert tone="red">{list.error}</Alert>}
      {!assets && !list.error && <Skeleton className="h-96" />}
      {assets?.length === 0 && <Empty icon={<FolderOpen />} title={q || kind || origin ? 'Nothing matches' : 'No files yet'}>{q || kind || origin ? 'Change the filters to see more.' : 'Upload pictures, videos, audio and your own fonts.'}</Empty>}
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {assets?.map((a) => (
          <button key={a.id} type="button" onClick={() => show(a)} className={cn('min-w-0 text-left', a.status === 'archived' && 'opacity-50')}>
            <span className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 transition hover:border-brand-400 dark:border-ink-700 dark:bg-ink-900">
              {a.thumbUrl ? <img src={a.thumbUrl} alt="" loading="lazy" className="checker h-full w-full object-contain" /> /* eslint-disable-line @next/next/no-img-element */ : a.kind === 'video' ? <video src={`${a.url}#t=0.5`} preload="metadata" muted className="h-full w-full object-cover" /> : a.kind === 'font' ? <span className="text-4xl font-semibold">Aa</span> : <FileAudio className="h-8 w-8 text-zinc-400" />}
            </span>
            <span className="mt-1.5 block truncate text-[13px] font-medium">{a.filename}</span>
            <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{ORIGIN[a.origin] ?? a.origin}, {formatBytes(a.sizeBytes)}</span>
          </button>
        ))}
      </div>

      <Modal open={pending.length > 0} onClose={() => setPending([])} title={`Upload ${pending.length} ${pending.length === 1 ? 'file' : 'files'}`} size="sm" footer={<Button onClick={send}>Upload</Button>}>
        <ul className="mb-4 max-h-40 overflow-y-auto text-sm">{pending.map((f) => <li key={f.name} className="flex justify-between gap-3 py-1"><span className="truncate">{f.name}</span><span className="tabular-nums text-zinc-500">{formatBytes(f.size)}</span></li>)}</ul>
        <Field label="Who owns these files?" hint="Saved with each file, so your team knows it may be used."><Input list="licences" value={license} onChange={(e) => setLicense(e.target.value)} /></Field>
        <datalist id="licences"><option>Own content</option><option>Bought licence</option><option>Client gave permission</option></datalist>
      </Modal>
      <Modal open={stock} onClose={() => setStock(false)} title="Free pictures" size="lg"><StockSearch workspaceId={companyId!} onImported={(a) => { toast(`${a.filename} is in the library`); void list.reload(); }} /></Modal>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.filename} size="lg" footer={open && <>
        {can('media.archive') && <Button variant="ghost" className="mr-auto" onClick={() => archive(open, open.status !== 'archived')}>{open.status === 'archived' ? 'Bring back' : 'Archive'}</Button>}
        {open.kind === 'image' && can('media.upload') && <Link href={`/images?edit=${open.id}`}><Button variant="secondary">Edit picture</Button></Link>}
        <a href={open.url} download={open.filename}><Button variant="secondary"><Download className="h-4 w-4" /> Download</Button></a>
        {can('media.upload') && <Button onClick={save}>Save details</Button>}</>}>
        {open && <div className="grid gap-6 md:grid-cols-[1fr_16rem]">
          <div className="flex items-center justify-center overflow-hidden rounded-lg bg-zinc-100 dark:bg-ink-900">{open.kind === 'image' ? <img src={open.url} alt={open.filename} className="checker max-h-[55dvh] w-full object-contain" /> /* eslint-disable-line @next/next/no-img-element */ : open.kind === 'video' ? <video src={open.url} controls className="max-h-[55dvh] w-full" /> : open.kind === 'audio' ? <audio src={open.url} controls className="m-8 w-full" /> : <p className="p-10 text-center text-sm">Ready to use in the carousel editor and the brand kit.</p>}</div>
          <div className="space-y-4">
            <Field label="File name"><Input value={edit.filename} onChange={(e) => setEdit({ ...edit, filename: e.target.value })} /></Field>
            <Field label="Licence"><Input value={edit.license} onChange={(e) => setEdit({ ...edit, license: e.target.value })} /></Field>
            <Field label="Tags" hint="Separate with commas."><Input value={edit.tags} onChange={(e) => setEdit({ ...edit, tags: e.target.value })} /></Field>
            <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">{open.width ? `${open.width} × ${open.height}, ` : ''}{formatBytes(open.sizeBytes)}, added {timeAgo(open.createdAt)}.{open.metadata?.prompt && <><br />Prompt: {open.metadata.prompt}</>}{open.sourceUrl && <><br /><a className="underline" href={open.sourceUrl} target="_blank" rel="noreferrer noopener">Original page</a></>}</p>
            {open.probeStatus === 'pending' && <Badge tone="amber">Waiting to be checked</Badge>}{open.probeError && <Alert tone="red">{open.probeError}</Alert>}
          </div></div>}
      </Modal>
    </div>
  );
}
