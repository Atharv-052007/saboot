import type { ResolvedAddress } from './geocode';

/** An incident location confirmed by the reporter on the map. */
export interface PinnedLocation {
  lat: number;
  lng: number;
  accuracy?: number;
  source: 'map' | 'search' | 'device';
  selectedAt: string;
  address: ResolvedAddress | null;
}

/** Best short label for area comparisons, falling back to coordinates when nothing resolved. */
export function areaLabel(p: PinnedLocation) {
  const a = p.address;
  return a?.locality ?? a?.city ?? a?.taluka ?? a?.district ?? `${p.lat.toFixed(3)}, ${p.lng.toFixed(3)}`;
}
