import { describe, expect, it } from 'vitest';
import { BLANK_CONTENT, buildCarousel, contrast, extractContent, paint, resizeDoc, SIZES, TEMPLATES, themeFromBrand, validateDoc, type CarouselContent } from '../src';

const brand = { name: 'Test Co', colors: [{ name: 'Primary', hex: '#066aab' }, { name: 'Accent', hex: '#00d2ff' }, { name: 'Dark', hex: '#003366' }], fonts: ['Plus Jakarta Sans', 'Inter'], website: 'https://www.example.com/' };
const content: CarouselContent = {
  title: 'T', slides: [
    { kind: 'cover', title: '5 reasons medical claims get denied', body: 'And how to fix each one.', icon: 'file-x-2' },
    { kind: 'point', title: 'Eligibility was not checked', body: 'Check coverage before every visit.', icon: 'search' },
    { kind: 'list', title: 'Before you submit', items: ['Check the code', 'Check the ID', 'Check the date'], icon: 'list-checks' },
    { kind: 'cta', title: 'Review your last ten denials', body: 'Start this week.' },
  ],
};

describe('templates', () => {
  it('has at least 30 with unique ids, ten per style', () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBeGreaterThanOrEqual(30);
    for (const s of ['corporate', 'authority', 'news']) expect(TEMPLATES.filter((t) => t.style === s)).toHaveLength(10);
  });
  it('every template builds a valid document in every size, with text inside the page', () => {
    for (const t of TEMPLATES) for (const s of SIZES) {
      const d = buildCarousel(content, t.id, brand, s);
      expect(validateDoc(JSON.parse(JSON.stringify(d))), `${t.id} ${s.id}`).toBe(true);
      for (const sl of d.slides) {
        expect(sl.els.some((e) => e.t === 'text' && e.role === 'title'), t.id).toBe(true);
        for (const e of sl.els) if (e.t === 'text') {
          expect(e.x, `${t.id} ${s.id} ${e.role} x`).toBeGreaterThanOrEqual(0);
          expect(e.x + e.w, `${t.id} ${s.id} ${e.role} right`).toBeLessThanOrEqual(s.w + 1);
          expect(e.y, `${t.id} ${s.id} ${e.role} y`).toBeGreaterThanOrEqual(0);
          expect(e.y + e.h, `${t.id} ${s.id} ${e.role} bottom`).toBeLessThanOrEqual(s.h + 1);
          expect(e.h, `${t.id} ${s.id} ${e.role} height`).toBeGreaterThan(10);
        }
      }
    }
  });
  it('keeps the words when the template changes', () => {
    for (const t of TEMPLATES) {
      const back = extractContent(buildCarousel(content, t.id, brand, SIZES[0]));
      expect(back.slides.map((s) => s.title), t.id).toEqual(content.slides.map((s) => s.title));
      expect(back.slides[2].items ?? back.slides[2].body, t.id).toEqual(content.slides[2].items);
    }
  });
  it('mirrors for Urdu and uses a Nastaliq font', () => {
    const d = buildCarousel({ ...BLANK_CONTENT, slides: [{ kind: 'cover', title: 'پاکستان کی خبریں' }] }, 'news-desk', brand, SIZES[0]);
    expect(d.theme.rtl).toBe(true);
    expect(d.theme.head).toBe('Noto Nastaliq Urdu');
    expect(d.slides[0].els.find((e) => e.t === 'text' && e.role === 'title')).toMatchObject({ align: 'right' });
  });
  it('picks readable text colours and resolves tokens', () => {
    const th = themeFromBrand(brand);
    expect(contrast(th.colors.primary, th.colors.onPrimary)).toBeGreaterThan(4.5);
    expect(paint('@primary/50', th)).toBe('rgba(6,106,171,0.5)');
    expect(th.handle).toBe('example.com');
  });
  it('resizes without pushing text off the page', () => {
    const d = resizeDoc(buildCarousel(content, 'corporate-margin', brand, SIZES[0]), 1080, 1920);
    for (const s of d.slides) for (const e of s.els) if (e.t === 'text') expect(e.y + e.h).toBeLessThanOrEqual(1921);
  });
});
