import { readFileSync } from 'node:fs';
import { expect, test as base, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { Client as McpClient } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { STUB_APP } from './social-stub';
import { E2E } from './fixture';

const stamp = Date.now().toString(36);
const shots = 'data/e2e/shots/';
const problems: string[] = [];

const test = base.extend<{ app: Page }>({
  app: async ({ page }, use) => {
    const r = await page.request.post('/api/auth/login', { headers: { 'x-aisos-csrf': '1' }, data: { email: E2E.email, password: E2E.password } });
    expect(r.ok()).toBeTruthy();
    page.on('pageerror', (e) => problems.push(e.message));
    await use(page);
    expect(problems.splice(0), 'errors on the page').toEqual([]);
  },
});
const call = async (page: Page, method: string, path: string, data?: unknown) => {
  const r = await page.request.fetch(`/api${path}`, { method, data, headers: { 'x-aisos-csrf': '1' }, timeout: 120_000 });
  return { status: r.status(), body: (await r.json().catch(() => ({}))) as any };
};
const org = async (page: Page) => (await call(page, 'GET', '/auth/me')).body.orgs[0].id as string;
const company = async (page: Page, name: string) => {
  const o = await org(page);
  return { o, id: (await call(page, 'GET', `/orgs/${o}/workspaces`)).body.workspaces.find((w: any) => w.name.includes(name)).id as string };
};
const choose = async (page: Page, name: string) => {
  await page.goto('/overview');
  await page.getByRole('button', { name: 'Switch company' }).click();
  await page.getByRole('button', { name: new RegExp(name, 'i') }).last().click();
};

test('a post goes from draft to approved to published, and an edit sends it back', async ({ app: page }) => {
  const title = `Coverage check ${stamp}`;
  await page.goto('/content?new=1');
  await page.getByLabel('Title').fill(title);
  await page.getByRole('button', { name: 'Create post' }).click();
  const box = page.getByRole('dialog').filter({ hasText: title });
  await box.getByLabel('Caption', { exact: true }).fill('Check coverage before every visit. It takes two minutes.');
  // A comment refreshes the post. Unsaved text must survive that.
  await box.getByRole('tab', { name: /^Review/ }).click();
  await box.getByRole('textbox', { name: 'Comment' }).fill('Please check the numbers.');
  await box.getByRole('button', { name: /comment/i }).click();
  await expect(box.getByRole('listitem').filter({ hasText: 'Please check the numbers.' })).toBeVisible();
  await box.getByRole('tab', { name: 'Write' }).click();
  await expect(box.getByRole('textbox', { name: /^Caption/ })).toHaveValue('Check coverage before every visit. It takes two minutes.');
  await box.getByRole('button', { name: 'Write a new hashtags with AI' }).click();
  await expect(box.getByRole('textbox', { name: 'Hashtags' })).not.toHaveValue('');
  await box.getByRole('button', { name: 'Send for approval' }).click();
  await expect(box.getByText('In review').or(box.getByText('Pending approval')).first()).toBeVisible();
  await page.screenshot({ path: `${shots}flow-post-editor.png` });

  await page.goto('/approvals');
  await page.getByRole('button', { name: new RegExp(title) }).click();
  await page.screenshot({ path: `${shots}flow-approvals.png` });
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByText('Approved').first()).toBeVisible();

  const { o, id } = await company(page, 'Healthrix');
  const post = (await call(page, 'GET', `/orgs/${o}/posts?workspaceId=${id}&q=${stamp}`)).body.posts[0];
  expect(post.status).toBe('approved');

  // A new date later today, set in the editor.
  await page.goto(`/content?post=${post.id}`);
  const when = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  await page.getByLabel('Publish time').fill(`${when}T10:30`);
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByRole('button', { name: 'I published it' })).toBeVisible();
  await expect.poll(async () => (await call(page, 'GET', `/orgs/${o}/posts/${post.id}`)).body.post.status).toBe('scheduled');
  const planned = (await call(page, 'GET', `/orgs/${o}/posts/${post.id}`)).body.post;
  expect(planned.status).toBe('scheduled');

  // Changing approved words must ask for approval again.
  await page.getByRole('dialog').getByRole('textbox', { name: /^Caption/ }).fill('Check coverage before every visit. Ask for the plan name too.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('needs approval again')).toBeVisible();
  const back = (await call(page, 'GET', `/orgs/${o}/posts/${post.id}`)).body.post;
  expect(['draft', 'pending_approval', 'generated']).toContain(back.status);
});

