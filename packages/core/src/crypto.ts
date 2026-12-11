import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

/**
 * Envelope encryption.
 * - MASTER_KEY (env, 32 bytes base64) never touches the database.
 * - Each organization has its own data key (DEK), stored wrapped (encrypted) with the master key.
 * - Secrets (OAuth tokens, AI keys) are encrypted with the org DEK using AES-256-GCM.
 * - An "aad" context string binds a ciphertext to its row, so ciphertexts cannot be swapped between rows.
 */

const VERSION = 'v1';

export function masterKey(): Buffer {
  const raw = process.env.MASTER_KEY;
  if (!raw) throw new Error('MASTER_KEY is not set. Run `npm run secrets` and add it to .env');
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error('MASTER_KEY must be 32 random bytes encoded as base64');
  return key;
}

export function encrypt(key: Buffer, plaintext: string, aad = ''): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64'), tag.toString('base64'), ct.toString('base64')].join(':');
}

export function decrypt(key: Buffer, payload: string, aad = ''): string {
  const [version, ivB64, tagB64, ctB64] = payload.split(':');
  if (version !== VERSION || !ivB64 || !tagB64 || ctB64 === undefined) {
    throw new Error('Unsupported ciphertext format');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64')), decipher.final()]).toString('utf8');
}

/** Create a new random org data key, returned wrapped with the master key. */
export function newWrappedDek(): string {
  return encrypt(masterKey(), randomBytes(32).toString('base64'), 'org-dek');
}

export function unwrapDek(wrapped: string): Buffer {
  return Buffer.from(decrypt(masterKey(), wrapped, 'org-dek'), 'base64');
}

export function sealForOrg(wrappedDek: string, plaintext: string, context: string): string {
  return encrypt(unwrapDek(wrappedDek), plaintext, context);
}

export function openForOrg(wrappedDek: string, ciphertext: string, context: string): string {
  return decrypt(unwrapDek(wrappedDek), ciphertext, context);
}

/** Platform-level secrets (e.g. OAuth app client secrets) are sealed directly with a key derived from the master key. */
function platformKey(): Buffer {
  return createHmac('sha256', masterKey()).update('aisos-platform-secrets').digest();
}

export function sealPlatform(plaintext: string, context: string): string {
  return encrypt(platformKey(), plaintext, context);
}

export function openPlatform(ciphertext: string, context: string): string {
  return decrypt(platformKey(), ciphertext, context);
}

export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

function signingKey(): Buffer {
  return createHmac('sha256', masterKey()).update('aisos-url-signing').digest();
}

export function signValue(value: string): string {
  return createHmac('sha256', signingKey()).update(value).digest('base64url');
}

export function verifySignature(value: string, signature: string): boolean {
  const expected = Buffer.from(signValue(value));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** JSON stringify with sorted object keys, so hashes are stable after a round-trip through jsonb. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}
