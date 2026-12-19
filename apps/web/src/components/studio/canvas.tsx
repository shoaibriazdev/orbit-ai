'use client';

import type Konva from 'konva';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Group, Layer, Line, Rect, Stage, Transformer } from 'react-konva';
import { paint, type Doc, type El, type TextEl } from '@aisos/design';
import { cssFamily, useDocFonts } from './fonts';
import { mapEls, useEditor, withGroup } from './editor-store';
import { Background, clearTextCache, ElNode, fitText, shownText, type Media } from './render';

const GRID = 54;
type Guide = { x?: number; y?: number };

/** Moves a box onto nearby lines: slide edges, middle, margins, other elements, and the grid when it is on. */
function snap(doc: Doc, els: El[], box: { x: number; y: number; w: number; h: number }, reach: number, grid: boolean) {
  const m = 84 * (doc.width / 1080);
  const xs = [0, m, doc.width / 2, doc.width - m, doc.width], ys = [0, m, doc.height / 2, doc.height - m, doc.height];
  for (const e of els) { xs.push(e.x, e.x + e.w / 2, e.x + e.w); ys.push(e.y, e.y + e.h / 2, e.y + e.h); }
  if (grid) { for (let v = GRID; v < doc.width; v += GRID) xs.push(v); for (let v = GRID; v < doc.height; v += GRID) ys.push(v); }
  const near = (edges: number[], lines: number[]) => {
    let best: { d: number; line: number } | null = null;
    for (const line of lines) for (const e of edges) { const d = line - e; if (Math.abs(d) <= reach && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, line }; }
    return best;
  };
  const gx = near([box.x, box.x + box.w / 2, box.x + box.w], xs), gy = near([box.y, box.y + box.h / 2, box.y + box.h], ys);
  return { dx: gx?.d ?? 0, dy: gy?.d ?? 0, guides: [...(gx ? [{ x: gx.line }] : []), ...(gy ? [{ y: gy.line }] : [])] as Guide[] };
}

