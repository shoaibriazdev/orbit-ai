import { checkContent, type ContentFlag } from '@aisos/core';
import type { Db } from '@aisos/db';
import type { BrandInput } from '@aisos/design';

export interface Fact { kind: string; title: string; content: string }
export interface Company {
  ws: any;
  brand: any;
  facts: Fact[]; // verified only
  lessons: string[]; // reasons reviewers of THIS company gave recently
  policy: 'general' | 'healthcare' | 'news';
}

/** Everything the AI may know about one company. Row security plus the workspace filter keep companies apart. */
export async function loadCompany(db: Db, workspaceId: string): Promise<Company | null> {
  const ws = (await db.query('select * from workspaces where id = $1', [workspaceId])).rows[0];
  if (!ws) return null;
  const brand = (await db.query('select * from brand_profiles where workspace_id = $1', [ws.id])).rows[0];
  const facts = (await db.query("select kind, title, content from kb_items where workspace_id = $1 and verified and status = 'active' order by kind, title limit 400", [ws.id])).rows;
  const lessons = (
    await db.query("select body from post_reviews where workspace_id = $1 and kind in ('rejected', 'changes_requested') and coalesce(body, '') <> '' order by id desc limit 8", [ws.id])
  ).rows.map((r) => String(r.body).slice(0, 200));
  return { ws, brand, facts, lessons, policy: ws.content_policy };
}

const terms = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));

/** Most relevant facts first, cut to a size that fits small free-tier limits. */
export function pickFacts(facts: Fact[], topic: string, maxChars = 6000): Fact[] {
  const t = terms(topic);
  const scored = facts.map((f, i) => {
    let score = ['contact', 'location', 'price'].includes(f.kind) ? 0.5 : 0;
    for (const w of terms(`${f.title} ${f.title} ${f.content}`)) if (t.has(w)) score += 1;
    return { f, i, score };
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  const out: Fact[] = [];
  let used = 0;
  for (const { f } of scored) {
    const n = f.title.length + f.content.length + 12;
    if (used + n > maxChars) continue;
    used += n;
    out.push(f);
  }
  return out;
}

/** System prompt grounded ONLY in the company's brand profile and verified knowledge items. */
export function companyPrompt(c: Company, topic = '', extra = ''): string {
  const { ws, brand } = c;
  const facts = pickFacts(c.facts, topic);
  const policy = {
    general: '',
    healthcare: 'Healthcare rules: never give medical advice, never mention or invent a patient, never promise payment or approval results, and describe billing rules in general terms that a reader should confirm with the payer.',
    news: 'News rules: use only what is in the brief. Never invent quotations, events, numbers, names or sources. Attribute claims. Mark anything unconfirmed as unconfirmed. Stay neutral on politics and religion.',
  }[c.policy];
  return [
    `You are the marketing assistant for the company "${ws.name}"${ws.industry ? ` (${ws.industry})` : ''}${ws.country ? `, based in ${ws.country}` : ''}.`,
    ws.website ? `Website: ${ws.website}` : '',
    brand?.description ? `What the company does: ${brand.description}` : '',
    brand?.voice ? `Voice and tone: ${brand.voice}` : '',
    brand?.audience ? `Audience: ${brand.audience}` : '',
    brand?.style_notes ? `Style notes: ${brand.style_notes}` : '',
    brand?.ctas?.length ? `Preferred calls to action: ${brand.ctas.join('; ')}` : '',
    brand?.hashtags?.length ? `Brand hashtags: ${brand.hashtags.join(' ')}` : '',
    brand?.do_say?.length ? `Always: ${brand.do_say.join('; ')}` : '',
    brand?.dont_say?.length ? `Never say: ${brand.dont_say.join('; ')}` : '',
    facts.length
      ? `Verified company facts (the ONLY facts you may state about prices, services, policies, locations or contact details):\n${facts.map((f) => `- [${f.kind}] ${f.title}: ${f.content}`).join('\n')}`
      : 'No verified company facts are available.',
    c.lessons.length ? `Reviewers of this company recently asked for these changes. Follow them:\n${c.lessons.map((l) => `- ${l}`).join('\n')}` : '',
    'Rules: Never invent prices, offers, guarantees, statistics, reviews or contact details. If a needed fact is not in the verified list, say it must be confirmed and use a placeholder like [PRICE TO CONFIRM]. Reply in the language the user writes in (English, Urdu or Roman Urdu) unless told otherwise.',
    policy,
    extra,
  ].filter(Boolean).join('\n\n');
}

export function checkPost(c: Company, p: { caption: string; hook?: string | null; cta?: string | null; hashtags?: string[]; platform: string }): { flags: ContentFlag[]; sensitive: boolean } {
  const contact = Object.values(c.brand?.contact ?? {}).filter((v): v is string => typeof v === 'string');
  return checkContent({ ...p, policy: c.policy, facts: [...c.facts.map((f) => `${f.title}: ${f.content}`), ...contact], dontSay: c.brand?.dont_say ?? [] });
}

export function brandInput(c: Pick<Company, 'ws' | 'brand'>): BrandInput {
  const b = c.brand ?? {};
  return { name: c.ws.name, colors: b.colors ?? [], fonts: b.fonts ?? [], website: c.ws.website, handle: b.contact?.handle ?? null, logoId: b.logo_asset_id ?? null, logoLightId: b.logo_light_asset_id ?? null };
}
