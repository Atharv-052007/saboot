// End-to-end XP engine checks against the live dev backend (demo + real scopes).
// Usage: node scripts/xp-check.mjs scripts/.demo-ids.json
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ConvexHttpClient } from 'convex/browser';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'node_modules', 'convex', 'bin', 'main.js');
const ids = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const env = readFileSync(path.join(root, '.env.local'), 'utf8');
const url = env.match(/VITE_CONVEX_URL=(\S+)/)[1];

function run(fn, args, as) {
  const extra = as ? ['--identity', JSON.stringify({ subject: `${ids[as]}|t`, tokenIdentifier: `t|${as}` })] : [];
  const r = spawnSync(process.execPath, [cli, 'run', fn, JSON.stringify(args), ...extra], { cwd: root, encoding: 'utf8' });
  if (r.status === 0) { try { return { ok: true, value: JSON.parse(r.stdout) }; } catch { return { ok: true, value: r.stdout.trim() }; } }
  const m = (r.stdout + r.stderr).match(/Uncaught ConvexError: (.+?)(\n|$)/) ?? (r.stdout + r.stderr).match(/(ArgumentValidationError[^\n]*|Object contains extra field[^\n]*)/);
  return { ok: false, error: m ? m[1] : (r.stdout + r.stderr).trim().split('\n').slice(-2).join(' ') };
}
let pass = 0, failed = 0;
function check(label, cond, detail = '') {
  cond ? pass++ : failed++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ->  ${detail}` : ''}`);
}
const wallet = (u) => run('xp:wallet', {}, u).value;
const xp = (u) => wallet(u).total;

/** Uploads a real file through the storage flow as `as` and registers it with the given purpose. */
async function upload(as, file, purpose) {
  const up = run('storage:generateUploadUrl', {}, as).value;
  const bytes = readFileSync(path.join(root, 'public', 'demo', file));
  const res = await fetch(up, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: bytes });
  const { storageId } = await res.json();
  const sha = createHash('sha256').update(bytes).update(String(Math.random())).digest('hex');
  const r = run('storage:registerPhoto', { storageId, sha256: sha, aHash: sha.slice(0, 16), fileName: file, width: 640, height: 480, purpose }, as);
  if (!r.ok) throw new Error(`upload failed: ${r.error}`);
  return r.value;
}
const status = (code, as = 'u_admin') => run('dashboard:snapshot', {}, as).value.data.complaints.find((c) => c.id === code);

// 1. Genuine approval = exactly +50.
let before = xp('u_meera');
let r = run('moderation:moderateComplaint', { code: 'SB-0995', decision: 'genuine', evidenceUseful: false, note: '' }, 'u_admin');
check('1. Complaint approved as genuine awards exactly 50 XP', r.ok && xp('u_meera') - before === 50, `${before} -> ${xp('u_meera')} ${r.error ?? ''}`);
check('11a. First Report badge unlocked', wallet('u_meera').achievements.find((a) => a.id === 'first_report').unlocked);
before = xp('u_meera');
run('moderation:moderateComplaint', { code: 'SB-0995', decision: 'genuine', evidenceUseful: false, note: '' }, 'u_admin');
check('1b. Re-approving does not credit again', xp('u_meera') === before);

// 2. Submission alone and rejection give zero.
before = xp('u_asha');
r = run('complaints:create', { title: 'Lane feels unsafe after 10 pm', category: 'Harassment hotspot', description: 'Testing that submission alone earns no XP for the reporter.', area: 'Kothrud', landmark: '', observedAt: Date.now() - 60000, anonymous: true, latitude: 18.5074, longitude: 73.8077 }, 'u_asha');
check('2a. Submitting a complaint awards 0 XP', r.ok && xp('u_asha') === before, r.ok ? r.value : r.error);
const newCode = r.value;
run('moderation:moderateComplaint', { code: newCode, decision: 'rejected', evidenceUseful: false, note: 'Duplicate test report' }, 'u_admin');
check('2b. Complaint marked not genuine awards 0 XP', xp('u_asha') === before);
check('2c. Reporter cannot moderate (community role)', !run('moderation:moderateComplaint', { code: newCode, decision: 'genuine', evidenceUseful: false, note: '' }, 'u_asha').ok);

