import { ICONS } from './icons';
import { themeFromBrand, uid, type BrandInput, type CarouselContent, type Doc, type El, type Fill, type Paint, type Slide, type SlideContent, type TextEl, type Theme } from './types';

/**
 * Original layouts drawn in code. Each family is a composition idea; each template is a family with its
 * own settings for one company style. Everything is built from tokens, so any brand can use any template.
 */
interface Ctx { W: number; H: number; s: number; m: number; i: number; n: number; c: SlideContent; kicker: string; th: Theme; o: Opts; top: number; bottom: number }
interface Opts { dark?: boolean; mirror?: boolean; alt?: boolean; deco?: boolean }
type Family = (x: Ctx) => { bg: Fill; els: El[] };

// ---------- small builders ----------
const T = (x: Ctx, text: string, b: [number, number, number, number], size: number, o: Partial<TextEl> = {}): TextEl => {
  const rtl = x.th.rtl;
  return {
    id: uid(), t: 'text', text, x: b[0], y: b[1], w: b[2], h: b[3], font: '@body', size: size * x.s * (rtl ? 0.72 : 1), weight: 400, color: '@text', align: 'left',
    fit: true, ...o, lh: rtl ? 2 : o.lh ?? 1.35,
  };
};
const R = (b: [number, number, number, number], fill: Fill, o: Partial<El> = {}): El => ({ id: uid(), t: 'rect', x: b[0], y: b[1], w: b[2], h: b[3], fill, ...o }) as El;
const E = (b: [number, number, number, number], fill: Fill | undefined, o: Partial<El> = {}): El => ({ id: uid(), t: 'ellipse', x: b[0], y: b[1], w: b[2], h: b[3], fill, ...o }) as El;
const L = (b: [number, number, number, number], stroke: Paint, sw: number, o: Partial<El> = {}): El => ({ id: uid(), t: 'line', x: b[0], y: b[1], w: b[2], h: b[3], stroke, sw, ...o }) as El;
const P = (b: [number, number, number, number], d: string, vb: [number, number], o: Partial<El> = {}): El => ({ id: uid(), t: 'path', x: b[0], y: b[1], w: b[2], h: b[3], d, vb, ...o }) as El;
const icon = (name: string | undefined, x: number, y: number, size: number, stroke: Paint, sw = 1.75): El => {
  const key = name && ICONS[name] ? name : 'file-text';
  return P([x, y, size, size], ICONS[key], [24, 24], { stroke, sw, icon: key, name: `Icon: ${key}` } as Partial<El>);
};
const photo = (b: [number, number, number, number], hint: string, r = 0): El => ({ id: uid(), t: 'image', x: b[0], y: b[1], w: b[2], h: b[3], assetId: null, fit: 'cover', r, hint, name: 'Photo' });
const logo = (x: Ctx, on: 'light' | 'dark', px: number, py: number, w = 210, h = 64): El =>
  ({ id: uid(), t: 'image', x: px, y: py, w: w * x.s, h: h * x.s, assetId: on === 'dark' ? x.th.logoLightId : x.th.logoId, logo: on === 'dark' ? 'light' : 'auto', fit: 'contain', name: 'Logo', hint: 'Logo' });

/** Logo, address and slide number along the bottom edge. */
function footer(x: Ctx, on: 'light' | 'dark', o: { rule?: boolean } = {}): El[] {
  const y = x.H - x.bottom - 64 * x.s;
  const ink: Paint = on === 'dark' ? '@onDark' : '@text';
  const last = x.i === x.n - 1;
  return [
    ...(o.rule ? [L([x.m, y - 26 * x.s, x.W - x.m * 2, 0], `${ink}/20`, 2 * x.s)] : []),
    logo(x, on, x.m, y),
    T(x, x.th.handle, [x.W / 2 - 60 * x.s, y, x.W / 2 - x.m - 60 * x.s, 64 * x.s], 24, { color: `${ink}/70`, align: 'right', valign: 'middle', role: 'handle', weight: 500, font: x.th.rtl ? 'Inter' : '@body', lh: 1.3 }),
    T(x, '{n}', [x.W - x.m - 90 * x.s, y, 90 * x.s, 64 * x.s], 26, { color: ink, align: 'right', valign: 'middle', weight: 700, role: 'number', font: x.th.rtl ? 'Inter' : '@body', lh: 1.2 }),
    ...(last ? [] : []),
  ];
}
const body = (x: Ctx) => (x.c.kind === 'list' && x.c.items?.length ? x.c.items.map((t) => `•  ${t}`).join('\n') : [x.c.body, x.c.kind !== 'list' && x.c.items?.length ? x.c.items.join('\n') : ''].filter(Boolean).join('\n\n'));
const cover = (x: Ctx) => x.c.kind === 'cover';
const cta = (x: Ctx) => x.c.kind === 'cta';
const pill = (x: Ctx, text: string, px: number, py: number, w: number, fill: Paint, ink: Paint): El[] => {
  const g = uid();
  return [
    R([px, py, w, 92 * x.s], fill, { r: 46 * x.s, group: g, name: 'Button' } as Partial<El>),
    T(x, text, [px + 30 * x.s, py, w - 60 * x.s, 92 * x.s], 34, { color: ink, weight: 700, align: 'center', valign: 'middle', role: 'cta', group: g, lh: 1.2 }),
  ];
};
const num = (x: Ctx) => String(x.i).padStart(2, '0');

