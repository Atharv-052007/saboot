// Real-scope (non-demo) physical reward workflow: configure, activate, request, approve, fulfil.
// Usage: node scripts/rewards-physical-check.mjs scripts/.demo-ids.json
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
  console.log(`${good ? 'PASS' : 'FAIL'}  ${label}  ->  ${res.ok ? 'ok' : 'rejected'}: ${text.slice(0, 130)}`);
}

const A = 'qa_admin', M = 'qa_tester';
const ov = () => run('rewards:adminOverview', {}, A).value;
const protector = ov().rewards.find((r) => r.milestone === 'Protector');
const voucher = ov().rewards.find((r) => r.milestone === 'Community Champion');
const base = (r) => ({ id: r._id, name: r.name, milestone: r.milestone, description: r.description, kind: r.kind, xpRequired: r.xpRequired, maxPerUser: r.maxPerUser, deductXp: r.deductXp, xpCost: r.xpCost });

expect('Physical reward cannot be activated without stock', run('rewards:setActive', { id: protector._id, active: true }, A), false, 'inventory');
expect('Sponsored voucher cannot be activated without a sponsor', (run('rewards:saveReward', { ...base(voucher), inventory: 10 }, A), run('rewards:setActive', { id: voucher._id, active: true }, A)), false, 'sponsor');
expect('Admin sets stock of 1', run('rewards:saveReward', { ...base(protector), inventory: 1 }, A), true);
expect('Admin activates Protector', run('rewards:setActive', { id: protector._id, active: true }, A), true);
expect('Member below 700 XP is rejected', run('rewards:request', { rewardId: protector._id, deliveryNote: 'Call 98xxxxxx10, Dadar West' }, M), false, 'You need 700 XP');
expect('Admin awards XP with reason', run('rewards:adjustXp', { userId: ids[M], amount: 700, reason: 'QA test of the redemption workflow' }, A), true);
expect('Physical request needs delivery details', run('rewards:request', { rewardId: protector._id }, M), false, 'delivery details');
expect('Member requests physical reward', run('rewards:request', { rewardId: protector._id, deliveryNote: 'Call 98xxxxxx10, Dadar West' }, M), true, 'requested');
const req = ov().redemptions.find((r) => r.status === 'requested' && r.rewardId === protector._id);
expect('Fulfilment before approval is blocked', run('rewards:fulfil', { id: req._id, note: 'Handed over' }, A), false, 'Only approved');
expect('Reject needs a reason', run('rewards:decide', { id: req._id, approve: false, note: '' }, A), false, 'reason');
expect('Admin approves (stock reserved)', run('rewards:decide', { id: req._id, approve: true, note: 'Stock confirmed' }, A), true);
expect('Stock is now 0', { ok: true, value: ov().rewards.find((r) => r._id === protector._id).inventory }, true, '0');
expect('Member state shows Approved', { ok: true, value: run('rewards:mine', {}, M).value.items.find((i) => i.milestone === 'Protector').state }, true, 'approved');
expect('Admin records fulfilment', run('rewards:fulfil', { id: req._id, note: 'Collected at ward office, 29 Nov' }, A), true);
expect('Member state shows Fulfilled', { ok: true, value: run('rewards:mine', {}, M).value.items.find((i) => i.milestone === 'Protector').state }, true, 'fulfilled');
expect('Cannot claim again', run('rewards:request', { rewardId: protector._id, deliveryNote: 'Call 98xxxxxx10, Dadar West' }, M), false, 'Out of stock');
run('rewards:setActive', { id: protector._id, active: false }, A);
console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
