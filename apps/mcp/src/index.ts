#!/usr/bin/env node
/**
 * Orbit MCP server. Claude uses it to plan campaigns, write and edit posts, make carousels and pictures,
 * and upload media such as edited videos. Rules that stay with people: approving, scheduling, verifying
 * and publishing (the API refuses these for tokens), and sign-in, keys, team and account connections.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CONTENT_TYPES, PLATFORM_IDS, POST_STATUSES } from '@aisos/core/content';
import { z } from 'zod';
import { Orbit } from './orbit';

let orbit: Orbit;
try { orbit = Orbit.fromEnv(); } catch (e) { console.error((e as Error).message); process.exit(1); }
const server = new McpServer({ name: 'orbit', version: '0.1.0' });

type Company = { id: string; name: string; orgId: string; orgName: string; role: string; industry: string | null; contentPolicy?: string };
let cache: { at: number; companies: Company[] } | null = null;
async function companies(fresh = false): Promise<Company[]> {
  if (!fresh && cache && Date.now() - cache.at < 60_000) return cache.companies;
  const { orgs } = await orbit.call<{ orgs: { id: string; name: string; role: string }[] }>('GET', '/orgs');
  const out: Company[] = [];
  for (const o of orgs) {
    const { workspaces } = await orbit.call<{ workspaces: any[] }>('GET', `/orgs/${o.id}/workspaces`);
    for (const w of workspaces) out.push({ id: w.id, name: w.name, orgId: o.id, orgName: o.name, role: o.role, industry: w.industry ?? null, contentPolicy: w.contentPolicy });
  }
  cache = { at: Date.now(), companies: out };
  return out;
}
async function company(idOrName: string): Promise<Company> {
  const all = await companies();
  const key = idOrName.trim().toLowerCase();
  const hit = all.find((c) => c.id === idOrName) ?? all.find((c) => c.name.toLowerCase() === key) ?? all.filter((c) => c.name.toLowerCase().includes(key)).at(0);
  if (!hit) throw new Error(`No company called "${idOrName}". Use list_companies to see the names.`);
  return hit;
}
/** Finds which organization a post belongs to. */
async function postOrg(postId: string): Promise<string> {
  const orgs = [...new Set((await companies()).map((c) => c.orgId))];
  for (const o of orgs) {
    try { await orbit.call('GET', `/orgs/${o}/posts/${postId}`); return o; } catch { /* try the next one */ }
  }
  throw new Error('Post not found');
}