// ---------- families ----------
/** A ruled margin with a hanging figure, like a page in an account book. */
const ledger: Family = (x) => {
  const on = x.o.dark ? 'dark' : 'light';
  const ink: Paint = x.o.dark ? '@onDark' : '@text';
  const col = x.m + 150 * x.s;
  const y0 = x.top + (cover(x) ? x.H * 0.16 : x.H * 0.1);
  const els: El[] = [
    L([col - 46 * x.s, x.top, 0, x.H - x.top - x.bottom - 130 * x.s], x.o.dark ? '@onDark/25' : '@primary/35', 2 * x.s),
    L([col - 38 * x.s, x.top, 0, x.H - x.top - x.bottom - 130 * x.s], x.o.dark ? '@onDark/25' : '@primary/35', 2 * x.s),
  ];
  if (cover(x)) {
    els.push(T(x, x.kicker, [col, x.top, x.W - col - x.m, 60 * x.s], 30, { weight: 600, color: x.o.dark ? '@accent' : '@primary', role: 'kicker' }));
    els.push(T(x, x.c.title, [col, y0, x.W - col - x.m, x.H * 0.4], 104, { font: '@head', weight: 800, lh: 1.06, color: ink, role: 'title' }));
    els.push(T(x, body(x), [col, y0 + x.H * 0.43, x.W - col - x.m * 1.5, x.H * 0.16], 38, { color: `${ink}/75`, role: 'body' }));
  } else {
    if (!cta(x)) els.push(T(x, num(x), [x.m - 24 * x.s, y0 - 8 * x.s, 120 * x.s, 100 * x.s], 64, { font: '@head', weight: 800, color: x.o.dark ? '@accent' : '@primary', align: 'left', lh: 1.1, role: 'number' }));
    else els.push(icon('arrow-right', x.m - 14 * x.s, y0 + 6 * x.s, 76 * x.s, x.o.dark ? '@accent' : '@primary', 2.2));
    els.push(T(x, x.c.title, [col, y0, x.W - col - x.m, x.H * 0.27], 74, { font: '@head', weight: 800, lh: 1.1, color: ink, role: 'title' }));
    els.push(T(x, body(x), [col, y0 + x.H * 0.3, x.W - col - x.m, x.H * 0.3], 42, { color: `${ink}/80`, lh: 1.45, role: 'body' }));
  }
  return { bg: x.o.dark ? '@dark' : '@light', els: [...els, ...footer(x, on, { rule: true })] };
};

/** A solid block holds the idea's symbol; the words sit on calm ground. */
const split: Family = (x) => {
  const wide = x.W > x.H * 1.2;
  const blockH = cover(x) ? x.H * 0.46 : x.H * 0.34;
  const side = x.W * 0.4;
  const b: [number, number, number, number] = wide ? [x.o.mirror ? x.W - side : 0, 0, side, x.H] : [0, 0, x.W, blockH];
  const tx = wide ? (x.o.mirror ? x.m : side + x.m) : x.m;
  const tw = wide ? x.W - side - x.m * 2 : x.W - x.m * 2;
  const ty = wide ? x.m : blockH + 60 * x.s;
  const room = x.H - ty - x.bottom - 130 * x.s;
  const fill: Fill = x.o.alt ? { type: 'linear', from: '@dark', to: '@primary', angle: 60 } : '@primary';
  const ink: Paint = x.o.alt ? '@onDark' : '@onPrimary';
  const ic = cover(x) ? 230 * x.s : 170 * x.s;
  const els: El[] = [
    R(b, fill, { name: 'Colour block' }),
    ...(x.o.deco ? [0, 1, 2].map((k) => E([b[0] + b[2] - (260 + k * 130) * x.s, b[1] + b[3] - (260 + k * 130) * x.s, (520 + k * 260) * x.s, (520 + k * 260) * x.s], undefined, { stroke: `${ink}/${18 - k * 4}`, sw: 2 * x.s } as Partial<El>)) : []),
    icon(x.c.icon, b[0] + x.m, b[1] + b[3] - ic - 50 * x.s, ic, ink, 1.25),
    ...(wide ? [] : [T(x, cover(x) ? x.kicker : cta(x) ? '' : `${num(x)}`, [x.W / 2, x.top, x.W / 2 - x.m, 110 * x.s], cover(x) ? 30 : 84, { color: cover(x) ? ink : `${ink}/90`, weight: cover(x) ? 600 : 800, align: 'right', font: cover(x) ? '@body' : '@head', role: 'kicker', lh: 1.15 })]),
    T(x, x.c.title, [tx, ty, tw, room * (cover(x) ? 0.68 : 0.44)], cover(x) ? 88 : 66, { font: '@head', weight: 800, lh: 1.1, role: 'title' }),
    T(x, body(x), [tx, ty + room * (cover(x) ? 0.72 : 0.48), tw, room * (cover(x) ? 0.28 : 0.52)], cover(x) ? 36 : 39, { color: '@muted', lh: 1.45, role: 'body' }),
  ];
  // Clip rings that leave the block by covering the area below it.
  if (x.o.deco && !wide) els.splice(4, 0, R([0, blockH, x.W, x.H - blockH], '@light', { name: 'Paper' }));
  return { bg: '@light', els: [...els, ...footer(x, 'light')] };
};

