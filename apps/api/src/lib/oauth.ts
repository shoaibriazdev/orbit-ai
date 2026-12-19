import type { SocialProviderId } from '@aisos/core';
import { appOf, loginOf } from '@aisos/db';

const base = () => new URL(process.env.PUBLIC_BASE_URL || 'http://localhost:3000');

/** Where the platform sends the person back to. X does not accept "localhost", so it gets the number form of the same computer. */
export function returnAddress(provider: SocialProviderId): string {
  const url = new URL(`/api/oauth/${loginOf(provider)}/callback`, base());
  if (provider === 'x' && url.hostname === 'localhost') url.hostname = '127.0.0.1';
  return url.href;
}
/** Every return address that belongs to one developer app. */
export const returnAddresses = (app: SocialProviderId): string[] =>
  app === 'youtube' ? [returnAddress('youtube'), returnAddress('google_business')] : [returnAddress(app)];
export const home = (path: string) => new URL(path, base()).href;

/** A reason why this platform cannot be connected from the present address, or null. */
export const blockedHere = (provider: SocialProviderId): string | null =>
  provider === 'threads' && base().protocol !== 'https:' ? 'Threads only works when Orbit runs on a web address with https.' : null;
export { appOf, loginOf };
