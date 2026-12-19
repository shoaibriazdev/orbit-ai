'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, CloudOff, Copy, Download, Eye, EyeOff, Film, Grid3x3, History, Layers, LayoutTemplate, Loader2, Lock, Magnet, Minus, Palette, Plus, Redo2, Send, Shapes, Smartphone, Sparkles, Trash2, Undo2, Unlock, ImageIcon } from 'lucide-react';
import { buildCarousel, buildSlide, extractContent, ICON_NAMES, ICONS, resizeDoc, SIZES, TEMPLATES, themeFromBrand, TOKENS, uid, type BrandInput, type Doc, type El, type SlideContent } from '@aisos/design';
import { api, ApiError, timeAgo, upload } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { MediaPicker, type Asset } from '../media-picker';
import { Alert, ask, Button, cn, Field, IconButton, Input, Modal, Select, Skeleton, Textarea, toast, toastError } from '../ui';
import Canvas from './canvas';
import { cloneEls, cloneSlide, mapEls, mapSlide, useEditor } from './editor-store';
import { download, exportFile, safeName, slideBlobs, type ExportKind } from './export';
import { registerFonts, type CustomFont } from './fonts';
import { FontOptions, Inspector } from './inspector';
import { slideBlob } from './slide-stage';
import { SlideView } from './slide-view';

interface Loaded { design: { id: string; name: string; version: number; workspaceId: string; doc: Doc }; brand: BrandInput; media: Record<string, string>; fonts: CustomFont[] }
type Panel = 'template' | 'add' | 'picture' | 'brand' | 'layers';
const PANELS: { id: Panel; label: string; icon: typeof Layers }[] = [{ id: 'template', label: 'Templates', icon: LayoutTemplate }, { id: 'add', label: 'Elements', icon: Shapes }, { id: 'picture', label: 'Pictures', icon: ImageIcon }, { id: 'brand', label: 'Brand', icon: Palette }, { id: 'layers', label: 'Layers', icon: Layers }];