export default function Canvas({ media, zoom, snapOn, gridOn, readOnly }: { media: Media; zoom: number; snapOn: boolean; gridOn: boolean; readOnly: boolean }) {
  const { doc, index, sel, select, begin, live, change } = useEditor();
  const stage = useRef<Konva.Stage>(null);
  const tr = useRef<Konva.Transformer>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [band, setBand] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const moving = useRef(false);
  const fonts = useDocFonts(doc!);
  useMemo(() => clearTextCache(), [fonts]);

  const slide = doc!.slides[index];
  const s = zoom;
  useLayoutEffect(() => {
    const t = tr.current, st = stage.current;
    if (!t || !st) return;
    t.nodes(editing ? [] : sel.map((id) => st.findOne(`#${id}`)).filter((n): n is Konva.Node => !!n));
    t.getLayer()?.batchDraw();
  }, [sel, slide, editing, fonts, zoom]);
  useEffect(() => { setEditing(null); }, [index]);

  const point = () => { const p = stage.current!.getPointerPosition()!; return { x: p.x / s, y: p.y / s }; };
  const active = slide.els.filter((e) => sel.includes(e.id));
  const locked = active.some((e) => e.locked);
  const onlyText = active.length === 1 && active[0].t === 'text';
  const onlyLine = active.length === 1 && active[0].t === 'line';

  const startMove = () => { if (!moving.current) { moving.current = true; begin(); } };
  const events = (e: El) => ({
    onMouseDown: (ev: Konva.KonvaEventObject<MouseEvent>) => {
      if (e.locked) return;
      ev.cancelBubble = true;
      const ids = withGroup(slide, e.id);
      const on = ids.every((id) => sel.includes(id));
      if (ev.evt.shiftKey || ev.evt.ctrlKey || ev.evt.metaKey) select(on ? sel.filter((id) => !ids.includes(id)) : [...new Set([...sel, ...ids])]);
      else if (!on) select(ids);
    },
    onTouchStart: () => { if (!e.locked && !sel.includes(e.id)) select(withGroup(slide, e.id)); },
    onDblClick: () => { if (e.t === 'text' && !e.locked && !readOnly) { select([e.id]); setEditing(e.id); } },
    onDblTap: () => { if (e.t === 'text' && !e.locked && !readOnly) { select([e.id]); setEditing(e.id); } },
    onDragStart: startMove,
    onDragMove: (ev: Konva.KonvaEventObject<DragEvent>) => {
      if (!snapOn || sel.length > 1 || ev.evt?.altKey || e.rot) return;
      const r = snap(doc!, slide.els.filter((x) => x.id !== e.id && !x.hidden && !(x.w > doc!.width * 0.97)), { x: ev.target.x(), y: ev.target.y(), w: e.w, h: e.h }, 7 / s, gridOn);
      ev.target.position({ x: ev.target.x() + r.dx, y: ev.target.y() + r.dy });
      setGuides(r.guides);
    },
    onDragEnd: (ev: Konva.KonvaEventObject<DragEvent>) => {
      const { x, y } = ev.target.position();
      live((d) => mapEls(d, index, [e.id], (o) => ({ ...o, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 })));
      setGuides([]);
      moving.current = false;
    },
    onTransformStart: startMove,
    onTransform: (ev: Konva.KonvaEventObject<Event>) => {
      const n = ev.target, sx = n.scaleX(), sy = n.scaleY();
      n.scale({ x: 1, y: 1 });
      const corner = !['middle-left', 'middle-right', 'top-center', 'bottom-center'].includes(tr.current?.getActiveAnchor() ?? '');
      live((d) => mapEls(d, index, [e.id], (o) => ({
        ...o, x: n.x(), y: n.y(), rot: Math.round(n.rotation() * 10) / 10, w: o.t === 'line' ? o.w * sx : Math.max(4, o.w * Math.abs(sx)), h: o.t === 'line' ? o.h * sy : Math.max(4, o.h * Math.abs(sy)),
        ...(o.t === 'text' && corner ? { size: Math.max(6, o.size * Math.abs(sy)) } : {}),
      }) as El));
    },
    onTransformEnd: () => { moving.current = false; },
  });

  return (
    <div className="relative shadow-pop" style={{ width: doc!.width * s, height: doc!.height * s }}>
      <Stage
        ref={stage} width={doc!.width * s} height={doc!.height * s} scaleX={s} scaleY={s}
        onMouseDown={(ev) => { if (ev.target !== ev.target.getStage() && !ev.target.hasName('bg') && ev.target.findAncestor('.el') && !slide.els.find((e) => e.id === ev.target.findAncestor('.el')!.id())?.locked) return; if (ev.target.findAncestor('Transformer')) return; if (!ev.evt.shiftKey) select([]); start.current = point(); }}
        onMouseMove={() => { if (!start.current) return; const p = point(); setBand({ x: Math.min(p.x, start.current.x), y: Math.min(p.y, start.current.y), w: Math.abs(p.x - start.current.x), h: Math.abs(p.y - start.current.y) }); }}
        onMouseUp={() => {
          if (band && band.w > 8 && band.h > 8) select([...new Set(slide.els.filter((e) => !e.locked && !e.hidden && e.x < band.x + band.w && e.x + e.w > band.x && e.y < band.y + band.h && e.y + e.h > band.y).flatMap((e) => withGroup(slide, e.id)))]);
          start.current = null; setBand(null);
        }}
        onMouseLeave={() => { start.current = null; setBand(null); }}
      >
        <Layer>
          <Group key={fonts} visible={fonts > 0}>
            <Background doc={doc!} index={index} />
            {slide.els.map((e) => e.id === editing ? null : <ElNode key={e.id} e={e} doc={doc!} n={index + 1} total={doc!.slides.length} media={media} hints fonts={fonts} interactive={!readOnly} draggable={!readOnly && !e.locked && !editing} events={events(e)} />)}
          </Group>
        </Layer>
        <Layer>
          {gridOn && <Group listening={false} opacity={0.35}>{Array.from({ length: Math.floor(doc!.width / GRID) }, (_, i) => <Line key={`x${i}`} points={[(i + 1) * GRID, 0, (i + 1) * GRID, doc!.height]} stroke="#3d66ff" strokeWidth={0.5 / s} />)}{Array.from({ length: Math.floor(doc!.height / GRID) }, (_, i) => <Line key={`y${i}`} points={[0, (i + 1) * GRID, doc!.width, (i + 1) * GRID]} stroke="#3d66ff" strokeWidth={0.5 / s} />)}</Group>}
          {guides.map((g, i) => <Line key={i} listening={false} points={g.x !== undefined ? [g.x, 0, g.x, doc!.height] : [0, g.y!, doc!.width, g.y!]} stroke="#e11d8f" strokeWidth={1.5 / s} />)}
          {band && <Rect {...{ x: band.x, y: band.y, width: band.w, height: band.h }} fill="rgba(61,102,255,0.12)" stroke="#3d66ff" strokeWidth={1 / s} listening={false} />}
          {!readOnly && (
            <Transformer
              ref={tr} rotateEnabled={!locked} resizeEnabled={!locked && !onlyLine} flipEnabled={false} keepRatio={onlyText} ignoreStroke rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]} rotationSnapTolerance={4}
              anchorSize={10} anchorCornerRadius={5} anchorStroke="#2449ee" anchorFill="#ffffff" borderStroke={locked ? '#949db1' : '#2449ee'} borderStrokeWidth={1.5} rotateAnchorOffset={24}
              enabledAnchors={onlyText ? ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'middle-left', 'middle-right', 'bottom-center'] : undefined}
            />
          )}
        </Layer>
      </Stage>
      {editing && <TextEditor key={editing} e={slide.els.find((e) => e.id === editing) as TextEl} doc={doc!} n={index + 1} s={s} onDone={(text) => { setEditing(null); if (text !== null) change((d) => mapEls(d, index, [editing], (o) => ({ ...o, text }) as El)); }} />}
    </div>
  );
}

