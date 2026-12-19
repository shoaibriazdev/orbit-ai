'use client';

import { useState, type ReactNode } from 'react';
import { AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter, AlignLeft, AlignRight, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, ArrowDown, ArrowUp, CaseUpper, Copy, Eraser, Group, Image as ImageIcon, Italic, Lock, Trash2, Ungroup, Unlock } from 'lucide-react';
import { FONTS, paint, TOKENS, uid, type Doc, type El, type Fill, type Paint, type Theme } from '@aisos/design';
import { Button, cn, Field, IconButton, Input, Select, Switch } from '../ui';
import { alignEls, cloneEls, distribute, mapEls, mapSlide, reorder, useEditor, type AlignTo } from './editor-store';
import { customFamily, type CustomFont } from './fonts';

const TOKEN_NAME: Record<string, string> = { primary: 'Primary', accent: 'Accent', dark: 'Dark', light: 'White', tint: 'Light tint', text: 'Text', muted: 'Soft text', onPrimary: 'Text on primary', onAccent: 'Text on accent', onDark: 'Text on dark' };

/** Brand colours first, so a later brand change still reaches this element; then any colour. */
export function PaintPicker({ label, value, theme, onChange, none }: { label: string; value: Paint | undefined; theme: Theme; onChange: (p: Paint | undefined) => void; none?: boolean }) {
  const [base, alpha] = (value ?? '').split('/');
  const join = (b: string, a: string | undefined) => (a && a !== '100' ? `${b}/${a}` : b);
  const hex = base.startsWith('@') ? paint(base, theme)! : base || '#000000';
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-medium text-zinc-700 dark:text-zinc-300">{label}</legend>
      <div className="flex flex-wrap items-center gap-1.5">
        {none && <button type="button" aria-label="No colour" title="No colour" aria-pressed={!value} onClick={() => onChange(undefined)} className={cn('h-7 w-7 rounded-md border border-zinc-300 bg-[linear-gradient(45deg,transparent_46%,#ef4444_47%,#ef4444_53%,transparent_54%)] dark:border-ink-600', !value && 'ring-2 ring-brand-500')} />}
        {TOKENS.filter((t) => !t.startsWith('on')).map((t) => <button key={t} type="button" aria-label={TOKEN_NAME[t]} title={`${TOKEN_NAME[t]} (brand)`} aria-pressed={base === `@${t}`} onClick={() => onChange(join(`@${t}`, alpha))} className={cn('h-7 w-7 rounded-md border border-black/15 dark:border-white/20', base === `@${t}` && 'ring-2 ring-brand-500 ring-offset-1 dark:ring-offset-ink-900')} style={{ background: theme.colors[t] }} />)}
        <input type="color" aria-label="Own colour" title="Own colour" value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#000000'} onChange={(e) => onChange(join(e.target.value, alpha))} className={cn('h-7 w-9 cursor-pointer rounded-md border border-zinc-300 bg-transparent p-0.5 dark:border-ink-600', base.startsWith('#') && 'ring-2 ring-brand-500')} />
      </div>
      {value && <label className="mt-2 flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">Strength<input type="range" min={5} max={100} step={5} value={alpha ?? 100} onChange={(e) => onChange(join(base, e.target.value))} className="flex-1 accent-brand-600" /><span className="w-9 text-right tabular-nums">{alpha ?? 100}%</span></label>}
    </fieldset>
  );
}

export function FillPicker({ label, value, theme, onChange, none }: { label: string; value: Fill | undefined; theme: Theme; onChange: (f: Fill | undefined) => void; none?: boolean }) {
  const grad = value && typeof value === 'object' ? value : null;
  return (
    <div className="space-y-3">
      <Switch label={`${label}: gradient`} checked={!!grad} onChange={(on) => onChange(on ? { type: 'linear', from: typeof value === 'string' ? value : '@primary', to: '@dark', angle: 90 } : grad!.from)} />
      {grad ? (
        <>
          <PaintPicker label="From" value={grad.from} theme={theme} onChange={(from) => onChange({ ...grad, from: from! })} />
          <PaintPicker label="To" value={grad.to} theme={theme} onChange={(to) => onChange({ ...grad, to: to! })} />
          <label className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">Angle<input type="range" min={0} max={360} step={15} value={grad.angle} onChange={(e) => onChange({ ...grad, angle: Number(e.target.value) })} className="flex-1 accent-brand-600" /><span className="w-9 text-right tabular-nums">{grad.angle}°</span></label>
        </>
      ) : <PaintPicker label={label} value={value as Paint | undefined} theme={theme} onChange={onChange} none={none} />}
    </div>
  );
}

