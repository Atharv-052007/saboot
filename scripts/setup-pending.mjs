// Creates a complaint awaiting verification on dev using real uploads, for UI verification tests.
// Usage: node scripts/setup-pending.mjs scripts/.demo-ids.json <reporterKey> <authorityKey> [anonymous]
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'node_modules', 'convex', 'bin', 'main.js');
const ids = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const [reporter, authority, anon] = process.argv.slice(3);

function run(fn, args, as) {
  const r = spawnSync(process.execPath, [cli, 'run', fn, JSON.stringify(args), '--identity', JSON.stringify({ subject: `${ids[as]}|t`, tokenIdentifier: `t|${as}` })], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${fn}: ${(r.stdout + r.stderr).match(/Uncaught ConvexError: (.+)/)?.[1] ?? r.stderr.slice(-300)}`);
  try { return JSON.parse(r.stdout); } catch { return r.stdout.trim(); }
}
async function upload(as, file, purpose) {
  const up = run('storage:generateUploadUrl', {}, as);
  const bytes = readFileSync(path.join(root, 'public', 'demo', file));
  const { storageId } = await (await fetch(up, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: bytes })).json();
  const sha = createHash('sha256').update(bytes).update(String(Math.random())).digest('hex');
  return run('storage:registerPhoto', { storageId, sha256: sha, aHash: sha.slice(0, 16), fileName: file, width: 640, height: 480, purpose }, as);
}

const before = await upload(reporter, 'streetlight-broken.jpg', 'report');
const code = run('complaints:create', {
  title: 'Streetlight dead at bus stop (verification test)', category: 'Streetlight', description: 'Light has been off for three nights; test complaint for verification flow.',
  area: 'Shivajinagar', landmark: 'Bus stop', observedAt: Date.now() - 3600_000, anonymous: anon === 'anonymous', photoId: before, latitude: 18.5308, longitude: 73.8475,
  location: { district: 'Pune', city: 'Pune', locality: 'Shivajinagar', selectedAt: Date.now(), source: 'map' },
}, reporter);
run('complaints:authorityUpdate', { code, to: 'ASSIGNED', note: '' }, authority);
run('complaints:authorityUpdate', { code, to: 'IN_PROGRESS', note: '' }, authority);
const after = await upload(authority, 'streetlight-fixed.jpg', 'repair');
run('evidence:submit', { code, photoId: after, notes: 'Replaced the LED driver; tested after dark.' }, authority);
console.log(code);