const ok = (data: unknown) => ({ content: [{ type: 'text' as const, text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] });
const fail = (e: unknown) => ({ isError: true, content: [{ type: 'text' as const, text: (e as Error).message }] });
const run = <A,>(fn: (a: A) => Promise<unknown>) => async (a: A) => { try { return ok(await fn(a)); } catch (e) { return fail(e); } };
const brief = (p: any) => ({ id: p.id, title: p.title, platform: p.platform, status: p.status, scheduledAt: p.scheduledAt, flags: p.flags?.map((f: any) => f.message ?? f.code) ?? [], sensitive: p.sensitive });

const companyArg = z.string().min(1).describe('Company name or id, for example "Healthrix"');
const platform = z.enum(PLATFORM_IDS as [string, ...string[]]);
const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

server.registerTool('list_companies', {
  title: 'List companies', annotations: READ,
  description: 'Lists the companies (workspaces) this Orbit account can work on, with their ids. Start here.',
}, run(async () => (await companies(true)).map(({ id, name, orgName, role, industry }) => ({ id, name, organization: orgName, yourRole: role, industry }))));

server.registerTool('get_company', {
  title: 'Company profile', annotations: READ,
  description: 'Brand voice, audience, rules and saved facts of one company. Read this before writing for it. Only use facts from here or from the person; never invent statistics, quotes or news.',
  inputSchema: { company: companyArg },
}, run(async ({ company: c }) => {
  const co = await company(c);
  const ws = await orbit.call('GET', `/orgs/${co.orgId}/workspaces/${co.id}`);
  const kb = await orbit.call<{ items: any[] }>('GET', `/orgs/${co.orgId}/workspaces/${co.id}/kb`).catch(() => ({ items: [] }));
  return { ...ws, facts: (kb.items ?? []).filter((i: any) => i.status !== 'archived').slice(0, 60).map((i: any) => ({ title: i.title, text: i.content, verified: i.verified, source: i.sourceUrl })) };
}));

server.registerTool('list_posts', {
  title: 'List posts', annotations: READ,
  description: `Lists posts, newest first, or by planned time. Statuses: ${POST_STATUSES.join(', ')}.`,
  inputSchema: {
    company: companyArg.optional(), status: z.array(z.enum(POST_STATUSES)).optional(), platform: platform.optional(), search: z.string().max(100).optional(),
    from: z.string().datetime({ offset: true }).optional().describe('Planned on or after, ISO time'), to: z.string().datetime({ offset: true }).optional(), limit: z.number().int().min(1).max(100).default(30),
  },
}, run(async (a) => {
  const targets = a.company ? [await company(a.company)] : await companies();
  const out: unknown[] = [];
  for (const orgId of [...new Set(targets.map((t) => t.orgId))]) {
    const q = new URLSearchParams({ limit: String(a.limit), order: a.from || a.to ? 'scheduled' : 'updated' });
    if (a.company) q.set('workspaceId', targets[0].id);
    if (a.status?.length) q.set('status', a.status.join(','));
    if (a.platform) q.set('platform', a.platform);
    if (a.search) q.set('q', a.search);
    if (a.from) q.set('from', a.from);
    if (a.to) q.set('to', a.to);
    const { posts } = await orbit.call<{ posts: any[] }>('GET', `/orgs/${orgId}/posts?${q}`);
    const names = new Map(targets.map((t) => [t.id, t.name]));
    out.push(...posts.map((p) => ({ ...brief(p), company: names.get(p.workspaceId) ?? p.workspaceId })));
  }
  return out;
}));

server.registerTool('get_post', {
  title: 'Read a post', annotations: READ, description: 'The full post with caption, hashtags, checks, history and comments.',
  inputSchema: { postId: z.string().uuid() },
}, run(async ({ postId }) => orbit.call('GET', `/orgs/${await postOrg(postId)}/posts/${postId}`)));

const content = {
  title: z.string().min(1).max(200), caption: z.string().max(63000).optional(), hook: z.string().max(500).optional(), cta: z.string().max(500).optional(),
  hashtags: z.array(z.string().max(80)).max(30).optional(), contentType: z.enum(CONTENT_TYPES).optional(), language: z.string().max(40).optional(),
  linkUrl: z.string().url().optional(), imagePrompt: z.string().max(2000).optional(), mediaIds: z.array(z.string().uuid()).max(20).optional().describe('Files from the media library'),
};

server.registerTool('create_post', {
  title: 'Write a post', annotations: WRITE,
  description: 'Saves a new draft post for a company. Orbit checks it for risky claims. A person approves and schedules it in Orbit; nothing is published.',
  inputSchema: { company: companyArg, platform, ...content, plannedAt: z.string().datetime({ offset: true }).optional().describe('Suggested time, ISO with offset'), idea: z.boolean().default(false).describe('Save as an idea instead of a draft') },
}, run(async ({ company: c, idea, plannedAt, ...b }) => {
  const co = await company(c);
  const { post } = await orbit.call<{ post: any }>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/posts`, { ...b, status: idea ? 'idea' : 'draft', scheduledAt: plannedAt });
  return { ...brief(post), next: 'Send it for approval with change_post_status, or let a person review it in Orbit.' };
}));

server.registerTool('update_post', {
  title: 'Edit a post', annotations: WRITE,
  description: 'Changes the text, hashtags, media or planned time of a post. An approved post goes back to draft when its content changes.',
  inputSchema: { postId: z.string().uuid(), ...Object.fromEntries(Object.entries(content).map(([k, v]) => [k, (v as z.ZodTypeAny).optional()])), platform: platform.optional(), plannedAt: z.string().datetime({ offset: true }).nullable().optional() },
}, run(async ({ postId, plannedAt, ...b }: any) => {
  const orgId = await postOrg(postId);
  const r = await orbit.call<{ post: any; sentBack: boolean }>('PATCH', `/orgs/${orgId}/posts/${postId}`, { ...b, ...(plannedAt !== undefined ? { scheduledAt: plannedAt } : {}) });
  return { ...brief(r.post), sentBackToDraft: r.sentBack };
}));

server.registerTool('change_post_status', {
  title: 'Send for approval or archive', annotations: WRITE,
  description: 'Moves a post to idea, draft, pending_approval or archived. Approving, scheduling and publishing are done by a person in Orbit.',
  inputSchema: { postId: z.string().uuid(), to: z.enum(['idea', 'draft', 'pending_approval', 'archived']), note: z.string().max(2000).optional() },
}, run(async ({ postId, to, note }) => brief((await orbit.call<{ post: any }>('POST', `/orgs/${await postOrg(postId)}/posts/${postId}/transition`, { to, note })).post)));

server.registerTool('comment_on_post', {
  title: 'Comment on a post', annotations: WRITE, description: 'Adds a review comment that the team sees on the post.',
  inputSchema: { postId: z.string().uuid(), text: z.string().min(1).max(2000) },
}, run(async ({ postId, text }) => orbit.call('POST', `/orgs/${await postOrg(postId)}/posts/${postId}/comments`, { body: text })));

server.registerTool('start_campaign', {
  title: 'Start a campaign', annotations: WRITE,
  description: "Orbit's own AI plans and writes a series of posts for a company in the background, using the company's brand and free-mode rules. Check progress with get_campaign.",
  inputSchema: {
    company: companyArg, brief: z.string().min(5).max(4000), name: z.string().max(120).optional(), goal: z.string().max(300).optional(),
    platforms: z.array(platform).min(1).max(10), language: z.string().max(40).default('English'),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), days: z.number().int().min(1).max(60).default(7), postCount: z.number().int().min(1).max(30).default(7),
  },
}, run(async ({ company: c, ...b }) => {
  const co = await company(c);
  return (await orbit.call<{ campaign: any }>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/campaigns`, b)).campaign;
}));

server.registerTool('get_campaign', {
  title: 'Campaign progress', annotations: READ, description: 'Status of a campaign and how many posts are ready.',
  inputSchema: { company: companyArg, campaignId: z.string().uuid() },
}, run(async ({ company: c, campaignId }) => orbit.call('GET', `/orgs/${(await company(c)).orgId}/campaigns/${campaignId}`)));

server.registerTool('make_carousel', {
  title: 'Make a carousel', annotations: WRITE,
  description: "Writes and designs a carousel in the company's brand with Orbit's AI. With a platform, it also saves a draft post for it. Open it in Carousel Studio to export PNG, PDF or MP4.",
  inputSchema: { company: companyArg, topic: z.string().min(4).max(1000), slides: z.number().int().min(3).max(12).default(7), language: z.string().max(40).default('English'), notes: z.string().max(1500).optional(), platform: platform.optional() },
}, run(async ({ company: c, ...b }) => {
  const co = await company(c);
  const r = await orbit.call<any>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/designs/generate`, b);
  return { designId: r.design?.id, name: r.design?.name, caption: r.caption, hashtags: r.hashtags, postId: r.postId };
}));

server.registerTool('make_image', {
  title: 'Make a picture', annotations: WRITE,
  description: "Makes a picture with the company's AI picture provider and saves it to its media library. No text, logos or identifiable patients.",
  inputSchema: {
    company: companyArg, prompt: z.string().min(3).max(2000), width: z.number().int().min(256).max(2048).default(1080), height: z.number().int().min(256).max(2048).default(1350),
    style: z.enum(['photo', 'illustration', 'render', 'minimal', 'none']).default('photo'), useBrandColors: z.boolean().default(true),
  },
}, run(async ({ company: c, ...b }) => {
  const co = await company(c);
  const r = await orbit.call<any>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/images/generate`, b);
  return { mediaId: r.asset?.id, file: r.asset?.filename, provider: r.provider, model: r.model };
}));

