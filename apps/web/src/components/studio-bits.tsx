'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CheckCircle2, Film, Loader2, Music, XCircle } from 'lucide-react';
import { api, timeAgo } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { MediaPicker, type Asset } from './media-picker';
import { Alert, Button, Card, CardHeader } from './ui';

export const LANGUAGES = [{ id: '', label: 'Find it by itself' }, { id: 'en', label: 'English' }, { id: 'ur', label: 'Urdu' }, { id: 'hi', label: 'Hindi' }, { id: 'ar', label: 'Arabic' }, { id: 'pa', label: 'Punjabi' }];

export interface Job { id: string; type: string; status: 'queued' | 'running' | 'done' | 'failed'; progress: number; stage: string | null; error: string | null; result: any; createdAt: string }
export interface StudioStatus { video: boolean; speechToText: boolean; voices: { id: string; name: string; language: string }[] }

/** Follows a background job until it finishes. */
export function useJob(orgId: string | null, id: string | null, onDone?: (j: Job) => void) {
  const [job, setJob] = useState<Job | null>(null);
  useEffect(() => {
    setJob(null);
    if (!orgId || !id) return;
    let stop = false;
    const tick = async () => {
      try {
        const { job: j } = await api<{ job: Job }>(`/orgs/${orgId}/studio/jobs/${id}`);
        if (stop) return;
        setJob(j);
        if (j.status === 'done' || j.status === 'failed') { onDone?.(j); return; }
      } catch { /* try again */ }
      if (!stop) setTimeout(tick, 1500);
    };
    void tick();
    return () => { stop = true; };
  }, [orgId, id]); // eslint-disable-line react-hooks/exhaustive-deps
  return job;
}

export function useStudioStatus() {
  const { orgId } = useSession();
  return useApi<StudioStatus>(orgId ? `/orgs/${orgId}/studio/status` : null);
}

export function JobProgress({ job }: { job: Job | null }) {
  if (!job) return <p className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Starting…</p>;
  if (job.status === 'failed') return <Alert tone="red" title="It did not work">{job.error}</Alert>;
  if (job.status === 'done') return <p className="flex items-center gap-2 text-sm text-green-700 dark:text-green-400"><CheckCircle2 className="h-4 w-4" /> Done</p>;
  return (
    <div role="status" aria-live="polite">
      <div className="flex justify-between text-sm"><span>{job.stage ?? 'Working'}</span><span className="tabular-nums text-zinc-500">{job.progress}%</span></div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-ink-700"><div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${Math.max(3, job.progress)}%` }} /></div>
      <p className="mt-1 text-xs text-zinc-500">You can leave this page; the work goes on and the file appears in Media.</p>
    </div>
  );
}

export function VideoResult({ asset, label }: { asset: Asset; label?: string }) {
  const portrait = (asset.height ?? 0) > (asset.width ?? 0);
  return (
    <figure className="space-y-2">
      <video src={(asset as any).url} controls preload="metadata" className={portrait ? 'mx-auto max-h-[420px] rounded-lg bg-black' : 'w-full rounded-lg bg-black'} />
      <figcaption className="flex items-center justify-between gap-2 text-sm">
        <span className="truncate">{label ?? asset.filename}</span>
        <a href={(asset as any).url} download={asset.filename} className="shrink-0 font-medium text-brand-700 underline dark:text-brand-300">Download</a>
      </figcaption>
    </figure>
  );
}

/** A button that opens the media library for one kind of file, and shows the choice. */
export function ChooseMedia({ workspaceId, kind, value, onChange, label, optional }: { workspaceId: string; kind: 'video' | 'audio' | 'image'; value: Asset | null; onChange: (a: Asset | null) => void; label: string; optional?: boolean }) {
  const [open, setOpen] = useState(false);
  const Icon = kind === 'audio' ? Music : Film;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(true)}><Icon className="h-4 w-4" /> {value ? 'Change' : label}</Button>
      {value && <span className="max-w-[16rem] truncate text-sm" title={value.filename}>{value.filename}</span>}
      {value && optional && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>Remove</Button>}
      <MediaPicker open={open} onClose={() => setOpen(false)} workspaceId={workspaceId} kind={kind} title={label} onPick={(a) => { onChange(a); setOpen(false); }} />
    </div>
  );
}

export function RecentJobs({ types, onOpen }: { types: string[]; onOpen?: (j: Job) => void }) {
  const { orgId, companyId } = useSession();
  const list = useApi<{ jobs: Job[] }>(orgId && companyId ? `/orgs/${orgId}/studio/jobs?workspaceId=${companyId}` : null);
  const jobs = (list.data?.jobs ?? []).filter((j) => types.includes(j.type)).slice(0, 8);
  if (!jobs.length) return null;
  const names: Record<string, string> = { 'video.edit': 'Edited video', 'video.shorts': 'Short clips', 'video.transcribe': 'Transcript', voice: 'Voiceover' };
  return (
    <Card>
      <CardHeader title="Recent work" description="Finished files are saved in Media." action={<Link href="/media"><Button variant="ghost" size="sm">Open Media</Button></Link>} />
      <div className="px-5 pb-5">
      <ul className="divide-y divide-zinc-100 text-sm dark:divide-ink-700">
        {jobs.map((j) => (
          <li key={j.id} className="flex items-center gap-3 py-2">
            {j.status === 'done' ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : j.status === 'failed' ? <XCircle className="h-4 w-4 text-red-600" /> : <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />}
            <span className="flex-1">{names[j.type] ?? j.type} <span className="text-zinc-500">· {timeAgo(j.createdAt)}{j.status === 'running' ? ` · ${j.progress}%` : ''}</span>{j.error && <span className="block text-xs text-red-600">{j.error}</span>}</span>
            {j.status === 'done' && onOpen && <Button variant="ghost" size="sm" onClick={() => onOpen(j)}>Show</Button>}
          </li>
        ))}
      </ul>
      </div>
    </Card>
  );
}