export function CarouselEditor({ data, postId }: { data: Loaded; postId: string | null }) {
  const { orgId, can } = useSession();
  const { doc, index, sel, past, future, rev, open, go, select, change, undo, redo } = useEditor();
  const ws = data.design.workspaceId;
  const base = `/orgs/${orgId}/workspaces/${ws}`;
  const readOnly = !can('design.write');
  const [name, setName] = useState(data.design.name);
  const [media, setMedia] = useState(data.media);
  const [panel, setPanel] = useState<Panel | null>('template');
  const [fit, setFit] = useState(0.4);
  const [zoom, setZoom] = useState<number | null>(null);
  const [snapOn, setSnap] = useState(true);
  const [gridOn, setGrid] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [pick, setPick] = useState<{ replace: string | null } | null>(null);
  const [dialog, setDialog] = useState<'preview' | 'versions' | 'size' | 'video' | null>(null);
  const [menu, setMenu] = useState(false);
  const [state, setState] = useState<'saved' | 'dirty' | 'saving' | 'failed' | 'conflict'>('saved');
  const [drag, setDrag] = useState<number | null>(null);
  const version = useRef(data.design.version);
  const savedRev = useRef(0);
  const saving = useRef<Promise<boolean> | null>(null);
  const thumbAt = useRef(0);
  const clip = useRef<El[]>([]);
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => { registerFonts(data.fonts); open(data.design.doc); }, [data, open]);
  useEffect(() => {
    const el = area.current;
    if (!el || !doc) return;
    const o = new ResizeObserver(([e]) => setFit(Math.max(0.08, Math.min((e.contentRect.width - 64) / doc.width, (e.contentRect.height - 64) / doc.height))));
    o.observe(el);
    return () => o.disconnect();
  }, [doc?.width, doc?.height, !!doc]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Saving ----------
  const save = useCallback(async (checkpoint = false): Promise<boolean> => {
    if (saving.current) await saving.current;
    const s = useEditor.getState();
    if (!s.doc || readOnly || (s.rev === savedRev.current && !checkpoint)) return true;
    const at = s.rev, d = s.doc;
    setState('saving');
    const job = (async () => {
      try {
        const r = await api<{ design: { version: number } }>(`${base}/designs/${data.design.id}`, { method: 'PUT', body: { doc: d, version: version.current, checkpoint } });
        version.current = r.design.version; savedRev.current = at;
        setState(useEditor.getState().rev === at ? 'saved' : 'dirty');
        if (Date.now() - thumbAt.current > 60_000) {
          thumbAt.current = Date.now();
          void slideBlob(d, 0, media, { width: 480, type: 'image/jpeg', quality: 0.8 }).then(async (b) => {
            const f = new FormData(); f.append('tags', '_thumb'); f.append('origin', 'export'); f.append('file', b, 'thumb.jpg');
            const a = await upload<{ asset: Asset }>(`${base}/media`, f);
            if (saving.current) await saving.current;
            await api(`${base}/designs/${data.design.id}`, { method: 'PUT', body: { version: version.current, thumbAssetId: a.asset.id } });
          }).catch(() => { thumbAt.current = 0; }); // the preview picture is only a convenience; the design itself is saved
        }
        return true;
      } catch (e) { setState(e instanceof ApiError && e.code === 'VERSION' ? 'conflict' : 'failed'); return false; } finally { saving.current = null; }
    })();
    saving.current = job;
    return job;
  }, [base, data.design.id, media, readOnly]);
  useEffect(() => {
    if (!rev || rev === savedRev.current || readOnly) return;
    setState((s) => (s === 'conflict' ? s : 'dirty'));
    const t = setTimeout(() => { if (state !== 'conflict') void save(); }, 1500);
    return () => clearTimeout(t);
  }, [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (useEditor.getState().rev !== savedRev.current) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); void save(); };
  }, [save]);

  // ---------- Elements ----------
  const add = useCallback((e: Omit<El, 'id'>) => { const el = { ...e, id: uid() } as El; change((d) => mapSlide(d, useEditor.getState().index, (s) => ({ ...s, els: [...s.els, el] }))); select([el.id]); }, [change, select]);
  const placeImage = (a: Asset, replace: string | null) => {
    setMedia((m) => ({ ...m, [a.id]: a.url }));
    if (replace) { change((d) => mapEls(d, index, [replace], (e) => ({ ...e, assetId: a.id }) as El)); return; }
    const w = doc!.width * 0.6, h = a.width && a.height ? w * (a.height / a.width) : w;
    add({ t: 'image', x: (doc!.width - w) / 2, y: (doc!.height - Math.min(h, doc!.height * 0.7)) / 2, w, h: Math.min(h, doc!.height * 0.7), assetId: a.id, fit: 'cover', name: 'Picture' } as any);
  };
  const cut = async (id: string) => {
    const e = doc!.slides[index].els.find((x) => x.id === id);
    if (e?.t !== 'image' || !e.assetId) return;
    setBusy('cut');
    try { placeImage((await api<{ asset: Asset }>(`${base}/images/${e.assetId}/edit`, { body: { removeBackground: {}, format: 'png' } })).asset, id); } catch (err) { toastError(err); } finally { setBusy(null); }
  };
  const addSlide = (kind: SlideContent['kind'] | 'blank') => {
    const tpl = TEMPLATES.find((t) => t.id === doc!.templateId) ?? TEMPLATES[0];
    const c: SlideContent = { kind: kind === 'blank' ? 'point' : kind, title: 'Write the point here', body: 'Explain it in one or two short sentences.', icon: 'lightbulb', ...(kind === 'list' ? { items: ['First item', 'Second item', 'Third item'], body: undefined } : {}) };
    const s = kind === 'blank' ? { id: uid(), bg: '@light', els: [] } : buildSlide(tpl, doc!.theme, c, index + 1, doc!.slides.length + 1, doc!.width, doc!.height, '');
    change((d) => ({ ...d, slides: [...d.slides.slice(0, index + 1), s, ...d.slides.slice(index + 1)] }));
    go(index + 1);
  };
  const moveSlide = (from: number, to: number) => { if (from === to || to < 0 || to >= doc!.slides.length) return; change((d) => { const s = [...d.slides]; s.splice(to, 0, s.splice(from, 1)[0]); return { ...d, slides: s }; }); go(to); };
  const removeSlide = (i: number) => { if (doc!.slides.length > 1) change((d) => ({ ...d, slides: d.slides.filter((_, j) => j !== i) })); };
  const useTemplate = async (id: string) => {
    if (id === doc!.templateId && past.length === 0) return;
    if ((await ask({ title: 'Change the template?', confirm: 'Change template', body: <p>Your headlines and text stay. Shapes, pictures and elements you added yourself are replaced. You can undo this.</p> })) === null) return;
    const next = buildCarousel(extractContent(doc!), id, data.brand, { w: doc!.width, h: doc!.height });
    change(() => ({ ...next, theme: { ...next.theme, colors: doc!.theme.colors, ...(next.theme.rtl ? {} : { head: doc!.theme.head, body: doc!.theme.body }) } }));
    select([]);
  };
  const applyBrand = () => {
    change((d) => ({ ...d, theme: themeFromBrand(data.brand, d.slides.flatMap((s) => s.els.map((e) => (e.t === 'text' ? e.text : ''))).join(' ')), slides: d.slides.map((s) => ({ ...s, els: s.els.map((e) => (e.t === 'image' && e.logo ? { ...e, assetId: null } : e)) })) }));
    toast('The current brand kit is on every slide');
  };

  // ---------- Keyboard ----------
  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t.closest('input, textarea, select, dialog, [contenteditable]')) return;
      const s = useEditor.getState(), mod = ev.ctrlKey || ev.metaKey, k = ev.key.toLowerCase();
      if (!s.doc) return;
      const els = s.doc.slides[s.index].els.filter((e) => s.sel.includes(e.id));
      const free = els.filter((e) => !e.locked).map((e) => e.id);
      const stop = () => ev.preventDefault();
      if (mod && k === 's') { stop(); void save(true).then((ok) => ok && toast('Version saved')); return; }
      if (readOnly) return;
      if (mod && k === 'z') { stop(); ev.shiftKey ? s.redo() : s.undo(); } else if (mod && k === 'y') { stop(); s.redo(); }
      else if (mod && k === 'a') { stop(); s.select(s.doc.slides[s.index].els.filter((e) => !e.locked && !e.hidden).map((e) => e.id)); }
      else if (mod && k === 'c' && els.length) clip.current = els;
      else if (mod && k === 'v' && clip.current.length) { stop(); const c = cloneEls(clip.current, 24); clip.current = c; s.change((d) => mapSlide(d, s.index, (x) => ({ ...x, els: [...x.els, ...c] }))); s.select(c.map((e) => e.id)); }
      else if (mod && k === 'd' && els.length) { stop(); const c = cloneEls(els, 24); s.change((d) => mapSlide(d, s.index, (x) => ({ ...x, els: [...x.els, ...c] }))); s.select(c.map((e) => e.id)); }
      else if (mod && k === 'g' && els.length) { stop(); const g = ev.shiftKey ? undefined : uid(); s.change((d) => mapEls(d, s.index, s.sel, (e) => ({ ...e, group: g }))); }
      else if ((k === 'delete' || k === 'backspace') && free.length) { stop(); s.change((d) => mapSlide(d, s.index, (x) => ({ ...x, els: x.els.filter((e) => !free.includes(e.id)) }))); s.select([]); }
      else if (k.startsWith('arrow') && free.length) { stop(); const n = ev.shiftKey ? 20 : 2, dx = k === 'arrowleft' ? -n : k === 'arrowright' ? n : 0, dy = k === 'arrowup' ? -n : k === 'arrowdown' ? n : 0; s.change((d) => mapEls(d, s.index, free, (e) => ({ ...e, x: e.x + dx, y: e.y + dy })), 'nudge'); }
      else if (k === 'pagedown') { stop(); s.go(s.index + 1); } else if (k === 'pageup') { stop(); s.go(s.index - 1); } else if (k === 'escape') s.select([]);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [save, readOnly]);

  // ---------- Files and posts ----------
  const run = async (id: string, fn: () => Promise<void>) => { setBusy(id); setMenu(false); try { await fn(); } catch (e) { toastError(e); } finally { setBusy(null); } };
  const exportAs = (k: ExportKind) => run('export', async () => { const f = await exportFile(k, doc!, name, media, index); download(f.blob, f.name); });
  const saveSlides = () => run('post', async () => {
    if (!(await save())) throw new Error('Save the design first');
    const ids: string[] = [];
    const blobs = await slideBlobs(doc!, media, 'image/png');
    for (const [i, b] of blobs.entries()) {
      const f = new FormData(); f.append('origin', 'export'); f.append('license', 'Own design'); f.append('tags', 'carousel'); f.append('file', b, `${safeName(name)}-${i + 1}.png`);
      ids.push((await upload<{ asset: Asset }>(`${base}/media`, f)).asset.id);
    }
    const r = postId
      ? await api<{ post: { id: string } }>(`/orgs/${orgId}/posts/${postId}`, { method: 'PATCH', body: { mediaIds: ids, designId: data.design.id, version: (await api<{ post: { version: number } }>(`/orgs/${orgId}/posts/${postId}`)).post.version } })
      : await api<{ post: { id: string } }>(`${base}/posts`, { body: { title: name, contentType: 'carousel', platform: 'instagram', caption: '', mediaIds: ids, designId: data.design.id } });
    toast(postId ? 'The slides are in the post' : 'A draft post with these slides is ready', 'ok', { label: 'Open post', run: () => { location.href = `/content?post=${r.post.id}`; } });
  });

  if (!doc) return <div className="p-8"><Skeleton className="h-[70vh]" /></div>;
  const scale = zoom ?? fit;
  const SAVE = { saved: 'Saved', dirty: 'Not saved yet', saving: 'Saving', failed: 'Not saved', conflict: 'Changed elsewhere' };
  return (
    <div className="flex h-dvh flex-col bg-zinc-100 dark:bg-ink-950">
      <header className="z-20 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-zinc-200 bg-white px-3 py-2 dark:border-ink-700 dark:bg-ink-900">
        <Link href="/carousels" aria-label="Back to carousels" className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-ink-800"><ArrowLeft className="h-4 w-4" /></Link>
        <input aria-label="Design name" disabled={readOnly} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== data.design.name && api(`${base}/designs/${data.design.id}`, { method: 'PUT', body: { name, version: version.current } }).catch(toastError)} className="w-40 truncate rounded-md bg-transparent px-2 py-1 text-sm font-semibold outline-none hover:bg-zinc-100 focus:bg-zinc-100 sm:w-64 dark:hover:bg-ink-800 dark:focus:bg-ink-800" />
        <span role="status" className={cn('flex items-center gap-1.5 text-xs', state === 'failed' || state === 'conflict' ? 'text-red-700 dark:text-red-300' : 'text-zinc-500 dark:text-zinc-400')}>{state === 'saving' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : state === 'saved' ? <Check className="h-3.5 w-3.5" /> : state === 'dirty' ? null : <CloudOff className="h-3.5 w-3.5" />}{SAVE[state]}{state === 'failed' && <button className="font-medium underline" onClick={() => save()}>Try again</button>}</span>
        <div className="mx-auto flex items-center gap-0.5">
          <IconButton label="Undo (Ctrl+Z)" disabled={!past.length} onClick={undo}><Undo2 /></IconButton>
          <IconButton label="Redo (Ctrl+Y)" disabled={!future.length} onClick={redo}><Redo2 /></IconButton>
          <IconButton label="Snap to guides" active={snapOn} onClick={() => setSnap(!snapOn)}><Magnet /></IconButton>
          <IconButton label="Grid" active={gridOn} onClick={() => setGrid(!gridOn)}><Grid3x3 /></IconButton>
          <IconButton label="Zoom out" onClick={() => setZoom(Math.max(0.1, scale / 1.2))}><Minus /></IconButton>
          <button type="button" title="Fit to the window" className="w-12 text-center text-xs tabular-nums text-zinc-600 hover:underline dark:text-zinc-300" onClick={() => setZoom(null)}>{Math.round(scale * 100)}%</button>
          <IconButton label="Zoom in" onClick={() => setZoom(Math.min(2, scale * 1.2))}><Plus /></IconButton>
          <button type="button" className="hidden rounded-md px-2 py-1 text-xs tabular-nums text-zinc-600 hover:bg-zinc-100 md:block dark:text-zinc-300 dark:hover:bg-ink-800" onClick={() => setDialog('size')}>{doc.width} × {doc.height}</button>
        </div>
        <IconButton label="Versions" onClick={() => setDialog('versions')}><History /></IconButton>
        <Button size="sm" variant="ghost" onClick={() => setDialog('preview')}><Smartphone className="h-4 w-4" /> Preview</Button>
        <div className="relative">
          <Button size="sm" variant="secondary" loading={busy === 'export'} aria-expanded={menu} onClick={() => setMenu(!menu)}>{busy !== 'export' && <Download className="h-4 w-4" />} Export <ChevronDown className="h-3.5 w-3.5" /></Button>
          {menu && (
            <>
              <button aria-hidden tabIndex={-1} className="fixed inset-0 z-30 cursor-default" onClick={() => setMenu(false)} />
              <div role="menu" className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-pop dark:border-ink-700 dark:bg-ink-900">
                {([['zip', 'All slides (ZIP of PNG)', 'Instagram, Facebook'], ['pdf', 'PDF document', 'LinkedIn carousel'], ['png', 'This slide as PNG', 'Best quality'], ['jpg', 'This slide as JPG', 'Smaller file'], ['json', 'Project file', 'Open again in Orbit']] as [ExportKind, string, string][]).map(([k, l, h]) => <button key={k} role="menuitem" type="button" onClick={() => exportAs(k)} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-ink-800">{l}<span className="block text-xs text-zinc-500 dark:text-zinc-400">{h}</span></button>)}
                <button role="menuitem" type="button" onClick={() => { setMenu(false); setDialog('video'); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-ink-800"><Film className="h-4 w-4" /> Animated video (MP4)</button>
              </div>
            </>
          )}
        </div>
        {can('content.write') && <Button size="sm" loading={busy === 'post'} onClick={saveSlides}>{busy !== 'post' && <Send className="h-4 w-4" />} {postId ? 'Put in post' : 'Make a post'}</Button>}
      </header>
      {state === 'conflict' && <Alert tone="red" title="This design was changed in another window" action={<Button size="sm" variant="secondary" onClick={() => { savedRev.current = rev; location.reload(); }}>Load the newer version</Button>}>Export the project file first if you want to keep what is on this screen.</Alert>}

      <div className="flex min-h-0 flex-1">
        {!readOnly && (
          <nav aria-label="Tools" className="flex w-16 shrink-0 flex-col gap-1 border-r border-zinc-200 bg-white px-1.5 py-2 dark:border-ink-700 dark:bg-ink-900">
            {PANELS.map((p) => <button key={p.id} type="button" aria-pressed={panel === p.id} onClick={() => setPanel(panel === p.id ? null : p.id)} className={cn('flex flex-col items-center gap-1 rounded-lg py-2 text-[10.5px] font-medium', panel === p.id ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/20 dark:text-brand-200' : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-ink-800')}><p.icon className="h-[18px] w-[18px]" />{p.label}</button>)}
          </nav>
        )}
        {!readOnly && panel && (
          <aside className="scroll-thin absolute bottom-0 left-16 top-14 z-10 w-72 overflow-y-auto border-r border-zinc-200 bg-white p-4 md:static dark:border-ink-700 dark:bg-ink-900">
            {panel === 'template' && <TemplatePanel brand={data.brand} current={doc.templateId} media={media} base={base} onUse={useTemplate} onOwn={(d, m) => { setMedia((x) => ({ ...x, ...m })); change(() => d); select([]); }} onSaveOwn={async () => { const n = await ask({ title: 'Save as your own template', confirm: 'Save template', input: { label: 'Template name', required: true } }); if (n) { try { await api(`${base}/templates`, { body: { name: n.slice(0, 120), doc } }); toast('Template saved'); return true; } catch (e) { toastError(e); } } return false; }} />}
            {panel === 'add' && <AddPanel doc={doc} add={add} />}
            {panel === 'picture' && <PicturePanel base={base} doc={doc} onPlace={(a) => placeImage(a, null)} onPick={() => setPick({ replace: null })} />}
            {panel === 'brand' && <BrandPanel fonts={data.fonts} onApply={applyBrand} />}
            {panel === 'layers' && <LayerPanel />}
          </aside>
        )}
        <main ref={area} className="scroll-thin relative flex min-w-0 flex-1 overflow-auto" onMouseDown={(e) => { if (e.target === e.currentTarget) select([]); }}>
          <div className="m-auto p-8"><Canvas media={media} zoom={scale} snapOn={snapOn} gridOn={gridOn} readOnly={readOnly} /></div>
        </main>
        {!readOnly && <aside aria-label="Properties" className="scroll-thin hidden w-72 shrink-0 overflow-y-auto border-l border-zinc-200 bg-white lg:block dark:border-ink-700 dark:bg-ink-900"><Inspector key={sel.join()} fonts={data.fonts} busy={busy === 'cut'} onReplaceImage={(id) => setPick({ replace: id })} onRemoveBackground={cut} /></aside>}
      </div>

      <footer className="scroll-thin flex shrink-0 items-end gap-2.5 overflow-x-auto border-t border-zinc-200 bg-white px-4 py-2.5 dark:border-ink-700 dark:bg-ink-900">
        {doc.slides.map((s, i) => (
          <div key={s.id} draggable={!readOnly} onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => setDrag(null)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag !== null) moveSlide(drag, i); setDrag(null); }} className={cn('group relative shrink-0', drag === i && 'opacity-40')}>
            <button type="button" aria-label={`Slide ${i + 1}`} aria-current={i === index} onClick={() => go(i)} onKeyDown={(e) => { if (e.altKey && e.key === 'ArrowLeft') moveSlide(i, i - 1); if (e.altKey && e.key === 'ArrowRight') moveSlide(i, i + 1); }} className={cn('block overflow-hidden rounded-md outline-2 outline-offset-2', i === index ? 'outline outline-brand-600' : 'outline-transparent hover:outline hover:outline-zinc-300')} style={{ width: Math.min(96, (84 * doc.width) / doc.height) }}><SlideView doc={doc} index={i} media={media} /></button>
            <span className="mt-1 block text-center text-[11px] tabular-nums text-zinc-500">{i + 1}</span>
            {!readOnly && <div className="absolute right-0.5 top-0.5 hidden gap-0.5 group-focus-within:flex group-hover:flex">
              <button type="button" aria-label={`Duplicate slide ${i + 1}`} title="Duplicate" onClick={() => { change((d) => ({ ...d, slides: [...d.slides.slice(0, i + 1), cloneSlide(d.slides[i]), ...d.slides.slice(i + 1)] })); go(i + 1); }} className="rounded bg-ink-900/85 p-1 text-white hover:bg-ink-900"><Copy className="h-3 w-3" /></button>
              {doc.slides.length > 1 && <button type="button" aria-label={`Delete slide ${i + 1}`} title="Delete" onClick={() => removeSlide(i)} className="rounded bg-ink-900/85 p-1 text-white hover:bg-red-600"><Trash2 className="h-3 w-3" /></button>}
            </div>}
          </div>
        ))}
        {!readOnly && doc.slides.length < 20 && (
          <select aria-label="Add a slide" value="" onChange={(e) => addSlide(e.target.value as any)} className="mb-5 h-16 w-28 shrink-0 cursor-pointer rounded-md border border-dashed border-zinc-300 bg-transparent px-2 text-xs text-zinc-600 dark:border-ink-600 dark:bg-ink-900 dark:text-zinc-300">
            <option value="" disabled>+ Add slide</option><option value="point">Point</option><option value="list">List</option><option value="cta">Last slide</option><option value="blank">Empty</option>
          </select>
        )}
      </footer>

      <MediaPicker open={!!pick} onClose={() => setPick(null)} workspaceId={ws} onPick={(a) => { placeImage(a, pick?.replace ?? null); setPick(null); }} />
      {dialog === 'preview' && <Preview doc={doc} media={media} onClose={() => setDialog(null)} />}
      {dialog === 'size' && <SizeDialog doc={doc} onClose={() => setDialog(null)} onSize={(w, h) => { change((d) => resizeDoc(d, w, h)); setZoom(null); setDialog(null); }} />}
      {dialog === 'versions' && <Versions base={`${base}/designs/${data.design.id}`} onClose={() => setDialog(null)} onSave={async () => { if (await save(true)) toast('Version saved'); }} onRestore={(d) => { change(() => d); setDialog(null); toast('Older version restored. Undo brings the newer one back.'); }} />}
      {dialog === 'video' && <VideoDialog onClose={() => setDialog(null)} make={async (seconds) => {
        const f = new FormData(); f.append('seconds', String(seconds));
        for (const [i, b] of (await slideBlobs(doc, media, 'image/jpeg')).entries()) f.append('slides', b, `${i}.jpg`);
        return (await upload<{ asset: Asset }>(`${base}/designs/${data.design.id}/video`, f)).asset;
      }} />}
    </div>
  );
}