server.registerTool('find_free_images', {
  title: 'Find free pictures', annotations: { readOnlyHint: true, openWorldHint: true },
  description: 'Searches openly licensed pictures (Openverse). Import one with import_free_image; keep its licence credit.',
  inputSchema: { company: companyArg, query: z.string().min(2).max(100), page: z.number().int().min(1).max(10).default(1) },
}, run(async ({ company: c, query, page }) => {
  const co = await company(c);
  const r = await orbit.call<any>('GET', `/orgs/${co.orgId}/workspaces/${co.id}/stock?${new URLSearchParams({ q: query, page: String(page) })}`);
  return (r.results ?? []).slice(0, 20).map((i: any) => ({ id: i.id, title: i.title, license: i.license, creator: i.creator, preview: i.thumb, source: i.page }));
}));

server.registerTool('import_free_image', {
  title: 'Import a free picture', annotations: WRITE, description: 'Saves a picture from find_free_images to the media library with its licence.',
  inputSchema: { company: companyArg, imageId: z.string().uuid() },
}, run(async ({ company: c, imageId }) => {
  const co = await company(c);
  const r = await orbit.call<any>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/stock/import`, { id: imageId });
  return { mediaId: r.asset?.id, file: r.asset?.filename, license: r.asset?.license };
}));

server.registerTool('list_media', {
  title: 'List media', annotations: READ, description: "Files in a company's media library.",
  inputSchema: { company: companyArg, kind: z.enum(['video', 'image', 'audio', 'font', 'document']).optional(), search: z.string().max(100).optional() },
}, run(async ({ company: c, kind, search }) => {
  const co = await company(c);
  const q = new URLSearchParams();
  if (kind) q.set('kind', kind);
  if (search) q.set('q', search);
  const r = await orbit.call<any>('GET', `/orgs/${co.orgId}/workspaces/${co.id}/media?${q}`);
  return (r.assets ?? []).slice(0, 100).map((m: any) => ({ id: m.id, file: m.filename, kind: m.kind, license: m.license, createdAt: m.createdAt }));
}));

server.registerTool('upload_media', {
  title: 'Upload a file', annotations: WRITE,
  description: 'Uploads a file from this computer to the company media library, for example a video you edited with ffmpeg. Then attach it to a post with update_post mediaIds. Only upload files the company may use.',
  inputSchema: { company: companyArg, path: z.string().min(1).describe('Full path of the file on this computer'), license: z.string().max(300).optional().describe('Who made it, or the licence'), tags: z.array(z.string().max(40)).max(10).optional() },
}, run(async ({ company: c, path, license, tags }) => {
  const co = await company(c);
  const r = await orbit.upload(co.orgId, co.id, path, { license, tags });
  return { mediaId: r.asset?.id, file: r.asset?.filename, kind: r.asset?.kind };
}));

server.registerTool('list_trends_and_news', {
  title: 'Trends and news', annotations: READ,
  description: "What people search for now (Google Trends) and news stories from the company's feeds. Feeds can be wrong: always give the source, and never present a story as confirmed.",
  inputSchema: { company: companyArg, kind: z.enum(['trends', 'news']).optional(), search: z.string().max(100).optional(), limit: z.number().int().min(1).max(100).default(30) },
}, run(async ({ company: c, kind, search, limit }) => {
  const co = await company(c);
  const q = new URLSearchParams({ limit: String(limit) });
  if (kind) q.set('kind', kind);
  if (search) q.set('q', search);
  const { stories } = await orbit.call<{ stories: any[] }>('GET', `/orgs/${co.orgId}/workspaces/${co.id}/stories?${q}`);
  if (!stories.length) return 'No stories yet. A person adds sources in Orbit under Trends & News, Sources.';
  return stories.map((s) => ({ id: s.id, kind: s.kind, title: s.title, summary: s.summary, source: s.publisher ?? s.sourceName, link: s.link, searches: s.traffic, related: s.related, publishedAt: s.publishedAt, draftPostId: s.postId }));
}));

server.registerTool('draft_from_story', {
  title: 'Draft a post from a story', annotations: WRITE,
  description: 'Turns a trend or news story into a draft post with its source link. With AI, Orbit writes it from the story only. A person checks the source before it is approved.',
  inputSchema: { storyId: z.string().uuid(), platform, withAi: z.boolean().default(true), angle: z.string().max(300).optional() },
}, run(async ({ storyId, ...b }) => {
  const orgs = [...new Set((await companies()).map((c) => c.orgId))];
  let last: Error | null = null;
  for (const o of orgs) {
    try { return brief((await orbit.call<{ post: any }>('POST', `/orgs/${o}/stories/${storyId}/draft`, b)).post); } catch (e) { last = e as Error; if (!/\(404/.test(last.message)) throw last; }
  }
  throw last ?? new Error('Story not found');
}));

const orgOf = async (c?: string) => (c ? (await company(c)).orgId : (await companies())[0]?.orgId);
const BASE = (process.env.ORBIT_URL || 'http://localhost:3000').replace(/\/+$/, '');

server.registerTool('dashboard', {
  title: 'Dashboard numbers', annotations: READ,
  description: "Counts from Orbit's own data for a period: posts created, scheduled, waiting for approval, published, carousels, AI use and cost, upcoming posts. Audience numbers are not available.",
  inputSchema: { company: companyArg.optional(), days: z.number().int().min(1).max(365).default(30) },
}, run(async ({ company: c, days }) => {
  const orgId = await orgOf(c);
  const q = new URLSearchParams({ from: new Date(Date.now() - days * 864e5).toISOString(), to: new Date(Date.now() + 864e5).toISOString() });
  if (c) q.set('workspaceId', (await company(c)).id);
  const d = await orbit.call<any>('GET', `/orgs/${orgId}/dashboard?${q}`);
  return { byStatus: d.status, totals: d.totals, ai: d.ai, platforms: d.platforms, companies: d.companies, upcoming: (d.upcoming ?? []).slice(0, 10).map(brief) };
}));

server.registerTool('notifications', {
  title: 'Notifications', annotations: READ, description: 'Recent notifications: posts due, approvals, failed jobs and campaign updates.',
  inputSchema: {},
}, run(async () => {
  const out: unknown[] = [];
  for (const o of [...new Set((await companies()).map((c) => c.orgId))]) out.push(...(await orbit.call<any>('GET', `/orgs/${o}/notifications`)).notifications.slice(0, 20));
  return out;
}));

server.registerTool('list_campaigns', {
  title: 'List campaigns', annotations: READ, description: 'Campaigns with their status and how many posts they made.',
  inputSchema: { company: companyArg.optional() },
}, run(async ({ company: c }) => {
  const co = c ? await company(c) : null;
  const orgId = co?.orgId ?? (await orgOf());
  return (await orbit.call<any>('GET', `/orgs/${orgId}/campaigns${co ? `?workspaceId=${co.id}` : ''}`)).campaigns;
}));

server.registerTool('search_orbit', {
  title: 'Search Orbit', annotations: READ, description: 'Searches posts, campaigns, carousels and media by words.',
  inputSchema: { text: z.string().min(2).max(80), company: companyArg.optional() },
}, run(async ({ text, company: c }) => (await orbit.call<any>('GET', `/orgs/${await orgOf(c)}/search?q=${encodeURIComponent(text)}`)).results));

server.registerTool('rewrite_post_part', {
  title: 'Rewrite part of a post', annotations: WRITE,
  description: "Orbit's AI writes a new hook, caption, call to action or hashtags for a post (or translates it), then saves it. An approved post goes back to draft.",
  inputSchema: { postId: z.string().uuid(), part: z.enum(['hook', 'caption', 'cta', 'hashtags']), instruction: z.string().max(500).optional(), translateTo: z.string().max(40).optional() },
}, run(async ({ postId, part, instruction, translateTo }) => {
  const orgId = await postOrg(postId);
  const r = await orbit.call<any>('POST', `/orgs/${orgId}/posts/${postId}/regenerate`, { section: part, instruction, language: translateTo });
  const saved = await orbit.call<any>('PATCH', `/orgs/${orgId}/posts/${postId}`, { [part]: r.value, ...(translateTo ? { language: translateTo } : {}) });
  return { ...brief(saved.post), [part]: r.value };
}));

server.registerTool('copy_post', {
  title: 'Copy a post', annotations: WRITE,
  description: 'Copies a post to other platforms, or repeats it every day, week or month. Copies start as drafts.',
  inputSchema: { postId: z.string().uuid(), platforms: z.array(platform).max(10).optional(), repeat: z.object({ every: z.enum(['day', 'week', 'month']), times: z.number().int().min(1).max(52) }).optional() },
}, run(async ({ postId, ...b }) => orbit.call('POST', `/orgs/${await postOrg(postId)}/posts/${postId}/duplicate`, b)));

server.registerTool('move_posts', {
  title: 'Move posts in the calendar', annotations: WRITE,
  description: 'Moves the planned date of posts by a number of days. Moving a scheduled post needs scheduling rights.',
  inputSchema: { postIds: z.array(z.string().uuid()).min(1).max(100), days: z.number().int().min(-60).max(60) },
}, run(async ({ postIds, days }) => orbit.call('POST', `/orgs/${await postOrg(postIds[0])}/posts/bulk`, { ids: postIds, shiftDays: days })));

server.registerTool('edit_image', {
  title: 'Edit a picture', annotations: WRITE,
  description: 'Edits a picture from the media library and saves a new copy: crop (fractions 0-1), resize, rotate, flip, brightness, contrast, saturation, blur, sharpen, grayscale, remove a plain background.',
  inputSchema: {
    company: companyArg, mediaId: z.string().uuid(),
    crop: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0.02).max(1), h: z.number().min(0.02).max(1) }).optional(),
    resize: z.object({ width: z.number().int().min(16).max(4096), height: z.number().int().min(16).max(4096) }).optional(),
    rotate: z.number().min(-360).max(360).optional(), flip: z.boolean().optional(), brightness: z.number().min(0.2).max(2).optional(), contrast: z.number().min(0.5).max(1.8).optional(),
    saturation: z.number().min(0).max(2).optional(), blur: z.number().min(0.3).max(40).optional(), sharpen: z.boolean().optional(), grayscale: z.boolean().optional(), removeBackground: z.boolean().optional(),
  },
}, run(async ({ company: c, mediaId, removeBackground, ...b }) => {
  const co = await company(c);
  const r = await orbit.call<any>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/images/${mediaId}/edit`, { ...b, ...(removeBackground ? { removeBackground: {} } : {}) });
  return { mediaId: r.asset?.id, file: r.asset?.filename };
}));

