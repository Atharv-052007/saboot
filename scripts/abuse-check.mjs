// Abuse-prevention scenarios on dev with real accounts.
// Usage: node scripts/abuse-check.mjs scripts/.demo-ids.json
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ConvexHttpClient } from 'convex/browser';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'node_modules', 'convex', 'bin', 'main.js');
const idsFile = process.argv[2];
const ids = JSON.parse(readFileSync(idsFile, 'utf8'));
const exec = (args) => spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });

// A fresh offender account per run keeps offence counts deterministic.
const url = readFileSync(path.join(root, '.env.local'), 'utf8').match(/VITE_CONVEX_URL=(\S+)/)[1];
const email = `qa.offender.${Date.now()}@example.com`;
await new ConvexHttpClient(url).action('auth:signIn', { provider: 'password', params: { email, password: 'QaTest#2026', name: 'QA Offender', flow: 'signUp' } });
ids.offender = exec(['data', 'users', '--limit', '500', '--format', 'jsonl']).stdout.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)).find((u) => u.email === email)._id;
writeFileSync(idsFile, JSON.stringify(ids));

function run(fn, args, as) {
  const r = exec(['run', fn, JSON.stringify(args), ...(as ? ['--identity', JSON.stringify({ subject: `${ids[as]}|t`, tokenIdentifier: `t|${as}` })] : [])]);
  const out = r.stdout + r.stderr;
  if (r.status === 0) { try { return { ok: true, value: JSON.parse(r.stdout) }; } catch { return { ok: true, value: r.stdout.trim() }; } }
  return { ok: false, error: out.match(/Uncaught ConvexError: (.+?)(\n|$)/)?.[1] ?? out.trim().split('\n').slice(-2).join(' ') };
}
const must = (r, what) => { if (!r.ok) throw new Error(`${what}: ${r.error}`); return r.value; };
let pass = 0, failed = 0;
const check = (label, cond, detail = '') => { cond ? pass++ : failed++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ->  ${detail}` : ''}`); };

let n = 0;
const report = (as, extra = '') => must(run('complaints:create', {
  title: `Unsafe stretch after dark ${++n}${extra}`, category: 'Harassment hotspot',
  description: `Abuse test report number ${n} ${Math.random().toString(36).slice(2)} describing a poorly lit lane.`, area: 'Kothrud', landmark: '',
  observedAt: Date.now() - 60_000, anonymous: false, latitude: 18.5074 + n * 0.003, longitude: 73.8077,
}, as), 'create');
const moderate = (code, decision, note = '', as = 'qa_admin', extra = {}) => run('moderation:moderateComplaint', { code, decision, evidenceUseful: false, note, ...extra }, as);
const standing = (as = 'offender') => must(run('abuse:myStanding', {}, as), 'standing');
const xp = (as = 'offender') => must(run('xp:wallet', {}, as), 'wallet').total;
const WHY = 'Reporter admitted the photo and location were invented to test the system.';
const DAY = 86400_000;

console.log('Fair outcomes');
const g = report('qa_tester');
moderate(g, 'genuine');
check('1. Genuine complaint -> no penalty', standing('qa_tester').offences.length === 0 && !standing('qa_tester').active);
report('qa_tester');
check('2. Unresolved complaint (left pending) -> no penalty', standing('qa_tester').offences.length === 0);
const d = report('offender');
check('12. Duplicate classification (no penalty)', moderate(d, 'duplicate', 'Already reported nearby', 'qa_admin', { duplicateOf: g }).ok && standing().offences.length === 0 && !standing().active);
const ins = report('offender');
check('    Insufficient evidence -> no penalty', moderate(ins, 'insufficient', 'Could not confirm from the photo').ok && standing().offences.length === 0);
check('    Department cannot confirm a fake report', !moderate(ins, 'false', WHY, 'qa_authority').ok);
check('    Fake confirmation without a substantive reason is refused', !moderate(ins, 'false', 'fake').ok);

console.log('\nProgressive penalties');
const c1 = report('offender');
moderate(c1, 'genuine');
const xpGenuine = xp();
check('    Genuine approval credited 50 XP before the finding', xpGenuine === 50, String(xpGenuine));
moderate(c1, 'false', WHY);
let s = standing();
check('3. First confirmed fake -> Warning (no restriction)', s.offences.length === 1 && s.sanctions[0].kind === 'warning' && !s.active);
check('    XP from the fake complaint reversed in the ledger', xp() === 0 && must(run('xp:wallet', {}, 'offender'), 'w').transactions.some((t) => t.reversal), String(xp()));
check('    Warned user can still report', report('offender') && true);
const c2 = report('offender');
moderate(c2, 'spam', WHY);
s = standing();
const days = s.active ? Math.round((s.active.endsAt - Date.now()) / DAY) : 0;
check('4. Second confirmed fake -> 7-day suspension', s.active?.kind === 'suspension' && days === 7, `${days} days`);

console.log('\nSuspension behaviour');
let r = run('complaints:create', { title: 'Another unsafe lane report', category: 'Harassment hotspot', description: 'Attempt to report while suspended for the test.', area: 'Kothrud', landmark: '', observedAt: Date.now() - 60_000, anonymous: false, latitude: 18.52, longitude: 73.81 }, 'offender');
check('6. Suspended user reporting -> BLOCKED', !r.ok && r.error.includes('suspended'), r.error);
r = run('verifications:submit', { code: g, vote: 'FIXED', comment: '' }, 'offender');
check('7. Suspended user verifying -> BLOCKED', !r.ok && r.error.includes('suspended'), r.error);
const before = xp();
moderate(d, 'genuine');
check('8. Suspended user earns no XP (approval during suspension credits 0)', xp() === before, `${before} -> ${xp()}`);
const reward = must(run('rewards:mine', {}, 'offender'), 'rewards').items.find((i) => i.active);
if (reward) { r = run('rewards:request', { rewardId: reward.id }, 'offender'); check('    Suspended user redeeming -> BLOCKED', !r.ok && r.error.includes('suspended'), r.error); }
check('    Suspended user can still sign in and view standing', !!standing().active);
check('    Wallet shows redemption hold', must(run('xp:wallet', {}, 'offender'), 'w').holdReason?.includes('Suspended'));