// 3. Evidence once (real scope: SB-2002 has a photo and a map pin).
// Start from a known state; earlier runs leave SB-2002 approved.
run('moderation:moderateComplaint', { code: 'SB-2002', decision: 'rejected', evidenceUseful: false, note: 'Test reset' }, 'qa_admin');
const reversalsBefore = wallet('qa_tester').transactions.filter((x) => x.complaintCode === 'SB-2002' && x.reversal).length;
before = xp('qa_tester');
run('moderation:moderateComplaint', { code: 'SB-2002', decision: 'genuine', evidenceUseful: true, note: '' }, 'qa_admin');
const afterFirst = xp('qa_tester');
run('moderation:moderateComplaint', { code: 'SB-2002', decision: 'genuine', evidenceUseful: true, note: '' }, 'qa_admin');
check('3. Accepted evidence awards 20 XP once (with +50 genuine)', afterFirst - before === 70 && xp('qa_tester') === afterFirst, `${before} -> ${afterFirst} -> ${xp('qa_tester')}`);
run('moderation:moderateComplaint', { code: 'SB-2002', decision: 'rejected', evidenceUseful: false, note: 'Correction test' }, 'qa_admin');
const afterReject = xp('qa_tester');
run('moderation:moderateComplaint', { code: 'SB-2002', decision: 'genuine', evidenceUseful: true, note: '' }, 'qa_admin');
const t = wallet('qa_tester').transactions.filter((x) => x.complaintCode === 'SB-2002');
check('3b. Correction is a reversal entry; re-approval credits again', afterReject === before && xp('qa_tester') === afterFirst && t.filter((x) => x.reversal).length - reversalsBefore === 2, `entries ${t.map((x) => x.xp).join(',')}`);

// 4-7, 9. Verification XP on a disputed round (SB-1003, reporter Sana).
const photoA = await upload('u_pmc_roads', 'pothole-fixed.jpg', 'repair');
run('evidence:submit', { code: 'SB-1003', photoId: photoA, notes: 'Pothole filled and compacted for XP test.' }, 'u_pmc_roads');
const [rb, kb, sb] = [xp('u_rohan'), xp('u_kabir'), xp('u_sana')];
check('6. Reporter cannot verify own complaint', !run('verifications:submit', { code: 'SB-1003', vote: 'FIXED', comment: '' }, 'u_sana').ok && xp('u_sana') === sb);
check('6b. Authority cannot verify', !run('verifications:submit', { code: 'SB-1003', vote: 'FIXED', comment: '' }, 'u_pmc_roads').ok);
run('verifications:submit', { code: 'SB-1003', vote: 'NOT_FIXED', comment: 'The edge of the patch is already crumbling near the kerb.' }, 'u_rohan');
check('4. Valid verification awards 15 XP', xp('u_rohan') - rb === 15, `${rb} -> ${xp('u_rohan')}`);
check('7. Duplicate verification is rejected with no extra XP', !run('verifications:submit', { code: 'SB-1003', vote: 'NOT_FIXED', comment: '' }, 'u_rohan').ok && xp('u_rohan') - rb === 15);
run('verifications:submit', { code: 'SB-1003', vote: 'FIXED', comment: '' }, 'u_kabir');
check('5. Fixed and Not fixed receive equal XP', xp('u_kabir') - kb === 15 && xp('u_rohan') - rb === 15);
check('9. Disputed closure gives the reporter no repair bonus', status('SB-1003').status === 'DISPUTED' && xp('u_sana') === sb, status('SB-1003').status);

