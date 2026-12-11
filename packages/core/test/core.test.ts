import { describe, expect, it } from 'vitest';
import {
  can,
  canAssignRole,
  decrypt,
  encrypt,
  hashPassword,
  isPrivateIp,
  newWrappedDek,
  openForOrg,
  sealForOrg,
  stableStringify,
  totpCode,
  verifyPassword,
  verifyTotp,
  assertUrlAllowed,
  base32Decode,
  base32Encode,
} from '../src';
import { randomBytes } from 'node:crypto';

describe('crypto', () => {
  it('round-trips and rejects a wrong context', () => {
    const key = randomBytes(32);
    const ct = encrypt(key, 'secret-token', 'row:1');
    expect(ct).not.toContain('secret-token');
    expect(decrypt(key, ct, 'row:1')).toBe('secret-token');
    expect(() => decrypt(key, ct, 'row:2')).toThrow();
  });

  it('envelope encryption with org DEK', () => {
    const dek = newWrappedDek();
    const ct = sealForOrg(dek, 'sk-live-123', 'ai_provider:abc');
    expect(openForOrg(dek, ct, 'ai_provider:abc')).toBe('sk-live-123');
    const otherDek = newWrappedDek();
    expect(() => openForOrg(otherDek, ct, 'ai_provider:abc')).toThrow();
  });

  it('stableStringify sorts keys', () => {
    expect(stableStringify({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
  });
});

describe('password', () => {
  it('hashes and verifies', async () => {
    const h = await hashPassword('Correct-Horse-9');
    expect(await verifyPassword('Correct-Horse-9', h)).toBe(true);
    expect(await verifyPassword('wrong-password', h)).toBe(false);
  });
});

describe('totp', () => {
  it('matches RFC 6238 test vector (SHA-1)', () => {
    // RFC 6238 secret "12345678901234567890", T=59s -> 94287082 (8 digits); 6-digit = 287082
    const secret = base32Encode(Buffer.from('12345678901234567890'));
    expect(base32Decode(secret).toString()).toBe('12345678901234567890');
    expect(totpCode(secret, 59_000)).toBe('287082');
    expect(verifyTotp(secret, '287082', 59_000)).toBe(true);
    expect(verifyTotp(secret, '000000', 59_000)).toBe(false);
  });
});

describe('permissions', () => {
  it('enforces the role matrix', () => {
    expect(can('owner', 'ai.configure')).toBe(true);
    expect(can('editor', 'ai.configure')).toBe(false);
    expect(can('reviewer', 'content.approve')).toBe(true);
    expect(can('analyst', 'media.upload')).toBe(false);
    expect(canAssignRole('admin', 'owner')).toBe(false);
    expect(canAssignRole('owner', 'owner')).toBe(true);
    expect(canAssignRole('manager', 'editor')).toBe(false); // managers cannot manage members
  });
});

describe('url safety', () => {
  it('detects private addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1']) {
      expect(isPrivateIp(ip)).toBe(true);
    }
    expect(isPrivateIp('8.8.8.8')).toBe(false);
  });
  it('blocks private URLs unless allowed', async () => {
    await expect(assertUrlAllowed('http://127.0.0.1:11434', { allowPrivate: false })).rejects.toThrow();
    await expect(assertUrlAllowed('https://169.254.169.254/latest', { allowPrivate: false })).rejects.toThrow();
    await expect(assertUrlAllowed('http://127.0.0.1:11434', { allowPrivate: true })).resolves.toBeInstanceOf(URL);
    await expect(assertUrlAllowed('ftp://example.com', { allowPrivate: true })).rejects.toThrow();
  });
});
