'use client';

import Konva from 'konva';
import { memo, useEffect, useState } from 'react';
import { Arrow, Ellipse, Group, Image as KImage, Line, Path, Rect, Text } from 'react-konva';
import { paint, type Doc, type El, type Fill, type ImageEl, type TextEl, type Theme } from '@aisos/design';
import { cssFamily } from './fonts';

export type Media = Record<string, string>;

// ---------- Pictures ----------
const images = new Map<string, HTMLImageElement>();
const waiting = new Map<string, Promise<HTMLImageElement | null>>();
export function loadImage(url: string): Promise<HTMLImageElement | null> {
  const have = images.get(url);
  if (have) return Promise.resolve(have);
  let p = waiting.get(url);
  if (!p) {
    p = new Promise((done) => {
      const im = new Image();
      im.onload = () => { images.set(url, im); done(im); };
      im.onerror = () => { waiting.delete(url); done(null); };
      im.src = url;
    });
    waiting.set(url, p);
  }
  return p;
}
function useImage(url: string | undefined): HTMLImageElement | null {
  const [, tick] = useState(0);
  useEffect(() => {
    let on = true;
    if (url && !images.has(url)) void loadImage(url).then(() => on && tick((n) => n + 1));
    return () => { on = false; };
  }, [url]);
  return url ? images.get(url) ?? null : null;
}

// ---------- Fills ----------
export function fillProps(f: Fill | undefined, theme: Theme, w: number, h: number): Record<string, unknown> {
  if (!f) return {};
  if (typeof f === 'string') return { fill: paint(f, theme) };
  const a = (f.angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
  const len = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  return {
    fillPriority: 'linear-gradient', fillLinearGradientStartPoint: { x: w / 2 - dx * len, y: h / 2 - dy * len }, fillLinearGradientEndPoint: { x: w / 2 + dx * len, y: h / 2 + dy * len },
    fillLinearGradientColorStops: [0, paint(f.from, theme), 1, paint(f.to, theme)],
  };
}
const ellipseGradient = (f: Fill | undefined, theme: Theme, w: number, h: number) => {
  const p = fillProps(f, theme, w, h) as any; // an ellipse is drawn around its middle, not its corner
  if (p.fillLinearGradientStartPoint) for (const k of ['fillLinearGradientStartPoint', 'fillLinearGradientEndPoint']) p[k] = { x: p[k].x - w / 2, y: p[k].y - h / 2 };
  return p;
};

// ---------- Text ----------
const URDU = /[\u0600-\u06FF]/;
let ruler: Konva.Text | null = null;
const sizes = new Map<string, { size: number; height: number }>();
/** Text measured before its font arrived is wrong, so start again once the fonts are ready. */
export const clearTextCache = () => { sizes.clear(); ruler = null; };

export function shownText(e: TextEl, n: number, total: number) {
  const s = e.text.replaceAll('{n}', String(n)).replaceAll('{total}', String(total));
  return e.upper ? s.toUpperCase() : s;
}

/** The largest size, up to the chosen one, at which the text fits its box without breaking a word. */
export function fitText(e: TextEl, text: string, family: string): { size: number; height: number } {
  const key = [text, family, e.w | 0, e.h | 0, e.size, e.weight, e.lh, e.ls, e.italic, e.fit].join('|');
  const hit = sizes.get(key);
  if (hit) return hit;
  ruler ??= new Konva.Text({});
  const urdu = URDU.test(text);
  ruler.setAttrs({ text, fontFamily: family, fontStyle: `${e.italic ? 'italic ' : ''}${e.weight}`, lineHeight: e.lh, letterSpacing: urdu ? 0 : e.ls ?? 0, width: e.w, wrap: 'word' });
  const words = text.split(/\s+/).filter(Boolean).sort((a, b) => b.length - a.length).slice(0, 3);
  const measure = (size: number) => {
    ruler!.fontSize(size);
    return { height: ruler!.height(), ok: ruler!.height() <= e.h + 1 && words.every((w) => ruler!.measureSize(w).width + (urdu ? 0 : (e.ls ?? 0) * w.length) <= e.w) };
  };
  let size = e.size, r = measure(size);
  if (e.fit && !r.ok) {
    let lo = Math.max(8, e.size * 0.3), hi = e.size;
    for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (measure(mid).ok) lo = mid; else hi = mid; }
    size = Math.floor(lo * 4) / 4;
    r = measure(size);
  }
  const out = { size, height: r.height };
  if (sizes.size > 4000) sizes.clear();
  sizes.set(key, out);
  return out;
}

