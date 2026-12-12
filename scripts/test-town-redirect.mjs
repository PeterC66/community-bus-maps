// The printed address busmaps.uk/<town> reaches the town's page on the new site, and nothing else
// about an unrouted path changes (buses-data, the unattended plan, item 2).
//
// Usage, from the repository root:  node scripts/test-town-redirect.mjs
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const scratch = mkdtempSync(path.join(os.tmpdir(), 'cbm-test-town-'));
process.env.DATA_DIR = scratch;
process.env.DB_PATH = path.join(scratch, 'portal.sqlite');
process.env.CBM_NO_LISTEN = '1';
process.env.NODE_ENV = 'test';

let failures = 0;
const check = (name, cond, extra) => {
  if (cond) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ ${name}${extra ? ' — ' + extra : ''}`); }
};

const { app } = await import('../src/server.js');
await app.ready();
const get = (url, method = 'GET') => app.inject({ method, url });

for (const [url, slug] of [['/huntingdon', 'huntingdon'], ['/st-ives-huntingdonshire/', 'st-ives-huntingdonshire'], ['/March?from=qr', 'march']]) {
  const r = await get(url);
  const to = `https://peterc66.github.io/busmaps/${slug}/`;
  check(`${url} goes to the new site with a 302`, r.statusCode === 302 && r.headers.location === to, `${r.statusCode} ${r.headers.location}`);
}
for (const [url, method] of [['/not-a-town-at-all', 'GET'], ['/huntingdon/extra', 'GET'], ['/huntingdon', 'POST'], ['/api/huntingdon', 'GET']]) {
  const r = await get(url, method);
  check(`${method} ${url} is still a 404`, r.statusCode === 404, `${r.statusCode}`);
}
const maps = await get('/maps');
check('/maps, a route of the portal\'s own, is untouched', maps.statusCode === 200, `${maps.statusCode}`);

await app.close();
if (failures) { console.error(`\n${failures} failed`); process.exit(1); }
console.log('\nall passed');
process.exit(0);
