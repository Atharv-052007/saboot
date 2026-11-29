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

export const vArea = v.string();

export const vLocation = v.object({
  district: v.optional(v.string()),
  city: v.optional(v.string()),
  taluka: v.optional(v.string()),
  locality: v.optional(v.string()),
  formattedAddress: v.optional(v.string()),
  selectedAt: v.number(),
  source: v.union(v.literal('map'), v.literal('search'), v.literal('device')),
});

export const vVote = v.union(v.literal('FIXED'), v.literal('NOT_FIXED'));

export const vPhotoPurpose = v.union(v.literal('report'), v.literal('repair'), v.literal('demo'), v.literal('case'), v.literal('appeal'));

/** 'rejected' is kept for existing records; 'false' and 'spam' are the only classifications that count as offences. */
export const vModeration = v.union(
  v.literal('pending'), v.literal('genuine'), v.literal('duplicate'), v.literal('insufficient'),
  v.literal('false'), v.literal('spam'), v.literal('rejected'),
);
export const vPenalty = v.union(v.literal('warning'), v.literal('suspension'), v.literal('permanent_review'));

export const vXpActivity = v.union(
  v.literal('complaint_genuine'),
  v.literal('evidence_accepted'),
  v.literal('verification'),
  v.literal('explanation_helpful'),
  v.literal('repair_verified'),
  v.literal('dispute_evidence'),
  v.literal('adjustment'),
);

export const vCheck = v.object({
  code: v.union(v.literal('E1'), v.literal('E2'), v.literal('E3'), v.literal('E4')),
  label: v.string(),
  result: v.union(v.literal('PASS'), v.literal('WARN'), v.literal('FAIL'), v.literal('INFO')),
  detail: v.string(),
  matchPhotoId: v.optional(v.string()),
  matchComplaintId: v.optional(v.string()),
  distance: v.optional(v.number()),
});

export const vRewardKind = v.union(v.literal('badge'), v.literal('certificate'), v.literal('merchandise'), v.literal('discount'), v.literal('voucher'), v.literal('premium'));

export const vRedemptionStatus = v.union(v.literal('requested'), v.literal('approved'), v.literal('fulfilled'), v.literal('rejected'));

export const vChampionCategory = v.union(v.literal('contributor'), v.literal('verifier'), v.literal('impact'), v.literal('district'));
