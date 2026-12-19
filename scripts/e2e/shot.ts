/**
 * Takes screenshots of the local test copy: npx tsx scripts/e2e/shot.ts [--dark] [--mobile] [--all] [--company Pulse] /overview /brand
 * Pictures go to data/e2e/shots. Also prints page errors, failed requests and sideways scrolling.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { E2E } from './fixture';

const args = process.argv.slice(2).map((a) => a.replace(/^.*Program Files\/Git/, '')); // Git Bash rewrites "/x" arguments
const flag = (n: string) => args.includes(`--${n}`);
const value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);
const company = value('company');
const paths = args.filter((a) => a.startsWith('/'));
mkdirSync('data/e2e/shots', { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: flag('mobile') ? { width: 390, height: 844 } : { width: 1440, height: 900 }, colorScheme: flag('dark') ? 'dark' : 'light', baseURL: E2E.baseUrl });
const login = await ctx.request.post('/api/auth/login', { headers: { 'x-aisos-csrf': '1' }, data: { email: E2E.email, password: E2E.password } });
if (!login.ok()) throw new Error(`Sign-in failed: ${await login.text()}`);
const page = await ctx.newPage();
const seen: string[] = [];
page.on('console', (m) => m.type() === 'error' && seen.push(`console: ${m.text().slice(0, 400)}`));
page.on('pageerror', (e) => seen.push(`error: ${e.message.slice(0, 400)}`));
page.on('response', (r) => r.status() >= 400 && seen.push(`${r.status()} ${r.request().method()} ${r.url()}`));
await page.addInitScript((dark) => localStorage.setItem('theme', dark ? 'dark' : 'light'), flag('dark'));
if (company) {
  await page.goto('/overview');
  await page.getByRole('button', { name: 'Switch company' }).click();
  await page.getByRole('button', { name: new RegExp(company, 'i') }).last().click();
}
if (flag('all')) await page.addInitScript(() => localStorage.setItem('orbit.scope', 'all'));
for (const p of paths) {
  await page.goto(p).catch(async () => { await page.waitForTimeout(3000); await page.goto(p); }); // the dev server may reload once after compiling
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(1200);
  const name = `${p.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home'}${company ? `-${company.toLowerCase()}` : ''}${flag('mobile') ? '-mobile' : ''}${flag('dark') ? '-dark' : ''}`;
  await page.screenshot({ path: `data/e2e/shots/${name}.png`, fullPage: flag('full') });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(`${p} -> data/e2e/shots/${name}.png${over > 0 ? `  SIDEWAYS SCROLL ${over}px` : ''}`);
  for (const s of seen.splice(0)) console.log('   ', s);
}
await browser.close();
