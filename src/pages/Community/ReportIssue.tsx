import { useCallback, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Send } from 'lucide-react';
import type { Category, Photo } from '../../types';
import { CATEGORIES, DEPARTMENT_FOR, SLA_HOURS } from '../../data/seed';
import { currentUser, reportComplaint, useStore, validateNewComplaint } from '../../store';
import { PhotoUpload } from '../../components/evidence/PhotoUpload';
import { LocationPicker } from '../../components/location/LocationPicker';
import type { PinnedLocation } from '../../services/geo/pin';
import { Notice, PageHeader, Spinner, useToast } from '../../components/common/ui';
import { cx, toLocalInput } from '../../utils/format';

export default function ReportIssue() {
  const user = useStore((s) => currentUser(s))!;
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ title: '', category: '' as Category | '', description: '', landmark: '', observedAt: toLocalInput(), anonymous: false });
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [pin, setPin] = useState<PinnedLocation | null>(null);
  const harassment = f.category === 'Harassment hotspot';

  const upd = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF((s) => ({ ...s, [k]: v })); setErrs((e) => ({ ...e, [k]: '' })); };

  // Stable so the map's event handlers never hold a stale callback.
  const onPin = useCallback((p: PinnedLocation | null) => {
    setPin(p);
    if (!p) return;
    setErrs((e) => ({ ...e, pin: '' }));
    const street = p.address?.street;
    if (street) setF((s) => (s.landmark ? s : { ...s, landmark: street.slice(0, 120) }));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const payload = { ...f, category: f.category as Category, photo, anonymous: harassment || f.anonymous, pin };
    const v = validateNewComplaint(payload);
    setErrs(v);
    if (Object.keys(v).length) { toast('bad', 'Please fix the highlighted fields.'); return; }
    setSaving(true);
    const r = await reportComplaint(payload);
    setSaving(false);
    if (!r.ok) { toast('bad', r.error); return; }
    toast('ok', `Complaint ${r.value} submitted to ${DEPARTMENT_FOR[payload.category]}.`);
    nav(`/app/complaints/${r.value}`);
  }

  return (
    <>
      <PageHeader eyebrow="New complaint" title="Report a public-space problem" desc="Your report is routed to the responsible department. It stays open until two independent residents verify the repair." />
      <form onSubmit={submit} noValidate className="grid lg:grid-cols-[1fr_320px] gap-5 items-start">
        <div className="card card-pad space-y-5">
          <div>
            <label className="label" htmlFor="title">Issue title</label>
            <input id="title" className={cx('input', errs.title && 'input-error')} value={f.title} maxLength={90} onChange={(e) => upd('title', e.target.value)} placeholder="e.g. Streetlight dead outside bus stop" />
            {errs.title && <div className="err">{errs.title}</div>}
          </div>
          <div>
            <label className="label" htmlFor="cat">Category</label>
            <select id="cat" className={cx('input sm:max-w-xs', errs.category && 'input-error')} value={f.category} onChange={(e) => upd('category', e.target.value as Category)}>
              <option value="">Select a category</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            {errs.category && <div className="err">{errs.category}</div>}
          </div>
          <div>
            <label className="label" htmlFor="desc">Description</label>
            <textarea id="desc" rows={4} className={cx('input', errs.description && 'input-error')} value={f.description} maxLength={1000} onChange={(e) => upd('description', e.target.value)} placeholder="What is wrong, since when, and who is affected?" />
            {errs.description ? <div className="err">{errs.description}</div> : <div className="help">{f.description.length}/1000</div>}
          </div>
          <div className="divider" />
          <LocationPicker value={pin} onChange={onPin} error={errs.pin} />
          {harassment && <p className="help !mt-2">For harassment reports the pin is stored at about 100 m precision and no street address is kept.</p>}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="landmark">Landmark or street <span className="text-ink-4 font-normal">(optional)</span></label>
              <input id="landmark" className="input" value={f.landmark} maxLength={120} onChange={(e) => upd('landmark', e.target.value)} placeholder="e.g. opposite the bus depot" />
              <div className="help">Filled from the map when available. Edit it to help crews find the spot.</div>
            </div>
            <div>
              <label className="label" htmlFor="obs">Date and time observed</label>
              <input id="obs" type="datetime-local" className={cx('input', errs.observedAt && 'input-error')} value={f.observedAt} max={toLocalInput()} onChange={(e) => upd('observedAt', e.target.value)} />
              {errs.observedAt && <div className="err">{errs.observedAt}</div>}
            </div>
          </div>
          <div className="divider" />
          {harassment ? (
            <Notice tone="accent" icon={<Lock className="w-4 h-4" />}>Harassment reports are always anonymous and area-level only. A photo is optional. Never photograph people.</Notice>
          ) : null}
          <PhotoUpload label={harassment ? 'Photo (optional)' : 'Photo of the problem'} value={photo} onChange={(p) => { setPhoto(p); setErrs((e) => ({ ...e, photo: '' })); }} uploadedBy={user.id} error={errs.photo}
            samples={[{ label: 'Dark streetlight', url: '/demo/streetlight-broken.jpg' }, { label: 'Broken footpath', url: '/demo/footpath-broken.jpg' }]} />
          {!harassment && (
            <label className="flex items-center gap-2.5 text-[13px] cursor-pointer">
              <input type="checkbox" className="w-4 h-4 accent-[#1F4FFF]" checked={f.anonymous} onChange={(e) => upd('anonymous', e.target.checked)} />
              Hide my name on public views
            </label>
          )}
        </div>
        <aside className="card card-pad space-y-4 lg:sticky lg:top-20">
          <div className="eyebrow">Routing</div>
          <div className="text-[13px] space-y-2">
            <div className="flex justify-between"><span className="text-ink-3">Department</span><span>{f.category ? DEPARTMENT_FOR[f.category] : '—'}</span></div>
            <div className="flex justify-between"><span className="text-ink-3">Service target</span><span>{f.category ? `${SLA_HOURS[f.category]} hours` : '—'}</span></div>
            <div className="flex justify-between"><span className="text-ink-3">Initial status</span><span>Reported</span></div>
            <div className="flex justify-between gap-3"><span className="text-ink-3">Location</span><span className="text-right truncate">{pin ? [pin.address?.locality ?? pin.address?.city, pin.address?.district].filter(Boolean).join(', ') || 'Pinned' : <span className="text-ink-4">Not pinned</span>}</span></div>
          </div>
          <div className="divider" />
          <p className="text-[12px] text-ink-3">Your photo is fingerprinted in the browser and stored in SABOOT's cloud storage, so a repair cannot be "proved" by re-uploading it. You cannot verify your own complaint.</p>
          <button className="btn-primary w-full h-10" disabled={saving}>{saving ? <Spinner /> : <Send className="w-4 h-4" />}Submit complaint</button>
        </aside>
      </form>
    </>
  );
}