/** One sheet of paper on a tinted desk, with a label tucked behind it. */
const sheet: Family = (x) => {
  const p = 56 * x.s;
  const top = x.top + 40 * x.s;
  const h = x.H - top - x.bottom - 130 * x.s;
  const inner = p + 64 * x.s;
  const w = x.W - inner * 2;
  const dark = !!x.o.dark;
  const els: El[] = [
    R([p + 40 * x.s, top - 46 * x.s, 360 * x.s, 120 * x.s], cover(x) ? '@accent' : '@primary', { r: 22 * x.s, name: 'Label' } as Partial<El>),
    T(x, cover(x) ? x.kicker : cta(x) ? x.kicker : `${num(x)} / ${String(x.n - 2).padStart(2, '0')}`, [p + 66 * x.s, top - 46 * x.s, 310 * x.s, 46 * x.s], 25, { color: cover(x) ? '@onAccent' : '@onPrimary', weight: 700, valign: 'middle', role: 'kicker', lh: 1.1 }),
    R([p, top, x.W - p * 2, h], '@light', { r: 34 * x.s, shadow: true, name: 'Sheet' } as Partial<El>),
  ];
  const y = top + 70 * x.s;
  if (!cover(x)) els.push(icon(cta(x) ? 'message-circle' : x.c.icon, inner, y, 96 * x.s, '@primary', 1.6));
  const ty = cover(x) ? y : y + 140 * x.s;
  const room = top + h - ty - 50 * x.s;
  els.push(T(x, x.c.title, [inner, ty, w, room * (cover(x) ? 0.62 : 0.42)], cover(x) ? 92 : 64, { font: '@head', weight: 800, lh: 1.1, role: 'title' }));
  els.push(T(x, body(x), [inner, ty + room * (cover(x) ? 0.66 : 0.46), w, room * (cover(x) ? 0.34 : 0.54)], 39, { color: '@muted', lh: 1.48, role: 'body' }));
  return { bg: dark ? '@dark' : '@tint', els: [...els, ...footer(x, dark ? 'dark' : 'light')] };
};

/** A single loud statement filling the frame. */
const poster: Family = (x) => {
  const bg: Fill = x.o.alt ? '@primary' : '@dark';
  const ink: Paint = x.o.alt ? '@onPrimary' : '@onDark';
  const hi: Paint = x.o.alt ? ink : '@accent';
  const y = x.top;
  const room = x.H - x.top - x.bottom - 150 * x.s;
  const big = cover(x) ? 0.66 : 0.5;
  return {
    bg,
    els: [
      R([0, y, 18 * x.s, room * (big + 0.1)], hi, { name: 'Marker' }),
      T(x, cover(x) || cta(x) ? x.kicker : num(x), [x.m, y, x.W - x.m * 2, room * 0.09], cover(x) || cta(x) ? 30 : 46, { color: hi, weight: 700, role: 'kicker', lh: 1.2 }),
      T(x, x.c.title, [x.m, y + room * 0.1, x.W - x.m * 2, room * big], cover(x) ? 132 : 96, { font: '@head', weight: 800, lh: 1.02, ls: -1.5 * x.s, color: ink, role: 'title' }),
      T(x, body(x), [x.m, y + room * (big + 0.14), x.W - x.m * 2.4, room * (0.86 - big)], 40, { color: `${ink}/80`, lh: 1.42, role: 'body' }),
      ...footer(x, 'dark', { rule: true }),
    ],
  };
};

/** A sloped field that tips the eye towards the next slide. */
const slope: Family = (x) => {
  const up = x.i % 2 === 0;
  const h = x.H * (cover(x) ? 0.62 : 0.4);
  const d = up ? 'M0 0H100V70L0 100Z' : 'M0 0H100V100L0 70Z';
  const ink: Paint = x.o.alt ? '@onDark' : '@onPrimary';
  const ty = cover(x) ? x.top + 80 * x.s : h + 30 * x.s;
  const room = x.H - h - x.bottom - 150 * x.s;
  return {
    bg: x.o.alt ? '@light' : '@tint',
    els: [
      P([0, 0, x.W, h], d, [100, 100], { fill: x.o.alt ? { type: 'linear', from: '@dark', to: '@accent', angle: 20 } : '@primary', name: 'Slope' } as Partial<El>),
      ...(cover(x)
        ? [
            T(x, x.kicker, [x.m, x.top, x.W - x.m * 2, 60 * x.s], 30, { color: ink, weight: 600, role: 'kicker' }),
            T(x, x.c.title, [x.m, ty, x.W - x.m * 2, h * 0.7 - ty], 104, { font: '@head', weight: 800, lh: 1.05, color: ink, role: 'title' }),
            T(x, body(x), [x.m, h + 10 * x.s, x.W - x.m * 2, room], 40, { color: '@text', lh: 1.45, role: 'body' }),
          ]
        : [
            icon(cta(x) ? 'send' : x.c.icon, x.m, x.top, 150 * x.s, ink, 1.4),
            T(x, cta(x) ? '' : num(x), [x.W / 2, x.top, x.W / 2 - x.m, 170 * x.s], 130, { font: '@head', weight: 800, color: `${ink}/35`, align: 'right', role: 'number', lh: 1.05 }),
            T(x, x.c.title, [x.m, ty, x.W - x.m * 2, room * 0.42], 66, { font: '@head', weight: 800, lh: 1.1, role: 'title' }),
            T(x, body(x), [x.m, ty + room * 0.46, x.W - x.m * 2, room * 0.5], 40, { color: '@muted', lh: 1.46, role: 'body' }),
          ]),
      ...footer(x, 'light'),
    ] as El[],
  };
};

