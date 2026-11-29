import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, CircleDot, Info, X, XCircle } from 'lucide-react';
import type { CheckResult, Status } from '../../types';
import { cx, STATUS_META } from '../../utils/format';

// ---------- Brand ----------
export function Logo({ inverse = false, size = 'md' }: { inverse?: boolean; size?: 'md' | 'lg' }) {
  const s = size === 'lg' ? 34 : 26;
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
        <rect x="2" y="2" width="28" height="28" rx="3" fill={inverse ? '#fff' : '#111418'} />
        <path d="M9.5 16.5l4.5 4.5 8.5-9.5" stroke={inverse ? '#111418' : '#fff'} strokeWidth="3.2" fill="none" strokeLinecap="square" />
        <rect x="22" y="2" width="8" height="8" fill="#1F4FFF" />
      </svg>
      <span className={cx('font-bold tracking-[0.18em]', size === 'lg' ? 'text-[20px]' : 'text-[15px]', inverse ? 'text-white' : 'text-ink')}>SABOOT</span>
    </span>
  );
}

// ---------- Status ----------
const TONE: Record<string, string> = {
  neutral: 'bg-paper-2 text-ink-2 border-line-2',
  accent: 'bg-accent-soft text-accent-ink border-accent/25',
  ok: 'bg-ok-soft text-ok border-ok/25',
  bad: 'bg-bad-soft text-bad border-bad/25',
  warn: 'bg-warn-soft text-warn border-warn/25',
};
const DOT: Record<string, string> = { neutral: 'bg-ink-4', accent: 'bg-accent', ok: 'bg-ok', bad: 'bg-bad', warn: 'bg-warn' };

export function StatusBadge({ status, short }: { status: Status; short?: boolean }) {
  const m = STATUS_META[status];
  return (
    <span className={cx('inline-flex items-center gap-1.5 h-6 px-2 rounded border text-[12px] font-medium whitespace-nowrap', TONE[m.tone])}>
      <span className={cx('w-1.5 h-1.5 rounded-full', DOT[m.tone])} />
      {short ? m.short : m.label}
    </span>
  );
}

/** Large verdict stamp — the core brand element. */
export function VerdictStamp({ status }: { status: Status }) {
  const m = STATUS_META[status];
  const color = { neutral: 'text-ink-3 border-ink-3', accent: 'text-accent border-accent', ok: 'text-ok border-ok', bad: 'text-bad border-bad', warn: 'text-warn border-warn' }[m.tone];
  return (
    <div key={status} className={cx('stamp-in inline-flex flex-col items-start px-3.5 py-2 border-2 rounded-sm', color)}>
      <span className="text-[10px] font-bold tracking-[0.2em] opacity-80">SABOOT VERDICT</span>
      <span className="text-[17px] font-bold tracking-[0.04em] uppercase leading-tight">{m.label}</span>
    </div>
  );
}

export function CheckIcon({ r, className = 'w-4 h-4' }: { r: CheckResult; className?: string }) {
  if (r === 'PASS') return <CheckCircle2 className={cx(className, 'text-ok')} />;
  if (r === 'FAIL') return <XCircle className={cx(className, 'text-bad')} />;
  if (r === 'WARN') return <AlertTriangle className={cx(className, 'text-warn')} />;
  return <CircleDot className={cx(className, 'text-ink-3')} />;
}

export function CheckPill({ r }: { r: CheckResult }) {
  const t = { PASS: 'ok', FAIL: 'bad', WARN: 'warn', INFO: 'neutral' }[r];
  const label = { PASS: 'Pass', FAIL: 'Flagged', WARN: 'Warning', INFO: 'Info' }[r];
  return <span className={cx('inline-flex h-5 px-1.5 items-center rounded border text-[11px] font-semibold uppercase tracking-wide', TONE[t])}>{label}</span>;
}

export function DemoTag() {
  return <span className="inline-flex h-5 px-1.5 items-center rounded-sm bg-ink text-white text-[10px] font-bold tracking-[0.12em]">DEMO DATA</span>;
}

// ---------- Layout bits ----------
export function PageHeader({ eyebrow, title, desc, actions }: { eyebrow?: string; title: string; desc?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h1 className="text-[22px] font-semibold leading-tight">{title}</h1>
        {desc && <p className="text-ink-3 mt-1.5 max-w-2xl">{desc}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: number | string; hint?: string; tone?: 'ok' | 'bad' | 'warn' | 'accent' }) {
  const c = tone ? { ok: 'text-ok', bad: 'text-bad', warn: 'text-warn', accent: 'text-accent' }[tone] : 'text-ink';
  return (
    <div className="card px-4 py-3.5">
      <div className="text-[12px] text-ink-3">{label}</div>
      <div className={cx('text-[26px] font-semibold tabular-nums leading-tight mt-1', c)}>{value}</div>
      {hint && <div className="text-[11.5px] text-ink-4 mt-0.5">{hint}</div>}
    </div>
  );
}

export function Empty({ icon, title, desc, action }: { icon: ReactNode; title: string; desc: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center px-6 py-12">
      <div className="w-10 h-10 grid place-items-center rounded-md border border-line bg-paper text-ink-3 mb-3">{icon}</div>
      <div className="font-medium">{title}</div>
      <p className="text-ink-3 text-[13px] max-w-sm mt-1">{desc}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
      <h2 className="text-[14px] font-semibold">{children}</h2>
      {right}
    </div>
  );
}

export function Notice({ tone = 'neutral', children, icon }: { tone?: 'neutral' | 'warn' | 'bad' | 'ok' | 'accent'; children: ReactNode; icon?: ReactNode }) {
  return (
    <div className={cx('flex gap-2.5 items-start px-3.5 py-3 rounded-md border text-[13px]', TONE[tone])}>
      <span className="mt-0.5 shrink-0">{icon ?? <Info className="w-4 h-4" />}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

// ---------- Modal ----------
export function Modal({ open, onClose, title, children, footer, width = 'max-w-md' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal aria-label={title}>
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} />
      <div className={cx('relative w-full bg-white rounded-md border border-line shadow-pop fade-up', width)}>
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <h3 className="font-semibold text-[15px]">{title}</h3>
          <button className="btn-ghost btn-sm !px-1.5" onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-5 py-4 max-h-[70vh] overflow-y-auto">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-line bg-paper rounded-b-md">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- Toasts ----------
type Toast = { id: number; kind: 'ok' | 'bad' | 'info'; text: string };
const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const n = useRef(0);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++n.current;
    setItems((s) => [...s, { id, kind, text }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), kind === 'bad' ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[min(380px,calc(100vw-2rem))]" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="fade-up flex items-start gap-2.5 bg-ink text-white rounded-md px-3.5 py-3 shadow-pop text-[13px]">
            {t.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 text-[#5BD69A] mt-0.5 shrink-0" /> : t.kind === 'bad' ? <XCircle className="w-4 h-4 text-[#FF8A7A] mt-0.5 shrink-0" /> : <Info className="w-4 h-4 text-[#9DB3FF] mt-0.5 shrink-0" />}
            <span className="flex-1">{t.text}</span>
            <button onClick={() => setItems((s) => s.filter((x) => x.id !== t.id))} aria-label="Dismiss" className="opacity-60 hover:opacity-100"><X className="w-3.5 h-3.5" /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function Spinner({ className = 'w-4 h-4' }: { className?: string }) {
  return <span className={cx('inline-block rounded-full border-2 border-current border-r-transparent animate-spin', className)} />;
}
