/** Editable slide document. Colours are brand tokens ("@primary") so a brand change updates every slide at once. */
export const TOKENS = ['primary', 'accent', 'dark', 'light', 'tint', 'text', 'muted', 'onPrimary', 'onAccent', 'onDark'] as const;
export type Token = (typeof TOKENS)[number];
/** "#rrggbb", "@token" or either with an opacity: "@primary/40". */
export type Paint = string;
export type Fill = Paint | { type: 'linear'; from: Paint; to: Paint; angle: number };

export interface Theme {
  colors: Record<Token, string>;
  head: string;
  body: string;
  rtl: boolean;
  handle: string;
  logoId: string | null; // for light backgrounds
  logoLightId: string | null; // for dark backgrounds
}

interface Base {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot?: number;
  opacity?: number;
  locked?: boolean;
  hidden?: boolean;
  group?: string;
  name?: string;
}
export interface TextEl extends Base {
  t: 'text';
  text: string; // "{n}" and "{total}" are replaced with the slide number and count
  font: string; // "@head", "@body" or a family name
  size: number;
  weight: number;
  color: Paint;
  align: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'bottom';
  lh: number;
  ls?: number;
  upper?: boolean;
  italic?: boolean;
  fit?: boolean; // shrink until the text fits the box
  role?: 'title' | 'body' | 'kicker' | 'stat' | 'number' | 'cta' | 'handle';
}
export interface ShapeEl extends Base { t: 'rect' | 'ellipse'; fill?: Fill; r?: number; stroke?: Paint; sw?: number; shadow?: boolean }
export interface LineEl extends Base { t: 'line'; stroke: Paint; sw: number; dash?: number[]; arrow?: boolean }
export interface PathEl extends Base { t: 'path'; d: string; vb: [number, number]; fill?: Fill; stroke?: Paint; sw?: number; icon?: string }
export interface ImageEl extends Base { t: 'image'; assetId: string | null; logo?: 'auto' | 'light'; fit: 'cover' | 'contain'; r?: number; hint?: string }
export type El = TextEl | ShapeEl | LineEl | PathEl | ImageEl;

export interface Slide { id: string; bg: Fill; els: El[]; notes?: string }
export interface Doc { v: 1; width: number; height: number; templateId: string | null; theme: Theme; slides: Slide[] }

export interface SlideContent {
  kind: 'cover' | 'point' | 'stat' | 'quote' | 'list' | 'cta';
  title: string;
  body?: string;
  icon?: string;
  stat?: string;
  items?: string[];
}
export interface CarouselContent { title: string; kicker?: string; slides: SlideContent[] }

export interface BrandInput {
  name: string;
  colors: { name: string; hex: string }[];
  fonts: string[];
  handle?: string | null;
  website?: string | null;
  logoId?: string | null;
  logoLightId?: string | null;
}

export const SIZES = [
  { id: 'portrait', name: 'Portrait post', w: 1080, h: 1350 },
  { id: 'square', name: 'Square post', w: 1080, h: 1080 },
  { id: 'story', name: 'Story / Reel', w: 1080, h: 1920 },
  { id: 'landscape', name: 'Link image', w: 1200, h: 627 },
] as const;

export const FONTS = [
  'Instrument Sans', 'Plus Jakarta Sans', 'Outfit', 'Inter', 'Work Sans', 'DM Serif Display', 'Barlow', 'Barlow Condensed', 'Manrope', 'Open Sans', 'Poppins', 'Noto Nastaliq Urdu',
] as const;

// ---------- Colour helpers ----------
const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (c: number[]) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a: string, b: string, t: number) => { const x = toRgb(a), y = toRgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
export function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a: string, b: string) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const readableOn = (bg: string, dark: string, light: string) => (contrast(bg, light) >= 4.5 || contrast(bg, light) >= contrast(bg, dark) ? light : dark);

/** "@primary/40" -> rgba(). Unknown values fall back to the text colour. */
export function paint(p: Paint | undefined, theme: Theme): string | undefined {
  if (!p) return undefined;
  const [base, alpha] = p.split('/');
  const hex = base.startsWith('@') ? theme.colors[base.slice(1) as Token] ?? theme.colors.text : base;
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  if (!alpha) return hex;
  const [r, g, b] = toRgb(hex);
  return `rgba(${r},${g},${b},${Number(alpha) / 100})`;
}

