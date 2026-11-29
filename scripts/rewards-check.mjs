// Exercises reward eligibility and redemption rules against the live dev backend.
// Usage: node scripts/rewards-check.mjs scripts/.demo-ids.json
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'node_modules', 'convex', 'bin', 'main.js');
const ids = JSON.parse(readFileSync(process.argv[2], 'utf8'));

function run(fn, args, as) {
  const extra = as ? ['--identity', JSON.stringify({ subject: `${ids[as]}|t`, tokenIdentifier: `t|${as}` })] : [];
  const r = spawnSync(process.execPath, [cli, 'run', fn, JSON.stringify(args), ...extra], { cwd: root, encoding: 'utf8' });
  if (r.status === 0) { try { return { ok: true, value: JSON.parse(r.stdout) }; } catch { return { ok: true, value: r.stdout.trim() }; } }
  const m = (r.stdout + r.stderr).match(/Uncaught ConvexError: (.+?)(\n|$)/);
  return { ok: false, error: m ? m[1] : (r.stdout + r.stderr).trim().split('\n').slice(-2).join(' ') };
}

let pass = 0, failed = 0;
function expect(label, res, ok, match) {
  const text = res.ok ? JSON.stringify(res.value) : res.error;
  const good = res.ok === ok && (!match || text.includes(match));
  good ? pass++ : failed++;
  console.log(`${good ? 'PASS' : 'FAIL'}  ${label}  ->  ${res.ok ? 'ok' : 'rejected'}: ${text.slice(0, 140)}`);
}

const mine = (u) => run('rewards:mine', {}, u).value;
const tier = (u, m) => mine(u).items.find((i) => i.milestone === m);

const k = mine('u_kabir');
console.log(`Kabir XP ${k.xp.total}:`, k.xp.breakdown.map((b) => `${b.key}=${b.xp}`).join(' '), '|', k.items.map((i) => `${i.milestone}:${i.state}`).join(', '));

const reporter = tier('u_kabir', 'Reporter');
const protector = tier('u_kabir', 'Protector');
const guardian = tier('u_kabir', 'Guardian');

expect('Authority cannot redeem', run('rewards:request', { rewardId: reporter.id }, 'u_pmc_roads'), false, 'Only community');
expect('Inactive (unconfigured) tier cannot be requested', run('rewards:request', { rewardId: protector.id, deliveryNote: 'Flat 4, Hadapsar, Pune' }, 'u_kabir'), false, 'Not yet available');
expect('Milestone not reached is rejected', run('rewards:request', { rewardId: guardian.id }, 'u_kabir'), false, 'You need 300 XP');
expect('Demo admin cannot activate catalogue items', run('rewards:setActive', { id: protector.id, active: true }, 'u_admin'), false, 'Demo admins');
expect('Community member cannot adjust XP', run('rewards:adjustXp', { userId: ids.u_kabir, amount: 500, reason: 'trying to cheat' }, 'u_kabir'), false, 'Only admins');
expect('Eligible member claims Reporter badge', run('rewards:request', { rewardId: reporter.id }, 'u_kabir'), true, 'fulfilled');
expect('Same badge cannot be claimed twice', run('rewards:request', { rewardId: reporter.id }, 'u_kabir'), false, 'already claimed');
expect('Adjustment requires a reason', run('rewards:adjustXp', { userId: ids.u_kabir, amount: 200, reason: 'x' }, 'u_admin'), false, 'Explain');
expect('Admin adjusts XP with a reason', run('rewards:adjustXp', { userId: ids.u_kabir, amount: 200, reason: 'Test: organised a verified night-walk audit' }, 'u_admin'), true);
expect('Hold blocks redemption', (run('rewards:setHold', { userId: ids.u_kabir, hold: true, reason: 'Review test' }, 'u_admin'), run('rewards:request', { rewardId: guardian.id }, 'u_kabir')), false, 'paused');
run('rewards:setHold', { userId: ids.u_kabir, hold: false }, 'u_admin');
expect('After review, certificate is claimed with an ID', run('rewards:request', { rewardId: guardian.id }, 'u_kabir'), true, 'fulfilled');
console.log(`Kabir XP now ${mine('u_kabir').xp.total} (XP was not deducted by claims)`);

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