test('news needs a source check before approval', async ({ app: page }) => {
  const { o, id } = await company(page, 'Pulse');
  const p = (await call(page, 'POST', `/orgs/${o}/workspaces/${id}/posts`, { title: `Breaking ${stamp}`, platform: 'facebook', contentType: 'news', caption: 'The election result was announced today.' })).body.post;
  await call(page, 'POST', `/orgs/${o}/posts/${p.id}/transition`, { to: 'pending_approval' });
  await choose(page, 'Pulse');
  await page.goto('/approvals');
  await page.getByRole('button', { name: new RegExp(`Breaking ${stamp}`) }).click();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByLabel('Source you checked').fill('Read the official notice on the commission website.');
  await page.getByRole('button', { name: 'I checked it. Continue' }).click();
  const yes = page.getByRole('button', { name: 'Yes, all are true. Approve' });
  if (await yes.isVisible({ timeout: 3000 }).catch(() => false)) await yes.click();
  await expect.poll(async () => (await call(page, 'GET', `/orgs/${o}/posts/${p.id}`)).body.post.status).toBe('approved');
});

test('dragging a post moves it to another day and undo brings it back', async ({ app: page }) => {
  const { o, id } = await company(page, 'Healthrix');
  const at = new Date(); at.setUTCDate(at.getUTCDate() + 1); at.setUTCHours(7, 0, 0, 0);
  const p = (await call(page, 'POST', `/orgs/${o}/workspaces/${id}/posts`, { title: `Drag ${stamp}`, platform: 'linkedin', caption: 'Move me.', scheduledAt: at.toISOString() })).body.post;
  await page.goto('/calendar');
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  if (at.getUTCDay() === 1) await page.getByRole('button', { name: 'Later' }).click();
  const chip = page.getByRole('button', { name: new RegExp(`Drag ${stamp}`) });
  await expect(chip).toBeVisible();
  const target = page.getByRole('button', { name: /^Open \d+ / }).nth(at.getUTCDay() === 3 ? 4 : 2).locator('..');
  await chip.dragTo(target, { targetPosition: { x: 60, y: 300 } });
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undo).toBeVisible();
  const moved = (await call(page, 'GET', `/orgs/${o}/posts/${p.id}`)).body.post.scheduledAt;
  expect(moved).not.toBe(p.scheduledAt);
  expect(moved.slice(11)).toBe(p.scheduledAt.slice(11));
  await page.screenshot({ path: `${shots}flow-calendar-week.png` });
  await undo.click();
  await expect.poll(async () => (await call(page, 'GET', `/orgs/${o}/posts/${p.id}`)).body.post.scheduledAt).toBe(p.scheduledAt);
  for (const v of ['Day', 'Year', 'List', 'Board']) { await page.getByRole('button', { name: v, exact: true }).click(); await page.waitForTimeout(500); await page.screenshot({ path: `${shots}flow-calendar-${v.toLowerCase()}.png` }); }
});

test('one brief becomes a finished campaign', async ({ app: page }) => {
  await page.goto('/generate');
  await page.getByLabel('What do you want to tell people?').fill(`Teach clinics to prevent denials ${stamp}`);
  await page.getByLabel('Posts', { exact: true }).fill('3');
  await page.getByRole('button', { name: 'Create 3 posts' }).click();
  await expect(page.getByText('3 of 3 posts')).toBeVisible({ timeout: 90_000 });
  await page.getByText('Video script').click();
  await page.screenshot({ path: `${shots}flow-campaign.png`, fullPage: true });
});