// Helpful explanation and disputed-case evidence.
const vote = run('dashboard:snapshot', {}, 'u_admin').value.data.verifications.find((v) => v.complaintId === 'SB-1003' && v.userId === ids.u_rohan);
let b2 = xp('u_rohan');
run('moderation:markExplanationHelpful', { verificationId: vote.id }, 'u_admin');
check('Helpful explanation accepted by moderator awards 10 XP once', xp('u_rohan') - b2 === 10 && !run('moderation:markExplanationHelpful', { verificationId: vote.id }, 'u_admin').ok);
check('Community member cannot accept explanations', !run('moderation:markExplanationHelpful', { verificationId: vote.id }, 'u_kabir').ok);
b2 = xp('u_meera');
run('moderation:submitCaseEvidence', { code: 'SB-1003', note: 'Visited at 6 pm: the patch has a 30 cm crack along the kerb side.' }, 'u_meera');
const ce = status('SB-1003').caseEvidence.find((e) => e.status === 'pending');
check('Case evidence earns nothing until reviewed', xp('u_meera') === b2);
run('moderation:reviewCaseEvidence', { id: ce.id, accept: true, note: '' }, 'u_admin');
check('Accepted disputed-case evidence awards 15 XP', xp('u_meera') - b2 === 15);

// 8. Verified repair bonus (SB-0996, reporter Rohan).
const photoB = await upload('u_pmc_roads', 'drain-fixed.jpg', 'repair');
r = run('evidence:submit', { code: 'SB-0996', photoId: photoB, notes: 'Replaced the missing drain cover for XP test.' }, 'u_pmc_roads');
const checks = r.ok ? r.value.map((c) => `${c.code}:${c.result}`).join(' ') : r.error;
b2 = xp('u_rohan');
run('verifications:submit', { code: 'SB-0996', vote: 'FIXED', comment: '' }, 'u_kabir');
run('verifications:submit', { code: 'SB-0996', vote: 'FIXED', comment: '' }, 'u_meera');
const s96 = status('SB-0996').status;
check('8. Verified repair awards the original reporter 30 XP', s96 === 'VERIFIED_FIXED' && xp('u_rohan') - b2 === 30, `${s96}; checks ${checks}; ${b2} -> ${xp('u_rohan')}`);
check('11b. First Verified Fix badge unlocked', wallet('u_rohan').achievements.find((a) => a.id === 'first_fix').unlocked);

// 10, 12, 13. Levels, milestones and history consistency.
const w = wallet('u_rohan');
const expected = w.total >= 300 ? 'Guardian' : w.total >= 100 ? 'Reporter' : 'Observer';
check('10. Level matches XP thresholds', w.level.name === expected && (w.level.next ? w.level.next.remaining === w.level.next.xp - w.total : true), `${w.total} XP = ${w.level.name}`);
const rewards = run('rewards:mine', {}, 'u_rohan').value.items;
const rep = rewards.find((i) => i.milestone === 'Reporter');
check('12. Milestone state follows ledger XP', (w.total >= rep.xpRequired) === (rep.state !== 'locked' && rep.state !== 'upcoming'), `${w.total} XP, Reporter ${rep.state}`);
const sum = w.transactions.reduce((s, x) => s + x.xp, 0);
check('13. History sums to the wallet total and every entry has a reason', sum === w.total && w.transactions.every((x) => x.reason && x.label && x.at), `sum ${sum} vs ${w.total}`);
const notes = run('xp:notifications', {}, 'u_meera').value;
check('Level/achievement notifications were created', notes.some((n) => n.kind === 'achievement'), notes.slice(0, 3).map((n) => n.title).join(' | '));

// 14. Client manipulation.
const client = new ConvexHttpClient(url);
let blocked = false;
try { await client.mutation('xp:backfill', {}); } catch { blocked = true; }
check('14a. Internal XP functions cannot be called from a client', blocked);
check('14b. Members cannot adjust XP', !run('rewards:adjustXp', { userId: ids.u_kabir, amount: 999, reason: 'self award attempt' }, 'u_kabir').ok);
check('14c. Extra XP fields in requests are rejected by validators', !run('verifications:submit', { code: 'SB-1004', vote: 'FIXED', comment: '', xp: 9999 }, 'u_kabir').ok);
check('14d. Authority accounts earn no community XP', [null, ''].includes(run('xp:wallet', {}, 'u_pmc_roads').value));

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
