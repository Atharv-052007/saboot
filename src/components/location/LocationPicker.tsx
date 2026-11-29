import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { AlertTriangle, Check, Crosshair, Loader2, MapPin, Search, X } from 'lucide-react';
import { MAHARASHTRA_BBOX, MAHARASHTRA_CENTER, pointInGeometry, validCoords, type Geometry } from '../../services/geo/boundary';
import { reverseGeocode, searchPlaces, type PlaceSuggestion, type ResolvedAddress } from '../../services/geo/geocode';
import type { PinnedLocation } from '../../services/geo/pin';
import { cx } from '../../utils/format';

export type { PinnedLocation };

type AddrState = { status: 'idle' | 'loading' | 'ok' | 'empty' | 'error'; data: ResolvedAddress | null; message?: string };

const PIN = L.divIcon({
  className: '',
  html: '<div class="saboot-pin"><span></span></div>',
  iconSize: [28, 38],
  iconAnchor: [14, 36],
});

let boundaryPromise: Promise<Geometry> | null = null;
const loadBoundary = () => (boundaryPromise ??= import('../../data/maharashtra.json').then((m) => m.default as unknown as Geometry));

interface Props {
  value: PinnedLocation | null;
  onChange: (p: PinnedLocation | null) => void;
  error?: string;
}

