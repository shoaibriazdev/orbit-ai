'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import type { Doc } from '@aisos/design';

const SlideStage = dynamic(() => import('./slide-stage'), { ssr: false });

/** A slide preview that fills its container and draws only when it comes near the screen. */
export function SlideView({ doc, index = 0, media, className, hints }: { hints?: boolean; doc: Doc; index?: number; media: Record<string, string>; className?: string; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const size = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); seen.disconnect(); } }, { rootMargin: '300px' });
    size.observe(el);
    seen.observe(el);
    return () => { size.disconnect(); seen.disconnect(); };
  }, []);
  return (
    <div ref={ref} className={className} style={{ aspectRatio: `${doc.width} / ${doc.height}` }} aria-hidden>
      {near && w > 0 && <SlideStage doc={doc} index={Math.min(index, doc.slides.length - 1)} media={media} width={w} hints={hints} />}
    </div>
  );
}
