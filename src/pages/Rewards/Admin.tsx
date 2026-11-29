import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { AlertTriangle, Pencil, Plus, Trophy } from 'lucide-react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { errorMessage } from '../../lib/convex';
import { Empty, Modal, Notice, PageHeader, SectionTitle, Spinner, useToast } from '../../components/common/ui';
import { cx, fmtDate } from '../../utils/format';
import { CATEGORY_LABEL, KIND_ICON, StatePill } from './index';
import { SHORT } from '../../components/xp/Xp';

type Overview = NonNullable<FunctionReturnType<typeof api.rewards.adminOverview>>;
type Reward = Overview['rewards'][number];
type Kind = Reward['kind'];

const KINDS: { k: Kind; l: string }[] = [
  { k: 'badge', l: 'Digital badge' }, { k: 'certificate', l: 'Digital certificate' }, { k: 'merchandise', l: 'SABOOT merchandise' },
  { k: 'discount', l: 'Partner discount (sponsored)' }, { k: 'voucher', l: 'Gift voucher (sponsored)' }, { k: 'premium', l: 'Premium merchandise' },
];
const DIGITAL: Kind[] = ['badge', 'certificate'];
const day = (ms?: number) => (ms ? new Date(ms).toISOString().slice(0, 10) : '');
const iso = (ms: number) => new Date(ms).toISOString();