/** The figure (or number) is the picture. */
const figure: Family = (x) => {
  const big = x.c.stat || (cover(x) ? '' : cta(x) ? '' : num(x));
  const band = x.H * 0.4;
  const bg: Fill = x.o.dark ? { type: 'linear', from: '@dark', to: '@primary', angle: 110 } : '@light';
  const ink: Paint = x.o.dark ? '@onDark' : '@text';
  const y = cover(x) || cta(x) ? x.top + x.H * 0.1 : band + x.top * 0.4;
  const room = x.H - y - x.bottom - 150 * x.s;
  return {
    bg,
    els: [
      ...(x.o.dark ? [] : [R([0, x.H - x.bottom - 100 * x.s, x.W, x.bottom + 100 * x.s], '@tint', { name: 'Base' })]),
      ...(big ? [T(x, big, [x.m - 10 * x.s, x.top - 20 * x.s, x.W - x.m * 2, band - 20 * x.s], 330, { font: '@head', weight: 800, color: x.o.dark ? '@onDark' : '@primary', lh: 1, ls: -8 * x.s, role: x.c.stat ? 'stat' : 'number', valign: 'middle' })] : [T(x, x.kicker, [x.m, x.top, x.W - x.m * 2, 60 * x.s], 30, { weight: 700, color: x.o.dark ? '@accent' : '@primary', role: 'kicker' })]),
      R([x.m, y - 4 * x.s, 120 * x.s, 10 * x.s], '@accent', { name: 'Rule' }),
      T(x, x.c.title, [x.m, y + 36 * x.s, x.W - x.m * 2, room * (big ? 0.42 : 0.55)], big ? 64 : 100, { font: '@head', weight: 800, lh: 1.08, color: ink, role: 'title' }),
      T(x, body(x), [x.m, y + 36 * x.s + room * (big ? 0.46 : 0.6), x.W - x.m * 2, room * (big ? 0.5 : 0.36)], 40, { color: `${ink}/78`, lh: 1.45, role: 'body' }),
      ...footer(x, x.o.dark ? 'dark' : 'light'),
    ] as El[],
  };
};

/** A case folder with its index tab; the tab moves along with the slides. */
const folder: Family = (x) => {
  const fy = x.top + 150 * x.s;
  const tabs = Math.max(1, x.n - 1);
  const tabW = 250 * x.s;
  const tx = x.m * 0.6 + (Math.min(x.i, tabs) / tabs) * (x.W - x.m * 1.2 - tabW);
  const fill: Paint = x.o.dark ? '@primary' : '@light';
  const ink: Paint = x.o.dark ? '@onPrimary' : '@text';
  const h = x.H - fy;
  const g = uid();
  const room = x.H - fy - x.bottom - 230 * x.s;
  const pad = x.m + 10 * x.s;
  return {
    bg: x.o.dark ? '@dark' : '@tint',
    els: [
      T(x, x.kicker, [x.m * 0.7, x.top - 30 * x.s, x.W - x.m * 1.4, 56 * x.s], 27, { weight: 600, color: x.o.dark ? '@onDark/70' : '@muted', role: 'kicker' }),
      P([tx, fy - 84 * x.s, tabW, 100 * x.s], 'M0 100V28Q0 0 22 0H70Q80 0 86 18L100 60V100Z', [100, 100], { fill, group: g, name: 'Tab' } as Partial<El>),
      R([x.m * 0.6, fy, x.W - x.m * 1.2, h + 60 * x.s], fill, { r: 26 * x.s, group: g, name: 'Folder' } as Partial<El>),
      T(x, cover(x) ? 'Start' : cta(x) ? 'Next' : num(x), [tx + 34 * x.s, fy - 74 * x.s, tabW * 0.6, 64 * x.s], 32, { weight: 800, color: x.o.dark ? ink : '@primary', valign: 'middle', role: 'number', font: 'Inter', lh: 1.1 }),
      ...(cover(x) ? [] : [icon(cta(x) ? 'phone' : x.c.icon, pad, fy + 70 * x.s, 104 * x.s, x.o.dark ? '@onPrimary' : '@accent', 1.7)]),
      T(x, x.c.title, [pad, fy + (cover(x) ? 90 : 210) * x.s, x.W - pad * 2, room * (cover(x) ? 0.6 : 0.36)], cover(x) ? 94 : 64, { font: '@head', weight: 800, lh: 1.1, color: ink, role: 'title' }),
      T(x, body(x), [pad, fy + (cover(x) ? 90 : 210) * x.s + room * (cover(x) ? 0.64 : 0.39), x.W - pad * 2, room * (cover(x) ? 0.3 : 0.48)], 40, { color: `${ink}/80`, lh: 1.46, role: 'body' }),
      ...footer(x, x.o.dark ? 'dark' : 'light', { rule: true }),
    ],
  };
};

