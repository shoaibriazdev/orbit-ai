import { describe, expect, it } from 'vitest';
import { openedOnThisPc } from '../src/routes/claude-local';

const req = (headers: Record<string, string>, ip = '127.0.0.1') => ({ headers, ip }) as any;

describe('full mode only on this PC', () => {
  it('is on for http://localhost on this PC', () => {
    expect(openedOnThisPc(req({ host: 'localhost:3000' }))).toBe(true);
    expect(openedOnThisPc(req({ host: '127.0.0.1:4000', 'x-forwarded-host': 'localhost:3000', 'x-forwarded-for': '::1' }))).toBe(true);
  });
  it('is off through the website, a tunnel or another computer', () => {
    expect(openedOnThisPc(req({ host: 'orbit.healthrixus.com' }))).toBe(false);
    expect(openedOnThisPc(req({ host: 'localhost:3000', 'cf-ray': 'abc', 'cf-connecting-ip': '1.2.3.4' }))).toBe(false); // Cloudflare tunnel
    expect(openedOnThisPc(req({ host: 'localhost:3000', 'x-forwarded-host': 'orbit.healthrixus.com' }))).toBe(false);
    expect(openedOnThisPc(req({ host: 'localhost:3000', 'x-forwarded-for': '203.0.113.9' }))).toBe(false); // ngrok and other proxies
    expect(openedOnThisPc(req({ host: 'localhost:3000' }, '192.168.1.20'))).toBe(false); // another PC on the network
    expect(openedOnThisPc(req({}))).toBe(false);
  });
  it('can be turned off', () => {
    process.env.ORBIT_ASSISTANT_FULL = 'off';
    try { expect(openedOnThisPc(req({ host: 'localhost:3000' }))).toBe(false); } finally { delete process.env.ORBIT_ASSISTANT_FULL; }
  });
});