/** Runs a mutation and reports the outcome as a toast. */
function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    async run(fn: () => Promise<unknown>, ok: string) {
      setBusy(true);
      try {
        await fn();
        toast('ok', ok);
        return true;
      } catch (e) {
        toast('bad', errorMessage(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
  };
}

function RewardForm({ reward, sponsors, onClose }: { reward: Reward | null; sponsors: Overview['sponsors']; onClose: () => void }) {
  const save = useMutation(api.rewards.saveReward);
  const { busy, run } = useAction();
  const [f, setF] = useState({
    name: reward?.name ?? '', milestone: reward?.milestone ?? '', description: reward?.description ?? '', kind: (reward?.kind ?? 'merchandise') as Kind,
    xpRequired: String(reward?.xpRequired ?? 100), inventory: reward?.inventory === undefined ? '' : String(reward.inventory),
    validFrom: day(reward?.validFrom), validUntil: day(reward?.validUntil), maxPerUser: String(reward?.maxPerUser ?? 1),
    deductXp: reward?.deductXp ?? false, xpCost: String(reward?.xpCost ?? 0), sponsorId: (reward?.sponsorId ?? '') as string,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const digital = DIGITAL.includes(f.kind);
  async function submit() {
    const ok = await run(() => save({
      id: reward?._id, name: f.name, milestone: f.milestone, description: f.description, kind: f.kind, xpRequired: Number(f.xpRequired),
      inventory: digital || f.inventory === '' ? undefined : Number(f.inventory),
      validFrom: f.validFrom ? Date.parse(`${f.validFrom}T00:00:00+05:30`) : undefined,
      validUntil: f.validUntil ? Date.parse(`${f.validUntil}T23:59:59+05:30`) : undefined,
      maxPerUser: Number(f.maxPerUser), deductXp: f.deductXp, xpCost: f.deductXp ? Number(f.xpCost) : 0,
      sponsorId: f.sponsorId ? (f.sponsorId as Id<'sponsors'>) : undefined,
    }), reward ? 'Reward updated.' : 'Reward created. It stays inactive until you activate it.');
    if (ok) onClose();
  }
  return (
    <Modal open onClose={onClose} title={reward ? `Edit ${reward.name}` : 'New reward'} width="max-w-xl"
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={submit} disabled={busy} data-testid="save-reward">{busy && <Spinner />}Save</button></>}>
      <div className="grid sm:grid-cols-2 gap-3.5">
        <div className="sm:col-span-2"><label className="label" htmlFor="rn">Name</label><input id="rn" className="input" value={f.name} maxLength={80} onChange={(e) => set('name', e.target.value)} /></div>
        <div><label className="label" htmlFor="rm">Milestone label</label><input id="rm" className="input" value={f.milestone} maxLength={40} onChange={(e) => set('milestone', e.target.value)} placeholder="e.g. Protector" /></div>
        <div><label className="label" htmlFor="rk">Type</label><select id="rk" className="input" value={f.kind} onChange={(e) => set('kind', e.target.value as Kind)}>{KINDS.map((k) => <option key={k.k} value={k.k}>{k.l}</option>)}</select></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="rd">Description</label><textarea id="rd" rows={2} className="input" maxLength={600} value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
        <div><label className="label" htmlFor="rx">XP required</label><input id="rx" type="number" min={0} className="input" value={f.xpRequired} onChange={(e) => set('xpRequired', e.target.value)} /></div>
        <div><label className="label" htmlFor="rmax">Claims per member</label><input id="rmax" type="number" min={1} className="input" value={f.maxPerUser} onChange={(e) => set('maxPerUser', e.target.value)} /></div>
        {!digital && <div><label className="label" htmlFor="rinv">Available inventory</label><input id="rinv" type="number" min={0} className="input" value={f.inventory} onChange={(e) => set('inventory', e.target.value)} placeholder="Units actually in hand" /></div>}
        {!digital && <div><label className="label" htmlFor="rsp">Sponsor</label><select id="rsp" className="input" value={f.sponsorId} onChange={(e) => set('sponsorId', e.target.value)}><option value="">None (SABOOT-provided)</option>{sponsors.map((s) => <option key={s._id} value={s._id}>{s.name}{s.status === 'inactive' ? ' (inactive)' : ''}</option>)}</select></div>}
        <div><label className="label" htmlFor="rvf">Valid from</label><input id="rvf" type="date" className="input" value={f.validFrom} onChange={(e) => set('validFrom', e.target.value)} /></div>
        <div><label className="label" htmlFor="rvu">Valid until</label><input id="rvu" type="date" className="input" value={f.validUntil} onChange={(e) => set('validUntil', e.target.value)} /></div>
        <label className="sm:col-span-2 flex items-center gap-2.5 text-[13px]"><input type="checkbox" className="w-4 h-4 accent-[#1F4FFF]" checked={f.deductXp} onChange={(e) => set('deductXp', e.target.checked)} />Deduct XP when this reward is requested</label>
        {f.deductXp && <div><label className="label" htmlFor="rxc">XP cost</label><input id="rxc" type="number" min={1} className="input" value={f.xpCost} onChange={(e) => set('xpCost', e.target.value)} /></div>}
      </div>
      <p className="help mt-3">{digital ? 'Digital rewards are delivered automatically by SABOOT.' : 'Physical and sponsored rewards always need admin approval. They can only be activated with stock, and sponsored types need an active sponsor.'}</p>
    </Modal>
  );
}

function Requests({ o }: { o: Overview }) {
  const decide = useMutation(api.rewards.decide);
  const fulfil = useMutation(api.rewards.fulfil);
  const { busy, run } = useAction();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const pending = o.redemptions.filter((r) => r.status === 'requested' || r.status === 'approved');
  const done = o.redemptions.filter((r) => r.status === 'fulfilled' || r.status === 'rejected').slice(0, 30);
  return (
    <div className="space-y-5">
      <div className="card">
        <SectionTitle right={<span className="text-[12px] text-ink-3">{pending.length}</span>}>Needs action</SectionTitle>
        {pending.length ? (
          <ul className="divide-y divide-line">{pending.map((r) => (
            <li key={r._id} className="p-5 grid md:grid-cols-[1fr_320px] gap-4" data-testid="pending-request">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap"><StatePill state={r.status} /><span className="font-medium">{r.rewardName}</span></div>
                <div className="text-[12.5px] text-ink-3 mt-1">{r.userName} · {r.userEmail} · {r.xpAtRequest} XP at request · {fmtDate(iso(r.requestedAt), true)}</div>
                {r.deliveryNote && <div className="text-[12.5px] mt-2 bg-paper border border-line rounded px-3 py-2"><span className="text-ink-3">Delivery details: </span>{r.deliveryNote}</div>}
                {r.decisionNote && <div className="text-[12px] text-ink-3 mt-1.5">Approval note: {r.decisionNote}</div>}
              </div>
              <div className="space-y-2">
                <input className="input" placeholder={r.status === 'requested' ? 'Note (required to reject)' : 'How was it delivered? e.g. courier ref'} value={notes[r._id] ?? ''} onChange={(e) => setNotes((n) => ({ ...n, [r._id]: e.target.value }))} />
                {r.status === 'requested' ? (
                  <div className="flex gap-2">
                    <button className="btn-primary flex-1" disabled={busy} onClick={() => run(() => decide({ id: r._id, approve: true, note: notes[r._id] ?? '' }), 'Approved. One unit of stock reserved.')} data-testid="approve-request">Approve</button>
                    <button className="btn-danger flex-1" disabled={busy} onClick={() => run(() => decide({ id: r._id, approve: false, note: notes[r._id] ?? '' }), 'Request rejected.')}>Reject</button>
                  </div>
                ) : <button className="btn-primary w-full" disabled={busy} onClick={() => run(() => fulfil({ id: r._id, note: notes[r._id] ?? '' }), 'Marked as fulfilled.')} data-testid="fulfil-request">Record fulfilment</button>}
              </div>
            </li>
          ))}</ul>
        ) : <Empty icon={<Trophy className="w-5 h-5" />} title="No requests waiting" desc="Physical and sponsored reward requests appear here for review." />}
      </div>
      <div className="card overflow-x-auto">
        <SectionTitle>History</SectionTitle>
        {done.length ? <table className="table"><thead><tr><th>Reward</th><th>Member</th><th>Status</th><th className="hidden md:table-cell">Note</th><th>Date</th></tr></thead><tbody>
          {done.map((r) => <tr key={r._id}><td>{r.rewardName}</td><td>{r.userName}</td><td><StatePill state={r.status} /></td><td className="hidden md:table-cell text-ink-3 max-w-xs truncate">{r.fulfilmentNote ?? r.decisionNote ?? ''}</td><td className="whitespace-nowrap text-ink-3">{fmtDate(iso(r.fulfilledAt ?? r.decidedAt ?? r.requestedAt))}</td></tr>)}
        </tbody></table> : <div className="p-5 text-[13px] text-ink-3">No completed redemptions yet.</div>}
      </div>
    </div>
  );
}

function Catalogue({ o }: { o: Overview }) {
  const setActive = useMutation(api.rewards.setActive);
  const { busy, run } = useAction();
  const [edit, setEdit] = useState<Reward | null | 'new'>(null);
  return (
    <div className="card">
      <SectionTitle right={!o.demoScope && <button className="btn-secondary btn-sm" onClick={() => setEdit('new')}><Plus className="w-3.5 h-3.5" />New reward</button>}>Reward catalogue</SectionTitle>
      <ul className="divide-y divide-line">{o.rewards.map((r) => {
        const sponsor = o.sponsors.find((s) => s._id === r.sponsorId);
        return (
          <li key={r._id} className="p-5 flex flex-col md:flex-row md:items-center gap-4" data-testid="catalogue-row">
            <div className={cx('w-10 h-10 rounded-md grid place-items-center border shrink-0', r.active ? 'bg-accent-soft text-accent border-accent/20' : 'bg-paper text-ink-4 border-line')}>{KIND_ICON[r.kind]}</div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap"><span className="font-medium">{r.name}</span><span className={cx('text-[11px] font-semibold px-1.5 h-5 inline-flex items-center rounded border', r.active ? 'text-ok border-ok/30 bg-ok-soft' : 'text-ink-3 border-line-2')}>{r.active ? 'Active' : 'Inactive'}</span></div>
              <div className="text-[12.5px] text-ink-3 mt-0.5">{r.milestone} · {r.xpRequired} XP · {r.automatic ? 'Digital, automatic' : `Stock ${r.inventory ?? 'not set'} · approval required`}{sponsor && ` · Sponsor: ${sponsor.name}`}{r.validUntil ? ` · until ${fmtDate(iso(r.validUntil))}` : ''}{r.deductXp ? ` · costs ${r.xpCost} XP` : ''}{r.maxPerUser > 1 ? ` · ${r.maxPerUser}× per member` : ''}</div>
            </div>
            {!o.demoScope && <div className="flex gap-2">
              <button className="btn-secondary btn-sm" onClick={() => setEdit(r)}><Pencil className="w-3.5 h-3.5" />Edit</button>
              <button className={r.active ? 'btn-ghost btn-sm' : 'btn-primary btn-sm'} disabled={busy} onClick={() => run(() => setActive({ id: r._id, active: !r.active }), r.active ? 'Reward deactivated.' : 'Reward activated.')} data-testid="toggle-active">{r.active ? 'Deactivate' : 'Activate'}</button>
            </div>}
          </li>
        );
      })}</ul>
      {o.demoScope && <div className="px-5 py-3 border-t border-line text-[12px] text-ink-3">Demo admins can review demo requests but cannot change the real reward catalogue.</div>}
      {edit && <RewardForm reward={edit === 'new' ? null : edit} sponsors={o.sponsors} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Sponsors({ o }: { o: Overview }) {
  const save = useMutation(api.rewards.saveSponsor);
  const { busy, run } = useAction();
  const blank = { name: '', contactName: '', contactEmail: '', agreement: '', status: 'active' as 'active' | 'inactive' };
  const [f, setF] = useState(blank);
  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-5 items-start">
      <div className="card">
        <SectionTitle>Sponsor partnerships</SectionTitle>
        {o.sponsors.length ? <ul className="divide-y divide-line">{o.sponsors.map((s) => (
          <li key={s._id} className="p-5 flex gap-4 items-start">
            <div className="flex-1 min-w-0"><div className="font-medium">{s.name} <span className={cx('text-[11px] ml-1', s.status === 'active' ? 'text-ok' : 'text-ink-4')}>{s.status}</span></div><div className="text-[12.5px] text-ink-3">{[s.contactName, s.contactEmail].filter(Boolean).join(' · ')}</div><p className="text-[12.5px] text-ink-2 mt-1">{s.agreement}</p></div>
            {!o.demoScope && <button className="btn-ghost btn-sm" disabled={busy} onClick={() => run(() => save({ id: s._id, name: s.name, contactName: s.contactName, contactEmail: s.contactEmail, agreement: s.agreement, status: s.status === 'active' ? 'inactive' : 'active' }), 'Sponsor updated.')}>{s.status === 'active' ? 'Mark inactive' : 'Reactivate'}</button>}
          </li>
        ))}</ul> : <Empty icon={<Trophy className="w-5 h-5" />} title="No sponsors recorded" desc="Add a sponsor only after a partnership has actually been agreed." />}
      </div>
      {!o.demoScope && <div className="card card-pad space-y-3">
        <div className="font-semibold text-[14px]">Record a confirmed sponsor</div>
        <Notice tone="warn" icon={<AlertTriangle className="w-4 h-4" />}><span className="text-[12px]">Only record organisations that have agreed in writing. Members will see the sponsor's name on rewards.</span></Notice>
        <input className="input" placeholder="Organisation name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input className="input" placeholder="Contact person (optional)" value={f.contactName} onChange={(e) => setF({ ...f, contactName: e.target.value })} />
        <input className="input" placeholder="Contact email (optional)" value={f.contactEmail} onChange={(e) => setF({ ...f, contactEmail: e.target.value })} />
        <textarea className="input" rows={3} placeholder="Agreement: what they provide, quantity, validity" value={f.agreement} onChange={(e) => setF({ ...f, agreement: e.target.value })} />
        <button className="btn-primary w-full" disabled={busy} onClick={async () => { if (await run(() => save({ name: f.name, contactName: f.contactName || undefined, contactEmail: f.contactEmail || undefined, agreement: f.agreement, status: 'active' }), 'Sponsor recorded.')) setF(blank); }}>Save sponsor</button>
      </div>}
    </div>
  );
}

function Members({ o }: { o: Overview }) {
  const adjust = useMutation(api.rewards.adjustXp);
  const hold = useMutation(api.rewards.setHold);
  const { busy, run } = useAction();
  const [sel, setSel] = useState<Overview['members'][number] | null>(null);
  const [amt, setAmt] = useState('');
  const [why, setWhy] = useState('');
  const flagged = new Set(o.flags.flatMap((f) => f.userIds));
  return (
    <div className="space-y-5">
      {o.flags.length > 0 && (
        <div className="card">
          <SectionTitle>Review signals</SectionTitle>
          <ul className="divide-y divide-line">{o.flags.map((f, i) => <li key={i} className="px-5 py-3 text-[13px] flex gap-2"><AlertTriangle className="w-4 h-4 text-warn mt-0.5 shrink-0" /><span><b>{f.userIds.map((u) => o.members.find((m) => m.id === u)?.name ?? 'Member').join(' & ')}</b> — {f.signal}</span></li>)}</ul>
          <div className="px-5 py-2.5 border-t border-line text-[11.5px] text-ink-4">Signals prompt a human review. Nothing is penalised automatically.</div>
        </div>
      )}
      <div className="card overflow-x-auto">
        <SectionTitle>Members by XP</SectionTitle>
        <table className="table"><thead><tr><th>Member</th><th className="text-right">XP</th><th className="hidden md:table-cell">Breakdown</th><th>Status</th><th /></tr></thead><tbody>
          {o.members.map((m) => (
            <tr key={m.id}>
              <td><div className="font-medium">{m.name}{flagged.has(m.id) && <AlertTriangle className="w-3.5 h-3.5 text-warn inline ml-1.5" />}</div><div className="text-[12px] text-ink-3">{m.email}</div></td>
              <td className="text-right tabular-nums font-medium">{m.xp}</td>
              <td className="hidden md:table-cell text-[12px] text-ink-3">{m.breakdown.filter((b) => b.count).map((b) => `${SHORT[b.key] ?? b.label} ${b.xp > 0 ? '+' : ''}${b.xp}`).join(' · ') || '—'}</td>
              <td>{m.suspended ? <span className="text-bad text-[12px]">Suspended</span> : m.hold ? <span className="text-warn text-[12px]" title={m.holdReason ?? ''}>Under review</span> : <span className="text-ink-3 text-[12px]">Eligible</span>}</td>
              <td className="text-right"><button className="btn-ghost btn-sm" onClick={() => { setSel(m); setAmt(''); setWhy(''); }}>Review</button></td>
            </tr>
          ))}
        </tbody></table>
      </div>
      {sel && (
        <Modal open onClose={() => setSel(null)} title={`Review ${sel.name}`} footer={<button className="btn-secondary" onClick={() => setSel(null)}>Close</button>}>
          <div className="text-[13px] mb-4">{sel.xp} XP total · {sel.balance} XP balance</div>
          <div className="eyebrow mb-2">Adjust XP</div>
          <div className="grid grid-cols-[110px_1fr] gap-2">
            <input className="input" type="number" placeholder="+/- XP" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label="XP amount" />
            <input className="input" placeholder="Reason (recorded in the audit log)" value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Reason" />
          </div>
          <button className="btn-primary mt-2" disabled={busy} onClick={async () => { if (await run(() => adjust({ userId: sel.id, amount: Number(amt), reason: why }), 'XP adjusted and logged.')) setSel(null); }} data-testid="apply-adjustment">Apply adjustment</button>
          <div className="divider my-5" />
          <div className="eyebrow mb-2">Redemption hold</div>
          {sel.hold ? (
            <button className="btn-secondary" disabled={busy} onClick={async () => { if (await run(() => hold({ userId: sel.id, hold: false }), 'Hold cleared.')) setSel(null); }}>Clear hold ({sel.holdReason})</button>
          ) : (
            <button className="btn-danger" disabled={busy} onClick={async () => { if (await run(() => hold({ userId: sel.id, hold: true, reason: why }), 'Account placed under review.')) setSel(null); }}>Place under review (uses reason above)</button>
          )}
        </Modal>
      )}
    </div>
  );
}

function ChampionsAdmin() {
  const now = new Date();
  const [month, setMonth] = useState(`${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`);
  const data = useQuery(api.rewards.candidates, { month });
  const approve = useMutation(api.rewards.approveChampion);
  const remove = useMutation(api.rewards.removeChampion);
  const { busy, run } = useAction();
  const winner = (cat: string, district?: string) => data?.approved.find((a) => a.category === cat && (a.district ?? undefined) === district);
  const Row = ({ cat, district, unit, cands }: { cat: 'contributor' | 'verifier' | 'impact' | 'district'; district?: string; unit: string; cands: { userId: Id<'users'>; name: string; score: number }[] }) => {
    const w = winner(cat, district);
    return (
      <li className="p-5">
        <div className="flex justify-between items-center gap-3"><div className="font-medium text-[13.5px]">{district ?? CATEGORY_LABEL[cat]}</div>{w && <button className="btn-ghost btn-sm" disabled={busy} onClick={() => run(() => remove({ id: w.id }), 'Champion removed.')}>Remove {w.name}</button>}</div>
        {w ? <div className="mt-2 text-[13px] flex items-center gap-2 text-ok"><Trophy className="w-4 h-4" />Approved: {w.name} ({w.score} {unit})</div> : cands.length ? (
          <ul className="mt-2 space-y-1.5">{cands.map((c, i) => (
            <li key={c.userId} className="flex items-center gap-3 text-[13px]"><span className="w-5 text-ink-4 tabular-nums">{i + 1}.</span><span className="flex-1">{c.name}</span><span className="text-ink-3 tabular-nums">{c.score} {unit}</span><button className="btn-secondary btn-sm" disabled={busy} onClick={() => run(() => approve({ month, category: cat, district, userId: c.userId, score: c.score }), `${c.name} approved.`)} data-testid="approve-champion">Approve</button></li>
          ))}</ul>
        ) : <div className="text-[12.5px] text-ink-4 mt-1.5">No eligible activity this month.</div>}
      </li>
    );
  };
  return (
    <div className="card">
      <SectionTitle right={<input type="month" className="input !h-8 !w-auto text-[12.5px]" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Month" />}>Monthly champions</SectionTitle>
      <div className="px-5 py-2.5 text-[12px] text-ink-3 border-b border-line">Candidates come from accepted reports, verified repairs and completed verification rounds in the month (UTC). Vote direction is never scored. Accounts under review are excluded.</div>
      {!data ? <div className="p-8 grid place-items-center"><Spinner /></div> : (
        <ul className="divide-y divide-line">
          {data.categories.map((c) => <Row key={c.category} cat={c.category} unit={c.unit} cands={c.candidates} />)}
          <li className="px-5 pt-4 pb-1 eyebrow">District Community Champion</li>
          {data.districts.length ? data.districts.map((d) => <Row key={d.district} cat="district" district={d.district} unit="XP this month" cands={d.candidates} />) : <li className="p-5 text-[12.5px] text-ink-4">No district activity this month.</li>}
        </ul>
      )}
    </div>
  );
}

const TABS = ['Requests', 'Catalogue', 'Sponsors', 'Members & review', 'Champions'] as const;

export default function RewardsAdmin() {
  const o = useQuery(api.rewards.adminOverview);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Requests');
  if (o === undefined) return <div className="py-16 grid place-items-center text-ink-3"><Spinner /></div>;
  if (!o) return null;
  const waiting = o.redemptions.filter((r) => r.status === 'requested').length;
  return (
    <>
      <PageHeader eyebrow="Platform" title="Rewards management" desc="Configure milestone rewards, review redemption requests and approve monthly champions. Every change is written to the audit log." />
      <div className="flex overflow-x-auto border-b border-line mb-5">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cx('h-10 px-3 text-[13px] border-b-2 -mb-px whitespace-nowrap', tab === t ? 'border-ink text-ink font-medium' : 'border-transparent text-ink-3 hover:text-ink')} data-testid={`tab-${t}`}>
            {t}{t === 'Requests' && waiting > 0 && <span className="ml-1.5 text-[11px] px-1.5 rounded bg-accent text-white tabular-nums">{waiting}</span>}
          </button>
        ))}
      </div>
      {tab === 'Requests' && <Requests o={o} />}
      {tab === 'Catalogue' && <Catalogue o={o} />}
      {tab === 'Sponsors' && <Sponsors o={o} />}
      {tab === 'Members & review' && <Members o={o} />}
      {tab === 'Champions' && <ChampionsAdmin />}
    </>
  );
}