function TextNode({ e, theme, n, total }: { e: TextEl; theme: Theme; n: number; total: number }) {
  const text = shownText(e, n, total);
  const family = cssFamily(e.font, theme);
  const { size, height } = fitText(e, text, family);
  const urdu = URDU.test(text);
  const y = e.valign === 'middle' ? (e.h - height) / 2 : e.valign === 'bottom' ? e.h - height : 0;
  return <Text text={text} y={y} width={e.w} fontFamily={family} fontSize={size} fontStyle={`${e.italic ? 'italic ' : ''}${e.weight}`} lineHeight={e.lh} letterSpacing={urdu ? 0 : e.ls ?? 0} align={e.align} fill={paint(e.color, theme)} direction={urdu ? 'rtl' : 'ltr'} listening={false} />;
}

function ImageNode({ e, doc, media, hints }: { e: ImageEl; doc: Doc; media: Media; hints: boolean }) {
  const th = doc.theme;
  // A logo slot follows the brand: when the light version is missing the normal one stands in on a white plate.
  const own = e.assetId && media[e.assetId] ? e.assetId : null;
  const id = e.logo ? own ?? (e.logo === 'light' ? th.logoLightId ?? th.logoId : th.logoId ?? th.logoLightId) : own;
  const plate = e.logo === 'light' && !!id && id !== th.logoLightId && id === th.logoId;
  const im = useImage(id ? media[id] : undefined);
  if (!im) {
    if (!hints || e.logo) return null;
    return (
      <>
        <Rect width={e.w} height={e.h} cornerRadius={e.r ?? 0} fill={paint('@tint', th)} stroke={paint('@text/25', th)} strokeWidth={2} dash={[12, 10]} listening={false} />
        <Text text={e.hint ? `Add a picture\n${e.hint}` : 'Add a picture'} width={e.w} height={e.h} padding={20} align="center" verticalAlign="middle" fontFamily="Instrument Sans Variable" fontSize={Math.min(28, e.w / 14)} lineHeight={1.4} fill={paint('@text/60', th)} listening={false} />
      </>
    );
  }
  const iw = im.naturalWidth || e.w, ih = im.naturalHeight || e.h;
  if (e.fit === 'contain') {
    const pad = plate ? e.h * 0.14 : 0;
    const s = Math.min((e.w - pad * 2) / iw, (e.h - pad * 2) / ih), w = iw * s, h = ih * s;
    const x = e.logo ? (th.rtl ? e.w - w - pad * 2 : 0) : (e.w - w) / 2;
    return (
      <>
        {plate && <Rect x={x} y={(e.h - h) / 2 - pad} width={w + pad * 2} height={h + pad * 2} cornerRadius={e.h * 0.12} fill="#ffffff" listening={false} />}
        <KImage image={im} x={x + pad} y={(e.h - h) / 2} width={w} height={h} listening={false} />
      </>
    );
  }
  const s = Math.max(e.w / iw, e.h / ih), cw = e.w / s, ch = e.h / s;
  return <KImage image={im} width={e.w} height={e.h} crop={{ x: (iw - cw) / 2, y: (ih - ch) / 2, width: cw, height: ch }} cornerRadius={e.r ?? 0} listening={false} />;
}

