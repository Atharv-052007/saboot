import { v } from 'convex/values';

export const vRole = v.union(v.literal('community'), v.literal('authority'), v.literal('admin'));

export const vStatus = v.union(
  v.literal('REPORTED'),
  v.literal('ASSIGNED'),
  v.literal('IN_PROGRESS'),
  v.literal('PENDING_VERIFICATION'),
  v.literal('VERIFIED_FIXED'),
  v.literal('NOT_VERIFIED'),
  v.literal('DISPUTED'),
);

export const vCategory = v.union(
  v.literal('Streetlight'),
  v.literal('Broken footpath'),
  v.literal('Pothole'),
  v.literal('Open drain'),
  v.literal('Unlit underpass'),
  v.literal('Harassment hotspot'),
);

export const vArea = v.union(v.literal('Kothrud'), v.literal('Shivajinagar'), v.literal('Hadapsar'), v.literal('Baner'), v.literal('Viman Nagar'));

export const vVote = v.union(v.literal('FIXED'), v.literal('NOT_FIXED'));

export const vPhotoPurpose = v.union(v.literal('report'), v.literal('repair'), v.literal('demo'));

export const vCheck = v.object({
  code: v.union(v.literal('E1'), v.literal('E2'), v.literal('E3'), v.literal('E4')),
  label: v.string(),
  result: v.union(v.literal('PASS'), v.literal('WARN'), v.literal('FAIL'), v.literal('INFO')),
  detail: v.string(),
  matchPhotoId: v.optional(v.string()),
  matchComplaintId: v.optional(v.string()),
  distance: v.optional(v.number()),
});
