import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Crosshair, Info, MoonStar, ThumbsDown, ThumbsUp } from 'lucide-react';
import type { Area, Category } from '../../types';
import { CATEGORIES } from '../../data/seed';
import { recordConfidence, useStore } from '../../store';
import { areaInsights, areasOf, corridorTable, EXPIRY_DAYS, isExpired } from '../../services/analytics/areas';
import { isUnresolved } from '../../services/verification/verdict';
import { DemoTag, Notice, PageHeader, SectionTitle, Stat, StatusBadge, useToast } from '../../components/common/ui';
import { cx } from '../../utils/format';

export function Corridors() {
  const cs = useStore((s) => s.data?.complaints ?? []);
  const rows = corridorTable(cs);
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <>
      <PageHeader eyebrow="Comparison" title="Corridor comparison" desc="Public-space complaints compared across the areas residents have reported, anywhere in Maharashtra. Unresolved includes closures that failed or are disputed." actions={<DemoTag />} />
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Area</th><th className="text-right">Reported</th><th className="text-right">Unresolved</th><th className="text-right">Verified repairs</th><th className="text-right">Disputed</th><th className="text-right hidden md:table-cell">Overdue</th><th className="w-[34%] hidden lg:table-cell">Breakdown</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.area}>
              <td className="font-medium">{r.area}<div className="text-[11.5px] text-ink-3 font-normal">{r.district}</div></td>
              <td className="text-right tabular-nums">{r.total}</td>
              <td className="text-right tabular-nums text-accent font-medium">{r.unresolved}</td>
              <td className="text-right tabular-nums text-ok">{r.verified}</td>
              <td className="text-right tabular-nums text-warn">{r.disputed}</td>
              <td className="text-right tabular-nums hidden md:table-cell">{r.overdue}</td>
              <td className="hidden lg:table-cell">
                <svg viewBox="0 0 100 8" preserveAspectRatio="none" className="w-full h-2.5" role="img" aria-label={`${r.area}: ${r.verified} verified, ${r.unresolved} unresolved`}>
                  <rect x="0" y="0" width={(r.verified / max) * 100} height="8" fill="#127A4B" />
                  <rect x={(r.verified / max) * 100} y="0" width={((r.unresolved - r.disputed - r.notVerified) / max) * 100} height="8" fill="#1F4FFF" />
                  <rect x={((r.unresolved - r.disputed - r.notVerified + r.verified) / max) * 100} y="0" width={((r.disputed + r.notVerified) / max) * 100} height="8" fill="#A15C07" />
                </svg>
              </td>
            </tr>
          ))}</tbody>
        </table>
        <div className="flex flex-wrap gap-4 px-4 py-3 border-t border-line text-[12px] text-ink-3">
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-ok" />Verified</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-accent" />Open</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-warn" />Disputed or not verified</span>
          <span className="ml-auto">Reports older than {EXPIRY_DAYS} days without resolution are excluded until re-confirmed.</span>
        </div>
      </div>
    </>
  );
}

const LIGHTING: Category[] = ['Streetlight', 'Unlit underpass', 'Harassment hotspot'];

