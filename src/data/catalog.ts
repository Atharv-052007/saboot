/**
 * Pure reference data shared by the browser and the Convex backend.
 * Must not import browser-only modules.
 */
import type { Area, Category } from '../types';

export const AREAS: Area[] = ['Kothrud', 'Shivajinagar', 'Hadapsar', 'Baner', 'Viman Nagar'];
export const CATEGORIES: Category[] = ['Streetlight', 'Broken footpath', 'Pothole', 'Open drain', 'Unlit underpass', 'Harassment hotspot'];
export const DEPARTMENT_FOR: Record<Category, string> = {
  Streetlight: 'PMC Electrical',
  'Unlit underpass': 'PMC Electrical',
  'Broken footpath': 'PMC Roads',
  Pothole: 'PMC Roads',
  'Open drain': 'PMC Roads',
  'Harassment hotspot': 'Ward Safety Cell',
};
export const DEPARTMENTS = ['PMC Electrical', 'PMC Roads', 'Ward Safety Cell'] as const;
export const SLA_HOURS: Record<Category, number> = {
  Streetlight: 72, 'Unlit underpass': 72, 'Broken footpath': 168, Pothole: 120, 'Open drain': 96, 'Harassment hotspot': 48,
};
export const SYSTEM_USER = 'system';

/** Demo photo keys and the bundled files they are produced from. */
export const DEMO_PHOTOS: Record<string, string> = {
  p_footpath_b: '/demo/footpath-broken.jpg',
  p_footpath_a: '/demo/footpath-fixed.jpg',
  p_underpass_b: '/demo/underpass-dark.jpg',
  p_underpass_a: '/demo/underpass-lit.jpg',
  p_drain_b: '/demo/drain-open.jpg',
  p_drain_a: '/demo/drain-fixed.jpg',
  p_pothole_b: '/demo/pothole.jpg',
  p_pothole_a: '/demo/pothole-fixed.jpg',
};
