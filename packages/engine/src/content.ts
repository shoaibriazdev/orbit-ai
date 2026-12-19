import { z } from 'zod';
import { addDays, cleanHashtag, platform, zonedToUtc } from '@aisos/core';
import { withTenant, type Db } from '@aisos/db';
import { buildCarousel, ICON_NAMES, TEMPLATES, type CarouselContent } from '@aisos/design';
import { brandInput, checkPost, companyPrompt, loadCompany, type Company } from './company';
import { AiUnavailableError, runText, type RunScope, type Task } from './router';

// ---------- JSON from models ----------
export function parseJson(text: string): unknown {
  const t = text.replace(/```(?:json)?/gi, '');
  const start = t.indexOf('{');
  if (start < 0) throw new Error('no JSON object in the answer');
  const body = t.slice(start, t.lastIndexOf('}') + 1 || undefined);
  for (const s of [body, body.replace(/,\s*([}\]])/g, '$1')]) {
    try { return JSON.parse(s); } catch { /* try the next form */ }
  }
  throw new Error('the answer was not valid JSON');
}

export async function runJson<T extends z.ZodTypeAny>(scope: RunScope, schema: T, input: { system: string; prompt: string; maxTokens?: number }): Promise<{ data: z.infer<T>; meta: { provider: string; model: string } }> {
  let problem = '';
  for (let i = 0; i < 2; i++) {
    const r = await runText(scope, {
      system: input.system,
      prompt: `${input.prompt}\n\nReturn one valid JSON object only. No markdown, no comments.${problem ? ` Your last answer was rejected: ${problem}. Keep it shorter.` : ''}`,
      maxTokens: input.maxTokens ?? 1600, json: true,
    });
    try {
      return { data: schema.parse(parseJson(r.text)), meta: { provider: r.provider, model: r.model } };
    } catch (err) {
      problem = r.truncated ? 'it was cut off' : err instanceof z.ZodError ? err.issues.slice(0, 2).map((x) => `${x.path.join('.')} ${x.message}`).join(', ') : (err as Error).message;
    }
  }
  throw new AiUnavailableError('AI_FAILED', `The AI answer could not be used (${problem}). Try again or choose another model.`);
}

const str = (max: number) => z.string().trim().transform((s) => s.slice(0, max));
const tags = z.union([z.array(z.string()), z.string().transform((s) => s.split(/[\s,]+/))]).default([]).transform((a) => [...new Set(a.map(cleanHashtag).filter(Boolean))].slice(0, 15));

const planSchema = z.object({
  name: str(120).default(''),
  strategy: str(1500).default(''),
  pillars: z.array(str(120)).max(8).default([]),
  items: z.array(z.object({ topic: str(200), angle: str(300).default(''), platform: z.string().optional(), type: z.string().optional() })).min(1),
});
const postsSchema = z.object({
  posts: z.array(z.object({
    n: z.coerce.number().optional(), title: str(160), hook: str(300).default(''), caption: str(60000), cta: str(300).default(''), hashtags: tags, imagePrompt: str(1200).default(''),
  })).min(1),
});
const carouselSchema = z.object({
  title: str(200),
  slides: z.array(z.object({
    title: str(160), body: str(500).optional(), items: z.array(str(160)).max(5).optional(), icon: z.string().optional(), kind: z.string().optional(),
  })).min(3).max(14),
  caption: str(3000).default(''),
  hashtags: tags,
});
const extrasSchema = z.object({
  videoScript: str(4000).default(''), voiceScript: str(2500).default(''), blogIdeas: z.array(str(200)).max(10).default([]),
});

const PLATFORM_LINE = (ids: string[]) => ids.map((id) => platform(id)).filter(Boolean).map((p) => `- ${p!.name} (${p!.id}): at most ${p!.captionLimit} characters in total, ${p!.hashtagMax} hashtags at most. ${p!.note}`).join('\n');
const LANG = (l: string) => (/roman/i.test(l) ? 'Roman Urdu (Urdu written in Latin letters)' : /urdu/i.test(l) ? 'Urdu, in Urdu script' : l);
const NUMBERS = 'Do not use any number, percentage, price, date, client result, guarantee or certification unless it appears in the verified facts or the brief.';

// ---------- Carousel ----------
export interface CarouselRequest { topic: string; slides: number; language: string; templateId?: string; width: number; height: number; notes?: string }
export async function writeCarousel(scope: Omit<RunScope, 'task'>, c: Company, r: CarouselRequest) {
  const { data, meta } = await runJson({ ...scope, task: 'carousel' }, carouselSchema, {
    system: companyPrompt(c, r.topic),
    prompt: [
      `Write a social media carousel about: ${r.topic}`,
      r.notes ? `Notes: ${r.notes}` : '',
      `Language: ${LANG(r.language)}. Exactly ${r.slides} slides: slide 1 is the cover, the last slide is a call to action, the ones between teach one idea each.`,
      'Titles: at most 9 words. Body: at most 30 words, plain and useful. Use "items" (3 or 4 short lines) instead of body only where a list is clearer.',
      NUMBERS,
      `icon: choose from ${ICON_NAMES.join(', ')}.`,
      'JSON: {"title": "", "slides": [{"title": "", "body": "", "items": [], "icon": ""}], "caption": "caption for the post", "hashtags": []}',
    ].filter(Boolean).join('\n'),
    maxTokens: 2200,
  });
  const last = data.slides.length - 1;
  const content: CarouselContent = {
    title: data.title,
    slides: data.slides.map((s, i) => ({
      kind: i === 0 ? 'cover' : i === last ? 'cta' : s.items?.length ? 'list' : 'point',
      title: s.title, body: s.body || undefined, items: s.items?.length ? s.items : undefined,
      icon: s.icon && ICON_NAMES.includes(s.icon) ? s.icon : i === last ? 'message-circle' : 'lightbulb',
    })),
  };
  const style = (c.brand?.design_style as string) ?? 'corporate';
  const templateId = r.templateId ?? TEMPLATES.find((t) => t.style === style)?.id ?? TEMPLATES[0].id;
  return { content, doc: buildCarousel(content, templateId, brandInput(c), { w: r.width, h: r.height }), caption: data.caption, hashtags: data.hashtags, meta };
}

// ---------- Regenerate one part ----------
export const SECTIONS = ['title', 'hook', 'caption', 'cta', 'hashtags', 'imagePrompt'] as const;
export type Section = (typeof SECTIONS)[number];
const SECTION_HELP: Record<Section, string> = {
  title: 'a short internal title, at most 10 words', hook: 'the first line that makes the right reader stop, at most 15 words, no clickbait', caption: 'the main text of the post, without hook, call to action or hashtags',
  cta: 'one clear call to action, at most 15 words', hashtags: 'relevant hashtags as one line separated by spaces', imagePrompt: 'a detailed prompt for an image generator describing scene, light and composition, with no text in the image',
};
export async function regenerateSection(scope: Omit<RunScope, 'task'>, c: Company, post: any, section: Section, instruction?: string, language?: string): Promise<{ value: string; meta: { provider: string; model: string } }> {
  const { data, meta } = await runJson({ ...scope, task: language ? 'translate' : 'caption' }, z.object({ value: z.union([z.string(), z.array(z.string()).transform((a) => a.join(' '))]).pipe(z.string().trim().min(1)) }), {
    system: companyPrompt(c, `${post.title} ${post.caption}`),
    prompt: [
      language ? `Rewrite the ${section} of this post in ${LANG(language)}. Keep the meaning and every fact.` : `Write a new version of the ${section} for this post. The ${section} is ${SECTION_HELP[section]}.`,
      instruction ? `Instruction: ${instruction}` : '',
      `Platform rules:\n${PLATFORM_LINE([post.platform])}`,
      `Language: ${LANG(language ?? post.language)}.`, NUMBERS,
      `Current post:\nTitle: ${post.title}\nHook: ${post.hook ?? ''}\nCaption: ${post.caption}\nCall to action: ${post.cta ?? ''}\nHashtags: ${(post.hashtags ?? []).join(' ')}`,
      'JSON: {"value": ""}',
    ].filter(Boolean).join('\n'),
    maxTokens: section === 'caption' ? 1400 : 500,
  });
  return { value: data.value, meta };
}

// ---------- Posts (database) ----------
export interface NewPost {
  title: string; platform: string; contentType?: string; language?: string; status?: string; hook?: string | null; caption?: string; cta?: string | null; hashtags?: string[];
  linkUrl?: string | null; imagePrompt?: string | null; mediaIds?: string[]; designId?: string | null; scheduledAt?: Date | string | null; campaignId?: string | null; aiMeta?: unknown; seriesId?: string | null;
}
export async function insertPost(db: Db, c: Company, orgId: string, actorId: string | null, p: NewPost) {
  const chk = checkPost(c, { caption: p.caption ?? '', hook: p.hook, cta: p.cta, hashtags: p.hashtags, platform: p.platform });
  const r = await db.query(
    `insert into posts (org_id, workspace_id, campaign_id, title, content_type, platform, language, status, hook, caption, cta, hashtags, link_url, image_prompt, media_ids, design_id, scheduled_at, flags, sensitive, ai_meta, series_id, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) returning *`,
    [orgId, c.ws.id, p.campaignId ?? null, p.title, p.contentType ?? 'post', p.platform, p.language ?? 'English', p.status ?? 'draft', p.hook || null, p.caption ?? '', p.cta || null, p.hashtags ?? [], p.linkUrl ?? null,
      p.imagePrompt || null, p.mediaIds ?? [], p.designId ?? null, p.scheduledAt ?? null, JSON.stringify(chk.flags), chk.sensitive, JSON.stringify(p.aiMeta ?? {}), p.seriesId ?? null, actorId],
  );
  await snapshotPost(db, r.rows[0], actorId, 'Created');
  return r.rows[0];
}

export const SNAPSHOT_FIELDS = ['title', 'content_type', 'platform', 'language', 'hook', 'caption', 'cta', 'hashtags', 'link_url', 'image_prompt', 'media_ids', 'design_id'] as const;
export async function snapshotPost(db: Db, row: any, actorId: string | null, note: string) {
  await db.query('insert into post_versions (org_id, post_id, version, snapshot, note, actor_id) values ($1,$2,$3,$4,$5,$6)', [
    row.org_id, row.id, row.version, JSON.stringify(Object.fromEntries(SNAPSHOT_FIELDS.map((f) => [f, row[f]]))), note, actorId,
  ]);
}

export async function notify(db: Db, orgId: string, n: { workspaceId?: string | null; kind: string; title: string; body?: string; link?: string }) {
  await db.query('insert into notifications (org_id, workspace_id, kind, title, body, link) values ($1,$2,$3,$4,$5,$6)', [orgId, n.workspaceId ?? null, n.kind, n.title.slice(0, 200), n.body?.slice(0, 500) ?? null, n.link ?? null]);
}

// ---------- Campaigns ----------
interface PlanItem { topic: string; angle: string; platform: string; type: string; date: string; time: string; postId?: string; designId?: string }
interface Plan { strategy?: string; pillars?: string[]; items?: PlanItem[]; videoScript?: string; voiceScript?: string; blogIdeas?: string[]; extras?: boolean }

/** Spread posts evenly over the days and platforms; times are the platform's general starting slots. */
export function layoutItems(count: number, days: number, start: string, platforms: string[]): { date: string; time: string; platform: string }[] {
  const perDay = new Map<string, number>();
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(start, Math.floor((i * days) / count));
    const pf = platforms[i % platforms.length];
    const slots = platform(pf)?.defaultSlots ?? ['09:00'];
    const key = `${date}:${pf}`;
    const n = perDay.get(key) ?? 0;
    perDay.set(key, n + 1);
    const [h, m] = slots[n % slots.length].split(':').map(Number);
    const shifted = Math.min(22, h + Math.floor(n / slots.length) * 2);
    return { date, time: `${String(shifted).padStart(2, '0')}:${String(m).padStart(2, '0')}`, platform: pf };
  });
}

/**
 * Runs (or continues) one campaign. Progress is saved after every step, so a restart or a used-up
 * free limit never loses work. Returns how long to wait when the AI limit is used up.
 */
export async function runCampaign(orgId: string, campaignId: string, o: { patienceMs?: number } = {}): Promise<{ status: string; retryInMs?: number }> {
  const first = await withTenant(orgId, async (db) => {
    const camp = (await db.query("update campaigns set status = 'running', error = null, updated_at = now() where id = $1 and status in ('queued', 'running', 'waiting') returning *", [campaignId])).rows[0];
    return camp ? { camp, company: await loadCompany(db, camp.workspace_id) } : null;
  });
  if (!first?.company) return { status: 'skipped' };
  const { camp, company: c } = first;
  const plan: Plan = camp.plan ?? {};
  const scope = (task: Task): RunScope => ({ orgId, workspaceId: camp.workspace_id, actorId: camp.created_by, task, purpose: `campaign:${task}`, patienceMs: o.patienceMs ?? 0 });
  const save = (progress: number, stage: string) =>
    withTenant(orgId, (db) => db.query("update campaigns set plan = $2, progress = $3, stage = $4, name = $5, updated_at = now() where id = $1 and status = 'running'", [campaignId, JSON.stringify(plan), progress, stage, camp.name]))
      .then((r) => { if (!r.rowCount) throw new Stopped(); });
  const brief = `Brief: ${camp.brief}${camp.goal ? `\nGoal: ${camp.goal}` : ''}`;
  const total: number = camp.post_count;

  try {
    // 1. Strategy and topics, ten at a time
    plan.items ??= [];
    const slots = layoutItems(total, camp.days, new Date(camp.start_date.getTime() - camp.start_date.getTimezoneOffset() * 60000).toISOString().slice(0, 10), camp.platforms);
    while (plan.items.length < total) {
      await save(5, 'Planning the campaign');
      const from = plan.items.length;
      const batch = slots.slice(from, from + 10);
      const { data } = await runJson(scope('strategy'), planSchema, {
        system: companyPrompt(c, camp.brief),
        prompt: [
          `Plan ${batch.length} social media posts${from ? ' that continue this campaign' : ''}.`, brief,
          from ? `Topics already used (do not repeat): ${plan.items.map((i) => i.topic).join('; ')}` : '',
          `Write in ${LANG(camp.language)}. Post slots in order:\n${batch.map((b, i) => `${i + 1}. ${platform(b.platform)?.name} on ${b.date}`).join('\n')}`,
          'Each item needs a different, specific topic. type is one of: post, carousel, reel, article, poll. Use carousel for about one in four items, never for x, google_business or wordpress.',
          NUMBERS,
          'JSON: {"name": "campaign name", "strategy": "3 to 5 sentences", "pillars": ["theme"], "items": [{"topic": "", "angle": "what the reader learns", "type": "post"}]}',
        ].filter(Boolean).join('\n'),
        maxTokens: 1900,
      });
      if (!from) {
        plan.strategy = data.strategy;
        plan.pillars = data.pillars;
        if (data.name && camp.name === 'New campaign') camp.name = data.name;
      }
      for (const [i, it] of data.items.slice(0, batch.length).entries()) {
        const type = ['post', 'carousel', 'reel', 'article', 'poll'].includes(it.type ?? '') ? it.type! : 'post';
        const s = batch[i];
        plan.items.push({ topic: it.topic, angle: it.angle, type: type === 'carousel' && ['x', 'google_business', 'wordpress'].includes(s.platform) ? 'post' : type, ...s });
      }
      await save(10, 'Planning the campaign');
    }

    // 2. Posts, three at a time
    for (;;) {
      const todo = plan.items.map((it, i) => ({ it, i })).filter((x) => !x.it.postId).slice(0, 3);
      if (!todo.length) break;
      const done = plan.items.filter((x) => x.postId).length;
      await save(10 + Math.round((done / total) * 60), `Writing posts (${done} of ${total})`);
      const { data, meta } = await runJson(scope('caption'), postsSchema, {
        system: companyPrompt(c, todo.map((x) => `${x.it.topic} ${x.it.angle}`).join(' ')),
        prompt: [
          `Write ${todo.length} finished social media posts in ${LANG(camp.language)}.`, brief,
          todo.map((x, k) => `${k + 1}. platform ${x.it.platform}, type ${x.it.type}. Topic: ${x.it.topic}. ${x.it.angle}`).join('\n'),
          `Platform rules:\n${PLATFORM_LINE([...new Set(todo.map((x) => x.it.platform))])}`,
          'caption: the main text without the hook, call to action or hashtags. Write like a person: short sentences, no buzzwords, at most one emoji.', NUMBERS,
          'imagePrompt: in English, describe a photo or illustration that fits, with no text in it.',
          'JSON: {"posts": [{"n": 1, "title": "", "hook": "", "caption": "", "cta": "", "hashtags": [""], "imagePrompt": ""}]}',
        ].join('\n'),
        maxTokens: 2300,
      });
      const used = data.posts.slice(0, todo.length);
      await withTenant(orgId, async (db) => {
        for (const [k, p] of used.entries()) {
          const item = todo[k].it;
          const max = platform(item.platform)?.hashtagMax ?? 5;
          const row = await insertPost(db, c, orgId, camp.created_by, {
            ...p, hashtags: p.hashtags.slice(0, max), campaignId, platform: item.platform, contentType: item.type, language: camp.language, status: 'generated',
            scheduledAt: zonedToUtc(item.date, item.time, c.ws.timezone), aiMeta: { ...meta, topic: item.topic },
          });
          item.postId = row.id;
        }
        // Saved in the same transaction: a crash can never create the same post twice.
        await db.query('update campaigns set plan = $2, updated_at = now() where id = $1', [campaignId, JSON.stringify(plan)]);
      });
    }

    // 3. Carousel designs
    const cars = plan.items.filter((x) => x.type === 'carousel');
    const styles = TEMPLATES.filter((t) => t.style === (c.brand?.design_style ?? 'corporate'));
    for (const [k, it] of cars.entries()) {
      if (it.designId) continue;
      await save(72 + Math.round((k / cars.length) * 18), `Designing carousels (${k} of ${cars.length})`);
      const r = await writeCarousel({ ...scope('carousel') }, c, { topic: `${it.topic}. ${it.angle}`, slides: 7, language: camp.language, width: 1080, height: 1350, templateId: styles[k % styles.length]?.id });
      await withTenant(orgId, async (db) => {
        const d = (await db.query('insert into designs (org_id, workspace_id, name, doc, template_id, created_by, updated_by) values ($1,$2,$3,$4,$5,$6,$6) returning id', [orgId, camp.workspace_id, it.topic.slice(0, 160), JSON.stringify(r.doc), r.doc.templateId, camp.created_by])).rows[0];
        await db.query('update posts set design_id = $2 where id = $1 and design_id is null', [it.postId, d.id]);
        it.designId = d.id;
        await db.query('update campaigns set plan = $2, updated_at = now() where id = $1', [campaignId, JSON.stringify(plan)]);
      });
    }

    // 4. Scripts and blog ideas
    if (!plan.extras) {
      await save(92, 'Writing scripts and blog ideas');
      const { data } = await runJson(scope('script'), extrasSchema, {
        system: companyPrompt(c, camp.brief),
        prompt: [`For this campaign write extra material in ${LANG(camp.language)}.`, brief, `Topics: ${plan.items.slice(0, 12).map((i) => i.topic).join('; ')}`, NUMBERS,
          'videoScript: a 30 to 45 second vertical video with scene directions and spoken lines. voiceScript: a 30 second voice-over. blogIdeas: 5 titles.',
          'JSON: {"videoScript": "", "voiceScript": "", "blogIdeas": [""]}'].join('\n'),
        maxTokens: 1500,
      });
      Object.assign(plan, data, { extras: true });
    }
    await save(100, 'Ready for review');
    await withTenant(orgId, async (db) => {
      await db.query("update campaigns set status = 'ready', updated_at = now() where id = $1", [campaignId]);
      await notify(db, orgId, { workspaceId: camp.workspace_id, kind: 'campaign', title: `Campaign ready: ${camp.name}`, body: `${total} posts are waiting for your review.`, link: `/content?campaign=${campaignId}` });
    });
    return { status: 'ready' };
  } catch (err) {
    if (err instanceof Stopped) return { status: 'stopped' };
    const wait = err instanceof AiUnavailableError && err.code === 'LIMIT' && err.retryAt ? Math.max(5000, +err.retryAt - Date.now()) : null;
    const message = err instanceof AiUnavailableError ? err.message : 'Something went wrong while creating this campaign. Try again.';
    await withTenant(orgId, async (db) => {
      await db.query('update campaigns set status = $2, error = $3, plan = $4, updated_at = now() where id = $1', [campaignId, wait ? 'waiting' : 'failed', message.slice(0, 600), JSON.stringify(plan)]);
      if (!wait) await notify(db, orgId, { workspaceId: camp.workspace_id, kind: 'error', title: `Campaign stopped: ${camp.name}`, body: message, link: `/content?campaign=${campaignId}` });
    });
    if (wait) return { status: 'waiting', retryInMs: wait };
    if (!(err instanceof AiUnavailableError)) throw err;
    return { status: 'failed' };
  }
}
class Stopped extends Error {}