/** News desk: label strip, headline, then facts under a rule. */
const desk: Family = (x) => {
  const ink: Paint = x.o.dark ? '@onDark' : '@text';
  const y = x.top;
  const room = x.H - y - x.bottom - 260 * x.s;
  const label = cover(x) ? x.kicker : cta(x) ? x.kicker : num(x);
  return {
    bg: x.o.dark ? '@dark' : '@light',
    els: [
      R([0, y, x.m + (cover(x) || cta(x) ? 330 : 120) * x.s, 84 * x.s], cover(x) ? '@accent' : '@primary', { name: 'Label strip' }),
      T(x, label, [x.m, y, (cover(x) || cta(x) ? 300 : 100) * x.s, 84 * x.s], 34, { color: cover(x) ? '@onAccent' : '@onPrimary', weight: 800, valign: 'middle', role: 'kicker', lh: 1.15 }),
      T(x, x.c.title, [x.m, y + 130 * x.s, x.W - x.m * 2, room * (cover(x) ? 0.66 : 0.4)], cover(x) ? 112 : 70, { font: '@head', weight: 800, lh: 1.08, color: ink, role: 'title' }),
      L([x.m, y + 150 * x.s + room * (cover(x) ? 0.67 : 0.42), x.W - x.m * 2, 0], `${ink}/25`, 2 * x.s),
      T(x, body(x), [x.m, y + 180 * x.s + room * (cover(x) ? 0.68 : 0.43), x.W - x.m * 2, room * (cover(x) ? 0.3 : 0.55)], 42, { color: `${ink}/82`, lh: 1.5, role: 'body' }),
      ...footer(x, x.o.dark ? 'dark' : 'light'),
    ],
  };
};

/** Front page: masthead rules, centred headline, two thin columns of space. */
const masthead: Family = (x) => {
  const y = x.top;
  const room = x.H - y - x.bottom - 250 * x.s;
  return {
    bg: '@light',
    els: [
      L([x.m, y, x.W - x.m * 2, 0], '@text', 8 * x.s),
      L([x.m, y + 16 * x.s, x.W - x.m * 2, 0], '@text', 2 * x.s),
      T(x, x.kicker, [x.m, y + 26 * x.s, (x.W - x.m * 2) * 0.7, 56 * x.s], 27, { weight: 600, valign: 'middle', role: 'kicker', lh: 1.15 }),
      T(x, cover(x) ? '' : '{n} of {total}', [x.W / 2, y + 26 * x.s, x.W / 2 - x.m, 56 * x.s], 27, { weight: 600, align: 'right', valign: 'middle', color: '@muted', role: 'number', font: 'Inter', lh: 1.15 }),
      L([x.m, y + 90 * x.s, x.W - x.m * 2, 0], '@text', 2 * x.s),
      T(x, x.c.title, [x.m, y + 130 * x.s, x.W - x.m * 2, room * (cover(x) ? 0.62 : 0.4)], cover(x) ? 116 : 76, { font: '@head', weight: 800, lh: 1.08, align: 'center', role: 'title' }),
      E([x.W / 2 - 9 * x.s, y + 150 * x.s + room * (cover(x) ? 0.64 : 0.42), 18 * x.s, 18 * x.s], '@accent'),
      T(x, body(x), [x.m + 50 * x.s, y + 195 * x.s + room * (cover(x) ? 0.65 : 0.43), x.W - x.m * 2 - 100 * x.s, room * (cover(x) ? 0.28 : 0.5)], 41, { lh: 1.5, align: x.c.kind === 'list' ? 'left' : 'center', color: '@muted', role: 'body' }),
      ...footer(x, 'light', { rule: true }),
    ],
  };
};

/** A photograph leads; the text panel overlaps its lower edge. */
const picture: Family = (x) => {
  const ph = x.H * (cover(x) ? 0.56 : 0.42);
  const panel: Fill = x.o.dark ? '@dark' : '@light';
  const ink: Paint = x.o.dark ? '@onDark' : '@text';
  const py = ph - 70 * x.s;
  const inset = x.o.alt ? 0 : x.m * 0.6;
  const room = x.H - py - x.bottom - 170 * x.s;
  return {
    bg: panel,
    els: [
      photo([0, 0, x.W, ph], 'Add a photo'),
      R([x.o.mirror ? inset * 2 : 0, py, x.W - inset * 2, room + 90 * x.s], panel, { r: x.o.alt ? 0 : 10 * x.s, name: 'Panel' } as Partial<El>),
      R([x.m, py, 130 * x.s, 12 * x.s], '@accent', { name: 'Rule' }),
      T(x, cover(x) || cta(x) ? x.kicker : num(x), [x.m, py + 36 * x.s, x.W - x.m * 3, 48 * x.s], 28, { color: x.o.dark ? '@onDark/75' : '@primary', weight: 700, role: 'kicker', lh: 1.2 }),
      T(x, x.c.title, [x.m, py + 96 * x.s, x.W - x.m * 2.4, room * (cover(x) ? 0.56 : 0.36)], cover(x) ? 78 : 60, { font: '@head', weight: 800, lh: 1.1, color: ink, role: 'title' }),
      T(x, body(x), [x.m, py + 110 * x.s + room * (cover(x) ? 0.57 : 0.37), x.W - x.m * 2.2, room * (cover(x) ? 0.28 : 0.46)], 37, { color: `${ink}/78`, lh: 1.44, role: 'body' }),
      ...footer(x, x.o.dark ? 'dark' : 'light'),
    ],
  };
};

