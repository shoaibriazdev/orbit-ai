'use client';

import type { ContentFlag, PostStatus } from '@aisos/core/content';
import { Badge, cn } from './ui';
import { platformName, STATUS_LABEL, STATUS_TONE, textDir } from '@/lib/format';

export interface Post {
  id: string; workspaceId: string; campaignId: string | null; title: string; contentType: string; platform: string; language: string; status: PostStatus; hook: string | null; caption: string; cta: string | null; hashtags: string[]; linkUrl: string | null;
  imagePrompt: string | null; mediaIds: string[]; designId: string | null; media: { id: string; thumbUrl: string }[]; thumbUrl: string | null; scheduledAt: string | null; flags: ContentFlag[]; sensitive: boolean; humanVerifiedAt: string | null; approvedAt: string | null;
  dueNotifiedAt: string | null; publishedAt: string | null; publishedUrl: string | null; error: string | null; aiMeta: any; seriesId: string | null; version: number; createdAt: string; updatedAt: string;
}

/** The picture of a post, or its first words on a quiet tile when there is none. */
export function PostThumb({ post, className }: { post: Pick<Post, 'thumbUrl' | 'title'>; className?: string }) {
  if (post.thumbUrl) return <img src={post.thumbUrl} alt="" loading="lazy" className={cn('shrink-0 bg-zinc-100 object-cover dark:bg-ink-800', className)} />; // eslint-disable-line @next/next/no-img-element
  return <span aria-hidden className={cn('flex shrink-0 items-center justify-center overflow-hidden bg-zinc-100 text-center text-[10px] font-medium leading-tight text-zinc-400 dark:bg-ink-800', className)}>Aa</span>;
}

export const PostStatusBadge = ({ status }: { status: PostStatus }) => <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;

export function PlatformTag({ id, className }: { id: string; className?: string }) {
  return <span className={cn('text-[13px] text-zinc-600 dark:text-zinc-400', className)}>{platformName(id)}</span>;
}

/** How the post reads on a phone. It is our own neutral frame, not a copy of any platform's screen. */
export function PostPreview({ text, name, mark, images, className }: { text: string; name: string; mark: React.ReactNode; images: string[]; className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900 dark:border-ink-700 dark:bg-ink-850 dark:text-zinc-100', className)}>
      <div className="flex items-center gap-2.5 px-4 py-3">{mark}<span className="text-sm font-medium">{name}</span></div>
      <p {...textDir(text)} className="line-clamp-[9] whitespace-pre-wrap break-words px-4 pb-3 text-sm leading-relaxed">{text || <span className="text-zinc-400">The text appears here.</span>}</p>
      {images.length > 0 && <div className="scroll-thin flex snap-x snap-mandatory overflow-x-auto">{images.map((u) => <img key={u} src={u} alt="" className="w-full shrink-0 snap-center object-contain" />)}</div> /* eslint-disable-line @next/next/no-img-element */}
    </div>
  );
}

export function Flags({ flags }: { flags: ContentFlag[] }) {
  if (!flags.length) return null;
  return (
    <ul className="space-y-1.5">
      {flags.map((f, i) => <li key={i} className="flex items-start gap-2 text-[13px]"><Badge tone={f.severity === 'block' ? 'red' : f.severity === 'warn' ? 'amber' : 'neutral'}>{f.severity === 'block' ? 'Must fix' : f.severity === 'warn' ? 'Check' : 'Note'}</Badge><span className="min-w-0"><span className="font-medium">{f.text}</span> <span className="text-zinc-600 dark:text-zinc-400">{f.message}</span></span></li>)}
    </ul>
  );
}