// ---------- Left panels ----------
function TemplatePanel({ brand, current, media, base, onUse, onOwn, onSaveOwn }: { brand: BrandInput; current: string | null; media: Record<string, string>; base: string; onUse: (id: string) => void; onOwn: (d: Doc, m: Record<string, string>) => void; onSaveOwn: () => Promise<boolean> }) {
  const list = useApi<{ designStyle: string; own: { id: string; name: string; doc: Doc }[]; media: Record<string, string> }>(`${base}/templates`);
  const [style, setStyle] = useState<string | null>(null);
  const now = style ?? list.data?.designStyle ?? 'corporate';
  const samples = useMemo(() => TEMPLATES.filter((t) => t.style === now).map((t) => ({ t, doc: buildCarousel({ title: t.name, slides: [{ kind: 'cover', title: t.name, body: t.use }] }, t.id, brand, { w: 1080, h: 1350 }) })), [now, brand]);
  return (
    <div className="space-y-4">
      <Select aria-label="Template family" className="h-9" value={now} onChange={(e) => setStyle(e.target.value)}><option value="corporate">Corporate and calm</option><option value="authority">Bold and expert</option><option value="news">News and magazine</option><option value="own">Your templates ({list.data?.own.length ?? 0})</option></Select>
      {now === 'own' ? (
        <>
          <Button size="sm" variant="secondary" onClick={async () => { if (await onSaveOwn()) await list.reload(); }}>Save this design as a template</Button>
          {list.data?.own.length === 0 && <p className="text-[13px] text-zinc-500 dark:text-zinc-400">Save a design here to reuse it for this company.</p>}
          <div className="grid grid-cols-2 gap-3">{list.data?.own.map((t) => <button key={t.id} type="button" onClick={() => onOwn({ ...t.doc, slides: t.doc.slides.map(cloneSlide) }, list.data!.media)} className="text-left"><SlideView doc={t.doc} media={{ ...media, ...list.data!.media }} className="overflow-hidden rounded-md border border-zinc-200 dark:border-ink-700" /><span className="mt-1 block truncate text-xs">{t.name}</span></button>)}</div>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-3">{samples.map(({ t, doc }) => <button key={t.id} type="button" onClick={() => onUse(t.id)} className="text-left"><SlideView hints doc={doc} media={media} className={cn('overflow-hidden rounded-md border transition hover:border-brand-500', current === t.id ? 'border-brand-600 ring-2 ring-brand-500/40' : 'border-zinc-200 dark:border-ink-700')} /><span className="mt-1 block truncate text-xs font-medium">{t.name}</span><span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">{t.use}</span></button>)}</div>
      )}
    </div>
  );
}