export const FontOptions = ({ custom, tokens }: { custom: CustomFont[]; tokens?: boolean }) => (
  <>
    {tokens && <optgroup label="Brand"><option value="@head">Heading font</option><option value="@body">Text font</option></optgroup>}
    {custom.length > 0 && <optgroup label="Your fonts">{custom.map((f) => <option key={f.id} value={customFamily(f)}>{f.family}</option>)}</optgroup>}
    <optgroup label="Included">{FONTS.map((f) => <option key={f}>{f}</option>)}</optgroup>
  </>
);

function Num({ label, value, onChange, step = 1, min }: { label: string; value: number; onChange: (n: number) => void; step?: number; min?: number }) {
  const [text, setText] = useState<string | null>(null);
  return <label className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400"><span className="w-12 shrink-0">{label}</span><Input className="h-8 px-2 text-[13px] tabular-nums" type="number" step={step} min={min} value={text ?? Math.round(value * 100) / 100} onFocus={(e) => setText(e.target.value)} onBlur={() => setText(null)} onChange={(e) => { setText(e.target.value); const n = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(n) && (min === undefined || n >= min)) onChange(n); }} /></label>;
}
const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="space-y-3 border-b border-zinc-200 px-4 py-4 last:border-0 dark:border-ink-700"><h3 className="text-[13px] font-semibold">{title}</h3>{children}</section>;