/** Reading marks around words that deserve quiet. */
const voice: Family = (x) => {
  const ink: Paint = x.o.dark ? '@onDark' : '@text';
  const y = x.top + x.H * 0.12;
  const room = x.H - y - x.bottom - 170 * x.s;
  return {
    bg: x.o.dark ? { type: 'linear', from: '@dark', to: '@dark', angle: 0 } : '@tint',
    els: [
      P([x.m - 6 * x.s, x.top - 10 * x.s, 190 * x.s, 150 * x.s], 'M0 100V52C0 20 16 4 44 0L48 16C32 20 26 30 26 46H44V100ZM56 100V52C56 20 72 4 100 0V16C88 20 82 30 82 46H100V100Z', [100, 100], { fill: '@accent', name: 'Mark' } as Partial<El>),
      T(x, cover(x) || cta(x) ? x.kicker : '', [x.W / 2, x.top, x.W / 2 - x.m, 60 * x.s], 28, { align: 'right', weight: 600, color: `${ink}/70`, role: 'kicker' }),
      T(x, x.c.title, [x.m, y, x.W - x.m * 1.6, room * 0.56], cover(x) ? 100 : 74, { font: '@head', weight: 700, lh: 1.16, color: ink, role: 'title' }),
      L([x.m, y + room * 0.62, 180 * x.s, 0], '@accent', 5 * x.s),
      T(x, body(x), [x.m, y + room * 0.67, x.W - x.m * 2, room * 0.33], 39, { color: `${ink}/78`, lh: 1.46, role: 'body' }),
      ...footer(x, x.o.dark ? 'dark' : 'light'),
    ],
  };
};

/** One continuous line runs across every slide and stops at each point. */
const route: Family = (x) => {
  const ink: Paint = x.o.dark ? '@onDark' : '@text';
  const ly = x.H * (cover(x) ? 0.68 : 0.3);
  const r = 62 * x.s;
  const ty = cover(x) ? x.top + 70 * x.s : ly + 120 * x.s;
  const room = (cover(x) ? ly - 110 * x.s : x.H - x.bottom - 140 * x.s) - ty;
  return {
    bg: x.o.dark ? '@dark' : '@light',
    els: [
      L([cover(x) ? x.m : 0, ly, cta(x) ? x.W / 2 : x.W - (cover(x) ? x.m : 0), 0], '@primary', 8 * x.s, { name: 'Route' }),
      ...(cover(x)
        ? [E([x.m - 16 * x.s, ly - 16 * x.s, 32 * x.s, 32 * x.s], '@accent'), T(x, x.kicker, [x.m, x.top, x.W - x.m * 2, 56 * x.s], 29, { weight: 600, color: x.o.dark ? '@accent' : '@primary', role: 'kicker' })]
        : [E([x.m, ly - r, r * 2, r * 2], cta(x) ? '@accent' : '@primary'), cta(x) ? icon('check', x.m + r * 0.5, ly - r * 0.5, r, '@onAccent', 2.4) : T(x, String(x.i), [x.m, ly - r, r * 2, r * 2], 58, { font: '@head', weight: 800, color: '@onPrimary', align: 'center', valign: 'middle', role: 'number', lh: 1.1 }), icon(x.c.icon, x.W - x.m - 130 * x.s, x.top + 10 * x.s, 130 * x.s, x.o.dark ? '@onDark/60' : '@primary/55', 1.3)]),
      T(x, x.c.title, [x.m, ty, x.W - x.m * 2, room * (cover(x) ? 1 : 0.4)], cover(x) ? 104 : 66, { font: '@head', weight: 800, lh: 1.08, color: ink, role: 'title' }),
      T(x, body(x), [x.m, cover(x) ? ly + 50 * x.s : ty + room * 0.44, x.W - x.m * 2, cover(x) ? x.H - ly - x.bottom - 200 * x.s : room * 0.54], 40, { color: `${ink}/78`, lh: 1.46, role: 'body' }),
      ...footer(x, x.o.dark ? 'dark' : 'light'),
    ] as El[],
  };
};

/** Rows to tick off, drawn as a form. */
const form: Family = (x) => {
  const y = x.top;
  const items = (x.c.items?.length ? x.c.items : (x.c.body ?? '').split(/(?<=[.!?۔])\s+/)).filter(Boolean).slice(0, 4);
  const listTop = y + x.H * 0.34;
  const rowH = Math.min(170 * x.s, (x.H - listTop - x.bottom - 130 * x.s) / Math.max(1, items.length));
  const ink: Paint = x.o.dark ? '@onDark' : '@text';
  if (cover(x) || cta(x)) {
    const room = x.H - y - x.bottom - 170 * x.s;
    return {
      bg: x.o.dark ? '@dark' : '@light',
      els: [
        ...[0, 1, 2].map((k) => R([x.W - x.m - 88 * x.s, y + k * 116 * x.s, 88 * x.s, 88 * x.s], k < 2 || cta(x) ? '@primary' : undefined as any, { r: 18 * x.s, stroke: '@primary', sw: 5 * x.s } as Partial<El>)),
        ...[0, 1, ...(cta(x) ? [2] : [])].map((k) => icon('check', x.W - x.m - 72 * x.s, y + (16 + k * 116) * x.s, 56 * x.s, '@onPrimary', 2.6)),
        T(x, x.kicker, [x.m, y, x.W * 0.6, 60 * x.s], 30, { weight: 600, color: x.o.dark ? '@accent' : '@primary', role: 'kicker' }),
        T(x, x.c.title, [x.m, y + room * 0.36, x.W - x.m * 2, room * 0.42], cover(x) ? 98 : 84, { font: '@head', weight: 800, lh: 1.07, color: ink, role: 'title' }),
        T(x, body(x), [x.m, y + room * 0.81, x.W - x.m * 2, room * 0.19], 38, { color: `${ink}/78`, role: 'body' }),
        ...footer(x, x.o.dark ? 'dark' : 'light', { rule: true }),
      ] as El[],
    };
  }
  return {
    bg: x.o.dark ? '@dark' : '@light',
    els: [
      T(x, num(x), [x.m, y, 160 * x.s, 70 * x.s], 46, { font: '@head', weight: 800, color: x.o.dark ? '@accent' : '@primary', role: 'number', lh: 1.1 }),
      T(x, x.c.title, [x.m, y + 84 * x.s, x.W - x.m * 2, x.H * 0.34 - 130 * x.s], 66, { font: '@head', weight: 800, lh: 1.08, color: ink, role: 'title' }),
      ...items.flatMap((t, k) => [
        L([x.m, listTop + k * rowH, x.W - x.m * 2, 0], `${ink}/18`, 2 * x.s),
        R([x.m, listTop + k * rowH + rowH / 2 - 26 * x.s, 52 * x.s, 52 * x.s], x.o.dark ? '@accent' : '@primary', { r: 12 * x.s } as Partial<El>),
        icon('check', x.m + 9 * x.s, listTop + k * rowH + rowH / 2 - 17 * x.s, 34 * x.s, x.o.dark ? '@onAccent' : '@onPrimary', 3),
        T(x, t, [x.m + 84 * x.s, listTop + k * rowH + 8 * x.s, x.W - x.m * 2 - 84 * x.s, rowH - 16 * x.s], 38, { color: ink, valign: 'middle', lh: 1.32, role: 'body' }),
      ]),
      ...footer(x, x.o.dark ? 'dark' : 'light', { rule: true }),
    ] as El[],
  };
};

