import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Crosshair, Lock, Send, X } from 'lucide-react';
import type { Area, Category, Photo } from '../../types';
import { AREAS, CATEGORIES, DEPARTMENT_FOR, SLA_HOURS } from '../../data/seed';
import { currentUser, reportComplaint, useStore, validateNewComplaint, type GeoPoint } from '../../store';
import { PhotoUpload } from '../../components/evidence/PhotoUpload';
import { Notice, PageHeader, Spinner, useToast } from '../../components/common/ui';
import { cx, toLocalInput } from '../../utils/format';

export default function ReportIssue() {
  const user = useStore((s) => currentUser(s))!;
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ title: '', category: '' as Category | '', description: '', area: '' as Area | '', landmark: '', observedAt: toLocalInput(), anonymous: false });
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [loc, setLoc] = useState<GeoPoint | null>(null);
  const [locMsg, setLocMsg] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const harassment = f.category === 'Harassment hotspot';

  const upd = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF((s) => ({ ...s, [k]: v })); setErrs((e) => ({ ...e, [k]: '' })); };

  /** Reads the device position only after an explicit click, which triggers the browser permission prompt. */
  function locate() {
    if (!('geolocation' in navigator)) { setLocMsg('This browser cannot share a location.'); return; }
    setLocating(true);
    setLocMsg(null);
    navigator.geolocation.getCurrentPosition(
      (p) => { setLoc({ latitude: +p.coords.latitude.toFixed(6), longitude: +p.coords.longitude.toFixed(6), accuracy: Math.round(p.coords.accuracy) }); setLocating(false); },
      (e) => { setLocMsg(e.code === e.PERMISSION_DENIED ? 'Location permission was denied. You can still submit without it.' : 'Your location could not be determined.'); setLocating(false); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const payload = { ...f, category: f.category as Category, area: f.area as Area, photo, anonymous: harassment || f.anonymous, location: harassment ? null : loc };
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
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="cat">Category</label>
              <select id="cat" className={cx('input', errs.category && 'input-error')} value={f.category} onChange={(e) => upd('category', e.target.value as Category)}>
                <option value="">Select a category</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
              {errs.category && <div className="err">{errs.category}</div>}
            </div>
            <div>
              <label className="label" htmlFor="area">Area</label>
              <select id="area" className={cx('input', errs.area && 'input-error')} value={f.area} onChange={(e) => upd('area', e.target.value as Area)}>
                <option value="">Select an area</option>{AREAS.map((a) => <option key={a}>{a}</option>)}
              </select>
              {errs.area ? <div className="err">{errs.area}</div> : <div className="help">Chosen manually. Precise location is optional and only shared if you ask.</div>}
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="landmark">Landmark or street <span className="text-ink-4 font-normal">(optional)</span></label>
              <input id="landmark" className="input" value={f.landmark} maxLength={120} onChange={(e) => upd('landmark', e.target.value)} placeholder="e.g. Karve Road, opp. depot" />
            </div>
            <div>
              <label className="label" htmlFor="obs">Date and time observed</label>
              <input id="obs" type="datetime-local" className={cx('input', errs.observedAt && 'input-error')} value={f.observedAt} max={toLocalInput()} onChange={(e) => upd('observedAt', e.target.value)} />
              {errs.observedAt && <div className="err">{errs.observedAt}</div>}
            </div>
          </div>
          <div>
            <label className="label" htmlFor="desc">Description</label>
            <textarea id="desc" rows={4} className={cx('input', errs.description && 'input-error')} value={f.description} maxLength={1000} onChange={(e) => upd('description', e.target.value)} placeholder="What is wrong, since when, and who is affected?" />
            {errs.description ? <div className="err">{errs.description}</div> : <div className="help">{f.description.length}/1000</div>}
          </div>
          {!harassment && (
            <div>
              <div className="label">Precise location <span className="text-ink-4 font-normal">(optional)</span></div>
              {loc ? (
                <div className="flex items-center gap-3 text-[12.5px] border border-line rounded-md px-3 py-2 bg-paper">
                  <Crosshair className="w-4 h-4 text-accent" />
                  <span className="mono flex-1" data-testid="coords">{loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)} <span className="text-ink-3">±{loc.accuracy} m</span></span>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setLoc(null)}><X className="w-3.5 h-3.5" />Remove</button>
                </div>
              ) : (
                <button type="button" className="btn-secondary btn-sm" onClick={locate} disabled={locating}>{locating ? <Spinner /> : <Crosshair className="w-3.5 h-3.5" />}Attach my current location</button>
              )}
              <div className="help">{locMsg ?? 'Coordinates help the department find the exact spot. They are visible to other signed-in users.'}</div>
            </div>
          )}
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
          </div>
          <div className="divider" />
          <p className="text-[12px] text-ink-3">Your photo is fingerprinted in the browser and stored in SABOOT's cloud storage, so a repair cannot be "proved" by re-uploading it. You cannot verify your own complaint.</p>
          <button className="btn-primary w-full h-10" disabled={saving}>{saving ? <Spinner /> : <Send className="w-4 h-4" />}Submit complaint</button>
        </aside>
      </form>
    </>
  );
}
