'use client';

import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/outfit';
import '@fontsource-variable/inter';
import '@fontsource-variable/work-sans';
import '@fontsource-variable/manrope';
import '@fontsource-variable/open-sans';
import '@fontsource-variable/noto-nastaliq-urdu';
import '@fontsource/dm-serif-display/400.css';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow/800.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/700.css';
import '@fontsource/poppins/800.css';
import { useEffect, useState } from 'react';
import type { Doc, Theme } from '@aisos/design';

export interface CustomFont { id: string; family: string; url: string }

const STATIC = new Set(['DM Serif Display', 'Barlow', 'Barlow Condensed', 'Poppins']);
const custom = new Map<string, Promise<unknown>>();

/** Uploaded fonts are registered under their own name with a prefix, so they cannot replace a built-in one. */
export const customFamily = (f: CustomFont) => `Custom ${f.family}`;
export function registerFonts(list: CustomFont[]) {
  for (const f of list) {
    const name = customFamily(f);
    if (custom.has(name)) continue;
    const face = new FontFace(name, `url(${f.url})`);
    document.fonts.add(face);
    custom.set(name, face.load().catch(() => null));
  }
}

/** Family name as the browser knows it. */
export function cssFamily(font: string, theme: Theme): string {
  const name = font === '@head' ? theme.head : font === '@body' ? theme.body : font;
  return name.startsWith('Custom ') || STATIC.has(name) ? name : `${name} Variable`;
}

/** Wait until every font used in a design is ready: text is measured on a canvas, which does not wait by itself. */
export async function loadDocFonts(doc: Doc): Promise<void> {
  const jobs = new Map<string, string>();
  for (const s of doc.slides) for (const e of s.els) if (e.t === 'text') {
    const key = `${e.italic ? 'italic ' : ''}${e.weight} 40px "${cssFamily(e.font, doc.theme)}"`;
    jobs.set(key, (jobs.get(key) ?? '0123456789') + e.text);
  }
  await Promise.race([
    Promise.all([...jobs].map(([f, text]) => document.fonts.load(f, text).catch(() => null)).concat([...custom.values()] as any)),
    new Promise((r) => setTimeout(r, 8000)),
  ]);
}

const fontKey = (doc: Doc) => doc.slides.map((s) => s.els.map((e) => (e.t === 'text' ? `${e.font}${e.weight}${/[\u0600-\u06FF]/.test(e.text) ? 'u' : ''}` : '')).join()).join() + doc.theme.head + doc.theme.body;
/** Counts up each time newly needed fonts have arrived. 0 means not ready yet. */
export function useDocFonts(doc: Doc): number {
  const key = fontKey(doc);
  const [ready, setReady] = useState(0);
  useEffect(() => {
    let on = true;
    void loadDocFonts(doc).then(() => on && setReady((n) => n + 1));
    return () => { on = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return ready;
}
