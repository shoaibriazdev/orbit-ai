import { create } from 'zustand';
import { uid, type Doc, type El, type Slide } from '@aisos/design';

const LIMIT = 100;
interface EditorState {
  doc: Doc | null;
  index: number;
  sel: string[];
  past: Doc[];
  future: Doc[];
  /** Goes up with every change; autosave compares it with the last saved number. */
  rev: number;
  lastKey: string;
  lastAt: number;
  open: (doc: Doc) => void;
  go: (i: number) => void;
  select: (ids: string[]) => void;
  /** One undo step. Changes with the same key in quick succession (typing, a slider) are joined into one step. */
  change: (fn: (d: Doc) => Doc, key?: string) => void;
  /** Start of a drag: the state to come back to with undo. Follow with `live`. */
  begin: () => void;
  live: (fn: (d: Doc) => Doc) => void;
  undo: () => void;
  redo: () => void;
}

export const useEditor = create<EditorState>((set, get) => ({
  doc: null, index: 0, sel: [], past: [], future: [], rev: 0, lastKey: '', lastAt: 0,
  open: (doc) => set({ doc, index: 0, sel: [], past: [], future: [], rev: 0, lastKey: '' }),
  go: (i) => set((s) => ({ index: Math.max(0, Math.min(i, (s.doc?.slides.length ?? 1) - 1)), sel: [] })),
  select: (ids) => set({ sel: ids }),
  change: (fn, key = '') => {
    const s = get();
    if (!s.doc) return;
    const next = fn(s.doc);
    if (next === s.doc) return;
    const join = key !== '' && key === s.lastKey && Date.now() - s.lastAt < 900;
    set({ doc: next, past: join ? s.past : [...s.past.slice(-LIMIT + 1), s.doc], future: [], rev: s.rev + 1, lastKey: key, lastAt: Date.now(), index: Math.min(s.index, next.slides.length - 1) });
  },
  begin: () => set((s) => (s.doc ? { past: [...s.past.slice(-LIMIT + 1), s.doc], future: [], lastKey: '' } : s)),
  live: (fn) => set((s) => (s.doc ? { doc: fn(s.doc), rev: s.rev + 1 } : s)),
  undo: () => set((s) => (s.doc && s.past.length ? { doc: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.doc, ...s.future], rev: s.rev + 1, sel: [], lastKey: '', index: Math.min(s.index, s.past[s.past.length - 1].slides.length - 1) } : s)),
  redo: () => set((s) => (s.doc && s.future.length ? { doc: s.future[0], future: s.future.slice(1), past: [...s.past, s.doc], rev: s.rev + 1, sel: [], lastKey: '', index: Math.min(s.index, s.future[0].slides.length - 1) } : s)),
}));

export const mapSlide = (d: Doc, i: number, fn: (s: Slide) => Slide): Doc => ({ ...d, slides: d.slides.map((s, j) => (j === i ? fn(s) : s)) });
export const mapEls = (d: Doc, i: number, ids: string[], fn: (e: El) => El): Doc => mapSlide(d, i, (s) => ({ ...s, els: s.els.map((e) => (ids.includes(e.id) ? fn(e) : e)) }));
/** Copies with new ids. Groups get a new id too, so the copy moves on its own. */
export function cloneEls(els: El[], dx = 0): El[] {
  const groups = new Map<string, string>();
  return els.map((e) => ({ ...e, id: uid(), x: e.x + dx, y: e.y + dx, ...(e.group ? { group: groups.get(e.group) ?? (groups.set(e.group, uid()), groups.get(e.group)!) } : {}) }));
}
export const cloneSlide = (s: Slide): Slide => ({ ...s, id: uid(), els: cloneEls(s.els) });
/** Clicking one part of a group selects the whole group. */
export const withGroup = (s: Slide, id: string): string[] => { const g = s.els.find((e) => e.id === id)?.group; return g ? s.els.filter((e) => e.group === g).map((e) => e.id) : [id]; };

export type AlignTo = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
/** One element lines up with the slide; several line up with each other. */
export function alignEls(d: Doc, i: number, ids: string[], to: AlignTo): Doc {
  const els = d.slides[i].els.filter((e) => ids.includes(e.id));
  const one = els.length === 1 || (els[0]?.group && els.every((e) => e.group === els[0].group));
  const box = { l: Math.min(...els.map((e) => e.x)), t: Math.min(...els.map((e) => e.y)), r: Math.max(...els.map((e) => e.x + e.w)), b: Math.max(...els.map((e) => e.y + e.h)) };
  const dx = to === 'left' ? -box.l : to === 'center' ? (d.width - box.l - box.r) / 2 : to === 'right' ? d.width - box.r : 0;
  const dy = to === 'top' ? -box.t : to === 'middle' ? (d.height - box.t - box.b) / 2 : to === 'bottom' ? d.height - box.b : 0;
  return mapEls(d, i, ids, (e) => {
    if (one) return { ...e, x: e.x + dx, y: e.y + dy };
    switch (to) {
      case 'left': return { ...e, x: box.l };
      case 'center': return { ...e, x: (box.l + box.r - e.w) / 2 };
      case 'right': return { ...e, x: box.r - e.w };
      case 'top': return { ...e, y: box.t };
      case 'middle': return { ...e, y: (box.t + box.b - e.h) / 2 };
      case 'bottom': return { ...e, y: box.b - e.h };
    }
  });
}
export function distribute(d: Doc, i: number, ids: string[], axis: 'x' | 'y'): Doc {
  const size = axis === 'x' ? 'w' : 'h';
  const els = d.slides[i].els.filter((e) => ids.includes(e.id)).sort((a, b) => a[axis] - b[axis]);
  if (els.length < 3) return d;
  const start = els[0][axis], end = els[els.length - 1][axis] + els[els.length - 1][size];
  const gap = (end - start - els.reduce((n, e) => n + e[size], 0)) / (els.length - 1);
  const at = new Map<string, number>();
  let p = start;
  for (const e of els) { at.set(e.id, p); p += e[size] + gap; }
  return mapEls(d, i, ids, (e) => ({ ...e, [axis]: at.get(e.id)! }));
}
export function reorder(d: Doc, i: number, ids: string[], how: 'front' | 'back' | 'up' | 'down'): Doc {
  return mapSlide(d, i, (s) => {
    const on = s.els.filter((e) => ids.includes(e.id)), off = s.els.filter((e) => !ids.includes(e.id));
    if (how === 'front') return { ...s, els: [...off, ...on] };
    if (how === 'back') return { ...s, els: [...on, ...off] };
    const els = [...s.els];
    const order = how === 'up' ? els.map((_, k) => els.length - 1 - k) : els.map((_, k) => k);
    for (const k of order) {
      const to = how === 'up' ? k + 1 : k - 1;
      if (ids.includes(els[k].id) && els[to] && !ids.includes(els[to].id)) [els[k], els[to]] = [els[to], els[k]];
    }
    return { ...s, els };
  });
}
