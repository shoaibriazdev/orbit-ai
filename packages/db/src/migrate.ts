import { runMigrations } from './migrations';

const adminUrl = process.env.DATABASE_ADMIN_URL;
const appUrl = process.env.DATABASE_URL;
const appPassword = process.env.DATABASE_APP_PASSWORD;
if (!adminUrl || !appUrl || !appPassword) {
  console.error('Set DATABASE_ADMIN_URL, DATABASE_URL and DATABASE_APP_PASSWORD (see .env.example)');
  process.exit(1);
}

runMigrations({ adminUrl, appUrl, appPassword, log: (m) => console.log(`[migrate] ${m}`) })
  .then(() => console.log('[migrate] up to date'))
  .catch((err) => {
    console.error(`[migrate] ${err.message}`);
    process.exit(1);
  });
