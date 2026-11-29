import { Link } from 'react-router-dom';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { ArrowRight, Award, Check, History, Lock, TrendingUp } from 'lucide-react';
import { api } from '../../../convex/_generated/api';
import { Empty, SectionTitle, Spinner } from '../common/ui';
import { cx, fmtDate } from '../../utils/format';

export type Wallet = NonNullable<FunctionReturnType<typeof api.xp.wallet>>;

export const SHORT: Record<string, string> = { reports: 'Reports', evidence: 'Evidence', verifications: 'Verifications', repairs: 'Verified repairs', adjustments: 'Adjustments' };

export function LevelCard({ w, compact }: { w: Wallet; compact?: boolean }) {
  const l = w.level;
  return (
    <div className="card card-pad" data-testid="level-card">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="eyebrow">Level</div>
          <div className="text-[22px] font-semibold mt-1" data-testid="level-name">{l.name}</div>
          <div className="text-[13px] text-ink-3 mt-0.5"><span className="text-ink font-semibold tabular-nums" data-testid="wallet-total">{w.total} XP</span> total · <span className="tabular-nums">{w.month} XP</span> this month{w.charged > 0 && <> · <span className="tabular-nums">{w.balance} XP</span> balance</>}</div>
        </div>
        <div className="text-right text-[12.5px] text-ink-3">{l.next ? <>Next: <b className="text-ink">{l.next.name}</b><br /><span className="tabular-nums" data-testid="level-remaining">{l.next.remaining} XP to go</span></> : 'Highest level reached'}</div>
      </div>
      <div className="mt-4 h-2 rounded-full bg-paper-2 overflow-hidden" role="progressbar" aria-valuenow={Math.round(l.progress * 100)} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-accent" style={{ width: `${l.progress * 100}%` }} /></div>
      <div className="flex justify-between text-[11px] text-ink-4 mt-1 tabular-nums"><span>{l.floor} XP</span><span>{l.next?.xp ?? l.floor} XP</span></div>
      {!compact && (
        <div className="flex flex-wrap gap-1.5 mt-4">
          {w.levels.map((x) => <span key={x.name} className={cx('text-[11px] px-2 h-6 inline-flex items-center rounded border', w.total >= x.xp ? 'border-accent/30 bg-accent-soft text-accent font-semibold' : 'border-line text-ink-4')}>{x.name} · {x.xp}</span>)}
        </div>
      )}
      <p className="text-[11.5px] text-ink-4 mt-3">Levels recognise contribution. Rewards are requested separately and physical prizes need admin approval.</p>
    </div>
  );
}

export function XpCategories({ w }: { w: Wallet }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {w.breakdown.map((b) => (
        <div key={b.key} className="card px-4 py-3.5" data-testid={`xp-cat-${b.key}`}>
          <div className="text-[12px] text-ink-3">{b.label}</div>
          <div className="text-[20px] font-semibold tabular-nums mt-1">{b.xp > 0 ? '+' : ''}{b.xp}</div>
          <div className="text-[11.5px] text-ink-4">{b.count} {b.count === 1 ? 'event' : 'events'}</div>
        </div>
      ))}
    </div>
  );
}

