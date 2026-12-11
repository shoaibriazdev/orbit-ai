'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FileAudio, FileVideo, ImageIcon, Loader2, UploadCloud } from 'lucide-react';
import { Alert, Badge, Button, Card, Empty, Field, Input, PageHeader, Select, cn } from '@/components/ui';
import { api, formatBytes, timeAgo, upload } from '@/lib/api';
import { useApi, usePermissions } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface Asset {
  id: string; filename: string; mime: string; kind: 'video' | 'image' | 'audio'; sizeBytes: number; license: string | null; sourceUrl: string | null;
  metadata: Record<string, any>; probeStatus: 'pending' | 'done' | 'failed'; probeError: string | null; createdAt: string;
}

const ACCEPT = '.mp4,.m4v,.mov,.webm,.mkv,.jpg,.jpeg,.png,.webp,.mp3,.wav,.m4a';

function Preview({ orgId, companyId, asset }: { orgId: string; companyId: string; asset: Asset }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    api<{ url: string }>(`/orgs/${orgId}/workspaces/${companyId}/media/${asset.id}`).then((r) => setUrl(r.url)).catch(() => setUrl(null));
  }, [orgId, companyId, asset.id]);
  if (!url) return <div className="aspect-video animate-pulse bg-zinc-100 dark:bg-ink-800" />;
  if (asset.kind === 'image') return <img src={url} alt={asset.filename} className="aspect-video w-full object-cover" />; // eslint-disable-line @next/next/no-img-element
  if (asset.kind === 'video') return <video src={url} controls preload="metadata" className="aspect-video w-full bg-black object-contain" />;
  return <div className="flex aspect-video items-center justify-center bg-zinc-50 p-4 dark:bg-ink-850"><audio src={url} controls className="w-full" /></div>;
}

export default function MediaPage() {
  const { orgId, companyId, companies } = useSession();
  const perms = usePermissions();
  const company = companies.find((c) => c.id === companyId);
  const [kind, setKind] = useState('');
  const list = useApi<{ assets: Asset[] }>(orgId && companyId ? `/orgs/${orgId}/workspaces/${companyId}/media${kind ? `?kind=${kind}` : ''}` : null);
  const [license, setLicense] = useState('Own content');
  const [progress, setProgress] = useState<{ name: string; pct: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Poll while any asset is still being analysed by the media service.
  const pending = list.data?.assets.some((a) => a.probeStatus === 'pending');
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => void list.reload(), 4000);
    return () => clearInterval(t);
  }, [pending, list]);

  const uploadFiles = useCallback(
    async (files: FileList | File[]) => {
      if (!orgId || !companyId) return;
      setError(null);
      for (const file of Array.from(files)) {
        setProgress((p) => [...p, { name: file.name, pct: 0 }]);
        const fd = new FormData();
        fd.append('license', license);
        fd.append('file', file);
        try {
          await upload(`/orgs/${orgId}/workspaces/${companyId}/media`, fd, (pct) =>
            setProgress((p) => p.map((x) => (x.name === file.name ? { ...x, pct } : x))),
          );
        } catch (err) {
          setError(`${file.name}: ${(err as Error).message}`);
        } finally {
          setProgress((p) => p.filter((x) => x.name !== file.name));
        }
      }
      await list.reload();
    },
    [orgId, companyId, license, list],
  );

  const archive = async (id: string) => {
    await api(`/orgs/${orgId}/workspaces/${companyId}/media/${id}/archive`, { body: { archived: true } });
    await list.reload();
  };

  if (!companyId || !orgId) return <Empty title="Select or create a company first" />;

  return (
    <div>
      <PageHeader title="Media Library" description={`Videos, images and audio for ${company?.name ?? 'this company'}. Files are analysed with ffprobe by the media service after upload.`} />

      {perms.has('media.upload') && (
        <Card className="mb-6 p-5">
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); void uploadFiles(e.dataTransfer.files); }}
            onClick={() => inputRef.current?.click()}
            className={cn(
              'flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition',
              drag ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-500/10' : 'border-zinc-200 hover:border-brand-300 dark:border-ink-700',
            )}
          >
            <UploadCloud className="h-8 w-8 text-brand-500" />
            <p className="mt-2 text-sm font-medium">Drop files here or click to browse</p>
            <p className="text-xs text-zinc-500">MP4, MOV, WEBM, MKV, JPG, PNG, WEBP, MP3, WAV, M4A</p>
            <input ref={inputRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => e.target.files && uploadFiles(e.target.files)} />
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <Field label="Licence / source for these uploads" hint="Recorded with every file so only properly licensed media is used.">
              <Input value={license} onChange={(e) => setLicense(e.target.value)} />
            </Field>
          </div>
          {progress.map((p) => (
            <div key={p.name} className="mt-3">
              <div className="flex justify-between text-xs"><span>{p.name}</span><span>{p.pct}%</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-zinc-100 dark:bg-ink-800"><div className="h-1.5 rounded-full bg-brand-500 transition-all" style={{ width: `${p.pct}%` }} /></div>
            </div>
          ))}
          {error && <div className="mt-3"><Alert tone="red">{error}</Alert></div>}
        </Card>
      )}

      <div className="mb-4 flex items-center gap-3">
        <Select className="w-40" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">All media</option><option value="video">Videos</option><option value="image">Images</option><option value="audio">Audio</option>
        </Select>
        <span className="text-xs text-zinc-500">{list.data?.assets.length ?? 0} files</span>
      </div>

      {list.data?.assets.length === 0 ? (
        <Empty icon={<FileVideo className="h-8 w-8" />} title="No media yet">Upload raw videos, logos and images for this company.</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.data?.assets.map((a) => (
            <Card key={a.id} className="overflow-hidden">
              <Preview orgId={orgId} companyId={companyId} asset={a} />
              <div className="space-y-2 p-4">
                <div className="flex items-center gap-2">
                  {a.kind === 'video' ? <FileVideo className="h-4 w-4 text-brand-500" /> : a.kind === 'image' ? <ImageIcon className="h-4 w-4 text-sky-500" /> : <FileAudio className="h-4 w-4 text-emerald-500" />}
                  <p className="truncate text-sm font-medium">{a.filename}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge>{formatBytes(a.sizeBytes)}</Badge>
                  {a.probeStatus === 'pending' && <Badge tone="amber"><Loader2 className="h-3 w-3 animate-spin" /> Analysing</Badge>}
                  {a.probeStatus === 'failed' && <Badge tone="red">Analysis failed</Badge>}
                  {a.probeStatus === 'done' && a.metadata.width && <Badge tone="blue">{a.metadata.width}×{a.metadata.height}</Badge>}
                  {a.probeStatus === 'done' && a.metadata.durationSec && <Badge tone="blue">{Number(a.metadata.durationSec).toFixed(1)}s</Badge>}
                  {a.probeStatus === 'done' && a.metadata.orientation && <Badge>{a.metadata.orientation}</Badge>}
                </div>
                {a.probeError && <p className="text-xs text-red-600">{a.probeError}</p>}
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span className="truncate">{a.license ?? 'No licence recorded'} · {timeAgo(a.createdAt)}</span>
                  {perms.has('media.archive') && <Button size="sm" variant="ghost" onClick={() => archive(a.id)}>Archive</Button>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