function AddPanel({ doc, add }: { doc: Doc; add: (e: Omit<El, 'id'>) => void }) {
  const [q, setQ] = useState('');
  const k = Math.min(doc.width, doc.height) / 1080, W = doc.width, H = doc.height;
  const at = (w: number, h: number) => ({ x: (W - w * k) / 2, y: (H - h * k) / 2, w: w * k, h: h * k });
  const text = (label: string, o: object, w: number, h: number) => <button key={label} type="button" onClick={() => add({ t: 'text', text: label, font: '@body', size: 36 * k, weight: 400, color: '@text', align: doc.theme.rtl ? 'right' : 'left', lh: doc.theme.rtl ? 2 : 1.35, fit: true, ...at(w, h), ...o } as any)} className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-left hover:border-brand-500 dark:border-ink-700" style={{ fontSize: label === 'Headline' ? 20 : label === 'Subheading' ? 16 : 13, fontWeight: label === 'Body text' ? 400 : 700 }}>{label}</button>;
  const shape = (label: string, e: object, d: React.ReactNode) => <button key={label} type="button" aria-label={label} title={label} onClick={() => add(e as any)} className="flex aspect-square items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:border-brand-500 dark:border-ink-700 dark:text-zinc-300"><svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor">{d}</svg></button>;
  return (
    <div className="space-y-5">
      <div className="space-y-2"><h3 className="text-[13px] font-semibold">Text</h3>
        {text('Headline', { size: 84 * k, weight: 800, font: '@head', lh: doc.theme.rtl ? 1.9 : 1.1 }, 860, 220)}{text('Subheading', { size: 52 * k, weight: 700, font: '@head' }, 820, 140)}{text('Body text', {}, 760, 160)}
        <button type="button" onClick={() => add({ t: 'text', text: '{n} / {total}', font: '@body', size: 28 * k, weight: 600, color: '@muted', align: 'center', lh: 1.2, ...at(160, 44) } as any)} className="text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-300">Slide number that counts itself</button>
      </div>
      <div><h3 className="mb-2 text-[13px] font-semibold">Shapes</h3><div className="grid grid-cols-4 gap-2">
        {shape('Rectangle', { t: 'rect', fill: '@primary', r: 0, ...at(420, 280) }, <rect x="3" y="6" width="18" height="12" />)}
        {shape('Rounded box', { t: 'rect', fill: '@tint', r: 32 * k, ...at(520, 320) }, <rect x="3" y="6" width="18" height="12" rx="4" />)}
        {shape('Circle', { t: 'ellipse', fill: '@accent', ...at(320, 320) }, <circle cx="12" cy="12" r="9" />)}
        {shape('Ring', { t: 'ellipse', stroke: '@primary', sw: 14 * k, ...at(320, 320) }, <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2.5" />)}
        {shape('Line', { t: 'line', stroke: '@text', sw: 5 * k, ...at(520, 0) }, <rect x="3" y="11" width="18" height="2" />)}
        {shape('Arrow', { t: 'line', stroke: '@primary', sw: 7 * k, arrow: true, ...at(420, 0) }, <path d="M3 11h13V7l6 5-6 5v-4H3z" />)}
        {shape('Triangle', { t: 'path', d: 'M50 0L100 100H0Z', vb: [100, 100], fill: '@primary', ...at(320, 300) }, <path d="M12 3l10 18H2z" />)}
        {shape('Gradient panel', { t: 'rect', fill: { type: 'linear', from: '@dark/0', to: '@dark', angle: 90 }, x: 0, y: H / 2, w: W, h: H / 2 }, <path d="M3 3h18v18H3z" opacity=".5" />)}
      </div></div>
      <div><h3 className="mb-2 text-[13px] font-semibold">Icons</h3><Input aria-label="Search icons" className="mb-2 h-9" placeholder="Search icons" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="grid grid-cols-5 gap-1.5">{ICON_NAMES.filter((n) => n.includes(q.trim().toLowerCase().replace(/\s+/g, '-'))).map((n) => <button key={n} type="button" aria-label={n} title={n} onClick={() => add({ t: 'path', d: ICONS[n], vb: [24, 24], stroke: '@primary', sw: 1.75, icon: n, name: `Icon: ${n}`, ...at(160, 160) } as any)} className="flex aspect-square items-center justify-center rounded-md text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-ink-800"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[n]} /></svg></button>)}</div></div>
      <button type="button" onClick={() => add({ t: 'image', logo: 'auto', assetId: null, fit: 'contain', name: 'Logo', ...at(300, 100) } as any)} className="text-[13px] font-medium text-brand-700 hover:underline dark:text-brand-300">Add the company logo</button>
    </div>
  );
}

function PicturePanel({ base, doc, onPlace, onPick }: { base: string; doc: Doc; onPlace: (a: Asset) => void; onPick: () => void }) {
  const { can } = useSession();
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const { index } = useEditor();
  const make = async () => {
    setBusy(true);
    const s = Math.min(1, 1400 / Math.max(doc.width, doc.height));
    try { onPlace((await api<{ asset: Asset }>(`${base}/images/generate`, { body: { prompt, width: Math.max(256, Math.round(doc.width * s)), height: Math.max(256, Math.round(doc.height * 0.6 * s)), style: 'photo' } })).asset); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-5">
      <div><h3 className="mb-2 text-[13px] font-semibold">Library and free pictures</h3><Button variant="secondary" className="w-full" onClick={onPick}><ImageIcon className="h-4 w-4" /> Choose a picture</Button></div>
      {can('media.upload') && <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void make(); }}><h3 className="text-[13px] font-semibold">Make a picture with AI</h3><Textarea aria-label="Describe the picture" required minLength={3} placeholder="For example: a tidy clinic front desk, morning light" value={prompt} onChange={(e) => setPrompt(e.target.value)} /><Button type="submit" variant="ai" className="w-full" loading={busy}>{!busy && <Sparkles className="h-4 w-4" />} Make picture</Button></form>}
      <p className="text-xs text-zinc-500 dark:text-zinc-400">New pictures are placed on slide {index + 1}.</p>
    </div>
  );
}