const F = { ledger, split, sheet, poster, slope, figure, folder, desk, masthead, picture, voice, route, form };

export interface TemplateInfo { id: string; name: string; style: 'corporate' | 'authority' | 'news'; family: keyof typeof F; opts: Opts; use: string }
const t = (style: TemplateInfo['style'], id: string, name: string, family: keyof typeof F, use: string, opts: Opts = {}): TemplateInfo => ({ id: `${style}-${id}`, name, style, family, use, opts });

export const TEMPLATES: TemplateInfo[] = [
  // Healthrix: professional, corporate, educational
  t('corporate', 'margin', 'Margin notes', 'ledger', 'Step-by-step advice'),
  t('corporate', 'signal', 'Signal block', 'split', 'Service explainers', { deco: true }),
  t('corporate', 'brief', 'One-page brief', 'sheet', 'Short lessons'),
  t('corporate', 'route', 'Care route', 'route', 'Processes in order'),
  t('corporate', 'metric', 'Key figure', 'figure', 'Verified numbers', { dark: true }),
  t('corporate', 'incline', 'Incline', 'slope', 'Tips that build up'),
  t('corporate', 'office', 'Office photo', 'picture', 'Team and workplace', { mirror: true }),
  t('corporate', 'checklist', 'Checklist', 'form', 'Things to prepare'),
  t('corporate', 'statement', 'Statement', 'poster', 'One strong message', { alt: true }),
  t('corporate', 'night', 'Night margin', 'ledger', 'Serious topics', { dark: true }),
  // Accredited Billing: authoritative, educational, conversion
  t('authority', 'casefile', 'Case file', 'folder', 'Claims and denials'),
  t('authority', 'casefile-dark', 'Closed file', 'folder', 'Mistakes to avoid', { dark: true }),
  t('authority', 'audit', 'Audit form', 'form', 'Billing checks', { dark: true }),
  t('authority', 'verdict', 'Verdict', 'poster', 'Myth and fact'),
  t('authority', 'journal', 'Journal', 'masthead', 'Policy updates'),
  t('authority', 'counter', 'Counter', 'figure', 'Reasons and counts'),
  t('authority', 'gradient', 'Deep block', 'split', 'Service pages', { alt: true, mirror: true }),
  t('authority', 'practice', 'Practice photo', 'picture', 'Practice owners', { dark: true, alt: true }),
  t('authority', 'timeline', 'Claim timeline', 'route', 'From visit to payment', { dark: true }),
  t('authority', 'memo', 'Memo', 'sheet', 'Short explainers', { dark: true }),
  // Pulse Pakistan: modern, informative news
  t('news', 'desk', 'News desk', 'desk', 'Daily news'),
  t('news', 'desk-night', 'Late desk', 'desk', 'Evening news', { dark: true }),
  t('news', 'front', 'Front page', 'masthead', 'Big story'),
  t('news', 'lens', 'Photo lead', 'picture', 'Picture stories', { alt: true }),
  t('news', 'lens-dark', 'Dark lead', 'picture', 'Sport and showbiz', { dark: true }),
  t('news', 'voice', 'In their words', 'voice', 'Checked quotes', { dark: true }),
  t('news', 'opinion', 'Opinion', 'voice', 'Views and columns'),
  t('news', 'explainer', 'Explainer', 'figure', 'Numbers behind the story'),
  t('news', 'angle', 'New angle', 'slope', 'Explained in points', { alt: true }),
  t('news', 'bulletin', 'Bulletin', 'sheet', 'Round-ups'),
];