server.registerTool('add_company_fact', {
  title: 'Save a company fact', annotations: WRITE,
  description: "Saves a fact the person told you (service, price, policy, contact, FAQ) to the company's knowledge. A person marks it as checked in Orbit before the AI relies on it.",
  inputSchema: { company: companyArg, kind: z.enum(['fact', 'service', 'product', 'price', 'faq', 'policy', 'location', 'contact', 'other']), title: z.string().min(1).max(200), text: z.string().min(1).max(10000) },
}, run(async ({ company: c, kind, title, text }) => {
  const co = await company(c);
  return orbit.call('POST', `/orgs/${co.orgId}/workspaces/${co.id}/kb`, { kind, title, content: text });
}));

server.registerTool('add_news_source', {
  title: 'Add a trends or news source', annotations: WRITE,
  description: 'Adds Google Trends for a country (two-letter code), a Google News search topic, or any public RSS feed to a company. Orbit checks it every half hour.',
  inputSchema: { company: companyArg, trendsCountry: z.string().length(2).optional(), newsTopic: z.string().min(2).max(80).optional(), feedUrl: z.string().url().optional() },
}, run(async ({ company: c, trendsCountry, newsTopic, feedUrl }) => {
  const co = await company(c);
  const body = trendsCountry ? { kind: 'trends', geo: trendsCountry.toUpperCase() }
    : newsTopic ? { kind: 'news', name: `Google News: ${newsTopic}`, url: `https://news.google.com/rss/search?q=${encodeURIComponent(newsTopic)}&hl=en-US&gl=US&ceid=US:en` }
      : feedUrl ? { kind: 'news', url: feedUrl } : null;
  if (!body) throw new Error('Give a country, a news topic or a feed address.');
  const r = await orbit.call<any>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/feeds`, body);
  return { source: r.feed.name, storiesFound: r.added };
}));

const KINDS = ['picture_or_file', 'carousel', 'post', 'company_fact', 'news_source'] as const;

server.registerTool('list_removed', {
  title: 'List removed items', annotations: READ,
  description: 'Lists what was removed (archived) from a company, so it can be restored: pictures and files, carousels, posts, company facts and news sources.',
  inputSchema: { company: companyArg, kind: z.enum(KINDS) },
}, run(async ({ company: c, kind }) => {
  const co = await company(c);
  const ws = `/orgs/${co.orgId}/workspaces/${co.id}`;
  if (kind === 'picture_or_file') return ((await orbit.call<any>('GET', `${ws}/media?includeArchived=true`)).assets ?? []).filter((m: any) => m.status === 'archived').map((m: any) => ({ id: m.id, file: m.filename, kind: m.kind }));
  if (kind === 'carousel') return ((await orbit.call<any>('GET', `${ws}/designs?includeArchived=true`)).designs ?? []).filter((d: any) => d.status === 'archived').map((d: any) => ({ id: d.id, name: d.name }));
  if (kind === 'post') return ((await orbit.call<any>('GET', `/orgs/${co.orgId}/posts?workspaceId=${co.id}&status=archived&limit=50`)).posts ?? []).map(brief);
  if (kind === 'company_fact') return ((await orbit.call<any>('GET', `${ws}/kb?includeArchived=true`)).items ?? []).filter((i: any) => i.status === 'archived').map((i: any) => ({ id: i.id, title: i.title }));
  return ((await orbit.call<any>('GET', `${ws}/feeds`)).feeds ?? []).filter((f: any) => !f.enabled).map((f: any) => ({ id: f.id, name: f.name }));
}));

async function setRemoved(c: string, kind: (typeof KINDS)[number], id: string, removed: boolean) {
  const co = await company(c);
  const ws = `/orgs/${co.orgId}/workspaces/${co.id}`;
  if (kind === 'picture_or_file') await orbit.call('POST', `${ws}/media/${id}/archive`, { archived: removed });
  else if (kind === 'carousel') await orbit.call('POST', `${ws}/designs/${id}/archive`, { archived: removed });
  else if (kind === 'post') await orbit.call('POST', `/orgs/${co.orgId}/posts/${id}/transition`, { to: removed ? 'archived' : 'draft', note: removed ? 'Removed by the Orbit AI Assistant' : 'Restored by the Orbit AI Assistant' });
  else if (kind === 'company_fact') await orbit.call('PATCH', `${ws}/kb/${id}`, { status: removed ? 'archived' : 'active' });
  else await orbit.call('PATCH', `/orgs/${co.orgId}/feeds/${id}`, { enabled: !removed });
  return removed
    ? 'Removed. It is kept in the archive and can be restored with restore_item; nothing is erased.'
    : (kind === 'post' ? 'Restored as a draft.' : 'Restored.');
}

server.registerTool('remove_item', {
  title: 'Remove (archive) items', annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  description: 'Removes pictures and files, carousels, posts, company facts or news sources from view. Orbit never erases: removed items go to the archive and can be restored. A published or scheduled post needs scheduling rights to remove. Say clearly what you removed.',
  inputSchema: { company: companyArg, kind: z.enum(KINDS), ids: z.array(z.string().uuid()).min(1).max(50) },
}, run(async ({ company: c, kind, ids }) => {
  const out: Record<string, string> = {};
  for (const id of ids) { try { out[id] = await setRemoved(c, kind, id, true); } catch (e) { out[id] = `Not removed: ${(e as Error).message}`; } }
  return out;
}));

server.registerTool('restore_item', {
  title: 'Restore removed items', annotations: WRITE,
  description: 'Brings back items removed with remove_item. A restored post comes back as a draft.',
  inputSchema: { company: companyArg, kind: z.enum(KINDS), ids: z.array(z.string().uuid()).min(1).max(50) },
}, run(async ({ company: c, kind, ids }) => {
  const out: Record<string, string> = {};
  for (const id of ids) { try { out[id] = await setRemoved(c, kind, id, false); } catch (e) { out[id] = `Not restored: ${(e as Error).message}`; } }
  return out;
}));

// ---------- Video, Reels, Voice ----------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Waits up to about 50 seconds for a studio job; longer jobs go on and can be checked with check_job. */
async function waitJob(orgId: string, jobId: string, waitSeconds = 50) {
  const until = Date.now() + waitSeconds * 1000;
  for (;;) {
    const { job } = await orbit.call<any>('GET', `/orgs/${orgId}/studio/jobs/${jobId}`);
    if (job.status === 'done') return { done: true, jobId, ...slim(job.result) };
    if (job.status === 'failed') throw new Error(job.error ?? 'The job failed');
    if (Date.now() > until) return { done: false, jobId, progress: job.progress, stage: job.stage, note: 'Still working. Call check_job with this jobId in a little while.' };
    await sleep(2500);
  }
}
const fileOf = (a: any) => (a ? { mediaId: a.id, file: a.filename, kind: a.kind } : null);
function slim(r: any) {
  if (!r) return {};
  return {
    ...(r.video ? { video: fileOf(r.video) } : {}), ...(r.captions ? { captions: fileOf(r.captions) } : {}), ...(r.audio ? { audio: fileOf(r.audio) } : {}),
    ...(r.clips ? { clips: r.clips.map((c: any) => ({ ...fileOf(c.video), start: c.start, end: c.end })) } : {}),
    ...(r.seconds ? { seconds: r.seconds } : {}), ...(r.text ? { transcript: String(r.text).slice(0, 6000), segments: (r.segments ?? []).slice(0, 300) } : {}),
    ...(r.transcript ? { transcript: String(r.transcript).slice(0, 3000) } : {}),
  };
}

const SPAN_IN = z.object({ start: z.number().min(0), end: z.number().positive() });
const HEX = z.string().regex(/^#[0-9a-fA-F]{6}$/).describe('Colour like #FFFFFF');

server.registerTool('look_at_picture', {
  title: 'Look at a picture', annotations: READ,
  description: 'Shows you a picture from the media library (for example one the person attached, or a post image), so you can describe it, check it or plan changes to it.',
  inputSchema: { company: companyArg, mediaId: z.string().uuid() },
}, async ({ company: c, mediaId }) => {
  try {
    const co = await company(c);
    const { picture, ...info } = await orbit.call<any>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/image/look`, { mediaId });
    return { content: [{ type: 'text' as const, text: JSON.stringify(info) }, { type: 'image' as const, data: picture, mimeType: 'image/jpeg' }] };
  } catch (e) { return fail(e); }
});

