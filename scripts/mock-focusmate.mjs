// LOCAL TESTING ONLY: a fake Focusmate API with a made-up key, so the connected flow can be tested without a
// real key. Partner ids are public ids passed in a file, so the leaderboard has real people on it.
//   node scripts/mock-focusmate.mjs <port> <testKey> <idsJsonFile>
// Control: POST /control/add?start=<ms>&dur=25&joined=0|1  ·  POST /control/vanish?id=<sessionId>  ·  GET /control/list
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [port, KEY, idsFile] = process.argv.slice(2);
const partners = JSON.parse(readFileSync(idsFile, 'utf8')).slice(1, 40);
const ME = 'test-user-0000-0000-000000000001';
const MIN = 60000;
const now0 = Date.now();
let n = 0;
const sessions = [];

function add(start, dur, joined, partner) {
  const id = `mock-${++n}`;
  sessions.push({ id, start, dur, joined, partner: partner ?? partners[n % partners.length] });
  return id;
}
// 60 days of history: 2–6 sessions a day at quarter hours, a few no-shows.
for (let d = 60; d >= 1; d--) {
  const day = Math.floor((now0 - d * 86400000) / 86400000) * 86400000;
  const k = 2 + ((d * 7) % 5);
  for (let i = 0; i < k; i++) add(day + (7 + i) * 3600000, i % 3 === 2 ? 50 : 25, !(d % 9 === 0 && i === 0));
}
add(Math.ceil(now0 / (15 * MIN)) * 15 * MIN + 24 * 3600000, 25, false); // booked tomorrow

const iso = (ms) => new Date(ms).toISOString();
function toApi(s) {
  const end = s.start + s.dur * MIN;
  const joined = s.joined && Date.now() >= s.start;
  return {
    sessionId: s.id,
    sessionType: 'paired',
    duration: s.dur * MIN,
    startTime: iso(s.start),
    title: `Test task ${s.id}`,
    users: [
      { userId: ME, requestedAt: iso(s.start - 3600000), joinedAt: joined ? iso(s.start + 30000) : null, completed: joined && Date.now() > end },
      { userId: s.partner, isFavorite: partners.indexOf(s.partner) % 3 !== 2 },
    ],
  };
}

createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Headers', 'x-api-key');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') return res.end();
  if (u.pathname.startsWith('/control/')) {
    if (u.pathname === '/control/add') {
      const id = add(Number(u.searchParams.get('start')), Number(u.searchParams.get('dur') || 25), u.searchParams.get('joined') === '1');
      return res.end(JSON.stringify({ id }));
    }
    if (u.pathname === '/control/vanish') {
      const i = sessions.findIndex((s) => s.id === u.searchParams.get('id'));
      if (i >= 0) sessions.splice(i, 1);
      return res.end(JSON.stringify({ ok: i >= 0 }));
    }
    return res.end(JSON.stringify(sessions.slice(-5)));
  }
  if (req.headers['x-api-key'] !== KEY) {
    res.statusCode = 401;
    return res.end('{"error":"unauthorized"}');
  }
  if (u.pathname === '/v1/me')
    return res.end(
      JSON.stringify({ user: { userId: ME, name: 'Test Person (testing)', totalSessionCount: 900, timeZone: 'Europe/Berlin', photoUrl: null, memberSince: iso(now0 - 70 * 86400000) } }),
    );
  if (u.pathname.startsWith('/v1/users/')) return res.end(JSON.stringify({ user: { userId: u.pathname.slice(10), name: 'Partner ' + u.pathname.slice(10, 14), totalSessionCount: 1 } }));
  if (u.pathname === '/v1/sessions') {
    const a = Date.parse(u.searchParams.get('start'));
    const b = Date.parse(u.searchParams.get('end'));
    const list = sessions.filter((s) => s.start + s.dur * MIN >= a && s.start <= b).sort((x, y) => y.start - x.start);
    return res.end(JSON.stringify({ sessions: list.map(toApi) }));
  }
  res.statusCode = 404;
  res.end('{}');
}).listen(Number(port));
console.log('mock focusmate on', port);
