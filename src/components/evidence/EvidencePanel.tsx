import { useState } from 'react';
import { Fingerprint, ImageOff } from 'lucide-react';
import type { Complaint, Photo, RepairEvidence } from '../../types';
import { CheckIcon, CheckPill, SectionTitle } from '../common/ui';
import { cx, fmtDate } from '../../utils/format';

export function PhotoFrame({ photo, label, className }: { photo: Photo | undefined; label: string; className?: string }) {
  return (
    <figure className={cx('relative bg-paper-2 border border-line rounded-md overflow-hidden', className)}>
      {photo ? (
        <img src={photo.dataUrl} alt={label} className="w-full h-full object-cover aspect-[4/3]" />
      ) : (
        <div className="aspect-[4/3] grid place-items-center text-ink-4 text-[12px]"><span className="flex flex-col items-center gap-1.5"><ImageOff className="w-5 h-5" />No photo on record</span></div>
      )}
      <figcaption className="absolute top-2 left-2 h-6 px-2 inline-flex items-center rounded bg-ink/85 text-white text-[11px] font-semibold tracking-wide uppercase">{label}</figcaption>
    </figure>
  );
}

function HashRow({ k, v, mono = true }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-3 py-1.5 text-[12px]">
      <span className="text-ink-3">{k}</span>
      <span className={cx('break-all', mono && 'mono')}>{v}</span>
    </div>
  );
}

export function EvidencePanel({ complaint, evidence, photos }: { complaint: Complaint; evidence: RepairEvidence | null; photos: Record<string, Photo> }) {
  const [show, setShow] = useState(false);
  const before = complaint.beforePhotoId ? photos[complaint.beforePhotoId] : undefined;
  const after = evidence ? photos[evidence.photoId] : undefined;
  const flagged = evidence?.checks.filter((c) => c.result === 'FAIL').length ?? 0;

  return (
    <div className="card">
      <SectionTitle right={evidence && <span className={cx('text-[12px]', flagged ? 'text-bad' : 'text-ink-3')}>{flagged ? `${flagged} check${flagged > 1 ? 's' : ''} flagged` : 'No checks flagged'}</span>}>Evidence</SectionTitle>
      <div className="p-5">
        <div className="grid sm:grid-cols-2 gap-3">
          <PhotoFrame photo={before} label="Reported" />
          {evidence ? <PhotoFrame photo={after} label="Claimed repair" /> : (
            <div className="aspect-[4/3] border border-dashed border-line-2 rounded-md grid place-items-center text-center text-[12px] text-ink-3 px-6">Repair evidence will appear here once the department submits an after-repair photo.</div>
          )}
        </div>
        {evidence && (
          <>
            <div className="mt-4 text-[13px]"><span className="text-ink-3">Repair note · {fmtDate(evidence.submittedAt, true)}:</span> {evidence.notes}</div>
            <div className="mt-4 border border-line rounded-md divide-y divide-line">
              {evidence.checks.map((c) => (
                <div key={c.code} className="flex items-start gap-3 px-3.5 py-3">
                  <CheckIcon r={c.result} className="w-4 h-4 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap"><span className="font-medium text-[13px]">{c.label}</span><CheckPill r={c.result} /></div>
                    <div className="text-[12.5px] text-ink-3 mt-0.5">{c.detail}</div>
                    {c.matchPhotoId && photos[c.matchPhotoId] && (
                      <div className="flex items-center gap-2 mt-2"><img src={photos[c.matchPhotoId].dataUrl} alt="Matching stored photo" className="w-16 h-12 object-cover rounded border border-line" /><span className="text-[12px] text-ink-3">Matching photo already on record{c.matchComplaintId && c.matchComplaintId !== complaint.id ? ` (${c.matchComplaintId})` : ''}</span></div>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[12px] text-ink-3 mt-3">These checks are supportive signals. A flag means the evidence is suspicious or could not be verified. It does not prove wrongdoing, and a pass does not prove a repair happened.</p>
          </>
        )}
        <button className="link text-[12px] mt-3 inline-flex items-center gap-1.5" onClick={() => setShow((s) => !s)}><Fingerprint className="w-3.5 h-3.5" />{show ? 'Hide' : 'Show'} integrity details</button>
        {show && (
          <div className="mt-3 grid md:grid-cols-2 gap-4">
            {[{ l: 'Report photo', p: before }, { l: 'Repair photo', p: after }].map(({ l, p }) => (
              <div key={l} className="bg-paper border border-line rounded-md p-3.5">
                <div className="eyebrow mb-1.5">{l}</div>
                {p ? (
                  <>
                    <HashRow k="SHA-256" v={p.sha256} />
                    <HashRow k="Visual hash" v={p.aHash} />
                    <HashRow k="Camera date" v={p.exifDate ? fmtDate(p.exifDate, true) : 'Not present in metadata'} mono={false} />
                    <HashRow k="Uploaded" v={fmtDate(p.uploadedAt, true)} mono={false} />
                    <HashRow k="File" v={`${p.fileName} · ${p.width}×${p.height}`} mono={false} />
                  </>
                ) : <div className="text-[12px] text-ink-3">No photo.</div>}
              </div>
            ))}
            <p className="md:col-span-2 text-[11.5px] text-ink-4">SHA-256 is computed over the normalized 256×256 grayscale pixels, so an identical match means the same image was uploaded again. Re-saved or edited copies change the SHA-256 and are caught by the visual hash instead, which is a 64-bit average hash used for near-duplicate detection.</p>
          </div>
        )}
      </div>
    </div>
  );
}
