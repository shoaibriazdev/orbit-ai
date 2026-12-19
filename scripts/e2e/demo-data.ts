/** Fills the local test copy with a stub AI provider, one campaign and one carousel per company. Run after serve.ts. */
import { request } from '@playwright/test';
import { E2E } from './fixture';

const api = await request.newContext({ baseURL: E2E.baseUrl, extraHTTPHeaders: { 'x-aisos-csrf': '1' } });
const call = async (method: string, path: string, data?: unknown) => {
  const r = await api.fetch(`/api${path}`, { method, data, timeout: 120_000 });
  const j = await r.json().catch(() => ({}));
  if (!r.ok()) throw new Error(`${method} ${path}: ${r.status()} ${JSON.stringify(j)}`);
  return j as any;
};
await call('POST', '/auth/login', { email: E2E.email, password: E2E.password });
const org = (await call('GET', '/auth/me')).orgs[0].id;
const have = (await call('GET', `/orgs/${org}/ai/providers`)).providers;
if (!have.length) {
  const p = (await call('POST', `/orgs/${org}/ai/providers`, { kind: 'openai_compatible', label: 'Test stub (not a real AI)', baseUrl: E2E.stubUrl, defaultModel: 'test-model', fallbackModels: ['test-model-small'], imageModel: 'test-image', tier: 'local' })).provider;
  console.log('provider', (await call('POST', `/orgs/${org}/ai/providers/${p.id}/test`, {})).message);
}
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
for (const ws of (await call('GET', `/orgs/${org}/workspaces`)).workspaces) {
  const base = `/orgs/${org}/workspaces/${ws.id}`;
  if ((await call('GET', `${base}/designs`)).designs.length) continue;
  const news = /pulse/i.test(ws.name);
  const d = await call('POST', `${base}/designs/generate`, news ? { topic: 'پانی بچانے کے آسان طریقے', slides: 6, language: 'Urdu', platform: 'facebook' } : { topic: '5 reasons medical claims get denied', slides: 10, platform: 'instagram' });
  const c = await call('POST', `${base}/campaigns`, { brief: 'Teach clinic managers how to prevent claim denials', platforms: ['facebook', 'linkedin', 'instagram'], language: 'English', startDate: day(1), days: 14, postCount: 9 });
  console.log(ws.name, 'carousel', d.design.id, 'campaign', (c.campaign ?? c).id);
}
await api.dispose();
