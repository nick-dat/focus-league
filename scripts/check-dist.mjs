// Refuses to deploy anything but a clean production build.
import { readFileSync, readdirSync } from 'node:fs';

const files = readdirSync('dist/assets').filter((f) => f.endsWith('.js'));
const js = files.map((f) => readFileSync(`dist/assets/${f}`, 'utf8')).join('\n');
const headers = readFileSync('dist/_headers', 'utf8');
const problems = [];
if (!js.includes('https://api.focusmate.com/v1')) problems.push('bundle does not target api.focusmate.com');
if (/localhost|127\.0\.0\.1/.test(js)) problems.push('bundle mentions localhost');
if (!headers.includes("connect-src 'self' https://api.focusmate.com;")) problems.push('_headers connect-src is not the production one');
if (problems.length) {
  console.error('Refusing to deploy:\n - ' + problems.join('\n - '));
  process.exit(1);
}
console.log('dist/ is a clean production build');
