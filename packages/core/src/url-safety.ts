import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/**
 * Guards outbound requests to URLs that users can configure (AI endpoints, webhooks, imports)
 * against SSRF: blocks loopback, private, link-local, CGNAT and cloud-metadata addresses unless
 * private networks are explicitly allowed by the platform operator.
 */

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, o) => (acc << 8) + Number(o), 0) >>> 0;
}

function inV4(ip: string, cidr: string): boolean {
  const [base, bitsStr] = cidr.split('/');
  const bits = Number(bitsStr);
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

const V4_BLOCKED = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '224.0.0.0/4',
  '240.0.0.0/4',
];

export function isPrivateIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return V4_BLOCKED.some((c) => inV4(ip, c));
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    if (/^f[cd]/.test(lower)) return true; // fc00::/7 unique local
    if (/^fe[89ab]/.test(lower)) return true; // fe80::/10 link local
    if (lower.startsWith('ff')) return true; // multicast
    return false;
  }
  return true;
}

export class UnsafeUrlError extends Error {}

export async function assertUrlAllowed(rawUrl: string, opts: { allowPrivate: boolean }): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new UnsafeUrlError('Invalid URL');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new UnsafeUrlError('Only http(s) URLs are allowed');
  if (url.username || url.password) throw new UnsafeUrlError('Credentials inside URLs are not allowed');
  if (opts.allowPrivate) return url;
  if (url.protocol !== 'https:') throw new UnsafeUrlError('Only https URLs are allowed for public endpoints');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) {
    throw new UnsafeUrlError('This address points to a private or local network and is not allowed');
  }
  return url;
}