function BrandPanel({ fonts, onApply }: { fonts: CustomFont[]; onApply: () => void }) {
  const { doc, change } = useEditor();
  const th = doc!.theme;
  const names: Partial<Record<(typeof TOKENS)[number], string>> = { primary: 'Primary', accent: 'Accent', dark: 'Dark', tint: 'Light tint', text: 'Text', muted: 'Soft text', onPrimary: 'Text on primary', onAccent: 'Text on accent' };
  return (
    <div className="space-y-5">
      <p className="text-[13px] text-zinc-600 dark:text-zinc-400">Changes here reach every slide at once.</p>
      <Button variant="secondary" className="w-full" onClick={onApply}>Use the current brand kit</Button>
      <div className="space-y-2">{Object.entries(names).map(([k, l]) => <label key={k} className="flex items-center justify-between text-sm">{l}<input type="color" value={th.colors[k as 'primary']} onChange={(e) => change((d) => ({ ...d, theme: { ...d.theme, colors: { ...d.theme.colors, [k]: e.target.value } } }), `theme-${k}`)} className="h-8 w-12 cursor-pointer rounded-md border border-zinc-200 bg-transparent p-0.5 dark:border-ink-700" /></label>)}</div>
      {(['head', 'body'] as const).map((k) => <Field key={k} label={k === 'head' ? 'Heading font' : 'Text font'}><Select value={th[k]} onChange={(e) => change((d) => ({ ...d, theme: { ...d.theme, [k]: e.target.value } }))}><FontOptions custom={fonts} /></Select></Field>)}
      <p className="text-xs text-zinc-500 dark:text-zinc-400">To use your own font, upload a WOFF2, TTF or OTF file in the <Link className="underline" href="/media">Media Library</Link>, then open this design again.</p>
      <Field label="Name on each slide"><Input value={th.handle} onChange={(e) => { const v = e.target.value; change((d) => ({ ...d, theme: { ...d.theme, handle: v }, slides: d.slides.map((s) => ({ ...s, els: s.els.map((x) => (x.t === 'text' && x.role === 'handle' ? { ...x, text: v || ' ' } : x)) })) }), 'handle'); }} /></Field>
    </div>
  );
}

