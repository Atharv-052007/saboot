/** Pure geometry helpers shared by the browser and the Convex backend. */

export interface Geometry {
  type: 'Polygon' | 'MultiPolygon' | string;
  coordinates: unknown;
}

/** [west, south, east, north] around Maharashtra, used to bias search and bound the map. */
export const MAHARASHTRA_BBOX = [72.6, 15.6, 80.9, 22.1] as const;
export const MAHARASHTRA_CENTER: [number, number] = [19.2, 76.3];

export function validCoords(lat: unknown, lng: unknown): lat is number {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/** Ray casting on one ring of [lng, lat] pairs. */
function inRing(lng: number, lat: number, ring: number[][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygon(lng: number, lat: number, rings: number[][][]) {
  if (!rings.length || !inRing(lng, lat, rings[0])) return false;
  return !rings.slice(1).some((hole) => inRing(lng, lat, hole));
}

export function pointInGeometry(lat: number, lng: number, g: Geometry): boolean {
  if (g.type === 'Polygon') return inPolygon(lng, lat, g.coordinates as number[][][]);
  if (g.type === 'MultiPolygon') return (g.coordinates as number[][][][]).some((p) => inPolygon(lng, lat, p));
  return false;
}