/** Type directly on the slide. Escape or a click elsewhere saves. */
function TextEditor({ e, doc, n, s, onDone }: { e: TextEl; doc: Doc; n: number; s: number; onDone: (text: string | null) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(e.text);
  const family = cssFamily(e.font, doc.theme);
  const { size, height } = fitText({ ...e, text }, shownText({ ...e, text: text || ' ' }, n, doc.slides.length), family);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const urdu = /[\u0600-\u06FF]/.test(text);
  const top = e.valign === 'middle' ? (e.h - height) / 2 : e.valign === 'bottom' ? e.h - height : 0;
  return (
    <textarea
      ref={ref} aria-label="Edit text" value={text} dir={urdu ? 'rtl' : 'ltr'} onChange={(ev) => setText(ev.target.value)} onBlur={() => onDone(text === e.text ? null : text)}
      onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === 'Escape') ev.currentTarget.blur(); }}
      className="absolute resize-none overflow-hidden border-0 bg-transparent p-0 outline-2 outline-dashed outline-brand-500"
      style={{ left: e.x * s, top: e.y * s, width: e.w * s, height: Math.max(e.h, height) * s, paddingTop: Math.max(0, top) * s, transform: `rotate(${e.rot ?? 0}deg)`, transformOrigin: '0 0', fontFamily: `"${family}"`, fontSize: size * s, fontWeight: e.weight, fontStyle: e.italic ? 'italic' : 'normal', lineHeight: e.lh, letterSpacing: urdu ? 0 : (e.ls ?? 0) * s, textAlign: e.align, textTransform: e.upper ? 'uppercase' : 'none', color: paint(e.color, doc.theme) }}
    />
  );
}