console.log('\nExpiry');
must(run('abuse:testExpireSanctions', { userId: ids.offender }), 'expire');
check('9. Suspension expired -> permissions restored automatically', !standing().active && run('verifications:submit', { code: g, vote: 'FIXED', comment: '' }, 'offender').error?.includes('not awaiting'));
const c3 = report('offender');
moderate(c3, 'genuine');
const xp3 = xp();
moderate(c3, 'false', WHY);
s = standing();
const d3 = s.active ? Math.round((s.active.endsAt - Date.now()) / DAY) : 0;
check('5. Third confirmed fake -> 30-day suspension', s.active?.kind === 'suspension' && d3 === 30, `${d3} days`);

console.log('\nAppeals');
const off1 = s.offences.find((o) => o.code === c1), off3 = s.offences.find((o) => o.code === c3);
check('    Appeal needs a real explanation', !run('abuse:submitAppeal', { offenceId: off3.id, explanation: 'not me' }, 'offender').ok);
const a3 = must(run('abuse:submitAppeal', { offenceId: off3.id, explanation: 'This lane is genuinely unlit; neighbours can confirm and the ward office has the same complaint on file.' }, 'offender'), 'appeal3');
const a1 = must(run('abuse:submitAppeal', { offenceId: off1.id, explanation: 'I believed the first report was accurate when I submitted it, please reconsider the finding.' }, 'offender'), 'appeal1');
check('    Duplicate open appeal refused', !run('abuse:submitAppeal', { offenceId: off3.id, explanation: 'Submitting the same appeal again to test the duplicate guard here.' }, 'offender').ok);
check('    Appeal marked Under Review', run('abuse:reviewAppeal', { id: a3, decision: 'under_review', note: '' }, 'qa_admin').ok && standing().appeals.find((x) => x.id === a3).status === 'under_review');
must(run('abuse:reviewAppeal', { id: a1, decision: 'rejected', note: 'Evidence of fabrication stands; the photo was copied from the internet.' }, 'qa_admin'), 'reject');
s = standing();
check('11. Appeal rejected -> valid penalty remains', s.appeals.find((x) => x.id === a1).status === 'rejected' && s.offences.find((o) => o.id === off1.id).status === 'active' && !!s.active);
must(run('abuse:reviewAppeal', { id: a3, decision: 'approved', note: 'Ward office confirmed the lane is unlit; the finding was wrong.' }, 'qa_admin'), 'approve');
s = standing();
check('10. Appeal approved -> offence overturned and suspension lifted', s.offences.find((o) => o.id === off3.id).status === 'overturned' && !s.active, JSON.stringify(s.active));
check('    ...reversed XP restored', xp() === xp3, `${xp()} vs ${xp3}`);
const snap = must(run('dashboard:snapshot', {}, 'qa_admin'), 'snap').data.complaints.find((c) => c.id === c3);
check('    ...complaint classification restored to Genuine', snap.moderation === 'genuine', snap.moderation);
check('    ...user can report again', !!report('offender'));

console.log('\nDetection signals (flag only)');
const t1 = must(run('complaints:create', { title: 'Same text repeated', category: 'Harassment hotspot', description: 'Identical description used to test the detection signal.', area: 'Kothrud', landmark: '', observedAt: Date.now() - 60_000, anonymous: false, latitude: 18.55, longitude: 73.82 }, 'offender'), 'dup1');
const t2 = must(run('complaints:create', { title: 'Same text repeated', category: 'Harassment hotspot', description: 'Identical description used to test the detection signal.', area: 'Kothrud', landmark: '', observedAt: Date.now() - 60_000, anonymous: false, latitude: 18.56, longitude: 73.82 }, 'offender'), 'dup2');
const ov = must(run('abuse:adminOverview', {}, 'qa_admin'), 'overview');
const flagged = ov.flagged.find((f) => f.code === t2);
check('    Repeated identical report and burst are flagged for review', !!flagged && flagged.flags.some((f) => f.includes('Identical')) && flagged.flags.some((f) => f.includes('Burst')), flagged?.flags.join(' | '));
const row = ov.users.find((u) => u.id === ids.offender);
check('    Flags do not classify or penalise', !s.active && row.confirmedFake === 2 && must(run('dashboard:snapshot', {}, 'qa_admin'), 's').data.complaints.find((c) => c.id === t2).moderation === 'pending', `fake=${row.confirmedFake}`);
check('    Admin overview lists totals, warnings and suspension history', row.complaints >= 8 && row.warnings === 1 && row.suspensions === 2 && ov.appeals.length >= 2);
check('    Every action audited', exec(['data', 'auditLogs', '--limit', '400', '--format', 'jsonl']).stdout.split('\n').filter((l) => l.includes(ids.offender) && /offence_confirmed|appeal_|offence_overturned/.test(l)).length >= 6);
check('    Non-admin cannot open abuse management', !run('abuse:adminOverview', {}, 'qa_tester').ok);
void t1;

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
