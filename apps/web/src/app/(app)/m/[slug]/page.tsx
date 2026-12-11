'use client';

import { use } from 'react';
import { notFound } from 'next/navigation';
import { Construction } from 'lucide-react';
import { Badge, Card, PageHeader, StatusBadge } from '@/components/ui';
import { MODULES } from '@/lib/modules';

/** Honest placeholder for modules that are not built yet: no buttons, no fake data. */
export default function PendingModule({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const m = MODULES.find((x) => x.slug === slug && x.href === `/m/${slug}`);
  if (!m) notFound();
  const Icon = m.icon;
  return (
    <div>
      <PageHeader title={m.name} description={m.summary} />
      <Card className="flex flex-col items-center px-6 py-16 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-500 dark:bg-ink-800">
          <Icon className="h-6 w-6" />
        </div>
        <div className="mt-4 flex items-center gap-2">
          <StatusBadge status={m.status} />
          <Badge>Planned for {m.milestone}</Badge>
        </div>
        <p className="mt-4 max-w-lg text-sm text-zinc-500 dark:text-zinc-400">
          This module is not built yet, so it shows no controls or sample data. It will appear here when it works with real data and has passed its tests.
        </p>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-zinc-400"><Construction className="h-3.5 w-3.5" /> See docs/ROADMAP.md for the milestone plan.</p>
      </Card>
    </div>
  );
}
