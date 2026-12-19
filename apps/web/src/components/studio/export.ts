import { zipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import type { Doc } from '@aisos/design';
import type { Media } from './render';
import { slideBlob } from './slide-stage';

export type ExportKind = 'png' | 'jpg' | 'zip' | 'pdf' | 'json';
export const safeName = (s: string) => s.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'carousel';

export function download(data: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

export async function slideBlobs(doc: Doc, media: Media, type: 'image/png' | 'image/jpeg', onStep?: (n: number) => void): Promise<Blob[]> {
  const out: Blob[] = [];
  for (let i = 0; i < doc.slides.length; i++) { onStep?.(i + 1); out.push(await slideBlob(doc, i, media, { type })); }
  return out;
}

/** Makes the file and returns it with its name. */
export async function exportFile(kind: ExportKind, doc: Doc, name: string, media: Media, index: number, onStep?: (n: number) => void): Promise<{ blob: Blob; name: string }> {
  const base = safeName(name);
  if (kind === 'json') return { blob: new Blob([JSON.stringify({ kind: 'orbit-design', version: 1, name, doc }, null, 1)], { type: 'application/json' }), name: `${base}.orbit.json` };
  if (kind === 'png' || kind === 'jpg') return { blob: await slideBlob(doc, index, media, { type: kind === 'png' ? 'image/png' : 'image/jpeg' }), name: `${base}-${index + 1}.${kind}` };
  const bytes = await Promise.all((await slideBlobs(doc, media, kind === 'zip' ? 'image/png' : 'image/jpeg', onStep)).map(async (b) => new Uint8Array(await b.arrayBuffer())));
  if (kind === 'zip') {
    const z = zipSync(Object.fromEntries(bytes.map((b, i) => [`${base}-${String(i + 1).padStart(2, '0')}.png`, b])), { level: 0 });
    return { blob: new Blob([z as BlobPart], { type: 'application/zip' }), name: `${base}.zip` };
  }
  // LinkedIn shows a PDF as a swipeable document. One page per slide, same proportions.
  const pdf = await PDFDocument.create();
  pdf.setTitle(name);
  for (const b of bytes) {
    const im = await pdf.embedJpg(b);
    const w = 612, h = (doc.height / doc.width) * w;
    pdf.addPage([w, h]).drawImage(im, { x: 0, y: 0, width: w, height: h });
  }
  return { blob: new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' }), name: `${base}.pdf` };
}
