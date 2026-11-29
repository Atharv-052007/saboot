// Four-account verification test on dev with real (non-demo) accounts.
// A = qa_tester (reporter), B = qa_authority (PMC Electrical), C = qa_verifier1, D = qa_verifier2.
// Usage: node scripts/verification-accounts-check.mjs scripts/.demo-ids.json
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'node_modules', 'convex', 'bin', 'main.js');
const ids = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const A = 'qa_tester', B = 'qa_authority', C = 'qa_verifier1', D = 'qa_verifier2';
const ident = (as) => ['--identity', JSON.stringify({ subject: `${ids[as]}|t`, tokenIdentifier: `t|${as}` })];
const parse = (code, out) => {
  if (code === 0) { try { return { ok: true, value: JSON.parse(out) }; } catch { return { ok: true, value: out.trim() }; } }
  return { ok: false, error: out.match(/Uncaught ConvexError: (.+?)(\n|$)/)?.[1] ?? out.trim().split('\n').slice(-2).join(' ') };
};
function run(fn, args, as) {
  const r = spawnSync(process.execPath, [cli, 'run', fn, JSON.stringify(args), ...ident(as)], { cwd: root, encoding: 'utf8' });
  return parse(r.status, r.stdout + r.stderr);
}
const runAsync = (fn, args, as) => new Promise((res) => {
  const p = spawn(process.execPath, [cli, 'run', fn, JSON.stringify(args), ...ident(as)], { cwd: root });
  let out = '';
  p.stdout.on('data', (d) => (out += d));
  p.stderr.on('data', (d) => (out += d));
  p.on('close', (code) => res(parse(code, out)));
});
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: ${r.error}`); return r.value; };
let pass = 0, failed = 0;
const check = (label, cond, detail = '') => { cond ? pass++ : failed++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ->  ${detail}` : ''}`); };

async function upload(as, file, purpose) {
  const up = must(run('storage:generateUploadUrl', {}, as), 'upload url');
  // The server hashes stored bytes itself, so each test upload must be a genuinely distinct file.
  const bytes = Buffer.concat([readFileSync(path.join(root, 'public', 'demo', file)), Buffer.from(crypto.randomUUID())]);
  const { storageId } = await (await fetch(up, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: bytes })).json();
  const sha = createHash('sha256').update(bytes).update(String(Math.random())).digest('hex');
  return must(run('storage:registerPhoto', { storageId, sha256: sha, aHash: sha.slice(0, 16), fileName: file, width: 640, height: 480, purpose }, as), 'register');
}
async function pending(title, anonymous) {
  const photo = await upload(A, 'streetlight-broken.jpg', 'report');
  const code = must(run('complaints:create', {
    title, category: 'Streetlight', description: 'Verification workflow test complaint created by account A.', area: 'Shivajinagar', landmark: 'Test lane',
    observedAt: Date.now() - 3600_000, anonymous, photoId: photo, latitude: 18.5308, longitude: 73.8475,
    location: { district: 'Pune', city: 'Pune', locality: 'Shivajinagar', selectedAt: Date.now(), source: 'map' },
  }, A), 'create');
  must(run('complaints:authorityUpdate', { code, to: 'ASSIGNED', note: '' }, B), 'assign');
  must(run('complaints:authorityUpdate', { code, to: 'IN_PROGRESS', note: '' }, B), 'start');
  const after = await upload(B, 'streetlight-fixed.jpg', 'repair');
  must(run('evidence:submit', { code, photoId: after, notes: 'Replaced the LED driver; tested after dark.' }, B), 'evidence');
  return code;
}
const vote = (code, as, v) => run('verifications:submit', { code, vote: v, comment: `${v === 'FIXED' ? 'Light works' : 'Still dark'} when I checked in person.` }, as);
const statusOf = (code) => must(run('dashboard:snapshot', {}, C), 'snapshot').data.complaints.find((c) => c.id === code);

console.log('Scenario 1: both Fixed');
const X = await pending('Streetlight out near school gate (4-account test)', false);
check(`1-2. A reported ${X}, B submitted repair evidence`, statusOf(X).status === 'PENDING_VERIFICATION');
let r = vote(X, A, 'FIXED');
check('3. Account A (reporter) is BLOCKED', !r.ok && r.error.includes('You reported'), r.error);
r = vote(X, B, 'FIXED');
check('4. Account B (repair submitter, authority) is BLOCKED', !r.ok && r.error.includes('Only community members'), r.error);
const snapC = statusOf(X);
check('C sees the complaint awaiting verification with evidence and location', snapC.evidence.length === 1 && snapC.latitude != null && snapC.reporterId === ids[A]);
r = vote(X, C, 'FIXED');
check('5. Account C (independent) SUCCEEDS', r.ok && r.value === 'PENDING_VERIFICATION', r.ok ? r.value : r.error);
r = vote(X, C, 'FIXED');
check('6. Account C second vote is BLOCKED', !r.ok && r.error.includes('already verified'), r.error);
r = vote(X, D, 'FIXED');
check('7. Account D (second independent) SUCCEEDS', r.ok, r.ok ? r.value : r.error);
check('8. Two Fixed votes -> Verified Fixed', statusOf(X).status === 'VERIFIED_FIXED', statusOf(X).status);

console.log('\nScenario 2: conflicting votes (anonymous complaint)');
const Y = await pending('Underpass light flickering (4-account test)', true);
const masked = statusOf(Y);
check('Anonymous reporter is hidden from C, yet C remains eligible', masked.reporterId === 'anonymous');
check('Reporter A still BLOCKED on anonymous complaint', !vote(Y, A, 'NOT_FIXED').ok);
check('C votes Fixed', vote(Y, C, 'FIXED').ok);
check('D votes Not fixed', vote(Y, D, 'NOT_FIXED').ok);
check('9. Conflicting votes -> Disputed', statusOf(Y).status === 'DISPUTED', statusOf(Y).status);

console.log('\nScenario 3: simultaneous submissions');
const Z = await pending('Pole light out on service road (4-account test)', false);
const [z1, z2] = await Promise.all([runAsync('verifications:submit', { code: Z, vote: 'FIXED', comment: '' }, C), runAsync('verifications:submit', { code: Z, vote: 'FIXED', comment: '' }, C)]);
check('Two simultaneous votes by the same user -> exactly one accepted', [z1, z2].filter((x) => x.ok).length === 1, [z1, z2].map((x) => (x.ok ? 'ok' : x.error)).join(' | '));
const round = must(run('dashboard:snapshot', {}, C), 'snap').data.verifications.filter((v) => v.complaintId === Z);
check('Only one vote stored for C', round.filter((v) => v.userId === ids[C]).length === 1);

console.log('\nScope rules');
check('Admin account is BLOCKED with an explanation', !(r = vote(Z, 'qa_admin', 'FIXED')).ok && r.error.includes('community account'), r.error);
check('Demo account cannot verify a real complaint', !(r = vote(Z, 'u_kabir', 'FIXED')).ok && r.error.includes('Demo accounts cannot verify real'), r.error);
const demoPending = must(run('dashboard:snapshot', {}, D), 'snap').data.complaints.find((c) => c.demo && c.status === 'PENDING_VERIFICATION' && !c.evidence.at(-1)?.submittedBy?.includes(ids[D]));
if (demoPending) {
  const before = must(run('xp:wallet', {}, D), 'wallet').total;
  r = vote(demoPending.id, D, 'NOT_FIXED');
  check(`Real account D can verify demo record ${demoPending.id}`, r.ok, r.ok ? r.value : r.error);
  check('...but earns no XP from demo records', must(run('xp:wallet', {}, D), 'wallet').total === before);
} else console.log('SKIP  no demo complaint awaiting verification');
const xpC = must(run('xp:wallet', {}, C), 'wallet');
check('C earned verification XP for real votes (equal for Fixed / Not fixed)', xpC.transactions.filter((t) => t.activity === 'verification').every((t) => t.xp === 15));

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
