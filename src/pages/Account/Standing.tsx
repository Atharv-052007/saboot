import { useState } from 'react';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { Gavel, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../../../convex/_generated/api';
import type { Photo } from '../../types';
import { submitAppeal, useStore, currentUser } from '../../store';
import { PhotoUpload } from '../../components/evidence/PhotoUpload';
import { Empty, Modal, Notice, PageHeader, SectionTitle, Spinner, useToast } from '../../components/common/ui';
import { cx, fmtDate } from '../../utils/format';

type Standing = NonNullable<FunctionReturnType<typeof api.abuse.myStanding>>;

export const PENALTY = { warning: 'Warning', suspension: 'Suspension', permanent_review: 'Permanent suspension review' } as const;
export const APPEAL = { pending: 'Pending', under_review: 'Under review', approved: 'Approved', rejected: 'Rejected' } as const;
const appealTone = (s: keyof typeof APPEAL) => (s === 'approved' ? 'text-ok' : s === 'rejected' ? 'text-bad' : 'text-warn');

export function policyLine(p: Standing['policy'][number]) {
  return p.penalty === 'suspension' ? `${p.days}-day suspension` : PENALTY[p.penalty];
}

/** Member view of their own standing. Reachable while suspended. */
export default function StandingPage() {
  const s = useQuery(api.abuse.myStanding);
  const me = useStore((st) => currentUser(st));
  const [target, setTarget] = useState<{ offenceId?: string; sanctionId?: string; label: string } | null>(null);
  if (s === undefined) return <div className="p-10 grid place-items-center"><Spinner /></div>;
  if (!s) return <Empty icon={<ShieldCheck className="w-5 h-5" />} title="Not signed in" desc="Sign in to view your account standing." />;
  const open = (x: { offenceId?: string | null; sanctionId?: string | null }) => s.appeals.some((a) => ((x.offenceId && a.offenceId === x.offenceId) || (x.sanctionId && a.sanctionId === x.sanctionId)) && (a.status === 'pending' || a.status === 'under_review'));
  return (
    <>
      <PageHeader eyebrow="Your account" title="Account standing" desc="Penalties apply only when a moderator confirms a report was intentionally false, misleading or spam. Unresolved, duplicate or hard-to-verify reports never count." />
      <div className="space-y-5">
        <div data-testid="standing-status">
          {s.active ? (
            <Notice tone="bad" icon={<ShieldAlert className="w-4 h-4" />}>
              <p className="font-medium">{s.active.kind === 'permanent_review' ? 'Suspended pending permanent-suspension review' : `Suspended until ${fmtDate(new Date(s.active.endsAt!).toISOString())}`}</p>
              <p className="mt-1">{s.active.reason}</p>
              <p className="mt-1">While suspended you cannot report, verify, earn XP or redeem rewards. You can still view your complaints and history, and appeal. Permissions return automatically when the suspension ends.</p>
            </Notice>
          ) : (
            <Notice tone="ok" icon={<ShieldCheck className="w-4 h-4" />}>Your account is in good standing{me?.role === 'community' ? '. You can report, verify and earn XP.' : '.'}</Notice>
          )}
        </div>

        <div className="card">
          <SectionTitle>Confirmed offences</SectionTitle>
          {s.offences.length === 0 ? <p className="p-5 text-[13px] text-ink-3">None.</p> : (
            <ul className="divide-y divide-line" data-testid="offence-list">
              {s.offences.map((o) => (
                <li key={o.id} className="p-4 flex flex-wrap items-start gap-3">
                  <div className="flex-1 min-w-[220px]">
                    <div className="text-[13px] font-medium">Offence {o.number}: {o.code} - {o.classification === 'spam' ? 'spam' : 'false / misleading'} <span className={cx('ml-1 text-[11px] font-semibold uppercase', o.status === 'overturned' ? 'text-ok' : 'text-bad')}>{o.status === 'overturned' ? 'Overturned' : PENALTY[o.penalty]}</span></div>
                    <p className="text-[12.5px] text-ink-3 mt-0.5">Reason: {o.reason}</p>
                    {o.overturnReason && <p className="text-[12.5px] text-ok mt-0.5">{o.overturnReason}</p>}
                    <p className="text-[11.5px] text-ink-4 mt-0.5">{fmtDate(new Date(o.at).toISOString())}</p>
                  </div>
                  {o.status === 'active' && (open({ offenceId: o.id }) ? <span className="text-[12px] text-warn">Appeal open</span>
                    : <button className="btn-secondary" onClick={() => setTarget({ offenceId: o.id, label: `Offence ${o.number} on ${o.code}` })} data-testid="appeal-offence">Appeal</button>)}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <SectionTitle>Warnings and suspensions</SectionTitle>
          {s.sanctions.length === 0 ? <p className="p-5 text-[13px] text-ink-3">None.</p> : (
            <ul className="divide-y divide-line">
              {s.sanctions.map((x) => {
                const expired = x.endsAt !== null && x.endsAt <= s.now;
                return (
                  <li key={x.id} className="p-4 flex flex-wrap items-start gap-3">
                    <div className="flex-1 min-w-[220px]">
                      <div className="text-[13px] font-medium">{PENALTY[x.kind]} <span className="text-ink-3 font-normal">{x.status === 'lifted' ? '- lifted' : expired ? '- ended' : x.kind === 'warning' ? '' : '- active'}</span></div>
                      <p className="text-[12.5px] text-ink-3 mt-0.5">{x.reason}</p>
                      <p className="text-[11.5px] text-ink-4 mt-0.5">{fmtDate(new Date(x.startsAt).toISOString())}{x.endsAt && ` to ${fmtDate(new Date(x.endsAt).toISOString())}`}</p>
                      {x.history.length > 1 && <ul className="mt-1 text-[11.5px] text-ink-4">{x.history.slice(1).map((h, i) => <li key={i}>{fmtDate(new Date(h.at).toISOString())}: {h.action} - {h.note}</li>)}</ul>}
                    </div>
                    {/* Sanctions tied to an offence are appealed through the offence. */}
                    {x.status === 'active' && !x.offenceId && !expired && (open({ sanctionId: x.id }) ? <span className="text-[12px] text-warn">Appeal open</span>
                      : <button className="btn-secondary" onClick={() => setTarget({ sanctionId: x.id, label: PENALTY[x.kind] })}>Appeal</button>)}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="card">
          <SectionTitle>Your appeals</SectionTitle>
          {s.appeals.length === 0 ? <p className="p-5 text-[13px] text-ink-3">No appeals submitted.</p> : (
            <ul className="divide-y divide-line" data-testid="appeal-list">
              {s.appeals.map((a) => (
                <li key={a.id} className="p-4">
                  <div className="text-[13px] font-medium">Appeal <span className={cx('ml-1 text-[11px] font-semibold uppercase', appealTone(a.status))} data-testid="appeal-status">{APPEAL[a.status]}</span></div>
                  <p className="text-[12.5px] text-ink-2 mt-0.5">{a.explanation}</p>
                  {a.decisionNote && <p className="text-[12.5px] text-ink-3 mt-0.5">Moderator: {a.decisionNote}</p>}
                  <p className="text-[11.5px] text-ink-4 mt-0.5">Submitted {fmtDate(new Date(a.at).toISOString())}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <SectionTitle>Penalty policy</SectionTitle>
          <ul className="p-5 text-[13px] space-y-1">
            {s.policy.map((p) => <li key={p.offence}><span className="text-ink-3">Confirmed offence {p.offence}{p === s.policy[s.policy.length - 1] ? ' and above' : ''}:</span> {policyLine(p)}</li>)}
          </ul>
          <p className="px-5 pb-5 text-[12px] text-ink-4">Overturned findings stop counting. Earlier complaints and XP history are never deleted.</p>
        </div>
      </div>
      {target && <AppealModal target={target} uploadedBy={me?.id ?? ''} onClose={() => setTarget(null)} />}
    </>
  );
}

function AppealModal({ target, uploadedBy, onClose }: { target: { offenceId?: string; sanctionId?: string; label: string }; uploadedBy: string; onClose: () => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    const r = await submitAppeal(target, text, photo);
    setBusy(false);
    if (!r.ok) return toast('bad', r.error);
    toast('ok', 'Appeal submitted. A moderator will review it.');
    onClose();
  }
  return (
    <Modal open onClose={onClose} title={`Appeal: ${target.label}`} width="max-w-lg" footer={<>
      <button className="btn-secondary" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={busy || text.trim().length < 30} onClick={send} data-testid="appeal-submit">{busy && <Spinner />}<Gavel className="w-4 h-4" />Submit appeal</button>
    </>}>
      <div className="space-y-3">
        <textarea className="input min-h-[120px]" placeholder="Explain why this finding is wrong (at least 30 characters)." value={text} maxLength={1500} onChange={(e) => setText(e.target.value)} data-testid="appeal-text" />
        <PhotoUpload label="Supporting evidence (optional)" value={photo} onChange={setPhoto} uploadedBy={uploadedBy} />
      </div>
    </Modal>
  );
}
