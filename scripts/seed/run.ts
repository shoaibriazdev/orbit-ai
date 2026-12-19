/**
 * Adds the three companies (brand kit, sourced facts, official logos) to an organisation.
 * Safe to run again: existing companies, facts and logos are left as they are; nothing is overwritten.
 *
 *   npm run seed                 the only organisation in the database
 *   npm run seed -- --org <id>   a chosen organisation
 */
import pg from 'pg';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import sharp from 'sharp';
import { closePool, withTenant, writeAudit } from '@aisos/db';
import { COMPANIES, type SeedCompany } from './companies';

const arg = process.argv.indexOf('--org');
let orgId = arg > 0 ? process.argv[arg + 1] : '';
if (!orgId) {
  // Listing organisations needs the owner connection; every write below runs as the normal app role.
  const admin = new URL(process.env.DATABASE_ADMIN_URL!);
  admin.pathname = new URL(process.env.DATABASE_URL!).pathname;
  const c = new pg.Client({ connectionString: admin.toString() });
  await c.connect();
  const { rows } = await c.query('select id, name from orgs order by created_at');
  await c.end();
  if (rows.length !== 1) {
    console.error(rows.length ? `Choose one with --org <id>:\n${rows.map((r) => `${r.id}  ${r.name}`).join('\n')}` : 'Create your account in the app first, then run this again.');
    process.exit(1);
  }
  orgId = rows[0].id;
}

async function logo(url: string): Promise<{ data: Buffer; width: number; height: number } | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'social-media-dashboard/1.0' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const { data, info } = await sharp(Buffer.from(await r.arrayBuffer())).png().toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch (err) {
    console.warn(`  logo not loaded: ${url} (${(err as Error).message})`);
    return null;
  }
}

async function seed(c: SeedCompany) {
  const host = new URL(c.website).host;
  const found = await withTenant(orgId, async (db) => (await db.query('select id from workspaces where lower(name) = lower($1) or website ilike $2 order by created_at limit 1', [c.name, `%${host}%`])).rows[0]);
  if (found) { console.log(`${c.name}: already there, left unchanged`); return; }

  const files = { main: await logo(c.logo), light: c.logoLight ? await logo(c.logoLight) : null, icon: await logo(c.icon) };
  await withTenant(orgId, async (db) => {
    const ws = (await db.query('insert into workspaces (org_id, name, industry, website, country, timezone, default_language, content_policy) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id', [orgId, c.name, c.industry, c.website, c.country, c.timezone, c.language, c.policy])).rows[0].id;
    const ids: Record<string, string | null> = {};
    for (const [k, f] of Object.entries(files)) {
      ids[k] = null;
      if (!f) continue;
      const id = (ids[k] = randomUUID());
      const key = `org/${orgId}/ws/${ws}/${id}`;
      const path = join(resolve(process.env.STORAGE_DIR ?? './data/storage'), key);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, f.data, { flag: 'wx' });
      await db.query(
        `insert into media_assets (id, org_id, workspace_id, filename, mime, kind, size_bytes, sha256, storage_key, license, source_url, tags, origin, metadata, probe_status)
         values ($1,$2,$3,$4,'image/png','image',$5,$6,$7,'Company logo',$8,$9,'site',$10,'done')`,
        [id, orgId, ws, `${c.name} ${k === 'main' ? 'logo' : k === 'light' ? 'logo for dark backgrounds' : 'icon'}.png`, f.data.length, createHash('sha256').update(f.data).digest('hex'), key, k === 'main' ? c.logo : k === 'light' ? c.logoLight : c.icon, ['logo'], JSON.stringify({ width: f.width, height: f.height })]);
    }
    await db.query(
      `insert into brand_profiles (workspace_id, org_id, tagline, description, voice, audience, colors, fonts, languages, do_say, dont_say, contact, social_links, services, hashtags, ctas, style_notes, design_style, logo_asset_id, logo_light_asset_id, icon_asset_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
      [ws, orgId, c.tagline, c.description, c.voice, c.audience, JSON.stringify(c.colors), JSON.stringify(c.fonts), c.languages, c.doSay, c.dontSay, JSON.stringify(c.contact), JSON.stringify(c.socialLinks), c.services, c.hashtags, c.ctas, c.styleNotes, c.designStyle, ids.main, ids.light, ids.icon]);
    for (const f of c.facts) {
      const ok = f.verified !== false;
      await db.query('insert into kb_items (org_id, workspace_id, kind, title, content, source_url, verified, verified_at) values ($1,$2,$3,$4,$5,$6,$7, case when $7 then now() end)', [orgId, ws, f.kind, f.title, f.content, f.url, ok]);
    }
    await writeAudit(db, { orgId, actorType: 'system', actorId: 'seed', action: 'company.imported', targetType: 'workspace', targetId: ws, data: { name: c.name, source: c.website, facts: c.facts.length, toConfirm: c.facts.filter((f) => f.verified === false).length } });
  });
  console.log(`${c.name}: added, ${c.facts.filter((f) => f.verified !== false).length} facts ready, ${c.facts.filter((f) => f.verified === false).length} to confirm, logos: ${Object.entries(files).filter(([, f]) => f).map(([k]) => k).join(', ') || 'none'}`);
}

for (const c of COMPANIES) await seed(c);
await closePool();
