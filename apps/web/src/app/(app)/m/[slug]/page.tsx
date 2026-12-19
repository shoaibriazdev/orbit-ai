'use client';

import Link from 'next/link';
import { use } from 'react';
import { notFound } from 'next/navigation';
import { MODULES } from '@/lib/modules';

/** Honest page for modules that are not built: no controls and no sample data. */
export default function PendingModule({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const m = MODULES.find((x) => x.slug === slug && x.href === `/m/${slug}`);
  if (!m) notFound();
  const Icon = m.icon;
  return (
    <div className="mx-auto max-w-xl py-16">
      <Icon className="h-9 w-9 text-zinc-400" />
      <h1 className="mt-5 text-[26px] font-semibold tracking-tight">{m.name} is not built yet</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-300">{m.summary}</p>
      {m.note && <p className="mt-2 text-zinc-600 dark:text-zinc-300">{m.note}</p>}
      <p className="mt-6 text-sm text-zinc-500 dark:text-zinc-400">
        This page has no buttons or sample numbers on purpose. Ready now: <Link className="font-medium text-brand-700 underline dark:text-brand-300" href="/generate">write posts with AI</Link>, <Link className="font-medium text-brand-700 underline dark:text-brand-300" href="/carousels">design a carousel</Link> or <Link className="font-medium text-brand-700 underline dark:text-brand-300" href="/calendar">plan the calendar</Link>.
      </p>
    </div>
  );
}
