// Prints a one-time owner sign-in link (valid 2 days). Only someone who can run wrangler against this
// Cloudflare account can create one. Usage:
//   node scripts/owner-link.mjs --local|--remote <baseUrl> [inviteCode]
import { execSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';

const [where, base, invite] = process.argv.slice(2);
if (!['--local', '--remote'].includes(where) || !base) {
  console.error('usage: node scripts/owner-link.mjs --local|--remote <baseUrl> [inviteCode]');
  process.exit(1);
}
const token = randomBytes(32).toString('base64url');
const hash = createHash('sha256').update(token).digest('hex');
const expires = Date.now() + 2 * 86400000;
// hash is hex and expires a number, so the SQL can't be broken by quoting.
const sql = `INSERT INTO owner_tokens (token_hash, kind, expires_at) VALUES ('${hash}', 'link', ${expires})`;
execSync(`npx wrangler d1 execute focus_league ${where} --command "${sql}"`, { stdio: ['ignore', 'ignore', 'inherit'] });
console.log(`${base.replace(/\/$/, '')}/#/owner/${token}${invite ? '/' + invite : ''}`);