server.registerTool('look_at_video', {
  title: 'Look at a video', annotations: READ,
  description: 'Shows you a video: its length, size and whether it has sound, plus one picture made of labelled stills (the time is written on each). Use start and end to look closer at one part. Use it with transcribe_video before planning an edit.',
  inputSchema: { company: companyArg, mediaId: z.string().uuid(), start: z.number().min(0).optional(), end: z.number().positive().optional(), pictures: z.number().int().min(2).max(24).default(12) },
}, async ({ company: c, mediaId, start, end, pictures }) => {
  try {
    const co = await company(c);
    const r = await orbit.call<any>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/video/look`, { mediaId, start, end, pictures });
    const { sheet, ...info } = r;
    return { content: [{ type: 'text' as const, text: JSON.stringify(info, null, 2) }, { type: 'image' as const, data: sheet, mimeType: 'image/jpeg' }] };
  } catch (e) { return fail(e); }
});

server.registerTool('edit_video', {
  title: 'Edit a video', annotations: WRITE,
  description: [
    'Edits a video from the media library the way the person asks, and saves a NEW video (the original is never changed). Runs on this computer.',
    'Times in keep, cut and captionLines are seconds in the ORIGINAL video (take them from transcribe_video and look_at_video). Times in texts are seconds in the FINISHED video.',
    'Options: keep (parts to keep, in order) or cut (parts to remove) or trimStart/trimEnd; cutPauses; removeFillers (um, uh...) and removeWords (any spoken words); captions from the speech, or captionLines you write yourself (for example an Urdu or English translation);',
    'shape 9:16 / 1:1 / 4:5 / 16:9 with crop or blurred sides; zoom (1-3, with x/y focus 0-1); rotate; mirror; stabilize; speed; colour (brightness, contrast, saturation, look warm/cool/black-and-white/vivid/vintage); sharpen;',
    'texts on screen with times, place, size and colour; a title at the start; endText at the end; logo picture; music and voiceover audio from the library; cleanSound (less hiss and hum); muteOriginal; fade.',
  ].join(' '),
  inputSchema: {
    company: companyArg, mediaId: z.string().uuid().describe('The video to edit'),
    keep: z.array(SPAN_IN).max(60).optional().describe('Parts of the original to keep, in order'),
    cut: z.array(SPAN_IN).max(60).optional().describe('Parts of the original to remove'),
    trimStart: z.number().min(0).optional(), trimEnd: z.number().positive().optional(), cutPauses: z.boolean().default(false),
    removeFillers: z.boolean().default(false), removeWords: z.array(z.string().min(1).max(40)).max(30).optional(),
    captions: z.boolean().default(false), captionLanguage: z.string().max(8).optional().describe('Spoken language code, like en or ur'),
    captionPlace: z.enum(['bottom', 'middle', 'top']).default('bottom'), captionSize: z.enum(['small', 'medium', 'large']).optional(), captionColor: HEX.optional(),
    captionLines: z.array(z.object({ start: z.number().min(0), end: z.number().positive(), text: z.string().min(1).max(200) })).max(2000).optional().describe('Your own caption lines; turns captions on'),
    texts: z.array(z.object({ text: z.string().min(1).max(200), start: z.number().min(0).default(0), end: z.number().positive().optional(), position: z.enum(['top', 'middle', 'bottom']).default('top'), size: z.enum(['small', 'medium', 'large']).default('medium'), color: HEX.default('#FFFFFF'), box: z.boolean().default(true) })).max(20).optional(),
    shape: z.enum(['original', '9:16', '1:1', '4:5', '16:9']).default('original'), fill: z.enum(['crop', 'blur']).default('crop'),
    zoom: z.number().min(1).max(3).optional(), zoomX: z.number().min(0).max(1).default(0.5), zoomY: z.number().min(0).max(1).default(0.5),
    rotate: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0), mirror: z.boolean().default(false), stabilize: z.boolean().default(false),
    speed: z.number().min(0.5).max(2).default(1),
    brightness: z.number().min(-0.4).max(0.4).optional(), contrast: z.number().min(0.5).max(2).optional(), saturation: z.number().min(0).max(3).optional(),
    look: z.enum(['none', 'warm', 'cool', 'black-and-white', 'vivid', 'vintage']).optional(), sharpen: z.boolean().default(false),
    title: z.string().max(120).optional(), endText: z.string().max(120).optional(), logoMediaId: z.string().uuid().optional(),
    musicMediaId: z.string().uuid().optional(), musicVolume: z.number().min(0).max(1).default(0.15), voiceoverMediaId: z.string().uuid().optional(),
    cleanSound: z.boolean().default(false), volume: z.number().min(0).max(2).optional(), muteOriginal: z.boolean().default(false), fade: z.boolean().default(true), name: z.string().max(120).optional(),
  },
}, run(async (a) => {
  const co = await company(a.company);
  const captionsOn = a.captions || !!a.captionLines?.length;
  const colour = [a.brightness, a.contrast, a.saturation, a.look].some((x) => x !== undefined);
  const body = {
    mediaId: a.mediaId, keep: a.keep?.length ? a.keep : undefined, cut: a.cut?.length ? a.cut : undefined,
    trim: a.trimStart !== undefined || a.trimEnd !== undefined ? { start: a.trimStart ?? 0, ...(a.trimEnd ? { end: a.trimEnd } : {}) } : undefined,
    cutSilences: a.cutPauses,
    removeWords: a.removeFillers || a.removeWords?.length ? { fillers: a.removeFillers, words: a.removeWords ?? [], language: a.captionLanguage } : undefined,
    captions: captionsOn ? { language: a.captionLanguage, position: a.captionPlace, size: a.captionSize ?? (a.shape === '9:16' ? 'large' : 'medium'), ...(a.captionColor ? { color: a.captionColor } : {}), lines: a.captionLines } : false,
    texts: a.texts ?? [], frame: a.shape, fit: a.fill, speed: a.speed,
    zoom: a.zoom && a.zoom > 1 ? { amount: a.zoom, x: a.zoomX, y: a.zoomY } : undefined, rotate: a.rotate, mirror: a.mirror, stabilize: a.stabilize,
    color: colour ? { brightness: a.brightness ?? 0, contrast: a.contrast ?? 1, saturation: a.saturation ?? 1, look: a.look ?? 'none' } : undefined, sharpen: a.sharpen,
    title: a.title ? { text: a.title, seconds: 3 } : undefined, endText: a.endText ? { text: a.endText, seconds: 3 } : undefined, logo: a.logoMediaId ? { mediaId: a.logoMediaId } : undefined,
    music: a.musicMediaId ? { mediaId: a.musicMediaId, volume: a.musicVolume } : undefined, voiceover: a.voiceoverMediaId ? { mediaId: a.voiceoverMediaId } : undefined,
    cleanSound: a.cleanSound, ...(a.volume !== undefined ? { volume: a.volume } : {}), mute: a.muteOriginal, fade: a.fade, name: a.name,
  };
  const { jobId } = await orbit.call<any>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/video/edit`, body);
  return waitJob(co.orgId, jobId);
}));