function LayerPanel() {
  const { doc, index, sel, select, change } = useEditor();
  const [drag, setDrag] = useState<string | null>(null);
  const els = [...doc!.slides[index].els].reverse();
  const label = (e: El) => (e.t === 'text' ? e.text.slice(0, 40) || 'Text' : e.name ?? { rect: 'Rectangle', ellipse: 'Circle', line: 'Line', path: 'Shape', image: 'Picture' }[e.t]);
  const drop = (on: string) => { if (!drag || drag === on) return; change((d) => mapSlide(d, index, (s) => { const list = [...s.els].reverse(), from = list.findIndex((e) => e.id === drag), to = list.findIndex((e) => e.id === on); list.splice(to, 0, list.splice(from, 1)[0]); return { ...s, els: list.reverse() }; })); };
  return (
    <div><p className="mb-2 text-xs text-zinc-500 dark:text-zinc-400">The top of the list is in front. Drag to change the order.</p>
      <ul className="space-y-0.5">{els.map((e) => (
        <li key={e.id} draggable onDragStart={() => setDrag(e.id)} onDragOver={(ev) => ev.preventDefault()} onDrop={() => { drop(e.id); setDrag(null); }} className={cn('flex items-center rounded-md pl-2', sel.includes(e.id) ? 'bg-brand-50 dark:bg-brand-500/20' : 'hover:bg-zinc-100 dark:hover:bg-ink-800', e.group && 'border-l-2 border-ai-400')}>
          <button type="button" dir="auto" onClick={(ev) => select(ev.shiftKey ? [...sel, e.id] : [e.id])} className={cn('min-w-0 flex-1 truncate py-1.5 text-left text-[13px]', e.hidden && 'opacity-50')}>{label(e)}</button>
          <IconButton label={e.hidden ? 'Show' : 'Hide'} className="h-7 w-7" onClick={() => change((d) => mapEls(d, index, [e.id], (x) => ({ ...x, hidden: !x.hidden })))}>{e.hidden ? <EyeOff /> : <Eye />}</IconButton>
          <IconButton label={e.locked ? 'Unlock' : 'Lock'} className="h-7 w-7" onClick={() => change((d) => mapEls(d, index, [e.id], (x) => ({ ...x, locked: !x.locked })))}>{e.locked ? <Lock /> : <Unlock />}</IconButton>
        </li>))}</ul>
      {els.length === 0 && <p className="text-[13px] text-zinc-500">This slide is empty.</p>}
    </div>
  );
}

