import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { Flag, Gavel, Settings2 } from 'lucide-react';
import { api } from '../../../convex/_generated/api';
import { abuseAdmin } from '../../store';
import { Modal, Notice, PageHeader, SectionTitle, Spinner, useToast } from '../../components/common/ui';
import { cx, fmtDate } from '../../utils/format';
import { APPEAL, PENALTY, policyLine } from '../Account/Standing';

type Overview = FunctionReturnType<typeof api.abuse.adminOverview>;
type Row = Overview['users'][number];
type Step = Overview['policy'][number];
const d = (ms: number) => fmtDate(new Date(ms).toISOString());

/** Admin abuse management: flagged reports, member standing, appeals and the penalty policy. */
export default function AbuseAdmin() {
  const o = useQuery(api.abuse.adminOverview);
  const [act, setAct] = useState<{ kind: 'warn' | 'suspend' | 'extend' | 'reinstate'; row: Row } | null>(null);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'attention'>('attention');
  if (!o) return <div className="p-10 grid place-items-center"><Spinner /></div>;
  const rows = filter === 'all' ? o.users : o.users.filter((u) => u.confirmedFake || u.flagged || u.activeSanction || u.warnings);
  const openAppeals = o.appeals.filter((a) => a.status === 'pending' || a.status === 'under_review');
  return (
    <>
      <PageHeader eyebrow="Platform" title="Abuse management" desc="Automated signals only flag reports. A complaint is treated as fake only after an admin confirms it, and every action here is audited."
        actions={<button className="btn-secondary" onClick={() => setPolicyOpen(true)} data-testid="edit-policy"><Settings2 className="w-4 h-4" />Penalty policy</button>} />
      <div className="space-y-5">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[['Flagged for review', o.flagged.length], ['Open appeals', openAppeals.length], ['Currently suspended', o.users.filter((u) => u.activeSanction).length], ['Confirmed offences', o.users.reduce((s, u) => s + u.confirmedFake, 0)]].map(([l, v]) => (
            <div key={l} className="card p-4"><div className="text-[12px] text-ink-3">{l}</div><div className="text-[22px] font-semibold tabular-nums">{v}</div></div>
          ))}
        </div>

        <div className="card">
          <SectionTitle right={<span className="text-[12px] text-ink-3">Open the complaint to classify it</span>}><Flag className="w-4 h-4 inline mr-1" />Flagged for review</SectionTitle>
          {o.flagged.length === 0 ? <p className="p-5 text-[13px] text-ink-3">No flagged complaints awaiting moderation.</p> : (
            <ul className="divide-y divide-line" data-testid="flagged-list">
              {o.flagged.map((f) => (
                <li key={f.code} className="p-4">
                  <div className="text-[13px]"><Link className="font-medium text-accent" to={`/app/complaints/${f.code}`}>{f.code}</Link> {f.title} <span className="text-ink-3">by {f.reporter} - {d(f.createdAt)}</span></div>
                  <ul className="mt-1 list-disc pl-5 text-[12.5px] text-ink-3">{f.flags.map((x) => <li key={x}>{x}</li>)}</ul>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <SectionTitle><Gavel className="w-4 h-4 inline mr-1" />Appeals</SectionTitle>
          {o.appeals.length === 0 ? <p className="p-5 text-[13px] text-ink-3">No appeals.</p> : (
            <ul className="divide-y divide-line" data-testid="admin-appeals">
              {o.appeals.slice(0, 40).map((a) => <AppealRow key={a.id} a={a} />)}
            </ul>
          )}
        </div>

        <div className="card overflow-x-auto">
          <SectionTitle right={<select className="input !py-1 !w-auto text-[12.5px]" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}><option value="attention">Needs attention</option><option value="all">All members</option></select>}>Members</SectionTitle>
          <table className="table" data-testid="abuse-users">
            <thead><tr><th>Member</th><th className="text-right">Complaints</th><th className="text-right">Confirmed fake</th><th className="text-right">Pending review</th><th className="text-right">Warnings</th><th className="text-right">Suspensions</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={8} className="text-ink-3">No members need attention.</td></tr>}
              {rows.map((u) => (
                <tr key={u.id}>
                  <td><div className="font-medium">{u.name}</div><div className="text-[12px] text-ink-3">{u.email}</div>
                    {(u.offences.length > 0 || u.history.length > 0) && (
                      <details className="text-[12px] text-ink-3 mt-1"><summary className="cursor-pointer">History</summary>
                        <ul className="mt-1 space-y-0.5">
                          {u.offences.map((x) => <li key={x.id}>Offence {x.number}: {x.code} ({x.classification}) {x.status === 'overturned' ? '- overturned' : ''} - {d(x.at)}</li>)}
                          {u.history.map((h) => <li key={h.id}>{PENALTY[h.kind]} {h.status === 'lifted' ? '(lifted)' : h.expired ? '(ended)' : ''} {d(h.startsAt)}{h.endsAt ? ` to ${d(h.endsAt)}` : ''}: {h.reason}</li>)}
                        </ul>
                      </details>
                    )}
                  </td>
                  <td className="text-right tabular-nums">{u.complaints}</td>
                  <td className="text-right tabular-nums">{u.confirmedFake}{u.overturned ? <span className="text-ink-4"> (+{u.overturned} overturned)</span> : ''}</td>
                  <td className="text-right tabular-nums">{u.pendingModeration}{u.flagged ? <span className="text-warn"> ({u.flagged} flagged)</span> : ''}</td>
                  <td className="text-right tabular-nums">{u.warnings}</td>
                  <td className="text-right tabular-nums">{u.suspensions}</td>
                  <td><span className={cx('text-[12px] font-medium', u.status === 'active' ? 'text-ok' : 'text-bad')}>{u.status}</span>{u.activeSanction?.endsAt && <div className="text-[11.5px] text-ink-4">until {d(u.activeSanction.endsAt)}</div>}</td>
                  <td className="whitespace-nowrap space-x-1">
                    <button className="btn-ghost !px-2 text-[12px]" onClick={() => setAct({ kind: 'warn', row: u })}>Warn</button>
                    {u.activeSanction ? <>
                      {u.activeSanction.kind === 'suspension' && <button className="btn-ghost !px-2 text-[12px]" onClick={() => setAct({ kind: 'extend', row: u })}>Extend</button>}
                      <button className="btn-ghost !px-2 text-[12px] text-ok" onClick={() => setAct({ kind: 'reinstate', row: u })} data-testid="reinstate">Reinstate</button>
                    </> : <button className="btn-ghost !px-2 text-[12px] text-bad" onClick={() => setAct({ kind: 'suspend', row: u })} data-testid="suspend">Suspend</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {act && <ActionModal act={act} onClose={() => setAct(null)} />}
      {policyOpen && <PolicyModal steps={o.policy} onClose={() => setPolicyOpen(false)} />}
    </>
  );
}

function AppealRow({ a }: { a: Overview['appeals'][number] }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const open = a.status === 'pending' || a.status === 'under_review';
  async function go(decision: 'under_review' | 'approved' | 'rejected') {
    setBusy(true);
    const r = await abuseAdmin.reviewAppeal(a.id, decision, note);
    setBusy(false);
    if (!r.ok) return toast('bad', r.error);
    setNote('');
    toast('ok', decision === 'approved' ? 'Appeal approved. Penalty reversed, permissions and XP restored.' : decision === 'rejected' ? 'Appeal rejected. The penalty stays.' : 'Marked under review.');
  }
  return (
    <li className="p-4 space-y-1.5">
      <div className="text-[13px]"><span className="font-medium">{a.user}</span> <span className="text-ink-3">- {a.target}</span> <span className={cx('ml-1 text-[11px] font-semibold uppercase', a.status === 'approved' ? 'text-ok' : a.status === 'rejected' ? 'text-bad' : 'text-warn')}>{APPEAL[a.status]}</span></div>
      <p className="text-[12.5px] text-ink-2">{a.explanation}</p>
      {a.attachment && <a className="text-[12px] text-accent" href={a.attachment} target="_blank" rel="noreferrer">View attached evidence</a>}
      {a.decisionNote && <p className="text-[12px] text-ink-3">Decision: {a.decisionNote}</p>}
      {open && (
        <div className="flex flex-wrap gap-2 pt-1">
          <input className="input flex-1 min-w-[200px]" placeholder="Decision reason (required to approve or reject)" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          {a.status === 'pending' && <button className="btn-secondary" disabled={busy} onClick={() => go('under_review')}>Start review</button>}
          <button className="btn-secondary text-bad" disabled={busy} onClick={() => go('rejected')}>Reject</button>
          <button className="btn-primary" disabled={busy} onClick={() => go('approved')} data-testid="approve-appeal">{busy && <Spinner />}Approve</button>
        </div>
      )}
    </li>
  );
}

function ActionModal({ act, onClose }: { act: { kind: 'warn' | 'suspend' | 'extend' | 'reinstate'; row: Row }; onClose: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const title = { warn: 'Issue warning', suspend: 'Suspend account', extend: 'Extend suspension', reinstate: 'Reinstate account' }[act.kind];
  async function go() {
    setBusy(true);
    const u = act.row;
    const r = act.kind === 'warn' ? await abuseAdmin.warn(u.id, reason)
      : act.kind === 'suspend' ? await abuseAdmin.suspend(u.id, days, reason)
      : act.kind === 'extend' ? await abuseAdmin.extend(u.activeSanction!.id, days, reason)
      : await abuseAdmin.reinstate(u.id, reason);
    setBusy(false);
    if (!r.ok) return toast('bad', r.error);
    toast('ok', `${title}: done. The member was notified.`);
    onClose();
  }
  return (
    <Modal open onClose={onClose} title={`${title}: ${act.row.name}`} footer={<>
      <button className="btn-secondary" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={busy || reason.trim().length < 10} onClick={go} data-testid="abuse-action-submit">{busy && <Spinner />}{title}</button>
    </>}>
      <div className="space-y-3">
        {(act.kind === 'suspend' || act.kind === 'extend') && (
          <label className="block text-[13px]">{act.kind === 'extend' ? 'Extend by (days)' : 'Length (days)'}
            <input type="number" min={1} max={3650} className="input mt-1" value={days} onChange={(e) => setDays(Number(e.target.value))} />
          </label>
        )}
        <textarea className="input min-h-[90px]" placeholder="Recorded reason (at least 10 characters)" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
        {act.kind === 'reinstate' && <Notice tone="neutral">Lifts all active suspensions. Offence records remain; overturn them by approving an appeal.</Notice>}
      </div>
    </Modal>
  );
}

function PolicyModal({ steps, onClose }: { steps: Step[]; onClose: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<Step[]>(steps.map((s) => ({ ...s })));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (i: number, p: Partial<Step>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p, days: (p.penalty ?? r.penalty) === 'suspension' ? p.days ?? (r.days || 7) : 0 } : r)));
  async function save() {
    setBusy(true);
    const r = await abuseAdmin.setPolicy(rows, reason);
    setBusy(false);
    if (!r.ok) return toast('bad', r.error);
    toast('ok', 'Penalty policy updated. It applies to offences confirmed from now on.');
    onClose();
  }
  return (
    <Modal open onClose={onClose} title="Progressive penalty policy" width="max-w-lg" footer={<>
      <button className="btn-secondary" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={busy || reason.trim().length < 10} onClick={save}>{busy && <Spinner />}Save policy</button>
    </>}>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="text-[12.5px] text-ink-3 w-24">Offence {r.offence}</span>
            <select className="input flex-1" value={r.penalty} onChange={(e) => set(i, { penalty: e.target.value as Step['penalty'] })}>
              {Object.entries(PENALTY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            {r.penalty === 'suspension' && <input type="number" min={1} max={3650} className="input !w-24" value={r.days} onChange={(e) => set(i, { days: Number(e.target.value) })} aria-label="Days" />}
            {rows.length > 1 && i === rows.length - 1 && <button className="btn-ghost !px-2" onClick={() => setRows(rows.slice(0, -1))} aria-label="Remove step">x</button>}
          </div>
        ))}
        {rows.length < 10 && <button className="btn-ghost text-[12.5px]" onClick={() => setRows([...rows, { offence: rows.length + 1, penalty: 'suspension', days: 180 }])}>+ Add step</button>}
        <p className="text-[12px] text-ink-4">The last step applies to every further offence. Current: {steps.map(policyLine).join(' / ')}</p>
        <input className="input" placeholder="Reason for the change (audited)" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Modal>
  );
}