server.registerTool('make_shorts', {
  title: 'Make Reels and Shorts', annotations: WRITE,
  description: 'Cuts a long video into short vertical clips with big captions. Give clip times yourself (use transcribe_video first to choose good moments), or let Orbit pick the liveliest whole sentences. Each clip is saved as a new video.',
  inputSchema: {
    company: companyArg, mediaId: z.string().uuid(), count: z.number().int().min(1).max(5).default(3), seconds: z.number().int().min(10).max(90).default(30),
    clips: z.array(z.object({ start: z.number().min(0), end: z.number().positive(), title: z.string().max(120).optional() })).max(5).optional(),
    captions: z.boolean().default(true), language: z.string().max(8).optional(), shape: z.enum(['9:16', '1:1', '4:5']).default('9:16'), fill: z.enum(['crop', 'blur']).default('blur'), logoMediaId: z.string().uuid().optional(),
  },
}, run(async (a) => {
  const co = await company(a.company);
  const { jobId } = await orbit.call<any>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/video/shorts`, { mediaId: a.mediaId, count: a.count, seconds: a.seconds, clips: a.clips, captions: a.captions, language: a.language, frame: a.shape, fit: a.fill, logoId: a.logoMediaId });
  return waitJob(co.orgId, jobId);
}));

server.registerTool('transcribe_video', {
  title: 'Get what is said in a video', annotations: WRITE,
  description: 'Listens to a video or audio file on this computer and returns the words with times (seconds), and saves a captions (.srt) file. Use it to find good moments for short clips or to write a post about the video.',
  inputSchema: { company: companyArg, mediaId: z.string().uuid(), language: z.string().max(8).optional() },
}, run(async ({ company: c, mediaId, language }) => {
  const co = await company(c);
  const { jobId } = await orbit.call<any>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/video/transcribe`, { mediaId, language });
  return waitJob(co.orgId, jobId);
}));

