/**
 * Stands in for the social platforms in browser tests, on this computer only. It checks what the real ones check
 * (return address, secret, one-time code, PKCE) and shows a small "Allow" page. It proves nothing about a real platform.
 */
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

export const STUB_APP = { clientId: 'stand-in-app-id', clientSecret: 'stand-in-app-secret' };
interface Grant { host: string; redirect: string; challenge: string | null }

export function startSocialStub(port: number): Promise<void> {
  const grants = new Map<string, Grant>();
  const s = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const url = new URL(req.url!, 'http://stub'), [, host, ...rest] = url.pathname.split('/'), path = `/${rest.join('/')}`;
      const q = url.searchParams, b = new URLSearchParams(raw);
      const json = (o: unknown, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };

      if (q.get('response_type') === 'code') {
        if ((q.get('client_id') ?? q.get('client_key')) !== STUB_APP.clientId || !q.get('state')) return json({ error: 'bad app' }, 400);
        const back = new URL(q.get('redirect_uri')!), code = randomUUID(), no = new URL(back);
        grants.set(code, { host, redirect: back.href, challenge: q.get('code_challenge') });
        back.searchParams.set('code', code); back.searchParams.set('state', q.get('state')!);
        no.searchParams.set('error', 'access_denied'); no.searchParams.set('state', q.get('state')!);
        res.writeHead(200, { 'content-type': 'text/html' });
        return res.end(`<title>Stand-in login</title><h1>Stand-in for ${host}</h1><a href="${back.href.replace(/&/g, '&amp;')}">Allow</a> <a href="${no.href.replace(/&/g, '&amp;')}">Cancel</a>`);
      }
      if (/token\/?$|accessToken$/.test(path)) {
        const get = (k: string) => b.get(k) ?? q.get(k);
        const basic = Buffer.from((req.headers.authorization ?? '').replace('Basic ', ''), 'base64').toString();
        const known = basic === `${STUB_APP.clientId}:${STUB_APP.clientSecret}` || get('client_secret') === STUB_APP.clientSecret;
        if (/exchange_token/.test(get('grant_type') ?? '')) return known ? json({ access_token: `long-${host}`, expires_in: 5_184_000 }) : json({ error: 'invalid_client' }, 401);
        const g = grants.get(get('code') ?? '');
        grants.delete(get('code') ?? '');
        const v = get('code_verifier') ?? '', hash = createHash('sha256').update(v);
        const good = known && g && g.redirect === get('redirect_uri') && (!g.challenge || g.challenge === hash.digest(g.host.includes('tiktok') ? 'hex' : 'base64url'));
        return good ? json({ access_token: `token-${host}`, refresh_token: `refresh-${host}`, expires_in: 7200 }) : json({ error: 'invalid_grant' }, 400);
      }
      if (!/^Bearer (long|token)-/.test(req.headers.authorization ?? '')) return json({ error: 'unauthorized' }, 401);
      const page = (id: string, name: string, ig?: string) => ({ id, name, access_token: `page-${id}`, ...(ig ? { instagram_business_account: { id: `ig${id}`, username: ig } } : {}) });
      if (path.endsWith('/me/accounts')) return json({ data: [page('101', 'Healthrix Page', 'healthrix.test'), page('102', 'Pulse Page')] });
      if (path === '/v2/userinfo') return json({ sub: 'li-1', name: 'Test Person' });
      if (path === '/2/users/me') return json({ data: { id: '77', username: 'stand_in' } });
      if (path.startsWith('/v2/user/info')) return json({ data: { user: { open_id: 'tt-1', display_name: 'Stand-in TikTok' } }, error: { code: 'ok' } });
      if (path === '/v5/user_account') return json({ username: 'stand_in_pins' });
      if (path === '/v1/accounts') return json({ accounts: [{ name: 'accounts/1' }] });
      if (path === '/v1/accounts/1/locations') return json({ locations: [{ name: 'locations/9', title: 'Main office' }] });
      json({ error: 'unknown address' }, 404);
    });
  });
  return new Promise((r) => s.listen(port, '127.0.0.1', () => r()));
}