export function Inspector({ fonts, onReplaceImage, onRemoveBackground, busy }: { fonts: CustomFont[]; onReplaceImage: (id: string) => void; onRemoveBackground: (id: string) => void; busy: boolean }) {
  const { doc, index, sel, change, select } = useEditor();
  const slide = doc!.slides[index];
  const els = slide.els.filter((e) => sel.includes(e.id));
  const th = doc!.theme;
  const set = (p: Partial<El> | ((e: El) => Partial<El>), key?: string) => change((d) => mapEls(d, index, sel, (e) => ({ ...e, ...(typeof p === 'function' ? p(e) : p) }) as El), key);

  if (!els.length) {
    return (
      <Section title={`Slide ${index + 1}`}>
        <FillPicker label="Background" value={slide.bg} theme={th} onChange={(bg) => change((d) => mapSlide(d, index, (s) => ({ ...s, bg: bg ?? '@light' })), 'bg')} />
        <Button size="sm" variant="secondary" onClick={() => change((d) => ({ ...d, slides: d.slides.map((s) => ({ ...s, bg: slide.bg })) }))}>Use on all slides</Button>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">Click something on the slide to change it. Double-click text to type.</p>
      </Section>
    );
  }
  const e = els[0], one = els.length === 1;
  const locked = els.every((x) => x.locked);
  const text = els.every((x) => x.t === 'text') && e.t === 'text' ? e : null;
  const grouped = !!e.group && els.every((x) => x.group === e.group);
  const aligns: [AlignTo, string, ReactNode][] = [['left', 'Left', <AlignStartVertical key="l" />], ['center', 'Centre', <AlignCenterVertical key="c" />], ['right', 'Right', <AlignEndVertical key="r" />], ['top', 'Top', <AlignStartHorizontal key="t" />], ['middle', 'Middle', <AlignCenterHorizontal key="m" />], ['bottom', 'Bottom', <AlignEndHorizontal key="b" />]];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-0.5 border-b border-zinc-200 px-3 py-2 dark:border-ink-700">
        <IconButton label={locked ? 'Unlock' : 'Lock'} active={locked} onClick={() => set({ locked: !locked })}>{locked ? <Lock /> : <Unlock />}</IconButton>
        <IconButton label="Duplicate (Ctrl+D)" onClick={() => { const c = cloneEls(els, 24); change((d) => mapSlide(d, index, (s) => ({ ...s, els: [...s.els, ...c] }))); select(c.map((x) => x.id)); }}><Copy /></IconButton>
        {grouped && !one ? <IconButton label="Ungroup (Ctrl+Shift+G)" onClick={() => set({ group: undefined })}><Ungroup /></IconButton> : <IconButton label="Group (Ctrl+G)" disabled={one} onClick={() => { const g = uid(); set({ group: g }); }}><Group /></IconButton>}
        <IconButton label="Bring forward" onClick={() => change((d) => reorder(d, index, sel, 'up'))}><ArrowUp /></IconButton>
        <IconButton label="Send backward" onClick={() => change((d) => reorder(d, index, sel, 'down'))}><ArrowDown /></IconButton>
        <IconButton label="Delete" className="ml-auto" disabled={locked} onClick={() => { change((d) => mapSlide(d, index, (s) => ({ ...s, els: s.els.filter((x) => !sel.includes(x.id) || x.locked) }))); select([]); }}><Trash2 /></IconButton>
      </div>
      <Section title={one ? 'Align on the slide' : 'Align with each other'}>
        <div className="flex flex-wrap gap-0.5">
          {aligns.map(([k, l, ic]) => <IconButton key={k} label={l} disabled={locked} onClick={() => change((d) => alignEls(d, index, sel, k))}>{ic}</IconButton>)}
          {els.length > 2 && <><IconButton label="Equal space across" onClick={() => change((d) => distribute(d, index, sel, 'x'))}><AlignHorizontalDistributeCenter /></IconButton><IconButton label="Equal space down" onClick={() => change((d) => distribute(d, index, sel, 'y'))}><AlignVerticalDistributeCenter /></IconButton></>}
        </div>
      </Section>
      {text && (
        <Section title="Text">
          {one && <textarea aria-label="Text" dir="auto" value={text.text} onChange={(ev) => set({ text: ev.target.value } as Partial<El>, `text${e.id}`)} className="min-h-20 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-sm outline-none focus:border-brand-500 dark:border-ink-700 dark:bg-ink-900" />}
          <Select aria-label="Font" className="h-9" value={text.font} onChange={(ev) => set({ font: ev.target.value } as Partial<El>)}><FontOptions custom={fonts} tokens /></Select>
          <div className="grid grid-cols-2 gap-2">
            <Num label="Size" min={6} value={text.size} onChange={(size) => set({ size } as Partial<El>, 'size')} />
            <label className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400"><span className="w-12 shrink-0">Weight</span><Select className="h-8 px-2 text-[13px]" value={text.weight} onChange={(ev) => set({ weight: Number(ev.target.value) } as Partial<El>)}>{[400, 500, 600, 700, 800].map((w) => <option key={w}>{w}</option>)}</Select></label>
            <Num label="Line" step={0.05} min={0.7} value={text.lh} onChange={(lh) => set({ lh } as Partial<El>, 'lh')} />
            <Num label="Letter" step={0.5} value={text.ls ?? 0} onChange={(ls) => set({ ls } as Partial<El>, 'ls')} />
          </div>
          <div className="flex flex-wrap gap-0.5">
            {([['left', <AlignLeft key="l" />], ['center', <AlignCenter key="c" />], ['right', <AlignRight key="r" />]] as const).map(([a, ic]) => <IconButton key={a} label={`Text ${a}`} active={text.align === a} onClick={() => set({ align: a } as Partial<El>)}>{ic}</IconButton>)}
            <span className="mx-1 w-px bg-zinc-200 dark:bg-ink-700" />
            <IconButton label="Italic" active={!!text.italic} onClick={() => set({ italic: !text.italic } as Partial<El>)}><Italic /></IconButton>
            <IconButton label="Capital letters" active={!!text.upper} onClick={() => set({ upper: !text.upper } as Partial<El>)}><CaseUpper /></IconButton>
          </div>
          <PaintPicker label="Colour" value={text.color} theme={th} onChange={(color) => set({ color: color ?? '@text' } as Partial<El>, 'color')} />
          <Switch label="Shrink to fit" hint="Long text becomes smaller instead of running over." checked={!!text.fit} onChange={(fit) => set({ fit } as Partial<El>)} />
        </Section>
      )}
      {one && (e.t === 'rect' || e.t === 'ellipse' || e.t === 'path') && (
        <Section title={e.t === 'path' ? 'Icon and shape' : 'Shape'}>
          {(e.t !== 'path' || e.fill) && <FillPicker label="Fill" value={e.fill} theme={th} none onChange={(fill) => set({ fill } as Partial<El>, 'fill')} />}
          <PaintPicker label={e.t === 'path' && !e.fill ? 'Colour' : 'Outline'} value={e.stroke} theme={th} none={e.t !== 'path'} onChange={(stroke) => set({ stroke, ...(stroke && !e.sw ? { sw: 4 } : {}) } as Partial<El>, 'stroke')} />
          <div className="grid grid-cols-2 gap-2">
            {e.stroke && <Num label="Width" min={0} step={0.5} value={e.sw ?? 0} onChange={(sw) => set({ sw } as Partial<El>, 'sw')} />}
            {e.t === 'rect' && <Num label="Corner" min={0} value={e.r ?? 0} onChange={(r) => set({ r } as Partial<El>, 'r')} />}
          </div>
          {e.t !== 'path' && <Switch label="Shadow" checked={!!e.shadow} onChange={(shadow) => set({ shadow } as Partial<El>)} />}
        </Section>
      )}
      {one && e.t === 'line' && (
        <Section title="Line">
          <PaintPicker label="Colour" value={e.stroke} theme={th} onChange={(stroke) => set({ stroke: stroke ?? '@text' } as Partial<El>, 'stroke')} />
          <Num label="Width" min={1} value={e.sw} onChange={(sw) => set({ sw } as Partial<El>, 'sw')} />
          <Switch label="Arrow" checked={!!e.arrow} onChange={(arrow) => set({ arrow } as Partial<El>)} />
          <Switch label="Dashed" checked={!!e.dash?.length} onChange={(on) => set({ dash: on ? [e.sw * 3, e.sw * 3] : undefined } as Partial<El>)} />
        </Section>
      )}
      {one && e.t === 'image' && (
        <Section title={e.logo ? 'Logo' : 'Picture'}>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => onReplaceImage(e.id)}><ImageIcon className="h-4 w-4" /> {e.assetId ? 'Replace' : 'Add picture'}</Button>
            {e.assetId && !e.logo && <Button size="sm" variant="secondary" loading={busy} onClick={() => onRemoveBackground(e.id)}><Eraser className="h-4 w-4" /> Remove plain background</Button>}
          </div>
          <Field label="Fit"><Select className="h-9" value={e.fit} onChange={(ev) => set({ fit: ev.target.value } as Partial<El>)}><option value="cover">Fill the box</option><option value="contain">Show the whole picture</option></Select></Field>
          <Num label="Corner" min={0} value={e.r ?? 0} onChange={(r) => set({ r } as Partial<El>, 'r')} />
        </Section>
      )}
      <Section title="Place and size">
        {one && <div className="grid grid-cols-2 gap-2">
          <Num label="Left" value={e.x} onChange={(x) => set({ x }, 'x')} /><Num label="Top" value={e.y} onChange={(y) => set({ y }, 'y')} />
          <Num label="Width" value={e.w} onChange={(w) => set({ w }, 'w')} /><Num label="Height" value={e.h} onChange={(h) => set({ h }, 'h')} />
          <Num label="Turn" value={e.rot ?? 0} onChange={(rot) => set({ rot }, 'rot')} />
        </div>}
        <label className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">Opacity<input type="range" min={0.05} max={1} step={0.05} value={e.opacity ?? 1} onChange={(ev) => set({ opacity: Number(ev.target.value) }, 'opacity')} className="flex-1 accent-brand-600" /><span className="w-9 text-right tabular-nums">{Math.round((e.opacity ?? 1) * 100)}%</span></label>
        {one && <Button size="sm" variant="ghost" onClick={() => { const copies = (d: Doc) => d.slides.map((s, i) => (i === index ? s : { ...s, els: [...s.els, ...cloneEls([{ ...e, group: undefined }])] })); change((d) => ({ ...d, slides: copies(d) })); }}>Copy to every slide</Button>}
      </Section>
    </div>
  );
}
