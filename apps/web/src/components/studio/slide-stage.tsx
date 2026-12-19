'use client';

import type Konva from 'konva';
import { useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Layer, Stage } from 'react-konva';
import type { Doc } from '@aisos/design';
import { loadDocFonts, useDocFonts } from './fonts';
import { Background, clearTextCache, ElNode, loadImage, type Media } from './render';

/** A still picture of one slide, drawn by the same code as the editor and the export. */
export default function SlideStage({ doc, index, media, width, hints }: { doc: Doc; index: number; media: Media; width: number; hints?: boolean }) {
  const ready = useDocFonts(doc);
  useMemo(() => clearTextCache(), [ready]);
  if (!ready) return <div style={{ width, aspectRatio: `${doc.width}/${doc.height}` }} />;
  return <Frame key={ready} doc={doc} index={index} media={media} width={width} hints={hints} />;
}

function Frame({ doc, index, media, width, stageRef, ratio, hints }: { hints?: boolean; doc: Doc; index: number; media: Media; width: number; stageRef?: (s: Konva.Stage | null) => void; ratio?: number }) {
  const s = width / doc.width;
  const slide = doc.slides[index];
  return (
    <Stage ref={stageRef} width={width} height={doc.height * s} scaleX={s} scaleY={s} listening={false} pixelRatio={ratio}>
      <Layer listening={false}>
        <Background doc={doc} index={index} />
        {slide.els.map((e) => <ElNode key={e.id} e={e} doc={doc} n={index + 1} total={doc.slides.length} media={media} hints={hints} />)}
      </Layer>
    </Stage>
  );
}

/** Draw a slide off screen at its real size. Fonts and pictures are loaded first, so nothing is missing in the file. */
export async function slideBlob(doc: Doc, index: number, media: Media, o: { width?: number; type?: 'image/png' | 'image/jpeg'; quality?: number } = {}): Promise<Blob> {
  await loadDocFonts(doc);
  clearTextCache();
  const ids = [doc.theme.logoId, doc.theme.logoLightId, ...doc.slides[index].els.map((e) => (e.t === 'image' ? e.assetId : null))];
  await Promise.all(ids.map((id) => (id && media[id] ? loadImage(media[id]) : null)));
  const host = document.createElement('div');
  const root = createRoot(host);
  let stage: Konva.Stage | null = null;
  flushSync(() => root.render(<Frame doc={doc} index={index} media={media} width={o.width ?? doc.width} ratio={1} stageRef={(s) => { stage = s ?? stage; }} />));
  try {
    if (!stage) throw new Error('The slide could not be drawn');
    const canvas = (stage as Konva.Stage).toCanvas({ pixelRatio: 1 });
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, o.type ?? 'image/png', o.quality ?? 0.92));
    if (!blob) throw new Error('The slide could not be saved as a picture');
    return blob;
  } finally {
    setTimeout(() => root.unmount(), 0);
  }
}
