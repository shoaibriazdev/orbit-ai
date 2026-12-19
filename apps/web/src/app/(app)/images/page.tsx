'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Download, Eraser, FlipHorizontal2, ImagePlus, RotateCw, Sparkles } from 'lucide-react';
import { SIZES } from '@aisos/design';
import { MediaPicker, StockSearch, type Asset } from '@/components/media-picker';
import { Alert, Button, cn, Empty, Field, IconButton, Input, PageHeader, Select, Skeleton, Switch, Tabs, Textarea, toast, toastError } from '@/components/ui';
import { api, ApiError, timeAgo } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

const STYLES = { photo: 'Photo', illustration: 'Illustration', render: '3D', minimal: 'Minimal', none: 'No style' };

export default function ImagesPage() {
  const { orgId, companyId, company, can } = useSession();
  const base = orgId && companyId ? `/orgs/${orgId}/workspaces/${companyId}` : null;
  const [tab, setTab] = useState<'make' | 'edit' | 'stock'>('make');
  const recent = useApi<{ assets: Asset[] }>(base && `${base}/media?kind=image&origin=ai`);
  const [f, setF] = useState({ prompt: '', size: 'portrait', style: 'photo', avoid: '', useBrandColors: false, transparent: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [made, setMade] = useState<{ asset: Asset; provider: string; model: string } | null>(null);
  const [edit, setEdit] = useState<Asset | null>(null);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get('edit');
    if (id && base) api<{ asset: Asset }>(`${base}/media/${id}`).then((r) => { setEdit(r.asset); setTab('edit'); }).catch(toastError);
  }, [base]);
  if (!base || !company) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;
  const make = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    const s = SIZES.find((x) => x.id === f.size)!;
    try { setMade(await api(`${base}/images/generate`, { body: { prompt: f.prompt, width: s.w, height: s.h, style: f.style, avoid: f.avoid || undefined, useBrandColors: f.useBrandColors, transparent: f.transparent } })); await recent.reload(); } catch (err) { setError(err as ApiError); } finally { setBusy(false); }
  };
  const startEdit = (a: Asset) => { setEdit(a); setTab('edit'); scrollTo(0, 0); };
  return (
    <div>
      <PageHeader title="Image Studio" description={`Pictures for ${company.name}. Each one is saved in the Media Library.`} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'make', label: 'Make with AI' }, { id: 'edit', label: 'Edit' }, { id: 'stock', label: 'Free pictures' }]} />
      {tab === 'stock' && (can('media.upload') ? <StockSearch workspaceId={companyId!} onImported={(a) => toast(`${a.filename} is in the library`, 'ok', { label: 'Edit it', run: () => startEdit(a) })} /> : <Alert>Your role cannot add pictures.</Alert>)}
      {tab === 'edit' && <Editor key={edit?.id ?? 'none'} base={base} workspaceId={companyId!} asset={edit} onAsset={setEdit} />}
      {tab === 'make' && (
        <div className="grid gap-8 lg:grid-cols-[22rem_1fr]">
          <form onSubmit={make} className="space-y-4">
            <Field label="Describe the picture" hint="Say what is in it, the place and the light. Never include patient details."><Textarea required minLength={3} autoFocus className="min-h-28" placeholder="A tidy clinic front desk, morning light, no people" value={f.prompt} onChange={(e) => setF({ ...f, prompt: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3"><Field label="Size"><Select value={f.size} onChange={(e) => setF({ ...f, size: e.target.value })}>{SIZES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field><Field label="Style"><Select value={f.style} onChange={(e) => setF({ ...f, style: e.target.value })}>{Object.entries(STYLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field></div>
            <Field label="Leave out (optional)"><Input placeholder="text, watermarks" value={f.avoid} onChange={(e) => setF({ ...f, avoid: e.target.value })} /></Field>
            <Switch label="Use brand colours" checked={f.useBrandColors} onChange={(useBrandColors) => setF({ ...f, useBrandColors })} />
            <Switch label="Transparent background" hint="Only some models can do this." checked={f.transparent} onChange={(transparent) => setF({ ...f, transparent })} />
            {error && <Alert tone="red" title={error.code === 'NEEDS_PAYMENT' ? 'This needs a paid provider' : undefined} action={['NO_PROVIDER', 'NEEDS_PAYMENT'].includes(error.code) && <Link href="/api-management"><Button size="sm" variant="secondary">API Management</Button></Link>}>{error.message}</Alert>}
            <Button type="submit" variant="ai" className="w-full" loading={busy} disabled={!can('ai.use') || !can('media.upload')}>{!busy && <Sparkles className="h-4 w-4" />} Make picture</Button>
          </form>
          <div className="min-w-0">
            {busy ? <Skeleton className="mx-auto h-[28rem] max-w-sm" /> : made ? (
              <div className="mb-8 text-center"><img src={made.asset.url} alt={f.prompt} className="checker mx-auto max-h-[32rem] rounded-xl" />{/* eslint-disable-line @next/next/no-img-element */}<p className="mt-3 text-[13px] text-zinc-500">Made by {made.provider} ({made.model})</p><div className="mt-3 flex justify-center gap-2"><Button size="sm" variant="secondary" onClick={() => startEdit(made.asset)}>Edit</Button><a href={made.asset.url} download={made.asset.filename}><Button size="sm" variant="secondary"><Download className="h-4 w-4" /> Download</Button></a></div></div>
            ) : recent.data?.assets.length === 0 && <Empty icon={<ImagePlus />} title="No AI pictures yet">Describe a picture on the left. If no picture provider is connected, look in Free pictures.</Empty>}
            {!!recent.data?.assets.length && <><h2 className="mb-3 text-sm font-semibold">Made earlier</h2><div className="grid grid-cols-3 gap-3 md:grid-cols-4 xl:grid-cols-5">{recent.data.assets.slice(0, 20).map((a) => <button key={a.id} type="button" title={a.metadata?.prompt ?? a.filename} onClick={() => setMade({ asset: a, provider: a.metadata?.provider ?? 'AI', model: a.metadata?.model ?? timeAgo(a.createdAt) })}><img src={a.thumbUrl ?? a.url} alt="" loading="lazy" className="checker aspect-square w-full rounded-lg object-cover transition hover:opacity-80" /></button>)}{/* eslint-disable-line @next/next/no-img-element */}</div></>}
          </div>
        </div>
      )}
    </div>
  );
}

const ZERO = { brightness: 1, saturation: 1, contrast: 1, blur: 0, rotate: 0, flip: false, sharpen: false, grayscale: false };
/** Changes are drawn by the browser first; the saved file is made by the server from the original. */
function Editor({ base, workspaceId, asset, onAsset }: { base: string; workspaceId: string; asset: Asset | null; onAsset: (a: Asset) => void }) {
  const [pick, setPick] = useState(false);
  const [v, setV] = useState(ZERO);
  const [crop, setCrop] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [cropping, setCropping] = useState(false);
  const [size, setSize] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [tol, setTol] = useState(18);
  const start = useRef<{ x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const at = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  const send = async (key: string, body: object) => {
    setBusy(key);
    try { const r = await api<{ asset: Asset }>(`${base}/images/${asset!.id}/edit`, { body }); toast('Saved as a new file. The original stays.'); onAsset(r.asset); } catch (e) { toastError(e); } finally { setBusy(null); }
  };
  const picker = <MediaPicker open={pick} onClose={() => setPick(false)} workspaceId={workspaceId} onPick={(a) => { setPick(false); onAsset(a); }} />;
  if (!asset) return <><Empty icon={<ImagePlus />} title="Choose a picture to edit" action={<Button onClick={() => setPick(true)}>Choose a picture</Button>}>The original always stays in the library.</Empty>{picker}</>;
  const s = SIZES.find((x) => x.id === size);
  const save = () => send('save', { ...(crop && crop.w > 0.02 && crop.h > 0.02 ? { crop } : {}), ...(v.rotate ? { rotate: v.rotate } : {}), ...(v.flip ? { flip: true } : {}), ...(s ? { resize: { width: s.w, height: s.h, fit: 'cover' } } : {}), ...(v.brightness !== 1 ? { brightness: v.brightness } : {}), ...(v.saturation !== 1 ? { saturation: v.saturation } : {}), ...(v.contrast !== 1 ? { contrast: v.contrast } : {}), ...(v.blur ? { blur: v.blur } : {}), ...(v.sharpen ? { sharpen: true } : {}), ...(v.grayscale ? { grayscale: true } : {}), format: 'png' });
  const changed = JSON.stringify(v) !== JSON.stringify(ZERO) || !!crop || !!s;
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_19rem]">
      <div className="flex items-start justify-center overflow-hidden rounded-xl bg-zinc-200/60 p-6 dark:bg-ink-900">
        <div ref={box} className={cn('relative select-none', cropping && 'cursor-crosshair touch-none')} style={{ transform: `rotate(${v.rotate}deg) scaleX(${v.flip ? -1 : 1}) ${v.rotate % 180 ? 'scale(0.75)' : ''}` }}
          onPointerDown={(e) => { if (!cropping) return; e.currentTarget.setPointerCapture(e.pointerId); start.current = at(e); setCrop(null); }}
          onPointerMove={(e) => { if (!start.current) return; const p = at(e), o = start.current; setCrop({ x: Math.min(p.x, o.x), y: Math.min(p.y, o.y), w: Math.abs(p.x - o.x), h: Math.abs(p.y - o.y) }); }}
          onPointerUp={() => { start.current = null; setCropping(false); }}>
          <img src={asset.url} alt={asset.filename} draggable={false} className="checker max-h-[65dvh]" style={{ filter: `brightness(${v.brightness}) saturate(${v.saturation}) contrast(${v.contrast}) blur(${v.blur / 4}px)${v.grayscale ? ' grayscale(1)' : ''}` }} />{/* eslint-disable-line @next/next/no-img-element */}
          {crop && <div className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]" style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%`, clipPath: undefined }} />}
        </div>
      </div>
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-2"><p className="truncate text-sm font-medium">{asset.filename}</p><Button size="sm" variant="ghost" onClick={() => setPick(true)}>Change</Button></div>
        <div className="flex items-center gap-1"><Button size="sm" variant="secondary" disabled={!!v.rotate || v.flip} title={v.rotate || v.flip ? 'Crop before you turn the picture' : undefined} onClick={() => { setCrop(null); setCropping(true); }}>{cropping ? 'Drag on the picture' : crop ? 'Crop again' : 'Crop'}</Button><IconButton label="Turn right" onClick={() => setV({ ...v, rotate: (v.rotate + 90) % 360 })}><RotateCw /></IconButton><IconButton label="Flip" active={v.flip} onClick={() => setV({ ...v, flip: !v.flip })}><FlipHorizontal2 /></IconButton></div>
        <div className="space-y-2.5">{([['brightness', 'Brightness', 0.4, 1.6], ['contrast', 'Contrast', 0.5, 1.6], ['saturation', 'Colour', 0, 2], ['blur', 'Blur', 0, 30]] as const).map(([k, label, min, max]) => <label key={k} className="flex items-center gap-3 text-[13px]"><span className="w-20">{label}</span><input type="range" min={min} max={max} step={k === 'blur' ? 1 : 0.05} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} className="flex-1 accent-brand-600" /></label>)}</div>
        <Switch label="Black and white" checked={v.grayscale} onChange={(grayscale) => setV({ ...v, grayscale })} />
        <Switch label="Sharpen" hint="Shown after saving." checked={v.sharpen} onChange={(sharpen) => setV({ ...v, sharpen })} />
        <Field label="Fit to a size"><Select value={size} onChange={(e) => setSize(e.target.value)}><option value="">Keep the size</option>{SIZES.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.w} × {x.h})</option>)}</Select></Field>
        <div className="flex gap-2"><Button className="flex-1" disabled={!changed} loading={busy === 'save'} onClick={save}>Save as new</Button><Button variant="ghost" disabled={!changed} onClick={() => { setV(ZERO); setCrop(null); setSize(''); }}>Reset</Button></div>
        <div className="border-t border-zinc-200 pt-4 dark:border-ink-700"><label className="flex items-center gap-3 text-[13px]"><span className="w-20">Tolerance</span><input type="range" min={4} max={60} value={tol} onChange={(e) => setTol(Number(e.target.value))} className="flex-1 accent-brand-600" /></label><Button className="mt-3 w-full" variant="secondary" loading={busy === 'bg'} onClick={() => send('bg', { removeBackground: { tolerance: tol }, format: 'png' })}>{busy !== 'bg' && <Eraser className="h-4 w-4" />} Remove background</Button><p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Works for plain backgrounds, such as a logo or product on white. It cannot cut people out of a busy photo.</p></div>
      </div>
      {picker}
    </div>
  );
}