/** A careful guess of how tall a text will be. Boxes still shrink text to fit, so a wrong guess never overflows. */
const guess = (t: TextEl, size: number, head: string) => {
  const per = Math.max(1, t.w / (size * (/Condensed|Oswald|Bebas/.test(t.font === '@head' ? head : t.font) ? 0.46 : t.weight >= 700 ? 0.57 : 0.52)));
  let lines = 0;
  for (const para of t.text.split('\n')) {
    let n = 1, at = 0;
    for (const word of para.split(/\s+/)) { if (at && at + 1 + word.length > per) { n++; at = word.length; } else at += (at ? 1 : 0) + word.length; }
    lines += n;
  }
  return { h: lines * size * t.lh, fits: Math.max(...t.text.split(/\s+/).map((w) => w.length)) <= per };
};
const grow = (t: TextEl, max: number, share: number, head: string) => {
  for (let k = max; k > 1; k -= 0.05) { const g = guess(t, t.size * k, head); if (g.fits && g.h <= t.h * share) { t.size *= k; return; } }
};
/** Short words get bigger letters, and the text below follows its heading instead of leaving a hole. */
function settle(els: El[], x: Ctx): El[] {
  const title = els.find((e): e is TextEl => e.t === 'text' && e.role === 'title');
  if (!title) return els;
  grow(title, cover(x) ? 1.55 : 1.35, cover(x) ? 0.95 : 0.85, x.th.head);
  const bodies = els.filter((e): e is TextEl => e.t === 'text' && e.role === 'body');
  const text = bodies[0];
  if (bodies.length !== 1 || text.y < title.y + title.h * 0.9 || Math.abs(text.x - title.x) > 80 * x.s) return els;
  grow(text, 1.22, 0.6, x.th.head);
  const low = title.y + title.h * 0.95;
  const between = els.filter((e) => e !== text && e !== title && e.y >= low && e.y <= text.y && e.h < 60 * x.s);
  const room = title.h - guess(title, title.size, x.th.head).h * 1.14;
  if (room < 30 * x.s) return els;
  if (cover(x)) { title.valign = 'bottom'; return els; }
  title.h -= room;
  for (const e of [...between, text]) e.y -= room;
  text.h += room;
  return els;
}

export function buildSlide(tpl: TemplateInfo, th: Theme, c: SlideContent, i: number, n: number, W: number, H: number, kicker: string): Slide {
  const s = Math.min(W / 1080, H / 1080);
  const tall = H / W > 1.6;
  const m = 84 * s;
  const ctx: Ctx = { W, H, s, m, i, n, c, kicker, th, o: tpl.opts, top: tall ? H * 0.13 : m, bottom: tall ? H * 0.12 : 54 * s };
  const { bg, els } = F[tpl.family](ctx);
  let out = settle(els, ctx).filter((e) => e.t !== 'text' || e.text.trim());
  if (c.kind === 'cta' && tpl.family !== 'folder' && tpl.family !== 'picture' && c.stat) out = out.concat([]);
  if (th.rtl) {
    out = out.map((e) => {
      const r = { ...e, x: W - e.x - e.w };
      if (r.t === 'text' && r.align !== 'center') r.align = r.align === 'left' ? 'right' : 'left';
      return r;
    });
  }
  return { id: uid(), bg, els: out };
}

export function buildCarousel(content: CarouselContent, templateId: string, brand: BrandInput, size: { w: number; h: number }): Doc {
  const tpl = TEMPLATES.find((x) => x.id === templateId) ?? TEMPLATES[0];
  const th = themeFromBrand(brand, content.slides.map((s) => s.title).join(' '));
  const slides = content.slides.map((c, i) => buildSlide(tpl, th, c, i, content.slides.length, size.w, size.h, content.kicker || brand.name));
  return { v: 1, width: size.w, height: size.h, templateId: tpl.id, theme: th, slides };
}

/** Words of a document in reading order, used to change the template without losing edits. */
export function extractContent(doc: Doc): CarouselContent {
  const pick = (s: Slide, role: TextEl['role']) => s.els.filter((e): e is TextEl => e.t === 'text' && e.role === role).map((e) => e.text);
  const n = doc.slides.length;
  return {
    title: pick(doc.slides[0], 'title')[0] ?? '',
    kicker: pick(doc.slides[0], 'kicker')[0],
    slides: doc.slides.map((s, i) => {
      const rows = pick(s, 'body');
      const ic = s.els.find((e) => e.t === 'path' && e.icon && e.icon !== 'check');
      const lines = rows.length > 1 ? rows : (rows[0] ?? '').split('\n');
      const list = rows.length > 1 || (lines.length > 1 && lines.every((l) => l.startsWith('•')));
      return {
        kind: i === 0 ? 'cover' : i === n - 1 && n > 2 ? 'cta' : list ? 'list' : 'point',
        title: pick(s, 'title')[0] ?? '',
        body: list ? undefined : rows[0],
        items: list ? lines.map((l) => l.replace(/^•\s*/, '')) : undefined,
        stat: pick(s, 'stat')[0],
        icon: ic && ic.t === 'path' ? ic.icon : undefined,
      };
    }),
  };
}

/** Starting text for an empty carousel: instructions, never invented facts. */
export const BLANK_CONTENT: CarouselContent = {
  title: 'Write your headline here',
  slides: [
    { kind: 'cover', title: 'Write your headline here', body: 'Say who this is for and what they will learn.' },
    { kind: 'point', title: 'First point', body: 'Explain one idea in two short sentences.', icon: 'lightbulb' },
    { kind: 'point', title: 'Second point', body: 'Add a detail the reader can use today.', icon: 'clipboard-check' },
    { kind: 'cta', title: 'Tell people what to do next', body: 'Add one clear action.', icon: 'message-circle' },
  ],
};