const isUrdu = (s: string) => /[\u0600-\u06FF]/.test(s);

export function themeFromBrand(b: BrandInput, sampleText = ''): Theme {
  const find = (...names: string[]) => b.colors.find((c) => names.some((n) => c.name.toLowerCase().includes(n)))?.hex;
  const primary = find('primary') ?? b.colors[0]?.hex ?? '#2563eb';
  const accent = find('accent', 'secondary') ?? b.colors[1]?.hex ?? '#7c3aed';
  const dark = find('dark', 'ink', 'navy') ?? '#0b1220';
  const light = '#ffffff';
  const tint = find('light', 'tint', 'background') ?? mix(primary, '#ffffff', 0.92);
  const text = mix(dark, '#000000', 0.1);
  const rtl = isUrdu(sampleText);
  const font = (f: string | undefined, fb: string) => (f && (FONTS as readonly string[]).includes(f) ? f : fb);
  return {
    colors: {
      primary, accent, dark, light, tint, text, muted: mix(text, '#ffffff', 0.35),
      onPrimary: readableOn(primary, dark, light), onAccent: readableOn(accent, dark, light), onDark: light,
    },
    head: rtl ? 'Noto Nastaliq Urdu' : font(b.fonts[0], 'Plus Jakarta Sans'),
    body: rtl ? 'Noto Nastaliq Urdu' : font(b.fonts[1] ?? b.fonts[0], 'Inter'),
    rtl,
    handle: b.handle || (b.website ?? '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') || b.name,
    logoId: b.logoId ?? null,
    logoLightId: b.logoLightId ?? null,
  };
}

export const uid = () => Math.random().toString(36).slice(2, 10);

/** Change the page size: everything scales to the new width and keeps its relative place; nothing is cut off. */
export function resizeDoc(doc: Doc, w: number, h: number): Doc {
  const s = Math.min(w / doc.width, h / doc.height);
  const ox = (w - doc.width * s) / 2;
  const gapY = h - doc.height * s;
  return {
    ...doc, width: w, height: h,
    slides: doc.slides.map((sl) => ({
      ...sl,
      els: sl.els.map((e) => {
        const full = e.w >= doc.width * 0.98 && e.x <= doc.width * 0.02;
        const tall = e.h >= doc.height * 0.98;
        const cy = (e.y + e.h / 2) / doc.height;
        const n = {
          ...e,
          x: full ? (e.x / doc.width) * w : e.x * s + ox,
          w: full ? (e.w / doc.width) * w : e.w * s,
          y: tall ? (e.y / doc.height) * h : e.y * s + gapY * (cy < 0.2 ? 0 : cy > 0.85 ? 1 : 0.5),
          h: tall ? (e.h / doc.height) * h : e.h * s,
        } as El;
        if (n.t === 'text') { n.size = n.size * s; if (n.ls) n.ls *= s; }
        if ('sw' in n && n.sw) n.sw = n.sw * s;
        if ('r' in n && n.r) n.r = n.r * s;
        return n;
      }),
    })),
  };
}

export function applyTheme(doc: Doc, theme: Theme): Doc {
  return { ...doc, theme };
}

/** Structural check for documents that arrive from a file or the network. */
export function validateDoc(d: any): d is Doc {
  if (!d || d.v !== 1 || !(d.width >= 100 && d.width <= 5000) || !(d.height >= 100 && d.height <= 5000)) return false;
  if (!d.theme?.colors || typeof d.theme.head !== 'string' || typeof d.theme.body !== 'string') return false;
  if (TOKENS.some((t) => !/^#[0-9a-fA-F]{6}$/.test(d.theme.colors[t] ?? ''))) return false;
  if (!Array.isArray(d.slides) || d.slides.length < 1 || d.slides.length > 40) return false;
  const kinds = ['text', 'rect', 'ellipse', 'line', 'path', 'image'];
  return d.slides.every((s: any) => typeof s?.id === 'string' && s.bg && Array.isArray(s.els) && s.els.length <= 200
    && s.els.every((e: any) => typeof e?.id === 'string' && kinds.includes(e.t) && [e.x, e.y, e.w, e.h].every((n) => typeof n === 'number' && Number.isFinite(n))
      && (e.t !== 'text' || (typeof e.text === 'string' && e.text.length <= 4000 && e.size > 0))
      && (e.t !== 'image' || e.assetId === null || /^[0-9a-f-]{36}$/.test(e.assetId))));
}
