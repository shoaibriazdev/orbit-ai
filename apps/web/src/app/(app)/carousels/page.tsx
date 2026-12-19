'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GalleryHorizontalEnd, Plus, Sparkles, Upload } from 'lucide-react';
import { buildCarousel, SIZES, TEMPLATES, validateDoc, type BrandInput, type Doc } from '@aisos/design';
import { PLATFORMS } from '@aisos/core/content';
import { SlideView } from '@/components/studio/slide-view';
import { Alert, ask, Button, cn, Empty, Field, Input, Modal, PageHeader, Segmented, Select, Skeleton, Textarea, toast, toastError } from '@/components/ui';
import { api, ApiError, timeAgo } from '@/lib/api';
import { LANGUAGES, languageName } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

interface Design { id: string; name: string; slides: number; thumbUrl: string | null; width: number; height: number; updatedAt: string }
interface Templates { brand: BrandInput; designStyle: string; own: { id: string; name: string; doc: Doc }[]; media: Record<string, string> }
const STYLE = { corporate: 'Corporate', authority: 'Expert', news: 'News' } as const;

function NewCarousel({ t, base, onClose }: { t: Templates; base: string; onClose: () => void }) {
  const router = useRouter();
  const { company } = useSession();
  const [mode, setMode] = useState<'ai' | 'blank'>('ai');
  const [style, setStyle] = useState(t.designStyle as keyof typeof STYLE);
  const [tpl, setTpl] = useState(TEMPLATES.find((x) => x.style === t.designStyle)!.id);
  const [f, setF] = useState({ topic: '', slides: 7, language: languageName(company?.defaultLanguage), notes: '', size: 'portrait', platform: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const size = SIZES.find((s) => s.id === f.size)!;
  const samples = useMemo(() => TEMPLATES.filter((x) => x.style === style).map((x) => ({ x, doc: buildCarousel({ title: '', slides: [{ kind: 'cover', title: x.name, body: x.use }] }, x.id, t.brand, { w: 1080, h: 1350 }) })), [style, t.brand]);
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const body = { templateId: tpl, width: size.w, height: size.h };
      const r = mode === 'ai'
        ? await api<{ design: Design; postId: string | null }>(`${base}/designs/generate`, { body: { ...body, topic: f.topic, slides: f.slides, language: f.language, notes: f.notes || undefined, platform: f.platform || undefined } })
        : await api<{ design: Design; postId?: null }>(`${base}/designs`, { body: { ...body, name: f.topic || 'Untitled carousel' } });
      router.push(`/carousels/${r.design.id}${r.postId ? `?post=${r.postId}` : ''}`);
    } catch (err) { setError(err as ApiError); setBusy(false); }
  };
  return (
    <Modal open onClose={busy ? () => {} : onClose} title="New carousel" size="xl">
      <form onSubmit={go} className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <div className="space-y-4">
          <Segmented label="How to start" value={mode} onChange={setMode} options={[{ id: 'ai', label: 'Write it with AI' }, { id: 'blank', label: 'Start from a template' }]} />
          {mode === 'ai' ? (
            <>
              <Field label="What is it about?"><Textarea required minLength={4} autoFocus placeholder="For example: 5 reasons medical claims get denied" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Slides"><Select value={f.slides} onChange={(e) => setF({ ...f, slides: Number(e.target.value) })}>{[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => <option key={n}>{n}</option>)}</Select></Field>
                <Field label="Language"><Select value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}>{[...new Set([f.language, ...LANGUAGES])].map((l) => <option key={l}>{l}</option>)}</Select></Field>
              </div>
              <Field label="Anything it must include?" hint="Facts you give here are used as they are."><Textarea className="min-h-16" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
              <Field label="Also prepare a post"><Select value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })}><option value="">No, only the carousel</option>{PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            </>
          ) : <Field label="Name"><Input autoFocus placeholder="Untitled carousel" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} /></Field>}
          <Field label="Size"><Select value={f.size} onChange={(e) => setF({ ...f, size: e.target.value })}>{SIZES.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.w} × {s.h})</option>)}</Select></Field>
          {error && <Alert tone="red" title={error.code === 'NEEDS_PAYMENT' ? 'This needs a paid provider' : error.code === 'LIMIT' ? 'The free limit is used up for now' : undefined} action={['NO_PROVIDER', 'NEEDS_PAYMENT'].includes(error.code) && <Link href="/api-management"><Button size="sm" variant="secondary">API Management</Button></Link>}>{error.message}</Alert>}
          <Button type="submit" variant={mode === 'ai' ? 'ai' : 'primary'} className="w-full" loading={busy}>{!busy && (mode === 'ai' ? <Sparkles className="h-4 w-4" /> : <Plus className="h-4 w-4" />)} {busy ? 'Writing the slides' : mode === 'ai' ? 'Create carousel' : 'Open the editor'}</Button>
        </div>
        <div>
          <div className="mb-3 flex items-center justify-between gap-3"><span className="text-[13px] font-medium">Template</span><Segmented label="Template family" value={style} onChange={(s) => { setStyle(s); setTpl(TEMPLATES.find((x) => x.style === s)!.id); }} options={Object.entries(STYLE).map(([id, label]) => ({ id: id as keyof typeof STYLE, label }))} /></div>
          <div role="radiogroup" aria-label="Template" className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-5">{samples.map(({ x, doc }) => <button key={x.id} type="button" role="radio" aria-checked={tpl === x.id} onClick={() => setTpl(x.id)} className="text-left"><SlideView hints doc={doc} media={t.media} className={cn('overflow-hidden rounded-lg border-2 transition', tpl === x.id ? 'border-brand-600' : 'border-transparent ring-1 ring-zinc-200 hover:ring-brand-400 dark:ring-ink-700')} /><span className="mt-1.5 block truncate text-[13px] font-medium">{x.name}</span><span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{x.use}</span></button>)}</div>
        </div>
      </form>
    </Modal>
  );
}

