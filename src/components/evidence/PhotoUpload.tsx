import { useRef, useState } from 'react';
import { ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import type { Photo } from '../../types';
import { ACCEPTED_TYPES, fileFromUrl, processFile } from '../../services/hashing/image';
import { cx, fmtDate } from '../../utils/format';
import { Spinner } from '../common/ui';

interface Props {
  value: Photo | null;
  onChange: (p: Photo | null) => void;
  uploadedBy: string;
  error?: string;
  label: string;
  samples?: { label: string; url: string }[];
}

export function PhotoUpload({ value, onChange, uploadedBy, error, label, samples }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);

  async function handle(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      onChange(await processFile(file, uploadedBy));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'The photo could not be processed.');
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = '';
    }
  }

  async function sample(url: string) {
    setBusy(true);
    setMsg(null);
    try {
      await handle(await fileFromUrl(url, url.split('/').pop() ?? 'sample.jpg'));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Sample could not be loaded.');
      setBusy(false);
    }
  }

  const shown = msg ?? error;
  return (
    <div>
      <div className="label">{label}</div>
      <input ref={ref} type="file" accept={ACCEPTED_TYPES.join(',')} className="sr-only" onChange={(e) => handle(e.target.files?.[0])} data-testid="photo-input" />
      {value ? (
        <div className="card overflow-hidden">
          <div className="grid sm:grid-cols-[220px_1fr]">
            <img src={value.dataUrl} alt="Selected upload preview" className="w-full h-44 sm:h-full object-cover bg-paper-2" />
            <div className="p-4 text-[12.5px] space-y-1.5 min-w-0">
              <div className="font-medium text-[13px] truncate">{value.fileName}</div>
              <div className="text-ink-3">{value.width} × {value.height} px, re-encoded (metadata removed)</div>
              <div className="text-ink-3">Camera date: {value.exifDate ? fmtDate(value.exifDate, true) : <span className="text-warn">not found</span>}</div>
              <div className="mono text-ink-3 break-all">SHA-256 {value.sha256.slice(0, 32)}…</div>
              <div className="flex gap-2 pt-2">
                <button type="button" className="btn-secondary btn-sm" onClick={() => ref.current?.click()} disabled={busy}><RefreshCw className="w-3.5 h-3.5" />Replace</button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => onChange(null)} disabled={busy}><Trash2 className="w-3.5 h-3.5" />Remove</button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => ref.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files?.[0]); }}
          disabled={busy}
          className={cx('w-full flex flex-col items-center justify-center gap-2 rounded-md border border-dashed py-8 px-4 transition-colors', drag ? 'border-accent bg-accent-soft' : shown ? 'border-bad bg-bad-soft/40' : 'border-line-2 bg-paper hover:bg-paper-2')}
        >
          {busy ? <Spinner className="w-5 h-5 text-ink-3" /> : <ImagePlus className="w-5 h-5 text-ink-3" />}
          <span className="text-[13px] font-medium">{busy ? 'Processing photo…' : 'Choose a photo or drag it here'}</span>
          <span className="text-[12px] text-ink-3">JPEG, PNG or WebP, up to 8 MB. Hashed in your browser.</span>
        </button>
      )}
      {shown && <div className="err">{shown}</div>}
      {samples && !value && (
        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
          <span className="text-[12px] text-ink-3 mr-1">Demo samples:</span>
          {samples.map((s) => (
            <button key={s.url} type="button" className="btn-secondary btn-sm" onClick={() => sample(s.url)} disabled={busy}>{s.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