test('carousel: make, edit, undo, save and export every format', async ({ app: page }) => {
  test.setTimeout(400_000);
  await page.goto('/carousels?new=1');
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox').first().fill('5 reasons medical claims get denied');
  await page.screenshot({ path: `${shots}flow-new-carousel.png` });
  await dlg.getByRole('button', { name: /make|create/i }).last().click();
  await page.waitForURL(/\/carousels\/[0-9a-f-]{36}/, { timeout: 90_000 });
  const slides = page.getByRole('button', { name: /^Slide \d+$/ });
  await expect(slides.first()).toBeVisible();
  const n = await slides.count();
  expect(n).toBeGreaterThanOrEqual(5);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${shots}flow-editor.png` });

  // Duplicate, undo, redo, delete through the strip.
  await slides.nth(1).hover();
  await page.getByRole('button', { name: 'Duplicate slide 2' }).click();
  await expect(slides).toHaveCount(n + 1);
  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(slides).toHaveCount(n);

  // Type on the slide: double-click the heading on the canvas.
  await slides.nth(0).click();
  const boxes = await page.locator('.konvajs-content').evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
  const bb = boxes.sort((a, b) => b.width - a.width)[0]; // the slide; the small ones are template previews
  let typed = false;
  for (const y of [0.2, 0.3, 0.4, 0.5, 0.6, 0.7]) {
    await page.mouse.dblclick(bb.x + bb.width * 0.35, bb.y + bb.height * y);
    await page.waitForTimeout(300);
    const area = page.locator('textarea:focus');
    if (await area.count()) { await area.fill(`Edited heading ${stamp}`); await page.keyboard.press('Escape'); typed = true; break; }
  }
  expect(typed).toBeTruthy();
  // Elements and layers.
  await page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Elements' }).click();
  await page.screenshot({ path: `${shots}flow-editor-elements.png` });
  await page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Layers' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}flow-editor-layers.png` });
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(slides.first()).toBeVisible();
  const { o, id } = await company(page, 'Healthrix');
  const design = page.url().match(/carousels\/([0-9a-f-]{36})/)![1];
  expect(JSON.stringify((await call(page, 'GET', `/orgs/${o}/workspaces/${id}/designs/${design}`)).body)).toContain(`Edited heading ${stamp}`);

  const grab = async (item: string) => {
    await page.getByRole('button', { name: 'Export' }).click();
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByRole('menuitem', { name: new RegExp(item) }).click()]);
    return readFileSync((await d.path())!);
  };
  await page.waitForTimeout(2000);
  const zip = unzipSync(await grab('All slides'));
  expect(Object.keys(zip).length).toBe(n);
  const first = await sharp(Object.values(zip)[0]).metadata();
  expect([first.width, first.height]).toEqual([1080, 1350]);
  await sharp(Object.values(zip)[0]).toFile(`${shots}export-slide-1.png`);
  await sharp(Object.values(zip)[1]).toFile(`${shots}export-slide-2.png`);
  const pdf = await PDFDocument.load(await grab('PDF document'));
  expect(pdf.getPageCount()).toBe(n);
  expect((await sharp(await grab('This slide as JPG')).metadata()).format).toBe('jpeg');
  expect((await sharp(await grab('This slide as PNG')).metadata()).format).toBe('png');
  const project = JSON.parse((await grab('Project file')).toString());
  expect(JSON.stringify(project)).toContain(`Edited heading ${stamp}`);

  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('menuitem', { name: /Animated video/ }).click();
  await page.getByRole('button', { name: 'Make video' }).click();
  const link = page.getByRole('link', { name: 'Download MP4' });
  await expect(link).toBeVisible({ timeout: 240_000 });
  const mp4 = await page.request.get((await link.getAttribute('href'))!);
  expect((await mp4.body()).subarray(4, 8).toString()).toBe('ftyp');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Make a post' }).click();
  await expect(page.getByText('A draft post with these slides is ready')).toBeVisible({ timeout: 120_000 });
});

