import { Link } from 'react-router-dom';
import { Clock, FileQuestion } from 'lucide-react';
import type { Complaint } from '../../types';
import { isOverdue } from '../../services/verification/verdict';
import { fmtDate, relTime } from '../../utils/format';
import { Empty, StatusBadge } from '../common/ui';

export function ComplaintTable({ items, empty, showDept = true }: { items: Complaint[]; empty?: { title: string; desc: string }; showDept?: boolean }) {
  if (!items.length)
    return <Empty icon={<FileQuestion className="w-5 h-5" />} title={empty?.title ?? 'No complaints'} desc={empty?.desc ?? 'Nothing matches the current view.'} />;
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th className="w-[92px]">ID</th>
            <th>Issue</th>
            <th className="hidden md:table-cell">Area</th>
            {showDept && <th className="hidden lg:table-cell">Department</th>}
            <th>Status</th>
            <th className="hidden sm:table-cell text-right">Reported</th>
          </tr>
        </thead>
        <tbody>
          {items.map((c) => (
            <tr key={c.id}>
              <td><Link to={`/app/complaints/${c.id}`} className="mono text-accent hover:underline">{c.id}</Link></td>
              <td className="min-w-[220px]">
                <Link to={`/app/complaints/${c.id}`} className="font-medium hover:text-accent">{c.title}</Link>
                <div className="text-[12px] text-ink-3 flex items-center gap-2">
                  {c.category}
                  {isOverdue(c) && <span className="inline-flex items-center gap-1 text-bad"><Clock className="w-3 h-3" />Overdue</span>}
                </div>
              </td>
              <td className="hidden md:table-cell text-ink-2">{c.area}</td>
              {showDept && <td className="hidden lg:table-cell text-ink-2">{c.department}</td>}
              <td><StatusBadge status={c.status} short /></td>
              <td className="hidden sm:table-cell text-right text-ink-3 whitespace-nowrap" title={fmtDate(c.createdAt, true)}>{relTime(c.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
