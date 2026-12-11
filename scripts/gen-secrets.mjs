import { randomBytes } from 'node:crypto';

console.log('# Paste into your .env (keep these private)');
console.log(`MASTER_KEY=${randomBytes(32).toString('base64')}`);
console.log(`DATABASE_APP_PASSWORD=${randomBytes(18).toString('base64url')}`);