// ---------- Dialogs ----------
function Preview({ doc, media, onClose }: { doc: Doc; media: Record<string, string>; onClose: () => void }) {
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  return (
    <Modal open onClose={onClose} title="On a phone" size="sm">
      <div className="mx-auto w-[300px] overflow-hidden rounded-[2rem] border-8 border-ink-900 bg-white dark:border-ink-700">
        <div ref={strip} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))} className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]">{doc.slides.map((s, i) => <div key={s.id} className="w-full shrink-0 snap-center"><SlideView doc={doc} index={i} media={media} /></div>)}</div>
        <div className="flex justify-center gap-1.5 py-3">{doc.slides.map((s, i) => <button key={s.id} type="button" aria-label={`Go to slide ${i + 1}`} onClick={() => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: 'smooth' })} className={cn('h-1.5 rounded-full transition-all', i === at ? 'w-4 bg-brand-600' : 'w-1.5 bg-zinc-300')} />)}</div>
      </div>
      <p className="mt-3 text-center text-[13px] text-zinc-500 dark:text-zinc-400">Swipe or scroll. If you can read it here, people can read it in their feed.</p>
    </Modal>
  );
}

function SizeDialog({ doc, onClose, onSize }: { doc: Doc; onClose: () => void; onSize: (w: number, h: number) => void }) {
  const [w, setW] = useState(doc.width), [h, setH] = useState(doc.height);
  return (
    <Modal open onClose={onClose} title="Page size" size="sm">
      <div className="grid grid-cols-2 gap-2">{SIZES.map((s) => <button key={s.id} type="button" onClick={() => onSize(s.w, s.h)} className={cn('rounded-lg border px-3 py-3 text-left hover:border-brand-500', s.w === doc.width && s.h === doc.height ? 'border-brand-600' : 'border-zinc-200 dark:border-ink-700')}><span className="block text-sm font-medium">{s.name}</span><span className="text-xs tabular-nums text-zinc-500">{s.w} × {s.h}</span></button>)}</div>
      <form className="mt-4 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); onSize(w, h); }}><Field label="Width"><Input type="number" min={200} max={4000} value={w} onChange={(e) => setW(Number(e.target.value))} /></Field><Field label="Height"><Input type="number" min={200} max={4000} value={h} onChange={(e) => setH(Number(e.target.value))} /></Field><Button type="submit" variant="secondary">Use</Button></form>
      <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">Everything moves and scales to the new size. Undo brings the old size back.</p>
    </Modal>
  );
}

