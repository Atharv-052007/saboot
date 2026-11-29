import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { Award, BadgeCheck, CalendarClock, Check, Crown, FileBadge2, Gift, Lock, Package, Printer, ShieldCheck, Sparkles, Ticket, Trophy } from 'lucide-react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { errorMessage } from '../../lib/convex';
import { Empty, Modal, Notice, PageHeader, SectionTitle, Spinner, useToast } from '../../components/common/ui';
import { cx, fmtDate } from '../../utils/format';

type Mine = NonNullable<FunctionReturnType<typeof api.rewards.mine>>;
type Item = Mine['items'][number];
export type RewardState = Item['state'];

export const STATE_META: Record<RewardState, { label: string; cls: string }> = {
  locked: { label: 'Locked', cls: 'bg-paper-2 text-ink-3 border-line-2' },
  upcoming: { label: 'Upcoming', cls: 'bg-white text-ink-3 border-line-2 border-dashed' },
  unlocked: { label: 'Unlocked', cls: 'bg-accent-soft text-accent border-accent/25' },
  available: { label: 'Available', cls: 'bg-accent text-white border-accent' },
  requested: { label: 'Redemption Requested', cls: 'bg-warn-soft text-warn border-warn/25' },
  approved: { label: 'Approved', cls: 'bg-ok-soft text-ok border-ok/25' },
  fulfilled: { label: 'Fulfilled', cls: 'bg-ok text-white border-ok' },
  rejected: { label: 'Rejected', cls: 'bg-bad-soft text-bad border-bad/25' },
};

export const KIND_ICON: Record<Item['kind'], JSX.Element> = {
  badge: <BadgeCheck className="w-5 h-5" />,
  certificate: <FileBadge2 className="w-5 h-5" />,
  merchandise: <Package className="w-5 h-5" />,
  discount: <Ticket className="w-5 h-5" />,
  voucher: <Gift className="w-5 h-5" />,
  premium: <Crown className="w-5 h-5" />,
};

export const CATEGORY_LABEL: Record<string, string> = {
  contributor: 'Best Community Contributor',
  verifier: 'Most Helpful Verifier',
  impact: 'Highest Verified Impact',
  district: 'District Community Champion',
};

export function StatePill({ state }: { state: RewardState }) {
  const m = STATE_META[state];
  return <span className={cx('inline-flex items-center h-6 px-2 rounded border text-[11.5px] font-semibold whitespace-nowrap', m.cls)} data-testid="reward-state">{m.label}</span>;
}