export function Achievements({ w }: { w: Wallet }) {
  return (
    <div className="card">
      <SectionTitle right={<span className="text-[12px] text-ink-3">{w.achievements.filter((a) => a.unlocked).length}/{w.achievements.length}</span>}>Achievements</SectionTitle>
      <ul className="grid sm:grid-cols-2 gap-px bg-line">
        {w.achievements.map((a) => (
          <li key={a.id} className="bg-white px-5 py-3 flex items-start gap-3" data-testid={`ach-${a.id}`} data-unlocked={a.unlocked}>
            <span className={cx('w-8 h-8 rounded-full grid place-items-center border shrink-0', a.unlocked ? 'bg-accent text-white border-accent' : 'bg-paper text-ink-4 border-line')}>{a.unlocked ? <Check className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}</span>
            <div><div className={cx('text-[13px] font-medium', !a.unlocked && 'text-ink-3')}>{a.name}</div><div className="text-[12px] text-ink-3">{a.desc}</div></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function XpHistory({ w }: { w: Wallet }) {
  return (
    <div className="card overflow-x-auto">
      <SectionTitle right={<span className="text-[12px] text-ink-3">{w.transactions.length} entries</span>}>XP history</SectionTitle>
      {w.transactions.length ? (
        <table className="table" data-testid="xp-history">
          <thead><tr><th>Activity</th><th className="hidden md:table-cell">Reason</th><th>Complaint</th><th>When</th><th className="text-right">XP</th></tr></thead>
          <tbody>{w.transactions.map((t) => (
            <tr key={t.id}>
              <td className="font-medium">{t.label}<div className="md:hidden text-[11.5px] text-ink-3 font-normal">{t.reason}</div></td>
              <td className="hidden md:table-cell text-ink-3 max-w-sm">{t.reason}</td>
              <td>{t.complaintCode ? <Link className="mono text-accent" to={`/app/complaints/${t.complaintCode}`}>{t.complaintCode}</Link> : <span className="text-ink-4">—</span>}</td>
              <td className="whitespace-nowrap text-ink-3">{fmtDate(new Date(t.at).toISOString(), true)}</td>
              <td className={cx('text-right tabular-nums font-semibold', t.xp < 0 ? 'text-bad' : 'text-ok')}>{t.xp > 0 ? '+' : ''}{t.xp}</td>
            </tr>
          ))}</tbody>
        </table>
      ) : <Empty icon={<History className="w-5 h-5" />} title="No XP yet" desc="XP is credited when a moderator approves your report, you complete a verification, or your evidence is accepted." />}
    </div>
  );
}

export function HowToEarn({ w }: { w: Wallet }) {
  const r = w.rules;
  const rows: [string, number][] = [
    ['Complaint approved as genuine by a moderator', r.COMPLAINT_GENUINE],
    ['Useful photo and map location accepted (once per complaint)', r.EVIDENCE_ACCEPTED],
    ['Independent verification completed (Fixed or Not fixed)', r.VERIFICATION],
    ['Verification explanation accepted as helpful', r.EXPLANATION_HELPFUL],
    ['Your complaint verified as fixed', r.REPAIR_VERIFIED],
    ['Evidence accepted in a disputed case (once per complaint)', r.DISPUTE_EVIDENCE],
  ];
  return (
    <div className="card">
      <SectionTitle>How XP is earned</SectionTitle>
      <ul className="divide-y divide-line text-[12.5px]">{rows.map(([k, v]) => <li key={k} className="px-5 py-2.5 flex justify-between gap-3"><span className="text-ink-2">{k}</span><span className="tabular-nums font-semibold text-accent">+{v}</span></li>)}</ul>
      <p className="px-5 py-3 border-t border-line text-[11.5px] text-ink-4">Submitting a report earns nothing until it is approved. Each activity is credited once and every entry is kept in your history.</p>
    </div>
  );
}

/** Compact summary for the community dashboard. */
export function XpDashboardSummary() {
  const w = useQuery(api.xp.wallet);
  const r = useQuery(api.rewards.mine);
  if (w === undefined) return <div className="card card-pad grid place-items-center"><Spinner /></div>;
  if (!w) return null;
  const available = r?.items.filter((i) => i.canRequest) ?? [];
  const reached = w.milestones.filter((m) => m.reached);
  const nextMilestone = w.milestones.filter((m) => !m.reached).sort((a, b) => a.xp - b.xp)[0];
  return (
    <div className="grid lg:grid-cols-[1.6fr_1fr] gap-5 mb-6" data-testid="xp-summary">
      <LevelCard w={w} compact />
      <div className="card card-pad flex flex-col">
        <div className="eyebrow flex items-center gap-1.5"><Award className="w-3.5 h-3.5" />Milestones and rewards</div>
        <div className="text-[13px] mt-2 space-y-1.5 flex-1">
          <div><span className="text-ink-3">Unlocked:</span> {reached.length ? reached.map((m) => m.name).join(', ') : 'None yet'}</div>
          <div><span className="text-ink-3">Ready to request:</span> <span data-testid="available-count">{available.length ? available.map((i) => i.name).join(', ') : 'Nothing right now'}</span></div>
          {nextMilestone && <div className="flex items-center gap-1.5 text-ink-3"><TrendingUp className="w-3.5 h-3.5" />{nextMilestone.xp - w.total} XP to {nextMilestone.name}</div>}
          {w.breakdown.some((b) => b.xp) && <div className="text-[12px] text-ink-4 pt-1">{w.breakdown.filter((b) => b.xp).map((b) => `${SHORT[b.key] ?? b.label} ${b.xp > 0 ? '+' : ''}${b.xp}`).join(' · ')}</div>}
        </div>
        <Link to="/app/rewards" className="btn-secondary btn-sm mt-3 self-start">Open wallet and rewards<ArrowRight className="w-3.5 h-3.5" /></Link>
      </div>
    </div>
  );
}
