'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { Alert, Button, Skeleton } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';

const CarouselEditor = dynamic(() => import('@/components/studio/editor').then((m) => m.CarouselEditor), { ssr: false, loading: () => <div className="p-8"><Skeleton className="h-[70vh]" /></div> });

export default function EditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { orgId, companyId } = useSession();
  const [postId, setPostId] = useState<string | null>(null);
  useEffect(() => setPostId(new URLSearchParams(location.search).get('post')), []);
  const d = useApi<any>(orgId && companyId ? `/orgs/${orgId}/workspaces/${companyId}/designs/${id}` : null);
  if (d.error) return <div className="p-8"><Alert tone="red" title="This carousel could not be opened" action={<Link href="/carousels"><Button variant="secondary" size="sm">All carousels</Button></Link>}>{d.error}. If it belongs to another company, switch to that company first.</Alert></div>;
  if (!d.data) return <div className="p-8"><Skeleton className="h-[70vh]" /></div>;
  return <CarouselEditor key={id} data={d.data} postId={postId} />;
}
