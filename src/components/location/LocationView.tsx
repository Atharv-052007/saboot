import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink } from 'lucide-react';
import type { Complaint } from '../../types';
import { SectionTitle } from '../common/ui';
import { fmtDate } from '../../utils/format';

const PIN = L.divIcon({ className: '', html: '<div class="saboot-pin"><span></span></div>', iconSize: [28, 38], iconAnchor: [14, 36] });

/** Read-only map and resolved address for a complaint's reported location. */
export function LocationView({ c }: { c: Complaint }) {
  const el = useRef<HTMLDivElement>(null);
  const has = c.latitude != null && c.longitude != null;

  useEffect(() => {
    if (!has || !el.current) return;
    const m = L.map(el.current, { center: [c.latitude!, c.longitude!], zoom: 16, zoomControl: false, scrollWheelZoom: false, dragging: !L.Browser.mobile });
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(m);
    m.attributionControl.setPrefix(false);
    L.marker([c.latitude!, c.longitude!], { icon: PIN, keyboard: false, title: 'Reported location' }).addTo(m);
    return () => { m.remove(); };
  }, [has, c.latitude, c.longitude]);

  const l = c.location;
  const rows: [string, string | null | undefined][] = [
    ['District', l?.district ?? c.district],
    ['City / Town', l?.city],
    ['Taluka', l?.taluka],
    ['Locality / Area', l?.locality ?? c.area],
    ['Landmark', c.landmark || null],
  ];

  return (
    <div className="card overflow-hidden" data-testid="location-view">
      <SectionTitle right={has && <a className="link text-[12px] inline-flex items-center gap-1" href={`https://www.openstreetmap.org/?mlat=${c.latitude}&mlon=${c.longitude}#map=18/${c.latitude}/${c.longitude}`} target="_blank" rel="noopener noreferrer">Open in OpenStreetMap<ExternalLink className="w-3 h-3" /></a>}>Location</SectionTitle>
      {has ? <div ref={el} className="saboot-map h-56 !cursor-grab" /> : <div className="px-5 py-3 text-[12.5px] text-ink-3 border-b border-line">No map pin was recorded for this complaint{c.demo ? ' (demonstration record)' : ''}.</div>}
      <div className="p-5">
        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-[12.5px]">
          {rows.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-ink-3">{k}</dt><dd className={v ? 'truncate' : 'text-ink-4'}>{v || 'Not available'}</dd></div>)}
          {has && <div><dt className="text-ink-3">Coordinates</dt><dd className="mono" data-testid="saved-coords">{c.latitude!.toFixed(5)}, {c.longitude!.toFixed(5)}</dd></div>}
        </dl>
        {l?.formattedAddress && <p className="text-[12px] text-ink-3 mt-3">{l.formattedAddress}</p>}
        {l && <p className="text-[11.5px] text-ink-4 mt-2">Pinned {l.source === 'device' ? 'from the reporter\'s device position' : l.source === 'search' ? 'via place search' : 'on the map'} · {fmtDate(l.selectedAt, true)}{c.category === 'Harassment hotspot' ? ' · Shown at about 100 m precision' : ''}</p>}
      </div>
    </div>
  );
}
