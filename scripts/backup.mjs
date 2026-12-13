// Saves a full copy of the production database to backups/ (git-ignored) before every deploy.
// Restore if ever needed: npx wrangler d1 execute focus_league --remote --file backups/<file>.sql
// (Cloudflare also keeps point-in-time restore for the last 7 days on the free plan: `wrangler d1 time-travel`.)
import { execSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';

mkdirSync('backups', { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const file = `backups/focus_league-${stamp}.sql`;
execSync(`npx wrangler d1 export focus_league --remote --output ${file}`, { stdio: ['ignore', 'ignore', 'inherit'] });
const size = statSync(file).size;
if (size < 1000) {
  console.error(`Backup looks empty (${size} bytes). Not deploying.`);
  process.exit(1);
}
console.log(`Backup saved: ${file} (${Math.round(size / 1024)} KB)`);
