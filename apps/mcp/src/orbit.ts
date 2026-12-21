import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';

/** Talks to Orbit's own API with a personal access token, exactly as the dashboard does. */
export class Orbit {
  constructor(private base: string, private token: string) {}

  static fromEnv(): Orbit {
    const base = (process.env.ORBIT_URL || 'http://localhost:3000').replace(/\/+$/, '');
    const token = process.env.ORBIT_TOKEN || '';
    if (!/^orb_[A-Za-z0-9_-]{20,}$/.test(token)) throw new Error('ORBIT_TOKEN is missing. In Orbit open Settings, Claude, make a token and save it as the ORBIT_TOKEN environment variable.');
    if (!/^https:\/\//.test(base) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) throw new Error('ORBIT_URL must use https, or be on this computer.');
    return new Orbit(base, token);
  }

  async call<T = any>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.base}/api${path}`, {
      method,
      headers: { authorization: `Bearer ${this.token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(180_000),
    });
    return this.read<T>(res);
  }

  private async read<T>(res: Response): Promise<T> {
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) {
      const msg = data?.message ?? data?.error?.message ?? `Orbit answered ${res.status}`;
      const code = data?.error?.code ?? data?.code;
      throw new Error(`${msg} (${res.status}${code ? ` ${code}` : ''})`);
    }
    return data as T;
  }

  /** Uploads a file from this computer, such as a video Claude has edited, to the company's media library. */
  async upload(orgId: string, wsId: string, path: string, opts: { license?: string; tags?: string[] }) {
    const data = await readFile(path);
    const form = new FormData();
    if (opts.license) form.append('license', opts.license);
    if (opts.tags?.length) form.append('tags', opts.tags.join(','));
    form.append('file', new Blob([data], { type: MIME[extname(path).toLowerCase()] ?? 'application/octet-stream' }), basename(path));
    const res = await fetch(`${this.base}/api/orgs/${orgId}/workspaces/${wsId}/media`, {
      method: 'POST', headers: { authorization: `Bearer ${this.token}` }, body: form, signal: AbortSignal.timeout(600_000),
    });
    return this.read<any>(res);
  }
}

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.pdf': 'application/pdf',
};
