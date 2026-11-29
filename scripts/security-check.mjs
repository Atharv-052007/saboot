// Calls live Convex functions as specific users to prove server-side enforcement.
// Usage: node scripts/security-check.mjs <json-file-with-user-ids>
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'node_modules', 'convex', 'bin', 'main.js');
const ids = JSON.parse(readFileSync(process.argv[2], 'utf8'));

function run(fn, args, as) {
  const extra = as ? ['--identity', JSON.stringify({ subject: `${ids[as]}|test-session`, tokenIdentifier: `test|${ids[as]}` })] : [];
  const r = spawnSync(process.execPath, [cli, 'run', fn, JSON.stringify(args), ...extra], { cwd: root, encoding: 'utf8' });
  const out = (r.stdout + r.stderr).trim();
  const err = out.match(/Uncaught ConvexError: (.+?)(\n|$)/) ?? out.match(/Uncaught Error: (.+?)(\n|$)/);
  return r.status === 0 ? { ok: true, value: out.split('\n').pop() } : { ok: false, error: err ? err[1] : out.split('\n').slice(-2).join(' ') };
}

let pass = 0;
let failCount = 0;
function expect(label, res, shouldSucceed, match) {
  const good = res.ok === shouldSucceed && (!match || (res.ok ? res.value : res.error).includes(match));
  good ? pass++ : failCount++;
  console.log(`${good ? 'PASS' : 'FAIL'}  ${label}  ->  ${res.ok ? `ok ${res.value}` : `rejected: ${res.error}`}`);
}

const code = process.argv[3] ?? 'SB-1004';
const vote = (as, v) => run('verifications:submit', { code, vote: v, comment: 'security test' }, as);

expect('Unauthenticated user cannot vote', vote(null, 'FIXED'), false, 'Sign in');
expect('Reporter cannot verify own complaint', vote('u_asha', 'FIXED'), false, 'reported this complaint');
expect('Authority cannot vote', vote('u_pmc_elec', 'FIXED'), false, 'Only community members');
expect('Admin cannot vote', vote('u_admin', 'FIXED'), false, 'Only community members');
expect('Authority cannot self-certify VERIFIED_FIXED', run('complaints:authorityUpdate', { code, to: 'VERIFIED_FIXED', note: '' }, 'u_pmc_elec'), false, 'cannot move');
expect('Wrong department cannot update', run('complaints:authorityUpdate', { code: 'SB-1002', to: 'IN_PROGRESS', note: '' }, 'u_pmc_elec'), false, 'belongs to');
expect('Community member cannot grant themselves admin', run('users:setRole', { userId: ids.u_rohan, role: 'admin' }, 'u_rohan'), false, 'Only the platform admin');
expect('Admin cannot change own role', run('users:setRole', { userId: ids.u_admin, role: 'community' }, 'u_admin'), false, 'own role');
expect('First independent vote (Fixed) keeps it pending', vote('u_rohan', 'FIXED'), true, 'PENDING_VERIFICATION');
expect('Same user cannot vote twice', vote('u_rohan', 'FIXED'), false, 'already verified');
expect('Conflicting second vote produces Disputed', vote('u_meera', 'NOT_FIXED'), true, 'DISPUTED');
expect('No votes accepted once a verdict exists', vote('u_kabir', 'FIXED'), false, 'not awaiting');

console.log(`\n${pass} passed, ${failCount} failed`);
process.exit(failCount ? 1 : 0);
