import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { Status } from '../../types';
import { useStore } from '../../store';
import { AREAS, CATEGORIES } from '../../data/seed';
import { ComplaintTable } from '../../components/complaints/ComplaintTable';
import { PageHeader } from '../../components/common/ui';
import { STATUS_META, STATUS_ORDER } from '../../utils/format';

export default function ComplaintList() {
  const cs = useStore((s) => s.data?.complaints ?? []);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<Status | ''>('');
  const [area, setArea] = useState('');
  const [cat, setCat] = useState('');
  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    return [...cs]
      .filter((c) => (!status || c.status === status) && (!area || c.area === area) && (!cat || c.category === cat))
      .filter((c) => !t || c.id.toLowerCase().includes(t) || c.title.toLowerCase().includes(t) || c.landmark.toLowerCase().includes(t))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [cs, q, status, area, cat]);
  const filtered = q || status || area || cat;

  return (
    <>
      <PageHeader eyebrow="Records" title="All complaints" desc="Every complaint with its current status. Open one to see its full timeline and evidence." />
      <div className="card">
        <div className="p-3 border-b border-line flex flex-col md:flex-row gap-2">
          <div className="relative flex-1"><Search className="w-4 h-4 absolute left-3 top-3 text-ink-4" /><input className="input pl-9" placeholder="Search by ID, title or landmark" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="input md:w-52" value={status} onChange={(e) => setStatus(e.target.value as Status | '')} aria-label="Status"><option value="">All statuses</option>{STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}</select>
          <select className="input md:w-40" value={area} onChange={(e) => setArea(e.target.value)} aria-label="Area"><option value="">All areas</option>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
          <select className="input md:w-44" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{CATEGORIES.map((a) => <option key={a}>{a}</option>)}</select>
        </div>
        <div className="px-4 py-2 text-[12px] text-ink-3 border-b border-line flex justify-between">
          <span>{items.length} of {cs.length} complaints</span>
          {filtered && <button className="link" onClick={() => { setQ(''); setStatus(''); setArea(''); setCat(''); }}>Clear filters</button>}
        </div>
        <ComplaintTable items={items} empty={{ title: 'No matching complaints', desc: 'Try a different search or clear the filters.' }} />
      </div>
    </>
  );
}