test('pictures: upload, edit, remove the background and make one with AI', async ({ app: page }) => {
  await page.goto('/media');
  const png = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#ffffff' } }).composite([{ input: await sharp({ create: { width: 120, height: 120, channels: 3, background: '#1144cc' } }).png().toBuffer(), left: 140, top: 90 }]).png().toBuffer();
  await page.locator('input[type=file]').setInputFiles({ name: `box-${stamp}.png`, mimeType: 'image/png', buffer: png });
  await page.getByRole('dialog').getByRole('button', { name: 'Upload' }).click();
  await page.getByRole('button', { name: new RegExp(`box-${stamp}`) }).first().click();
  await page.getByLabel('File name').fill(`renamed-${stamp}.png`);
  await page.getByRole('button', { name: 'Save details' }).click();
  await page.getByRole('button', { name: new RegExp(`renamed-${stamp}`) }).first().click();
  await page.getByRole('link', { name: 'Edit picture' }).click();
  await expect(page.getByRole('button', { name: 'Remove background' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove background' }).click();
  await expect(page.getByText('Saved as a new file')).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${shots}flow-image-edit.png` });
  const src = await page.locator('img.checker').first().getAttribute('src');
  const cut = sharp(await (await page.request.get(src!)).body());
  expect((await cut.metadata()).hasAlpha).toBeTruthy();
  expect((await cut.ensureAlpha().raw().toBuffer())[3]).toBe(0);

  await page.getByRole('button', { name: 'Make with AI' }).or(page.getByRole('tab', { name: 'Make with AI' })).click();
  await page.getByLabel('Describe the picture').fill('A tidy clinic front desk');
  await page.getByRole('button', { name: 'Make picture' }).click();
  await expect(page.getByText(/^Made by/)).toBeVisible({ timeout: 60_000 });
});

test('social accounts connect by logging in, not by typing an ID', async ({ app: page }) => {
  test.setTimeout(240_000);
  await choose(page, 'Healthrix');
  const card = (name: string) => page.locator('main').getByRole('heading', { name, exact: true }).locator('xpath=../..');
  const start = async (name: string) => {
    await page.goto('/accounts');
    await card(name).getByRole('button', { name: /^Connect/ }).click();
    const setup = page.getByRole('dialog');
    await expect(setup.or(page.getByRole('link', { name: 'Allow' }))).toBeVisible();
    if (await setup.isVisible()) { // first time only: the developer app
      await setup.getByRole('textbox').first().fill(STUB_APP.clientId);
      await setup.locator('input[type=password]').fill(STUB_APP.clientSecret);
      if (name === 'Facebook Pages') await page.screenshot({ path: `${shots}flow-social-setup.png` });
      await setup.getByRole('button', { name: 'Save and connect' }).click();
    }
  };
  // Saying no connects nothing.
  await start('Facebook Pages');
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(page.getByText('The login was cancelled. Nothing was connected.')).toBeVisible();
  // Two Pages: choose the one of this company, with its Instagram.
  await start('Facebook Pages');
  await page.getByRole('link', { name: 'Allow' }).click();
  const pick = page.getByRole('dialog');
  await pick.getByText('Healthrix Page').click();
  await pick.getByText('@healthrix.test').click();
  await page.screenshot({ path: `${shots}flow-social-pick.png` });
  await pick.getByRole('button', { name: 'Connect 2' }).click();
  await expect(card('Facebook Pages').getByText('Healthrix Page')).toBeVisible();
  await expect(card('Instagram Professional').getByText('@healthrix.test')).toBeVisible();
  await expect(page.getByText('Pulse Page')).toHaveCount(0);
  for (const [name, account] of [['LinkedIn', 'Test Person'], ['X', '@stand_in'], ['TikTok', 'Stand-in TikTok'], ['Pinterest', '@stand_in_pins'], ['Google Business Profile', 'Main office']]) {
    await start(name);
    await page.getByRole('link', { name: 'Allow' }).click();
    await expect(card(name).getByText(account)).toBeVisible();
  }
  await expect(card('Threads').getByText(/https/)).toBeVisible();
  await page.screenshot({ path: `${shots}flow-social-connected.png`, fullPage: true });
  // Nothing secret reaches the browser, and the other company has none of these accounts.
  const { o, id } = await company(page, 'Healthrix'), other = await company(page, 'Pulse');
  const mine = JSON.stringify((await call(page, 'GET', `/orgs/${o}/workspaces/${id}/social`)).body);
  expect(mine).not.toMatch(/token-|refresh-|long-|page-10|stand-in-app/);
  const theirs = (await call(page, 'GET', `/orgs/${o}/workspaces/${other.id}/social`)).body.providers.flatMap((p: any) => p.accounts);
  expect(theirs).toEqual([]);
  await card('LinkedIn').getByRole('button', { name: /^Disconnect/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click();
  await expect(card('LinkedIn').getByText('Test Person')).toHaveCount(0);
});

test('a news feed becomes a sourced draft written by AI, and Claude can read it', async ({ app: page }) => {
  await choose(page, 'Healthrix');
  await page.goto('/trends?tab=feeds');
  await page.getByLabel('Any RSS or Atom feed').fill('http://127.0.0.1:4097/news.xml');
  await page.getByRole('button', { name: 'Add' }).nth(2).click();
  await expect(page.getByText('Billing Weekly')).toBeVisible();
  await page.getByRole('tab', { name: 'News' }).click();
  await expect(page.getByText('Check every story before it goes out')).toBeVisible();
  const card = page.getByRole('listitem').filter({ hasText: 'CMS updates telehealth billing guidance' });
  await page.screenshot({ path: `${shots}flow-news.png` });
  await card.getByRole('button', { name: 'Make a draft' }).click();
  await expect(card.getByText('Draft made')).toBeVisible({ timeout: 90_000 });
  await card.getByRole('button', { name: 'Open the draft' }).click();
  const box = page.getByRole('dialog').filter({ hasText: 'CMS updates telehealth billing guidance' });
  await expect(box.getByRole('textbox', { name: /^Caption/ })).not.toHaveValue('');
  await page.screenshot({ path: `${shots}flow-news-draft.png` });
});

test('the Claude panel inside Orbit writes a draft with Claude Code on this PC, and cannot approve', async ({ app: page }) => {
  test.setTimeout(180_000);
  await choose(page, 'Healthrix');
  await page.getByRole('button', { name: 'Orbit AI Assistant' }).click();
  const panel = page.getByRole('complementary', { name: 'Orbit AI Assistant' });
  const box = panel.getByRole('textbox', { name: 'Message to the assistant' });
  await expect(box).toBeEnabled();
  // Opened on this PC: full mode. Through the website (a Cloudflare tunnel): Orbit tools and the web only.
  await expect(panel.getByText('Full mode on this PC.')).toBeVisible();
  const me = await (await page.request.get('/api/auth/me')).json();
  const statusUrl = `/api/orgs/${me.orgs[0].id}/claude-local/status`;
  expect((await (await page.request.get(statusUrl)).json()).full).toBe(true);
  expect((await (await page.request.get(statusUrl, { headers: { 'cf-ray': 'test', 'cf-connecting-ip': '203.0.113.9' } })).json()).full).toBe(false);
  // The person picks the model; Full mode gives Claude files and programs as well
  await panel.getByLabel('Model', { exact: true }).selectOption('haiku');
  await expect(panel.getByLabel('Model', { exact: true })).toHaveValue('haiku');
  await expect(panel.getByLabel('Mode', { exact: true })).toHaveValue('full');
  await box.fill(`Panel draft ${stamp}`);
  await box.press('Enter');
  await expect(panel.getByText('Writing a draft')).toBeVisible();
  await expect(panel.getByText(`Draft bana diya: Panel draft ${stamp} (draft).`)).toBeVisible({ timeout: 60_000 });
  await expect(panel.locator('strong', { hasText: 'Next:' })).toBeVisible(); // Markdown bold is shown as bold, not as stars
  await expect(panel.getByText('Model: haiku. Tools: Bash,Read,Write,Edit,Glob,Grep,WebSearch,WebFetch.')).toBeVisible();
  await box.fill(`approve Panel draft ${stamp}`);
  await box.press('Enter');
  await expect(panel.getByText('Approve ka button aap ko dikha diya hai. Faisla aap ka hai.')).toBeVisible({ timeout: 60_000 });
  await panel.getByRole('button', { name: 'Approve', exact: true }).click(); // the person decides, with their own sign-in
  await expect(panel.getByText('Approved by you.')).toBeVisible();
  await box.fill('pehli image delete karo');
  await box.press('Enter');
  await expect(panel.getByText(/Wapas aa gayi\./)).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByText(/nothing is erased/)).toBeVisible();
  await box.fill('calendar dikhao');
  await box.press('Enter');
  await expect(page).toHaveURL(/\/calendar/, { timeout: 60_000 });
  await expect(panel.getByText(/Calendar khol diya/)).toBeVisible();
  await page.screenshot({ path: `${shots}flow-claude-panel.png` });
  await page.goto('/content');
  await expect(page.getByText(`Panel draft ${stamp}`).first()).toBeVisible();
});

test('Claude connects through the Orbit plugin and writes drafts, but cannot approve', async ({ app: page }) => {
  test.setTimeout(240_000);
  await page.goto('/settings?tab=claude');
  await page.getByLabel('Name').fill(`Claude ${stamp}`);
  await page.getByRole('button', { name: 'Make token' }).click();
  const command = await page.getByText(/^setx ORBIT_TOKEN/).textContent();
  const token = command!.match(/orb_[A-Za-z0-9_-]+/)![0];
  await page.screenshot({ path: `${shots}flow-claude-token.png` });
  await page.getByRole('button', { name: 'I saved it' }).click();
  await expect(page.getByText(`Claude ${stamp}`)).toBeVisible();
  await expect(page.getByText(token)).toHaveCount(0);

  // The same bundled server the plugin ships, started the way Claude starts it.
  const mcp = new McpClient({ name: 'e2e', version: '1' });
  await mcp.connect(new StdioClientTransport({ command: process.execPath, args: ['claude-plugin/orbit/server/orbit-mcp.mjs'], env: { ...process.env, ORBIT_URL: E2E.baseUrl, ORBIT_TOKEN: token } as Record<string, string> }));
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r: any = await mcp.callTool({ name, arguments: args }, undefined, { timeout: 120_000 });
    const text = r.content?.[0]?.text ?? '';
    return { error: !!r.isError, text, data: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  };
  try {
    const names = (await mcp.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['list_companies', 'get_company', 'create_post', 'make_carousel', 'upload_media']));
    expect(names.join()).not.toMatch(/approve|publish|schedule|verify/);
    const list = await tool('list_companies');
    expect(list.data.map((c: any) => c.name)).toEqual(expect.arrayContaining([expect.stringMatching(/Healthrix/)]));
    expect((await tool('get_company', { company: 'Healthrix' })).text).toMatch(/Healthrix/);
    const draft = await tool('create_post', { company: 'Healthrix', platform: 'linkedin', title: `From Claude ${stamp}`, caption: 'Check coverage the day before each visit.', hashtags: ['MedicalBilling'] });
    expect(draft.error, draft.text).toBe(false);
    expect((await tool('change_post_status', { postId: draft.data.id, to: 'pending_approval' })).data.status).toBe('pending_approval');
    const sneaky = await mcp.callTool({ name: 'change_post_status', arguments: { postId: draft.data.id, to: 'approved' } });
    expect(sneaky.isError).toBe(true);
    const carousel = await tool('make_carousel', { company: 'Healthrix', topic: 'Five reasons claims get denied', slides: 5, platform: 'instagram' });
    expect(carousel.error, carousel.text).toBe(false);
    expect(carousel.data.postId).toBeTruthy();
    const file = `data/e2e/claude-upload-${stamp}.png`;
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#2952cc' } }).png().toFile(file);
    const up = await tool('upload_media', { company: 'Healthrix', path: file, license: 'Made for the test' });
    expect(up.error, up.text).toBe(false);
    expect((await tool('update_post', { postId: draft.data.id, mediaIds: [up.data.mediaId] })).error).toBe(false);
    expect((await tool('list_posts', { company: 'Healthrix', search: `From Claude ${stamp}` })).data[0].status).toBe('draft'); // the edit sent it back
    const stories = await tool('list_trends_and_news', { company: 'Healthrix', kind: 'news' });
    expect(stories.text).toMatch(/Billing Weekly|telehealth/);
  } finally { await mcp.close(); }

  // The person still approves it in Orbit, and can take Claude's access away.
  await page.goto('/settings?tab=claude');
  await page.getByRole('button', { name: `Remove Claude ${stamp}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText(`Claude ${stamp}`)).toHaveCount(0);
  const r = await page.request.fetch('/api/orgs', { headers: { authorization: `Bearer ${token}` } });
  expect(r.status()).toBe(401);
});

test('companies never see each other', async ({ app: page }) => {
  const a = await company(page, 'Healthrix'), b = await company(page, 'Pulse');
  const own = (await call(page, 'GET', `/orgs/${a.o}/workspaces/${a.id}/media`)).body.assets[0];
  expect((await call(page, 'GET', `/orgs/${a.o}/workspaces/${b.id}/media/${own.id}`)).status).toBe(404);
  const d = (await call(page, 'GET', `/orgs/${a.o}/workspaces/${a.id}/designs`)).body.designs[0];
  expect((await call(page, 'GET', `/orgs/${a.o}/workspaces/${b.id}/designs/${d.id}`)).status).toBe(404);
  expect((await call(page, 'POST', `/orgs/${a.o}/workspaces/${b.id}/posts`, { title: 'x', platform: 'facebook', mediaIds: [own.id] })).status).toBeGreaterThanOrEqual(400);
  expect((await page.request.post(`/api/orgs/${a.o}/workspaces/${a.id}/posts`, { data: { title: 'x', platform: 'facebook' } })).status(), 'a write without the safety header').toBe(403);
});

test('provider keys never come back from the server', async ({ app: page }) => {
  const o = await org(page), secret = `test-only-${stamp}-not-a-real-key`;
  const r = await call(page, 'POST', `/orgs/${o}/ai/providers`, { kind: 'openai_compatible', label: `Key check ${stamp}`, baseUrl: E2E.stubUrl, defaultModel: 'test-model', apiKey: secret });
  expect(r.status).toBeLessThan(300);
  const all = JSON.stringify((await call(page, 'GET', `/orgs/${o}/ai/providers`)).body) + JSON.stringify((await call(page, 'GET', `/orgs/${o}/audit?limit=20`)).body);
  expect(all).not.toContain(secret);
  await call(page, 'PATCH', `/orgs/${o}/ai/providers/${r.body.provider.id}`, { enabled: false });
});

for (const [name, size, dark] of [['phone', { width: 390, height: 844 }, false], ['dark', { width: 1440, height: 900 }, true]] as const) {
  test(`every screen opens cleanly: ${name}`, async ({ app: page }) => {
    test.setTimeout(400_000);
    await page.setViewportSize(size);
    await page.addInitScript((d) => localStorage.setItem('theme', d ? 'dark' : 'light'), dark);
    await choose(page, 'Accredited'); // the longest name is the hardest fit
    const bad: string[] = [];
    page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
    for (const p of ['overview', 'content', 'generate', 'carousels', 'images', 'calendar', 'queue', 'approvals', 'analytics', 'brand', 'media', 'api-management', 'team', 'companies', 'accounts', 'assistant', 'activity', 'settings']) {
      await page.goto(`/${p}`);
      await page.waitForLoadState('networkidle').catch(() => {});
      await expect(page.locator('main .animate-pulse'), `${p} finishes loading`).toHaveCount(0, { timeout: 30_000 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${shots}${name}-${p}.png` });
      const wide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth ? [] : [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map((e) => e.tagName + ' ' + (e.getAttribute('class') ?? '').slice(0, 80)));
      expect.soft(wide, `${p} scrolls sideways`).toEqual([]);
    }
    expect(bad).toEqual([]);
  });
}

test('Video Studio makes a reel, Automation Builder saves a rule, and Claude can do both', async ({ app: page }) => {
  test.setTimeout(300_000);
  const { execFileSync } = await import('node:child_process');
  const clip = `data/e2e/clip-${stamp}.mp4`;
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clip]);
  const { o, id } = await company(page, 'Healthrix');
  const up = await page.request.post(`/api/orgs/${o}/workspaces/${id}/media`, { headers: { 'x-aisos-csrf': '1' }, multipart: { license: 'Made for the test', file: { name: `clip-${stamp}.mp4`, mimeType: 'video/mp4', buffer: readFileSync(clip) } } });
  expect(up.ok(), await up.text()).toBeTruthy();

  await choose(page, 'Healthrix');
  await page.goto('/video');
  await expect(page.getByRole('heading', { name: 'Video Studio' })).toBeVisible();
  await page.getByRole('button', { name: 'Choose a video' }).click();
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(`clip-${stamp}`) }).click();
  await page.getByRole('button', { name: '9:16 Reel' }).click();
  await page.getByRole('button', { name: 'Whole video, blurred sides' }).click();
  await page.getByLabel('Title at the start (optional)').fill('Three billing tips');
  await page.getByRole('button', { name: 'Make the video' }).click();
  await expect(page.getByText('Done', { exact: true })).toBeVisible({ timeout: 120_000 });
  const made = page.locator('video').last();
  await expect(made).toHaveAttribute('src', /\/media-files\//);
  expect(await made.evaluate((v: HTMLVideoElement) => new Promise((r) => { if (v.readyState >= 1) r([v.videoWidth, v.videoHeight]); else v.onloadedmetadata = () => r([v.videoWidth, v.videoHeight]); }))).toEqual([1080, 1920]);
  await page.screenshot({ path: `${shots}flow-video-studio.png` });

  // Raw video plus a wish in words: the AI Assistant looks at it and edits it.
  await page.getByLabel('How to edit the video').fill('Reel bana do, pehla second kaat do, warm rang aur Tip 1 likho');
  await page.getByRole('button', { name: 'Send to the AI Assistant' }).click();
  const panel = page.getByRole('complementary', { name: 'Orbit AI Assistant' });
  const box = panel.getByRole('textbox', { name: 'Message to the assistant' });
  await expect(box).toHaveValue(new RegExp(`Attached video: clip-${stamp}\\.mp4, mediaId [0-9a-f-]{36}`));
  await expect(box).toBeEnabled({ timeout: 30_000 });
  await box.press('Enter');
  await expect(panel.getByText('Looking at the video')).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByText(/Video dekh li/)).toBeVisible({ timeout: 150_000 });
  await expect(panel.locator('strong', { hasText: 'Assistant reel' })).toBeVisible();
  await page.screenshot({ path: `${shots}flow-assistant-video.png` });
  // The panel's own Add video button puts a chosen video into the message
  await panel.getByRole('button', { name: 'Add video' }).click();
  await page.getByRole('dialog').getByRole('button', { name: `▶ clip-${stamp}.mp4`, exact: true }).click();
  await expect(box).toHaveValue(new RegExp(`\\[Attached video: clip-${stamp}\\.mp4, mediaId `));
  await box.fill('');
  // Add picture: the assistant looks at the picture itself
  await panel.getByRole('button', { name: 'Add picture' }).click();
  await page.getByRole('dialog').locator('button:has(img)').first().click();
  await expect(box).toHaveValue(/\[Attached image: .+, mediaId /);
  await box.press('Enter');
  await expect(panel.getByText('Looking at the picture')).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByText(/Tasveer dekh li/)).toBeVisible({ timeout: 60_000 });
  await expect(panel.getByText(/Tasveer dekh li/)).toHaveCount(1); // the live words became one answer, not two
  // The chat stays after a page reload
  await page.reload();
  await page.getByRole('button', { name: 'Orbit AI Assistant' }).click();
  await expect(panel.getByText(/Video dekh li/)).toBeVisible();
  await panel.getByRole('button', { name: 'Close the assistant' }).click();

  await page.goto('/voice');
  await expect(page.getByText('Voice cloning is off')).toBeVisible();

  await page.goto('/automation');
  await page.getByRole('button', { name: 'New rule' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill(`Monday tips ${stamp}`);
  await dialog.getByLabel('What the posts are about').fill('One practical billing tip for clinic owners');
  await dialog.getByRole('button', { name: 'Save rule' }).click();
  await expect(page.getByText(`Monday tips ${stamp}`)).toBeVisible();
  await expect(page.getByText(`Monday tips ${stamp}`).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]')).toContainText(/Every Monday at 09:00/);
  await page.screenshot({ path: `${shots}flow-automation.png` });

  // The Orbit AI Assistant uses the same tools through the plugin.
  const token = (await call(page, 'POST', '/auth/tokens', { name: `Studio ${stamp}`, days: 1 })).body.token as string;
  const mcp = new McpClient({ name: 'e2e', version: '1' });
  await mcp.connect(new StdioClientTransport({ command: process.execPath, args: ['claude-plugin/orbit/server/orbit-mcp.mjs'], env: { ...process.env, ORBIT_URL: E2E.baseUrl, ORBIT_TOKEN: token } as Record<string, string> }));
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r: any = await mcp.callTool({ name, arguments: args }, undefined, { timeout: 120_000 });
    const text = r.content?.[0]?.text ?? '';
    return { error: !!r.isError, text, data: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  };
  try {
    const media = await tool('list_media', { company: 'Healthrix', kind: 'video', search: `clip-${stamp}` });
    const src = (media.data.assets ?? media.data).find((a: any) => String(a.filename ?? a.file).includes(`clip-${stamp}`));
    const edited = await tool('edit_video', { company: 'Healthrix', mediaId: src.id ?? src.mediaId, shape: '1:1', fill: 'crop', trimEnd: 2 });
    expect(edited.error, edited.text).toBe(false);
    expect(edited.data).toMatchObject({ done: true, video: { kind: 'video' } });
    const rule = await tool('create_automation', { company: 'Healthrix', name: `Claude rule ${stamp}`, when: { type: 'post_status', status: 'draft' }, then: { type: 'notify', message: 'A new draft is waiting' } });
    expect(rule.error, rule.text).toBe(false);
    expect(rule.data.summary).toMatch(/notify/i);
    expect((await tool('update_automation', { ruleId: rule.data.id, archive: true })).data.archived).toBe(true);
  } finally { await mcp.close(); }
});