export default function CarouselsPage() {
  const { orgId, companyId, company, can } = useSession();
  const router = useRouter();
  const base = orgId && companyId ? `/orgs/${orgId}/workspaces/${companyId}` : null;
  const list = useApi<{ designs: Design[] }>(base && `${base}/designs`);
  const t = useApi<Templates>(base && `${base}/templates`);
  const [creating, setCreating] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const write = can('design.write');
  useEffect(() => { if (new URLSearchParams(location.search).get('new')) { setCreating(true); history.replaceState(null, '', '/carousels'); } }, []);
  if (!companyId || !company) return <Empty title="Add a company first" action={<Link href="/companies"><Button>Companies</Button></Link>} />;

  const openFile = async (f?: File) => {
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const doc = j.kind === 'orbit-design' ? j.doc : j;
      if (!validateDoc(doc)) throw new Error('This is not an Orbit project file');
      const send = (d: Doc) => api<{ design: Design }>(`${base}/designs`, { body: { name: String(j.name ?? 'Opened carousel').slice(0, 160), doc: d, width: d.width, height: d.height } });
      const r = await send(doc).catch((e) => {
        if (!/does not belong/.test((e as Error).message)) throw e;
        toast('The pictures of another company were left out. Add your own in the editor.');
        return send({ ...doc, theme: { ...doc.theme, logoId: null, logoLightId: null }, slides: doc.slides.map((s) => ({ ...s, els: s.els.map((x) => (x.t === 'image' ? { ...x, assetId: null } : x)) })) });
      });
      router.push(`/carousels/${r.design.id}`);
    } catch (e) { toast(e instanceof SyntaxError ? 'This is not an Orbit project file' : (e as Error).message, 'error'); }
  };
  const archive = async (d: Design) => {
    if ((await ask({ title: `Archive ${d.name}?`, confirm: 'Archive', body: <p>It leaves this list. Posts that use it keep their pictures.</p> })) === null) return;
    try { await api(`${base}/designs/${d.id}/archive`, { body: {} }); await list.reload(); } catch (e) { toastError(e); }
  };
  return (
    <div>
      <PageHeader title="Carousel Studio" description={`Branded slides for ${company.name}, from one topic or from a template.`}
        actions={write && <><Button variant="ghost" onClick={() => file.current?.click()}><Upload className="h-4 w-4" /> Open project file</Button><input ref={file} hidden type="file" accept=".json" onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = ''; }} /><Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> New carousel</Button></>} />
      {list.error && <Alert tone="red">{list.error}</Alert>}
      {!list.data && !list.error && <div className="grid grid-cols-2 gap-5 md:grid-cols-4 xl:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="aspect-[4/5]" />)}</div>}
      {list.data?.designs.length === 0 && <Empty icon={<GalleryHorizontalEnd />} title="No carousels yet" action={write && <Button onClick={() => setCreating(true)}>New carousel</Button>}>Give a topic and get finished slides in your brand. You can change everything after.</Empty>}
      <div className="grid grid-cols-2 gap-x-5 gap-y-7 md:grid-cols-4 xl:grid-cols-5">
        {list.data?.designs.map((d) => (
          <div key={d.id} className="group relative">
            <Link href={`/carousels/${d.id}`} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
              <span className="flex aspect-[4/5] items-center justify-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 transition group-hover:border-brand-400 dark:border-ink-700 dark:bg-ink-900">
                {d.thumbUrl ? <img src={d.thumbUrl} alt="" loading="lazy" className="max-h-full max-w-full" /> : <CoverFrom base={base!} id={d.id} />}{/* eslint-disable-line @next/next/no-img-element */}
              </span>
              <span dir="auto" className="mt-2 block truncate text-sm font-medium">{d.name}</span>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">{d.slides} slides, changed {timeAgo(d.updatedAt)}</span>
            </Link>
            {write && <button type="button" onClick={() => archive(d)} className="absolute right-2 top-2 hidden rounded-md bg-ink-900/85 px-2 py-1 text-xs text-white group-focus-within:block group-hover:block">Archive</button>}
          </div>
        ))}
      </div>
      {creating && t.data && base && <NewCarousel t={t.data} base={base} onClose={() => setCreating(false)} />}
    </div>
  );
}

/** Draws the first slide of a design that has no saved preview yet. */
function CoverFrom({ base, id }: { base: string; id: string }) {
  const d = useApi<{ design: { doc: Doc }; media: Record<string, string> }>(`${base}/designs/${id}`);
  return d.data ? <SlideView doc={d.data.design.doc} media={d.data.media} className="w-full" /> : null;
}