function Body({ e, doc, n, total, media, hints }: { e: El; doc: Doc; n: number; total: number; media: Media; hints: boolean }) {
  const th = doc.theme;
  switch (e.t) {
    case 'text': return <TextNode e={e} theme={th} n={n} total={total} />;
    case 'image': return <ImageNode e={e} doc={doc} media={media} hints={hints} />;
    case 'rect': return <Rect width={e.w} height={e.h} cornerRadius={Math.min(e.r ?? 0, e.w / 2, e.h / 2)} {...fillProps(e.fill, th, e.w, e.h)} stroke={paint(e.stroke, th)} strokeWidth={e.sw ?? 0} {...(e.shadow ? { shadowColor: '#0b1220', shadowOpacity: 0.18, shadowBlur: 40, shadowOffsetY: 14 } : {})} listening={false} />;
    case 'ellipse': return <Ellipse x={e.w / 2} y={e.h / 2} radiusX={e.w / 2} radiusY={e.h / 2} {...ellipseGradient(e.fill, th, e.w, e.h)} stroke={paint(e.stroke, th)} strokeWidth={e.sw ?? 0} {...(e.shadow ? { shadowColor: '#0b1220', shadowOpacity: 0.18, shadowBlur: 40, shadowOffsetY: 14 } : {})} listening={false} />;
    case 'line': {
      const p = { points: [0, 0, e.w, e.h], stroke: paint(e.stroke, th), strokeWidth: e.sw, dash: e.dash, lineCap: 'round' as const, listening: false };
      return e.arrow ? <Arrow {...p} fill={paint(e.stroke, th)} pointerLength={e.sw * 4} pointerWidth={e.sw * 4} /> : <Line {...p} />;
    }
    case 'path': {
      const sx = e.w / e.vb[0], sy = e.h / e.vb[1];
      return <Path data={e.d} scaleX={sx} scaleY={sy} {...(fillProps(e.fill, th, e.vb[0], e.vb[1]))} stroke={paint(e.stroke, th)} strokeWidth={e.sw ?? 0} lineCap="round" lineJoin="round" listening={false} />;
    }
  }
}

export interface NodeEvents { interactive?: boolean; draggable?: boolean; events?: Record<string, (evt: any) => void> }
/** One element. In the editor its box catches the pointer, so thin lines and text are easy to hit. */
export const ElNode = memo(function ElNode({ e, doc, n, total, media, hints = false, interactive, draggable, events }: { e: El; doc: Doc; n: number; total: number; media: Media; hints?: boolean; fonts?: number } & NodeEvents) {
  if (e.hidden) return null;
  const hit = e.t === 'line' ? { x: Math.min(0, e.w) - 12, y: Math.min(0, e.h) - 12, width: Math.abs(e.w) + 24, height: Math.abs(e.h) + 24 } : { x: 0, y: 0, width: e.w, height: e.h };
  return (
    <Group
      id={e.id} name="el" x={e.x} y={e.y} rotation={e.rot ?? 0} opacity={e.opacity ?? 1} draggable={draggable} listening={!!interactive} {...events}
      ref={(node) => {
        if (!node || !interactive) return;
        // The selection frame follows the element's box, not its shadow or overflowing letters.
        node.getClientRect = function (this: Konva.Group, c?: any) { return c?.skipTransform ? { x: Math.min(0, e.w), y: Math.min(0, e.h), width: Math.max(1, Math.abs(e.w)), height: Math.max(1, Math.abs(e.h)) } : Konva.Group.prototype.getClientRect.call(this, c); };
      }}
    >
      {interactive && <Rect {...hit} fill="rgba(0,0,0,0.001)" />}
      <Body e={e} doc={doc} n={n} total={total} media={media} hints={hints} />
    </Group>
  );
});

export function Background({ doc, index }: { doc: Doc; index: number }) {
  return <Rect name="bg" width={doc.width} height={doc.height} {...fillProps(doc.slides[index].bg, doc.theme, doc.width, doc.height)} />;
}