export function NightWalk() {
  const data = useStore((s) => s.data)!;
  const toast = useToast();
  // Heatmap columns: the most-reported areas, so the grid stays readable as coverage grows statewide.
  const AREAS = areasOf(data.complaints).slice(0, 8);
  const [picked, setArea] = useState<Area>('');
  const area = picked || AREAS[0] || '';
  const [sending, setSending] = useState(false);
  const ins = areaInsights(data.complaints, area);
  const night = ins.unresolved.filter((c) => LIGHTING.includes(c.category));
  const conf = data.confidence;
  const pct = conf.yes + conf.no ? Math.round((conf.yes / (conf.yes + conf.no)) * 100) : 0;
  const located = night.filter((c) => c.latitude != null && c.longitude != null).length;
  const demoCount = night.filter((c) => c.demo).length;

  async function tap(yes: boolean) {
    if (conf.answered || sending) return;
    setSending(true);
    const r = await recordConfidence(yes);
    setSending(false);
    if (!r.ok) return toast('bad', r.error);
    toast('ok', 'Thanks. Your answer was recorded anonymously.');
  }

  // Grid: rows = categories, columns = areas; cell = unresolved count.
  const grid = CATEGORIES.map((cat) => ({ cat, cells: AREAS.map((a) => data.complaints.filter((c) => c.area === a && c.category === cat && isUnresolved(c.status) && !isExpired(c)).length) }));
  const peak = Math.max(1, ...grid.flatMap((g) => g.cells));

  return (
    <>
      <PageHeader eyebrow="Before you travel" title="Night-walk audit" desc="A plain view of reported lighting and infrastructure problems by area, to help plan an evening route. Your location is never requested on this page." actions={<DemoTag />} />
      <Notice tone="warn" icon={<AlertTriangle className="w-4 h-4" />}>Information only, not a safety guarantee. Counts reflect what residents have reported, not every hazard.</Notice>

      <div className="card mt-5">
        <SectionTitle>Unresolved issues by area</SectionTitle>
        <div className="p-5 overflow-x-auto">
          <table className="w-full text-[12.5px] border-separate border-spacing-1 min-w-[560px]">
            <thead><tr><th className="text-left font-medium text-ink-3 pr-2" />{AREAS.map((a) => <th key={a} className={cx('font-medium px-1 pb-1 cursor-pointer', a === area ? 'text-accent' : 'text-ink-3')} onClick={() => setArea(a)}>{a}</th>)}</tr></thead>
            <tbody>{grid.map((g) => (
              <tr key={g.cat}><td className="text-ink-2 pr-2 whitespace-nowrap">{g.cat}</td>
                {g.cells.map((n, i) => (
                  <td key={i} onClick={() => setArea(AREAS[i])} className={cx('h-9 text-center tabular-nums rounded-sm cursor-pointer transition-colors', AREAS[i] === area && 'ring-1 ring-accent')}
                    style={{ background: n ? `rgba(17,20,24,${0.08 + (n / peak) * 0.72})` : '#F3F3F0', color: n / peak > 0.45 ? '#fff' : '#2A2F36' }}>{n || '·'}</td>
                ))}</tr>
            ))}</tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center gap-3 mt-6 mb-4">
        <label htmlFor="area" className="text-[13px] font-medium">Area</label>
        <select id="area" className="input w-56" value={area} onChange={(e) => setArea(e.target.value)}>{areasOf(data.complaints).map((a) => <option key={a}>{a}</option>)}</select>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Active reports" value={ins.stats.total} />
        <Stat label="Unresolved" value={ins.stats.unresolved} tone="accent" />
        <Stat label="Unlit or unsafe-at-night" value={night.length} tone={night.length ? 'warn' : undefined} />
        <Stat label="Verified fixes (30 days)" value={ins.recentlyVerified.length} tone="ok" />
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mt-5">
        <div className="card"><SectionTitle>Frequently reported concerns</SectionTitle>
          {ins.byCategory.length ? <ul className="divide-y divide-line">{ins.byCategory.map((r) => (
            <li key={r.category} className="px-5 py-2.5 flex items-center gap-3 text-[13px]"><span className="flex-1">{r.category}</span>{r.recurring && <span className="text-[11px] font-semibold px-1.5 h-5 inline-flex items-center rounded bg-bad-soft text-bad border border-bad/25">Recurring</span>}<span className="text-ink-3 text-[12px]">{r.unresolved} open</span><span className="tabular-nums w-6 text-right font-medium">{r.count}</span></li>
          ))}</ul> : <div className="p-5 text-[13px] text-ink-3">No active reports in {area}.</div>}
        </div>
        <div className="card"><SectionTitle>Unresolved after dark</SectionTitle>
          {night.length ? <ul className="divide-y divide-line">{night.map((c) => (
            <li key={c.id} className="px-5 py-2.5 flex items-center gap-3 text-[13px]"><MoonStar className="w-4 h-4 text-ink-4 shrink-0" /><Link to={`/app/complaints/${c.id}`} className="flex-1 min-w-0 truncate hover:text-accent">{c.category === 'Harassment hotspot' ? 'Anonymous safety concern' : c.title}<span className="text-ink-3"> · {c.landmark || c.area}</span></Link>{c.demo && <span className="text-[10.5px] text-ink-4 font-semibold">DEMO</span>}{c.latitude != null && c.longitude != null && <a href={`https://www.openstreetmap.org/?mlat=${c.latitude}&mlon=${c.longitude}#map=18/${c.latitude}/${c.longitude}`} target="_blank" rel="noopener noreferrer" title="Open reported coordinates" className="text-accent"><Crosshair className="w-3.5 h-3.5" /></a>}<StatusBadge status={c.status} short /></li>
          ))}</ul> : <div className="p-5 text-[13px] text-ink-3">No unresolved lighting or night-safety reports in {area}.</div>}
          {night.length > 0 && <div className="px-5 py-3 border-t border-line text-[12px] text-ink-3">{night.length - demoCount} real report(s), {demoCount} demonstration record(s). {located} include reporter-shared coordinates.</div>}
          {ins.expired.length > 0 && <div className="px-5 py-3 border-t border-line text-[12px] text-ink-3 flex gap-2"><Info className="w-3.5 h-3.5 mt-0.5" />{ins.expired.length} older report(s) need fresh confirmation and are not counted.</div>}
        </div>
      </div>

      <div className="card card-pad mt-5 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1"><div className="font-medium text-[13px]">Did this help you decide on a route or time?</div><div className="text-[12px] text-ink-3">Anonymous, one answer per account. {conf.yes + conf.no ? `${pct}% of ${conf.yes + conf.no} answers said yes.` : 'No answers yet.'}{conf.answered && ' You have answered.'}</div></div>
        <div className="flex gap-2">
          <button className="btn-secondary" disabled={conf.answered || sending} onClick={() => tap(true)}><ThumbsUp className="w-4 h-4" />Yes</button>
          <button className="btn-secondary" disabled={conf.answered || sending} onClick={() => tap(false)}><ThumbsDown className="w-4 h-4" />No</button>
        </div>
      </div>
    </>
  );
}