export function LocationPicker({ value, onChange, error }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const boundary = useRef<Geometry | null>(null);
  const revAbort = useRef<AbortController | null>(null);
  const revTimer = useRef<number | undefined>();

  const [draft, setDraft] = useState<Omit<PinnedLocation, 'address' | 'selectedAt'> | null>(value);
  const [addr, setAddr] = useState<AddrState>(value ? { status: value.address ? 'ok' : 'empty', data: value.address } : { status: 'idle', data: null });
  const [inside, setInside] = useState<boolean | null>(value ? true : null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);

  const confirmed = !!value && !!draft && value.lat === draft.lat && value.lng === draft.lng;

  const place = useCallback(
    (lat: number, lng: number, source: PinnedLocation['source'], accuracy?: number) => {
      if (!validCoords(lat, lng)) return;
      const p = { lat: +lat.toFixed(6), lng: +lng.toFixed(6), source, accuracy };
      setDraft(p);
      onChange(null);
      const m = map.current!;
      if (marker.current) marker.current.setLatLng([p.lat, p.lng]);
      else {
        marker.current = L.marker([p.lat, p.lng], { icon: PIN, draggable: true, keyboard: true, title: 'Reported location' }).addTo(m);
        marker.current.on('dragend', () => {
          const ll = marker.current!.getLatLng();
          place(ll.lat, ll.lng, 'map');
        });
      }
      const isIn = boundary.current ? pointInGeometry(p.lat, p.lng, boundary.current) : null;
      setInside(isIn);
      window.clearTimeout(revTimer.current);
      revAbort.current?.abort();
      if (isIn === false) {
        setAddr({ status: 'idle', data: null });
        return;
      }
      setAddr({ status: 'loading', data: null });
      // Debounced so dragging back and forth sends one lookup, not many.
      revTimer.current = window.setTimeout(() => {
        const ctrl = new AbortController();
        revAbort.current = ctrl;
        reverseGeocode(p.lat, p.lng, ctrl.signal)
          .then((data) => {
            if (ctrl.signal.aborted) return;
            if (data.state && data.state !== 'Maharashtra') setInside(false);
            const any = data.district || data.city || data.locality || data.street || data.taluka;
            setAddr(any ? { status: 'ok', data } : { status: 'empty', data, message: 'No address is recorded for this exact spot. The coordinates will still be saved.' });
          })
          .catch((e: unknown) => {
            if ((e as Error).name === 'AbortError') return;
            setAddr({ status: 'error', data: null, message: `${(e as Error).message || 'Address lookup failed.'} You can still confirm the pinned coordinates.` });
          });
      }, 500);
    },
    [onChange],
  );

  // Map setup runs once. The map never requests the device location on its own.
  useEffect(() => {
    if (!el.current || map.current) return;
    const [w, s, e, n] = MAHARASHTRA_BBOX;
    const m = L.map(el.current, {
      center: value ? [value.lat, value.lng] : MAHARASHTRA_CENTER,
      zoom: value ? 16 : 6,
      minZoom: 5,
      maxBounds: L.latLngBounds([s - 3, w - 4], [n + 3, e + 4]),
      zoomControl: false,
      attributionControl: true,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    }).addTo(m);
    m.attributionControl.setPrefix(false);
    m.on('click', (ev: L.LeafletMouseEvent) => place(ev.latlng.lat, ev.latlng.lng, 'map'));
    map.current = m;
    if (value) {
      marker.current = L.marker([value.lat, value.lng], { icon: PIN, draggable: true, title: 'Reported location' }).addTo(m);
      marker.current.on('dragend', () => {
        const ll = marker.current!.getLatLng();
        place(ll.lat, ll.lng, 'map');
      });
    }
    loadBoundary().then((g) => {
      boundary.current = g;
      if (!map.current) return;
      const layer = L.geoJSON({ type: 'Feature', properties: {}, geometry: g } as GeoJSON.Feature, {
        interactive: false,
        style: { color: '#1F4FFF', weight: 1.5, opacity: 0.8, fillColor: '#1F4FFF', fillOpacity: 0.035 },
      }).addTo(map.current);
      if (!value) map.current.fitBounds(layer.getBounds(), { padding: [12, 12] });
    });
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      window.clearTimeout(revTimer.current);
      revAbort.current?.abort();
      m.remove();
      map.current = null;
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced search with cancellation of stale requests.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 3) {
      setResults([]);
      setSearchMsg(null);
      setSearching(false);
      return;
    }
    const ctrl = new AbortController();
    setSearching(true);
    const t = window.setTimeout(() => {
      searchPlaces(term, ctrl.signal)
        .then((r) => {
          setResults(r);
          setSearchMsg(r.length ? null : 'No matching places in Maharashtra. Try a nearby landmark or town.');
          setOpen(true);
        })
        .catch((e: unknown) => {
          if ((e as Error).name !== 'AbortError') {
            setResults([]);
            setSearchMsg((e as Error).message || 'Location search failed. You can still pick a point on the map.');
            setOpen(true);
          }
        })
        .finally(() => !ctrl.signal.aborted && setSearching(false));
    }, 400);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  function choose(r: PlaceSuggestion) {
    setOpen(false);
    setQ(r.label);
    map.current?.setView([r.lat, r.lng], 17);
    place(r.lat, r.lng, 'search');
  }

  function useDevice() {
    if (!('geolocation' in navigator)) return setSearchMsg('This browser cannot share a location.');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        map.current?.setView([p.coords.latitude, p.coords.longitude], 17);
        place(p.coords.latitude, p.coords.longitude, 'device', Math.round(p.coords.accuracy));
      },
      (e) => {
        setLocating(false);
        setSearchMsg(e.code === e.PERMISSION_DENIED ? 'Location permission was denied. Search or tap the map instead.' : 'Your position could not be determined.');
        setOpen(true);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  function confirm() {
    if (!draft || inside === false || addr.status === 'loading') return;
    onChange({ ...draft, selectedAt: new Date().toISOString(), address: addr.data });
  }

  const a = addr.data;
  const rows: [string, string | null][] = [
    ['District', a?.district ?? null],
    ['City / Town', a?.city ?? null],
    ['Taluka', a?.taluka ?? null],
    ['Locality / Area', a?.locality ?? null],
    ['Street or landmark', a?.street ?? null],
  ];

  return (
    <section aria-labelledby="pin-heading" data-testid="location-picker">
      <div className="flex flex-wrap items-end justify-between gap-2 mb-3">
        <div>
          <h2 id="pin-heading" className="text-[15px] font-semibold">Pinpoint the Problem</h2>
          <p className="text-[12.5px] text-ink-3 mt-0.5">Select the exact place where you noticed the issue. You can report problems anywhere across Maharashtra.</p>
        </div>
        <button type="button" className="btn-ghost btn-sm text-ink-3" onClick={useDevice} disabled={locating}>
          {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}I'm at the spot now
        </button>
      </div>

      <div className={cx('rounded-md border overflow-hidden bg-white', error && !value ? 'border-bad' : 'border-line-2')}>
        <div className="relative z-[500] border-b border-line">
          <Search className="w-4 h-4 text-ink-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            className="w-full h-11 pl-9 pr-9 text-[13.5px] outline-none placeholder:text-ink-4"
            placeholder="Search a city, area, street or landmark in Maharashtra..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onFocus={() => results.length && setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); if (results[0]) choose(results[0]); }
              if (e.key === 'Escape') setOpen(false);
            }}
            role="combobox"
            aria-expanded={open}
            aria-controls="place-results"
            aria-label="Search location"
            data-testid="location-search"
          />
          {searching ? <Loader2 className="w-4 h-4 text-ink-4 absolute right-3 top-1/2 -translate-y-1/2 animate-spin" /> : q && (
            <button type="button" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-4 hover:text-ink" onClick={() => { setQ(''); setResults([]); setOpen(false); }} aria-label="Clear search"><X className="w-4 h-4" /></button>
          )}
          {open && (results.length > 0 || searchMsg) && (
            <ul id="place-results" role="listbox" className="absolute left-0 right-0 top-full bg-white border-b border-x border-line-2 shadow-lg max-h-72 overflow-y-auto">
              {results.map((r) => (
                <li key={r.id}>
                  <button type="button" role="option" aria-selected="false" onClick={() => choose(r)} className="w-full text-left px-3 py-2.5 hover:bg-paper flex gap-2.5 items-start" data-testid="place-option">
                    <MapPin className="w-4 h-4 text-ink-4 mt-0.5 shrink-0" />
                    <span className="min-w-0"><span className="block text-[13px] font-medium truncate">{r.label}</span><span className="block text-[12px] text-ink-3 truncate">{r.detail}</span></span>
                  </button>
                </li>
              ))}
              {searchMsg && <li className="px-3 py-2.5 text-[12.5px] text-ink-3">{searchMsg}</li>}
            </ul>
          )}
        </div>
        <div ref={el} className="saboot-map h-[300px] sm:h-[380px]" data-testid="location-map" />
        {!draft && <div className="px-3 py-2 text-[12px] text-ink-3 border-t border-line bg-paper">Tap or click the map to drop a pin. Drag the pin to fine-tune it.</div>}
      </div>

      {draft && (
        <div className="mt-3 border border-line rounded-md bg-paper p-4" data-testid="location-details">
          {inside === false ? (
            <div className="flex gap-2 text-[13px] text-bad" data-testid="outside-warning"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />This point is outside Maharashtra. Move the pin inside the highlighted state boundary to report it.</div>
          ) : (
            <>
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-[12.5px]">
                {rows.map(([k, v]) => (
                  <div key={k} className="min-w-0"><dt className="text-ink-3">{k}</dt><dd className={cx('truncate', !v && 'text-ink-4')}>{addr.status === 'loading' ? <span className="inline-block h-3 w-20 bg-line rounded animate-pulse align-middle" /> : v ?? 'Not available'}</dd></div>
                ))}
                <div><dt className="text-ink-3">Coordinates</dt><dd className="mono" data-testid="pin-coords">{draft.lat.toFixed(5)}, {draft.lng.toFixed(5)}</dd></div>
              </dl>
              {addr.status === 'loading' && <p className="text-[12px] text-ink-3 mt-3 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" />Resolving address…</p>}
              {(addr.status === 'error' || addr.status === 'empty') && <p className="text-[12px] text-warn mt-3">{addr.message}</p>}
              {a?.formattedAddress && addr.status === 'ok' && <p className="text-[12px] text-ink-3 mt-3 line-clamp-2">{a.formattedAddress}</p>}
              {draft.source === 'device' && <p className="text-[11.5px] text-ink-4 mt-2">Pinned from your device position{draft.accuracy ? ` (±${draft.accuracy} m)` : ''}. Move the pin if the problem is elsewhere.</p>}
            </>
          )}
          <div className="flex items-center gap-3 mt-4">
            <button type="button" className={confirmed ? 'btn-secondary' : 'btn-primary'} onClick={confirm} disabled={confirmed || inside === false || addr.status === 'loading'} data-testid="confirm-location">
              {confirmed ? <><Check className="w-4 h-4 text-ok" />Location confirmed</> : 'Confirm Location'}
            </button>
            {!confirmed && inside !== false && <span className="text-[12px] text-ink-3">Confirm to attach this pin to your report.</span>}
          </div>
        </div>
      )}
      {error && !value && <div className="err">{error}</div>}
      <p className="text-[11px] text-ink-4 mt-2">Map data © OpenStreetMap contributors. Search by Photon, addresses by Nominatim. Your own position is never read unless you press "I'm at the spot now".</p>
    </section>
  );
}