function Versions({ base, onClose, onRestore, onSave }: { base: string; onClose: () => void; onRestore: (d: Doc) => void; onSave: () => Promise<void> }) {
  const list = useApi<{ versions: { version: number; created_at: string; name: string | null }[] }>(`${base}/versions`);
  return (
    <Modal open onClose={onClose} title="Versions" size="sm" footer={<Button variant="secondary" onClick={() => onSave().then(list.reload)}>Save a version now</Button>}>
      {list.data?.versions.length === 0 && <p className="text-sm text-zinc-500">No older versions yet. Orbit keeps one every five minutes while you work.</p>}
      <ul className="divide-y divide-zinc-100 dark:divide-ink-800">{list.data?.versions.map((v) => <li key={v.version} className="flex items-center justify-between gap-3 py-2 text-sm"><span>Version {v.version}<span className="block text-xs text-zinc-500">{timeAgo(v.created_at)}{v.name ? `, ${v.name}` : ''}</span></span><Button size="sm" variant="ghost" onClick={() => api<{ doc: Doc }>(`${base}/versions/${v.version}`).then((r) => onRestore(r.doc)).catch(toastError)}>Restore</Button></li>)}</ul>
    </Modal>
  );
}

function VideoDialog({ onClose, make }: { onClose: () => void; make: (seconds: number) => Promise<Asset> }) {
  const [sec, setSec] = useState(3.5);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<Asset | null>(null);
  return (
    <Modal open onClose={onClose} title="Animated video" size="sm" footer={out ? <a href={out.url} download={out.filename}><Button><Download className="h-4 w-4" /> Download MP4</Button></a> : <Button loading={busy} onClick={async () => { setBusy(true); try { setOut(await make(sec)); } catch (e) { toastError(e); } finally { setBusy(false); } }}>Make video</Button>}>
      {out ? <video src={out.url} controls autoPlay muted className="mx-auto max-h-[50dvh] rounded-lg" /> : <><Field label={`Each slide stays for ${sec} seconds`}><input type="range" min={2} max={8} step={0.5} value={sec} onChange={(e) => setSec(Number(e.target.value))} className="w-full accent-brand-600" /></Field><p className="mt-3 text-[13px] text-zinc-600 dark:text-zinc-400">The slides move in from the side. There is no sound, so you can add music in the app where you post it.</p></>}
      {out && <p className="mt-3 text-[13px] text-zinc-600 dark:text-zinc-400">Also saved in the Media Library.</p>}
    </Modal>
  );
}
