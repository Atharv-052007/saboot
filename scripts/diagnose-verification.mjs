// Read-only diagnostic: lists complaints awaiting verification with reporter/submitter scope details.
// Usage: node scripts/diagnose-verification.mjs [--prod]
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'node_modules', 'convex', 'bin', 'main.js');
const prod = process.argv.includes('--prod') ? ['--prod'] : [];
const data = (table) => {
  const r = spawnSync(process.execPath, [cli, 'data', table, '--limit', '1000', '--format', 'jsonl', ...prod], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
  return r.stdout.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
};
const users = new Map(data('users').map((u) => [u._id, u]));
const evidence = data('evidence');
const votes = data('verifications');
const who = (id) => { const u = users.get(id); return u ? `${u.name ?? '?'} <${u.email}> role=${u.role ?? 'unset'} demo=${!!u.isDemo}` : `missing user ${id}`; };
for (const c of data('complaints').filter((x) => x.status === 'PENDING_VERIFICATION')) {
  const ev = evidence.filter((e) => e.complaintId === c._id).sort((a, b) => b.round - a.round)[0];
  console.log(`\n${c.code} demo=${c.demo} dept=${c.department} anonymous=${c.anonymous}`);
  console.log(`  reporter:  ${who(c.reporterId)}`);
  console.log(`  evidence:  ${ev ? who(ev.submittedBy) : 'none'}`);
  console.log(`  votes:     ${votes.filter((v) => v.evidenceId === ev?._id).map((v) => `${users.get(v.verifierId)?.name}:${v.verdict}`).join(', ') || 'none'}`);
}
console.log('\nCommunity accounts:');
for (const u of users.values()) if ((u.role ?? 'community') === 'community') console.log(`  ${who(u._id)} status=${u.accountStatus ?? 'unset'}`);
