/**
 * OpenStreetMap-based geocoding for the browser.
 * - Search suggestions: Photon (komoot), which is designed for type-ahead search.
 * - Reverse geocoding: Nominatim, called only when a pin is placed, at most once per second
 *   per its usage policy (https://operations.osmfoundation.org/policies/nominatim/).
 * Both are free community services without availability guarantees; failures are expected and handled.
 */
import { MAHARASHTRA_BBOX } from './boundary';

export interface PlaceSuggestion {
  id: string;
  label: string;
  detail: string;
  lat: number;
  lng: number;
}

export interface ResolvedAddress {
  district: string | null;
  city: string | null;
  taluka: string | null;
  locality: string | null;
  street: string | null;
  formattedAddress: string | null;
  state: string | null;
}

const searchCache = new Map<string, PlaceSuggestion[]>();
const reverseCache = new Map<string, ResolvedAddress>();
let lastReverseAt = 0;

const tidy = (s: unknown) => (typeof s === 'string' && s.trim() ? s.trim() : null);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch that turns network failures into a readable message and keeps aborts as aborts. */
async function get(url: string, signal: AbortSignal | undefined, what: string) {
  try {
    return await fetch(url, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error(`${what} could not reach the map service. Check your connection.`);
  }
}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<PlaceSuggestion[]> {
  const q = query.trim().replace(/\s+/g, ' ');
  if (q.length < 3) return [];
  const key = q.toLowerCase();
  const hit = searchCache.get(key);
  if (hit) return hit;
  const params = new URLSearchParams({ q, limit: '10', lang: 'en', bbox: MAHARASHTRA_BBOX.join(','), lat: '19.2', lon: '76.3' });
  const res = await get(`https://photon.komoot.io/api/?${params}`, signal, 'Location search');
  if (!res.ok) throw new Error(res.status === 429 ? 'Location search is busy. Wait a moment and try again.' : 'Location search is unavailable right now.');
  const json = (await res.json()) as { features?: { geometry: { coordinates: [number, number] }; properties: Record<string, unknown> }[] };
  const seen = new Set<string>();
  const out: PlaceSuggestion[] = [];
  for (const f of json.features ?? []) {
    const p = f.properties;
    // The bounding box overlaps neighbouring states, so keep only Maharashtra results.
    if (p.state !== 'Maharashtra') continue;
    const [lng, lat] = f.geometry.coordinates;
    const label = tidy(p.name) ?? tidy(p.street) ?? 'Unnamed place';
    const detail = [p.street !== p.name ? p.street : null, p.district, p.city !== p.name ? p.city : null, p.county].map(tidy).filter(Boolean).join(', ');
    const id = `${p.osm_type}${p.osm_id}`;
    if (seen.has(id) || seen.has(`${label}|${detail}`)) continue;
    seen.add(id);
    seen.add(`${label}|${detail}`);
    out.push({ id, label, detail: detail || 'Maharashtra', lat, lng });
  }
  searchCache.set(key, out.slice(0, 6));
  return out.slice(0, 6);
}

/** Strips administrative suffixes such as "Pune District" -> "Pune". */
function clean(s: string | null, suffixes: RegExp) {
  return s ? s.replace(suffixes, '').trim() || s : null;
}

export async function reverseGeocode(lat: number, lng: number, signal?: AbortSignal): Promise<ResolvedAddress> {
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const hit = reverseCache.get(key);
  if (hit) return hit;
  const wait = 1100 - (Date.now() - lastReverseAt);
  if (wait > 0) await sleep(wait);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  lastReverseAt = Date.now();
  const params = new URLSearchParams({ format: 'jsonv2', lat: String(lat), lon: String(lng), zoom: '18', addressdetails: '1', 'accept-language': 'en' });
  const res = await get(`https://nominatim.openstreetmap.org/reverse?${params}`, signal, 'Address lookup');
  if (!res.ok) throw new Error(res.status === 429 ? 'Address lookup is rate-limited. Wait a moment and move the pin again.' : 'Address lookup is unavailable right now.');
  const json = (await res.json()) as { error?: string; display_name?: string; name?: string; address?: Record<string, string> };
  if (json.error || !json.address) {
    const empty: ResolvedAddress = { district: null, city: null, taluka: null, locality: null, street: null, formattedAddress: null, state: null };
    reverseCache.set(key, empty);
    return empty;
  }
  const a = json.address;
  const out: ResolvedAddress = {
    state: tidy(a.state),
    district: clean(tidy(a.state_district), /\s+district$/i),
    taluka: clean(tidy(a.county), /\s+(taluka|tehsil|subdistrict)$/i),
    city: tidy(a.city) ?? tidy(a.town) ?? tidy(a.village) ?? tidy(a.hamlet) ?? tidy(a.municipality),
    locality: tidy(a.suburb) ?? tidy(a.neighbourhood) ?? tidy(a.residential) ?? tidy(a.quarter) ?? tidy(a.city_district),
    street: tidy(a.road) ?? tidy(a.pedestrian) ?? tidy(a.footway) ?? tidy(json.name),
    formattedAddress: tidy(json.display_name),
  };
  reverseCache.set(key, out);
  return out;
}