function MilestoneTrack({ xp, items }: { xp: number; items: Item[] }) {
  const steps = [...items].sort((a, b) => a.xpRequired - b.xpRequired);
  const next = steps.find((i) => i.xpRequired > xp);
  // Milestones are spaced evenly; the fill interpolates between neighbouring thresholds.
  const pos = (i: number) => (steps.length > 1 ? (i / (steps.length - 1)) * 100 : 100);
  const k = steps.findIndex((s) => s.xpRequired > xp);
  const fill = k === -1 ? 100 : k === 0 ? 0 : pos(k - 1) + ((xp - steps[k - 1].xpRequired) / (steps[k].xpRequired - steps[k - 1].xpRequired)) * (pos(k) - pos(k - 1));
  return (
    <div className="card card-pad">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="eyebrow">Your contribution</div>
          <div className="text-[34px] font-semibold leading-none mt-2 tabular-nums" data-testid="xp-total">{xp}<span className="text-[15px] text-ink-3 font-medium ml-1.5">XP</span></div>
        </div>
        <div className="text-[13px] text-ink-3 text-right">{next ? <>Next milestone <b className="text-ink">{next.milestone}</b> in <b className="text-ink tabular-nums">{next.xpRequired - xp} XP</b></> : 'Every milestone reached.'}</div>
      </div>
      <div className="relative mt-8 mb-10 mx-6 sm:mx-10">
        <div className="h-1.5 rounded-full bg-paper-2" />
        <div className="absolute inset-y-0 left-0 h-1.5 rounded-full bg-accent" style={{ width: `${fill}%` }} />
        {steps.map((i, n) => {
          const reached = xp >= i.xpRequired;
          return (
            <div key={i.id} className="absolute -top-[7px] -translate-x-1/2" style={{ left: `${pos(n)}%` }}>
              <div className={cx('w-5 h-5 rounded-full border-2 grid place-items-center bg-white', reached ? 'border-accent text-accent' : 'border-line-2 text-ink-4')}>{reached ? <Check className="w-3 h-3" /> : <Lock className="w-2.5 h-2.5" />}</div>
              <div className="absolute top-6 left-1/2 -translate-x-1/2 text-center whitespace-nowrap">
                <div className={cx('text-[11px] font-semibold max-w-[72px] sm:max-w-none whitespace-normal sm:whitespace-nowrap leading-tight', reached ? 'text-ink' : 'text-ink-3')}>{i.milestone}</div>
                <div className="text-[10.5px] text-ink-4 tabular-nums">{i.xpRequired}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RewardCard({ item, xp, onOpen }: { item: Item; xp: number | null; onOpen: () => void }) {
  const pct = xp === null ? 0 : Math.min(100, Math.round((xp / Math.max(1, item.xpRequired)) * 100));
  const dim = item.state === 'locked' || item.state === 'upcoming';
  return (
    <button type="button" onClick={onOpen} className="card text-left p-5 flex flex-col gap-4 hover:border-ink-4 transition-colors" data-testid={`reward-${item.milestone}`}>
      <div className="flex items-start justify-between gap-3">
        <div className={cx('w-10 h-10 rounded-md grid place-items-center border', dim ? 'bg-paper text-ink-4 border-line' : 'bg-accent-soft text-accent border-accent/20')}>{KIND_ICON[item.kind]}</div>
        <StatePill state={item.state} />
      </div>
      <div>
        <div className="eyebrow !text-[10.5px]">{item.milestone} · {item.xpRequired} XP</div>
        <div className="font-semibold text-[15px] mt-1 leading-snug">{item.name}</div>
        <p className="text-[12.5px] text-ink-3 mt-1 line-clamp-2">{item.description}</p>
      </div>
      {xp !== null && (
        <div className="mt-auto">
          <div className="h-1 rounded-full bg-paper-2 overflow-hidden"><div className={cx('h-full', pct >= 100 ? 'bg-ok' : 'bg-accent')} style={{ width: `${pct}%` }} /></div>
          <div className="flex justify-between text-[11.5px] text-ink-3 mt-1.5 tabular-nums"><span>{Math.min(xp, item.xpRequired)} / {item.xpRequired} XP</span><span>{item.automatic ? 'Digital' : 'Needs approval'}</span></div>
        </div>
      )}
    </button>
  );
}

function RewardDetail({ item, onClose }: { item: Item; onClose: () => void }) {
  const request = useMutation(api.rewards.request);
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const r = await request({ rewardId: item.id, deliveryNote: item.automatic ? undefined : note });
      toast('ok', r.status === 'fulfilled' ? `${item.name} added to your profile.` : 'Request sent. An admin will review it; nothing is promised until it is approved.');
      onClose();
    } catch (e) {
      toast('bad', errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const facts: [string, string][] = [
    ['Milestone', `${item.milestone} · ${item.xpRequired} XP`],
    ['Delivery', item.automatic ? 'Digital, delivered instantly by SABOOT' : 'Reviewed and fulfilled by an admin'],
    ['XP', item.deductXp ? `${item.xpCost} XP is deducted when requested` : 'Your XP is not deducted'],
    ['Claims', item.maxPerUser === 1 ? 'Once per member' : `Up to ${item.maxPerUser} times per member`],
  ];
  if (!item.automatic) facts.push(['Stock', item.active ? `${item.inventory} remaining` : 'Not configured']);
  if (item.sponsor) facts.push(['Sponsor', item.sponsor]);
  if (item.validUntil) facts.push(['Valid until', fmtDate(new Date(item.validUntil).toISOString())]);
  return (
    <Modal open onClose={onClose} title={item.name} width="max-w-lg"
      footer={<><button className="btn-secondary" onClick={onClose}>Close</button>{item.canRequest && <button className="btn-primary" onClick={go} disabled={busy || (!item.automatic && note.trim().length < 10)} data-testid="request-reward">{busy && <Spinner />}{item.automatic ? 'Claim reward' : 'Request redemption'}</button>}</>}>
      <div className="flex items-center gap-2 mb-3"><StatePill state={item.state} /></div>
      <p className="text-[13px] text-ink-2">{item.description}</p>
      <dl className="grid grid-cols-[110px_1fr] gap-y-1.5 text-[12.5px] mt-4">{facts.flatMap(([k, v]) => [<dt key={k} className="text-ink-3">{k}</dt>, <dd key={`${k}-v`}>{v}</dd>])}</dl>
      {item.reason && item.state !== 'locked' && <Notice tone="warn" icon={<CalendarClock className="w-4 h-4" />}><span className="text-[12.5px]">{item.reason}</span></Notice>}
      {item.canRequest && !item.automatic && (
        <div className="mt-4">
          <label className="label" htmlFor="dnote">Contact or delivery details</label>
          <textarea id="dnote" rows={3} className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Phone number or address where the team can reach you. Only admins can see this." />
          <p className="help">Approval depends on stock and review. Delivery is not guaranteed until the request is approved.</p>
        </div>
      )}
      {item.claims.length > 0 && (
        <div className="mt-5">
          <div className="eyebrow mb-2">Your requests</div>
          <ol className="space-y-3">
            {item.claims.map((c) => (
              <li key={c.id} className="border border-line rounded-md p-3 text-[12.5px]">
                <div className="flex justify-between items-center"><StatePill state={c.status} /><span className="text-ink-4">{fmtDate(new Date(c.requestedAt).toISOString(), true)}</span></div>
                <ul className="mt-2 space-y-1 text-ink-2">
                  <li>Requested {fmtDate(new Date(c.requestedAt).toISOString(), true)}</li>
                  {c.decidedAt && <li>{c.status === 'rejected' ? 'Rejected' : 'Approved'} {fmtDate(new Date(c.decidedAt).toISOString(), true)}{c.decisionNote && ` — ${c.decisionNote}`}</li>}
                  {c.fulfilledAt && <li>Fulfilled {fmtDate(new Date(c.fulfilledAt).toISOString(), true)}{c.fulfilmentNote && ` — ${c.fulfilmentNote}`}</li>}
                </ul>
                {c.certificateCode && c.status === 'fulfilled' && <Link to={`/app/rewards/certificate/${c.id}`} className="btn-secondary btn-sm mt-2.5"><Printer className="w-3.5 h-3.5" />View certificate</Link>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </Modal>
  );
}

export function Champions() {
  const list = useQuery(api.rewards.champions);
  if (!list) return null;
  const months = [...new Set(list.map((c) => c.month))].slice(0, 3);
  return (
    <div className="card">
      <SectionTitle right={<span className="text-[12px] text-ink-3">Approved by admins</span>}>Monthly community champions</SectionTitle>
      {months.length ? (
        <div className="divide-y divide-line">
          {months.map((m) => (
            <div key={m} className="p-5">
              <div className="text-[13px] font-semibold mb-3">{new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</div>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {list.filter((c) => c.month === m).map((c) => (
                  <div key={c.id} className="flex items-center gap-3 border border-line rounded-md px-3 py-2.5">
                    <Trophy className="w-4 h-4 text-accent shrink-0" />
                    <div className="min-w-0"><div className="text-[12px] text-ink-3 truncate">{CATEGORY_LABEL[c.category]}{c.district && ` · ${c.district}`}</div><div className="text-[13px] font-medium">{c.name}</div></div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : <Empty icon={<Trophy className="w-5 h-5" />} title="No champions announced yet" desc="Winners are chosen monthly from verified contribution records and approved by an admin." />}
    </div>
  );
}

export default function RewardsPage() {
  const data = useQuery(api.rewards.mine);
  const [open, setOpen] = useState<Id<'rewards'> | null>(null);
  if (data === undefined) return <div className="py-16 grid place-items-center text-ink-3"><Spinner /></div>;
  if (!data) return null;
  const { xp, items } = data;
  const sel = items.find((i) => i.id === open);
  const groups: { title: string; items: Item[] }[] = [
    { title: 'Your rewards', items: items.filter((i) => ['available', 'requested', 'approved', 'fulfilled', 'rejected', 'unlocked'].includes(i.state)) },
    { title: 'Locked', items: items.filter((i) => i.state === 'locked') },
    { title: 'Upcoming', items: items.filter((i) => i.state === 'upcoming') },
  ];
  return (
    <>
      <PageHeader eyebrow="Community rewards" title="Milestones and rewards" desc="Earn XP through genuine contributions that departments accept and the community verifies. Rewards are only offered once they are actually configured." />
      {xp ? (
        <>
          {!xp.eligible && <div className="mb-4"><Notice tone="warn" icon={<ShieldCheck className="w-4 h-4" />}>Redemption is paused while your account is reviewed: {xp.holdReason}</Notice></div>}
          <MilestoneTrack xp={xp.total} items={items} />
          <div className="grid lg:grid-cols-[1fr_320px] gap-5 mt-5 items-start">
            <div className="space-y-6">
              {groups.map((g) => g.items.length > 0 && (
                <div key={g.title}>
                  <div className="eyebrow mb-2.5">{g.title}</div>
                  <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{g.items.map((i) => <RewardCard key={i.id} item={i} xp={xp.total} onOpen={() => setOpen(i.id)} />)}</div>
                </div>
              ))}
            </div>
            <aside className="space-y-5 lg:sticky lg:top-20">
              <div className="card">
                <SectionTitle>How your XP adds up</SectionTitle>
                <ul className="divide-y divide-line text-[12.5px]">
                  {xp.breakdown.map((b) => <li key={b.key} className="px-5 py-2.5 flex justify-between gap-3"><span className="text-ink-2">{b.label} <span className="text-ink-4">×{b.count}</span></span><span className="tabular-nums font-medium">{b.xp > 0 ? '+' : ''}{b.xp}</span></li>)}
                  {xp.charged > 0 && <li className="px-5 py-2.5 flex justify-between"><span className="text-ink-2">Spent on rewards</span><span className="tabular-nums">−{xp.charged}</span></li>}
                </ul>
              </div>
              <div className="card card-pad text-[12.5px] text-ink-3 space-y-1.5">
                <div className="font-semibold text-ink text-[13px] flex items-center gap-1.5"><Sparkles className="w-4 h-4 text-accent" />Earning XP</div>
                <p>+{data.rules.REPORT_ACCEPTED} when a department accepts your report.</p>
                <p>+{data.rules.REPORT_VERIFIED} when your report's repair is independently verified.</p>
                <p>+{data.rules.VERIFICATION} for each verification you complete, whichever way you vote.</p>
                <p className="text-ink-4 pt-1">Each activity counts once. Escalations and unaccepted reports do not earn XP.</p>
              </div>
            </aside>
          </div>
        </>
      ) : (
        <>
          <Notice icon={<Award className="w-4 h-4" />}>Rewards are earned by community members. You are viewing the catalogue as {data.role}.</Notice>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3 mt-5">{items.map((i) => <RewardCard key={i.id} item={i} xp={null} onOpen={() => setOpen(i.id)} />)}</div>
        </>
      )}
      <div className="mt-6"><Champions /></div>
      {sel && <RewardDetail item={sel} onClose={() => setOpen(null)} />}
    </>
  );
}

export function CertificatePage() {
  const { id } = useParams();
  const cert = useQuery(api.rewards.certificate, id ? { redemptionId: id as Id<'redemptions'> } : 'skip');
  if (cert === undefined) return <div className="py-16 grid place-items-center text-ink-3"><Spinner /></div>;
  if (!cert) return <div className="card card-pad max-w-md mx-auto mt-10 text-center"><h1 className="text-[17px] font-semibold">Certificate not available</h1><p className="text-ink-3 mt-1">It may not exist or may belong to another member.</p><Link to="/app/rewards" className="btn-secondary mt-5">Back to rewards</Link></div>;
  return (
    <>
      <div className="flex justify-between items-center mb-4 print:hidden"><Link to="/app/rewards" className="text-[13px] text-ink-3 hover:text-ink">← Back to rewards</Link><button className="btn-primary" onClick={() => window.print()}><Printer className="w-4 h-4" />Print or save as PDF</button></div>
      <div className="bg-white border-2 border-ink max-w-3xl mx-auto p-10 sm:p-14 text-center" data-testid="certificate">
        <div className="eyebrow">SABOOT · Public-space accountability</div>
        <div className="text-[13px] tracking-[0.3em] uppercase text-ink-3 mt-8">Certificate of recognition</div>
        <div className="text-[34px] font-semibold mt-6 leading-tight">{cert.name}</div>
        <p className="text-[14px] text-ink-2 mt-5 max-w-lg mx-auto">has reached the <b>{cert.milestone}</b> milestone with <b>{cert.xp} XP</b> earned for contributions to public-space accountability on SABOOT.</p>
        <div className="flex justify-between items-end mt-14 text-[12px] text-ink-3 text-left">
          <div><div className="mono text-ink">{cert.code}</div><div>Certificate ID</div></div>
          <div className="text-right"><div className="text-ink">{fmtDate(new Date(cert.issuedAt).toISOString())}</div><div>Issued</div></div>
        </div>
        {cert.demo && <div className="mt-6 text-[11px] font-semibold tracking-widest text-ink-4">DEMONSTRATION RECORD</div>}
      </div>
    </>
  );
}
