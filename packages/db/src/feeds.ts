import { XMLParser } from 'fast-xml-parser';
import { assertUrlAllowed } from '@aisos/core';
import type { Db } from './pool';

/**
 * Reads public RSS and Atom feeds, and Google Trends' public RSS. No scraping, no login, no key.
 * Every address, including each redirect, must be a public https address.
 */
export interface FeedItem { guid: string; title: string; link: string | null; summary: string | null; publisher: string | null; traffic: string | null; related: { title: string; url: string; source: string | null }[]; publishedAt: Date | null }

const MAX_BYTES = 3 * 1024 * 1024;
const AGENT = 'OrbitAI-feeds/1.0 (+https://github.com/shoaibriazdev/orbit-ai)';
/** Test copies point at a feed on this computer: http://127.0.0.1:port only. */
const testOrigin = () => { const o = process.env.FEED_TEST_ORIGIN ?? ''; return /^http:\/\/127\.0\.0\.1:\d+$/.test(o) ? o : null; };

export class FeedError extends Error {}

export function trendsUrl(geo: string) {
  if (!/^[A-Z]{2}$/.test(geo)) throw new FeedError('Choose a two-letter country code, such as PK or US');
  return `https://trends.google.com/trending/rss?geo=${geo}`;
}

export async function fetchFeedText(raw: string): Promise<string> {
  let url = raw;
  for (let hop = 0; hop < 4; hop++) {
    const test = testOrigin();
    if (!(test && url.startsWith(test + '/'))) {
      try { await assertUrlAllowed(url, { allowPrivate: false }); } catch (e) { throw new FeedError((e as Error).message); }
    }
    const res = await fetch(url, { redirect: 'manual', headers: { 'user-agent': AGENT, accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5' }, signal: AbortSignal.timeout(20_000) })
      .catch((e: Error) => { throw new FeedError(`Could not reach the feed (${e.message})`); });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get('location');
      if (!next) throw new FeedError('The feed moved without saying where');
      url = new URL(next, url).toString();
      continue;
    }
    if (!res.ok) throw new FeedError(`The feed answered ${res.status}`);
    if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new FeedError('The feed is too large');
    const body = await res.arrayBuffer();
    if (body.byteLength > MAX_BYTES) throw new FeedError('The feed is too large');
    return new TextDecoder().decode(body);
  }
  throw new FeedError('The feed redirected too many times');
}

const text = (v: unknown): string => {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === 'object') return text((v as any)['#text'] ?? (v as any)['@_href'] ?? '');
  return '';
};
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** Feeds carry HTML in summaries. Orbit keeps plain text only. */
export const plain = (s: string, max: number) => s
  .replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => e[0] === '#' ? String.fromCodePoint(parseInt(e.slice(e[1] === 'x' || e[1] === 'X' ? 2 : 1), e[1] === 'x' || e[1] === 'X' ? 16 : 10) || 32) : ENTITIES[e.toLowerCase()] ?? m)
  .replace(/\s+/g, ' ').trim().slice(0, max);
const safeLink = (s: string) => { try { const u = new URL(s.trim()); return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString().slice(0, 2000) : null; } catch { return null; } };
const date = (s: string) => { const d = s ? new Date(s) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
const list = <T,>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

export function parseFeed(xml: string): { title: string; items: FeedItem[] } {
  const doc = new XMLParser({ ignoreAttributes: false, processEntities: false, htmlEntities: false, removeNSPrefix: false, trimValues: true }).parse(xml);
  const channel = doc?.rss?.channel ?? doc?.['rdf:RDF']?.channel;
  const raw = doc?.rss ? list(doc.rss.channel?.item) : doc?.['rdf:RDF'] ? list(doc['rdf:RDF'].item) : doc?.feed ? list(doc.feed.entry) : null;
  if (!raw) throw new FeedError('This address is not an RSS or Atom feed');
  const feedTitle = plain(text(channel?.title ?? doc?.feed?.title), 120);
  const items: FeedItem[] = [];
  for (const it of raw.slice(0, 100) as any[]) {
    const title = plain(text(it.title), 300);
    if (!title) continue;
    const atomLink = list(it.link).find((l: any) => typeof l === 'object' && (l['@_rel'] ?? 'alternate') === 'alternate') ?? it.link;
    const link = safeLink(text(atomLink));
    const related = list(it['ht:news_item']).slice(0, 5).map((n: any) => ({ title: plain(text(n['ht:news_item_title']), 300), url: safeLink(text(n['ht:news_item_url'])) ?? '', source: plain(text(n['ht:news_item_source']), 120) || null })).filter((n) => n.title && n.url);
    items.push({
      guid: (text(it.guid ?? it.id) || link || title).slice(0, 500),
      title,
      link,
      summary: plain(text(it.description ?? it.summary ?? it.content ?? it['content:encoded']), 1200) || null,
      publisher: plain(text(it.source ?? it['dc:creator'] ?? it.author?.name ?? it.author), 120) || null,
      traffic: plain(text(it['ht:approx_traffic']), 40) || null,
      related,
      publishedAt: date(text(it.pubDate ?? it.published ?? it.updated ?? it['dc:date'])),
    });
  }
  return { title: feedTitle, items };
}

/** Fetches one source and stores new stories. Never throws: the error is kept on the source. */
export async function refreshFeed(db: Db, sourceId: string): Promise<{ added: number; error: string | null }> {
  const s = (await db.query('select * from feed_sources where id = $1', [sourceId])).rows[0];
  if (!s) return { added: 0, error: 'Feed not found' };
  try {
    const { items } = parseFeed(await fetchFeedText(s.url));
    let added = 0;
    for (const i of items) {
      const r = await db.query(
        `insert into feed_items (org_id, workspace_id, source_id, guid, title, link, summary, publisher, traffic, related, published_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict (source_id, guid) do nothing`,
        [s.org_id, s.workspace_id, s.id, i.guid, i.title, i.link, i.summary, i.publisher, i.traffic, JSON.stringify(i.related), i.publishedAt],
      );
      added += r.rowCount ?? 0;
    }
    await db.query('update feed_sources set last_fetched_at = now(), last_error = null, fail_count = 0 where id = $1', [s.id]);
    return { added, error: null };
  } catch (e) {
    const msg = e instanceof FeedError ? e.message : 'Could not read the feed';
    await db.query('update feed_sources set last_fetched_at = now(), last_error = $2, fail_count = fail_count + 1 where id = $1', [s.id, msg]);
    return { added: 0, error: msg };
  }
}