server.registerTool('make_voiceover', {
  title: 'Make a voiceover', annotations: WRITE,
  description: 'Reads a script aloud with a computer voice installed on this machine and saves an audio file, which edit_video can add to a video. Use list_voices to see the voices. Voices are never cloned.',
  inputSchema: { company: companyArg, text: z.string().min(1).max(5000), voice: z.string().max(100).optional(), speed: z.number().int().min(-5).max(5).default(0), name: z.string().max(120).optional() },
}, run(async ({ company: c, text, voice, speed, name }) => {
  const co = await company(c);
  const { jobId } = await orbit.call<any>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/voice`, { text, voice: voice ?? '', speed, name });
  return waitJob(co.orgId, jobId);
}));

server.registerTool('list_voices', {
  title: 'List voices', annotations: READ, description: 'Computer voices installed on this machine, with their language, and whether video tools are ready.',
  inputSchema: {},
}, run(async () => orbit.call('GET', `/orgs/${await orgOf()}/studio/status`)));

server.registerTool('check_job', {
  title: 'Check a video or voice job', annotations: READ, description: 'Checks a job that edit_video, make_shorts, transcribe_video or make_voiceover started, and waits a little for it.',
  inputSchema: { jobId: z.string().uuid(), company: companyArg.optional() },
}, run(async ({ jobId, company: c }) => waitJob(await orgOf(c), jobId, 40)));

// ---------- Automation rules ----------
const TRIGGER_IN = z.object({
  type: z.enum(['schedule', 'news', 'post_status']),
  every: z.enum(['day', 'week']).optional(), at: z.string().regex(/^\d{2}:\d{2}$/).optional().describe('HH:MM, 24 hours'), weekday: z.number().int().min(0).max(6).optional().describe('0 Sunday … 6 Saturday'), timeZone: z.string().max(64).optional(),
  source: z.enum(['news', 'trends', 'any']).optional(), keywords: z.array(z.string().min(2).max(60)).max(10).optional(),
  status: z.enum(['generated', 'draft', 'pending_approval', 'approved', 'published', 'failed']).optional(),
});
const ACTION_IN = z.object({
  type: z.enum(['draft_posts', 'send_for_approval', 'notify']),
  brief: z.string().max(2000).optional(), platforms: z.array(platform).max(5).optional(), count: z.number().int().min(1).max(10).optional(), language: z.string().max(40).optional(), message: z.string().max(300).optional(),
});
const toTrigger = (t: z.infer<typeof TRIGGER_IN>) => t.type === 'schedule' ? { type: 'schedule', every: t.every ?? 'day', at: t.at ?? '09:00', weekday: t.weekday, tz: t.timeZone ?? 'Asia/Karachi' }
  : t.type === 'news' ? { type: 'news', source: t.source ?? 'any', keywords: t.keywords ?? [] } : { type: 'post_status', status: t.status ?? 'generated' };
const toAction = (a: z.infer<typeof ACTION_IN>) => a.type === 'draft_posts' ? { type: 'draft_posts', brief: a.brief ?? '', platforms: a.platforms ?? ['linkedin'], count: a.count ?? 1, language: a.language ?? 'English' }
  : a.type === 'notify' ? { type: 'notify', message: a.message ?? '' } : { type: 'send_for_approval' };

server.registerTool('list_automations', {
  title: 'List automation rules', annotations: READ, description: "A company's automation rules, what each does, and when it last ran.",
  inputSchema: { company: companyArg },
}, run(async ({ company: c }) => {
  const co = await company(c);
  return (await orbit.call<any>('GET', `/orgs/${co.orgId}/workspaces/${co.id}/automations`)).automations.map((r: any) => ({ id: r.id, name: r.name, summary: r.summary, enabled: r.enabled, lastRunAt: r.lastRunAt, lastResult: r.lastResult, lastError: r.lastError, nextRunAt: r.nextRunAt }));
}));

server.registerTool('create_automation', {
  title: 'Create an automation rule', annotations: WRITE,
  description: 'Creates a rule: WHEN (schedule: every day or week at a time; news: a new news story or trend, optionally with keywords; post_status: a post reaches a status) THEN (draft_posts: AI writes drafts; send_for_approval: only for new drafts; notify: tell the team). Rules never approve, schedule or publish. Tell the person what the rule will do.',
  inputSchema: { company: companyArg, name: z.string().min(1).max(120), when: TRIGGER_IN, then: ACTION_IN, enabled: z.boolean().default(true) },
}, run(async ({ company: c, name, when, then, enabled }) => {
  const co = await company(c);
  const r = (await orbit.call<any>('POST', `/orgs/${co.orgId}/workspaces/${co.id}/automations`, { name, trigger: toTrigger(when), action: toAction(then), enabled })).automation;
  return { id: r.id, summary: r.summary, enabled: r.enabled, nextRunAt: r.nextRunAt };
}));

server.registerTool('update_automation', {
  title: 'Change, pause or archive a rule', annotations: WRITE, description: 'Turns a rule on or off, renames it, changes when or what, archives it (archived rules stop and can be restored), or runs it once now.',
  inputSchema: { company: companyArg.optional(), ruleId: z.string().uuid(), enabled: z.boolean().optional(), name: z.string().max(120).optional(), when: TRIGGER_IN.optional(), then: ACTION_IN.optional(), archive: z.boolean().optional(), runNow: z.boolean().optional() },
}, run(async ({ company: c, ruleId, enabled, name, when, then, archive, runNow }) => {
  const orgId = await orgOf(c);
  const body: Record<string, unknown> = {};
  if (enabled !== undefined) body.enabled = enabled;
  if (name) body.name = name;
  if (when) body.trigger = toTrigger(when);
  if (then) body.action = toAction(then);
  if (archive !== undefined) body.archived = archive;
  const r = Object.keys(body).length ? (await orbit.call<any>('PATCH', `/orgs/${orgId}/automations/${ruleId}`, body)).automation : null;
  if (runNow) await orbit.call('POST', `/orgs/${orgId}/automations/${ruleId}/run`, {});
  return { ...(r ? { summary: r.summary, enabled: r.enabled, archived: r.status === 'archived' } : {}), ...(runNow ? { runNow: 'It runs within a minute.' } : {}) };
}));

const PAGES = {
  overview: '/overview', content: '/content', calendar: '/calendar', approvals: '/approvals', queue: '/queue', generate: '/generate', carousels: '/carousels', images: '/images',
  media: '/media', trends: '/trends', news: '/trends?tab=news', analytics: '/analytics', brand: '/brand', companies: '/companies', accounts: '/accounts',
  'api-management': '/api-management', team: '/team', activity: '/activity', settings: '/settings', video: '/video', reels: '/reels', voice: '/voice', automation: '/automation',
} as const;

server.registerTool('open_page', {
  title: 'Open a page in Orbit', annotations: READ,
  description: 'Shows the person a page in Orbit: a post, a carousel, the calendar, approvals and so on. Use it after you make something, or when the person must do a step themselves (approving, keys, accounts, team).',
  inputSchema: { page: z.enum(Object.keys(PAGES) as [keyof typeof PAGES, ...(keyof typeof PAGES)[]]), postId: z.string().uuid().optional(), carouselId: z.string().uuid().optional(), company: companyArg.optional() },
}, run(async ({ page, postId, carouselId }) => {
  const path = postId ? `/${page === 'approvals' ? 'approvals' : 'content'}?post=${postId}` : carouselId ? `/carousels/${carouselId}` : PAGES[page];
  return { opened: `${BASE}${path}` };
}));

server.registerTool('ask_to_confirm', {
  title: 'Ask the person to approve, schedule or verify', annotations: READ,
  description: 'You cannot approve, schedule or verify posts. This shows the person a button to do it themselves, with your short reason. Use it when they ask for one of these.',
  inputSchema: { postId: z.string().uuid(), action: z.enum(['approve', 'schedule', 'verify']), scheduledAt: z.string().datetime({ offset: true }).optional(), reason: z.string().max(300) },
}, run(async ({ postId, action }) => {
  await postOrg(postId); // the post must exist
  return `A ${action} button is shown to the person. They decide; do not say it is done.`;
}));

await server.connect(new StdioServerTransport());
