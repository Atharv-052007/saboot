import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
import { authTables } from '@convex-dev/auth/server';
import { vArea, vCategory, vChampionCategory, vCheck, vLocation, vPhotoPurpose, vRedemptionStatus, vRewardKind, vRole, vStatus, vVote, vXpActivity } from './lib/validators';

export default defineSchema({
  ...authTables,

  // Extends the Convex Auth users table. Role fields are only ever written by server code.
  users: defineTable({
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    email: v.optional(v.string()),
    emailVerificationTime: v.optional(v.number()),
    phone: v.optional(v.string()),
    phoneVerificationTime: v.optional(v.number()),
    isAnonymous: v.optional(v.boolean()),
    role: v.optional(vRole),
    affiliation: v.optional(v.string()),
    accountStatus: v.optional(v.union(v.literal('active'), v.literal('suspended'))),
    isDemo: v.optional(v.boolean()),
    demoKey: v.optional(v.string()),
    profileCreatedAt: v.optional(v.number()),
    /** Admin hold: XP stays visible but cannot be used to redeem rewards. */
    rewardsHold: v.optional(v.boolean()),
    rewardsHoldReason: v.optional(v.string()),
  })
    .index('email', ['email'])
    .index('by_demoKey', ['demoKey'])
    .index('by_isDemo', ['isDemo']),

  complaints: defineTable({
    code: v.string(),
    title: v.string(),
    description: v.string(),
    category: vCategory,
    area: vArea,
    district: v.optional(v.string()),
    landmark: v.string(),
    latitude: v.optional(v.number()),
    longitude: v.optional(v.number()),
    locationAccuracy: v.optional(v.number()),
    location: v.optional(vLocation),
    observedAt: v.number(),
    reporterId: v.id('users'),
    anonymous: v.boolean(),
    beforePhotoId: v.optional(v.id('photos')),
    status: vStatus,
    department: v.string(),
    assigneeId: v.optional(v.id('users')),
    assignedAt: v.optional(v.number()),
    slaHours: v.number(),
    verifiedAt: v.optional(v.number()),
    /** Moderation: a complaint earns reporter XP only once marked genuine. */
    moderation: v.optional(v.union(v.literal('pending'), v.literal('genuine'), v.literal('rejected'))),
    moderatedBy: v.optional(v.union(v.id('users'), v.literal('system'))),
    moderatedAt: v.optional(v.number()),
    moderationNote: v.optional(v.string()),
    evidenceAccepted: v.optional(v.boolean()),
    demo: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_code', ['code'])
    .index('by_createdAt', ['createdAt'])
    .index('by_demo', ['demo'])
    .index('by_district', ['district'])
    .index('by_reporter', ['reporterId'])
    .index('by_beforePhoto', ['beforePhotoId']),

  photos: defineTable({
    storageId: v.id('_storage'),
    /** SHA-256 of normalized pixels, computed in the uploading browser. */
    sha256: v.string(),
    /** SHA-256 of the stored file bytes, computed by Convex storage. */
    fileSha256: v.string(),
    aHash: v.string(),
    exifDate: v.optional(v.number()),
    fileName: v.string(),
    width: v.number(),
    height: v.number(),
    contentType: v.string(),
    size: v.number(),
    purpose: vPhotoPurpose,
    uploadedBy: v.id('users'),
    uploadedAt: v.number(),
    /** True once referenced by a complaint or evidence; only attached photos are compared. */
    attached: v.boolean(),
    demo: v.boolean(),
  })
    .index('by_storage', ['storageId'])
    .index('by_attached', ['attached'])
    .index('by_demo', ['demo']),

  evidence: defineTable({
    complaintId: v.id('complaints'),
    photoId: v.optional(v.id('photos')),
    notes: v.string(),
    submittedBy: v.id('users'),
    checks: v.array(vCheck),
    round: v.number(),
    submittedAt: v.number(),
  })
    .index('by_complaint', ['complaintId'])
    .index('by_photo', ['photoId']),

  verifications: defineTable({
    complaintId: v.id('complaints'),
    evidenceId: v.id('evidence'),
    verifierId: v.id('users'),
    verdict: vVote,
    explanation: v.string(),
    at: v.number(),
    /** Set when a moderator accepts the explanation as genuinely useful. */
    helpfulBy: v.optional(v.id('users')),
    helpfulAt: v.optional(v.number()),
  })
    .index('by_complaint', ['complaintId'])
    .index('by_evidence', ['evidenceId'])
    .index('by_evidence_verifier', ['evidenceId', 'verifierId'])
    .index('by_verifier', ['verifierId']),

  escalations: defineTable({
    complaintId: v.id('complaints'),
    byUserId: v.id('users'),
    reason: v.string(),
    level: v.number(),
    at: v.number(),
  }).index('by_complaint', ['complaintId']),

  /** Append-only history. Status changes double as the complaint timeline. */
  auditLogs: defineTable({
    actorId: v.union(v.id('users'), v.literal('system')),
    action: v.string(),
    complaintId: v.optional(v.id('complaints')),
    previousState: v.optional(vStatus),
    newState: v.optional(vStatus),
    note: v.string(),
    at: v.number(),
  })
    .index('by_complaint', ['complaintId'])
    .index('by_action', ['action']),

  feedback: defineTable({ userId: v.id('users'), helpful: v.boolean(), at: v.number() }).index('by_user', ['userId']),

  counters: defineTable({ name: v.string(), value: v.number() }).index('by_name', ['name']),

  // ---------- rewards ----------
  rewards: defineTable({
    name: v.string(),
    milestone: v.string(),
    description: v.string(),
    kind: vRewardKind,
    xpRequired: v.number(),
    /** Digital rewards are delivered by SABOOT itself; everything else needs admin approval. */
    automatic: v.boolean(),
    active: v.boolean(),
    /** Remaining units; undefined means not limited (digital rewards only). */
    inventory: v.optional(v.number()),
    validFrom: v.optional(v.number()),
    validUntil: v.optional(v.number()),
    maxPerUser: v.number(),
    /** XP is only deducted when this is explicitly configured. */
    deductXp: v.boolean(),
    xpCost: v.number(),
    sponsorId: v.optional(v.id('sponsors')),
    sortOrder: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index('by_sort', ['sortOrder']),

  sponsors: defineTable({
    name: v.string(),
    contactName: v.optional(v.string()),
    contactEmail: v.optional(v.string()),
    agreement: v.string(),
    status: v.union(v.literal('active'), v.literal('inactive')),
    createdAt: v.number(),
  }),

  redemptions: defineTable({
    rewardId: v.id('rewards'),
    userId: v.id('users'),
    status: vRedemptionStatus,
    xpAtRequest: v.number(),
    xpCharged: v.number(),
    /** Contact or delivery note from the member; visible to admins only. */
    deliveryNote: v.optional(v.string()),
    certificateCode: v.optional(v.string()),
    requestedAt: v.number(),
    decidedAt: v.optional(v.number()),
    decidedBy: v.optional(v.id('users')),
    decisionNote: v.optional(v.string()),
    fulfilledAt: v.optional(v.number()),
    fulfilledBy: v.optional(v.id('users')),
    fulfilmentNote: v.optional(v.string()),
    demo: v.boolean(),
  })
    .index('by_user', ['userId'])
    .index('by_reward_user', ['rewardId', 'userId'])
    .index('by_status', ['status']),

  xpAdjustments: defineTable({ userId: v.id('users'), amount: v.number(), reason: v.string(), byAdmin: v.id('users'), at: v.number() }).index('by_user', ['userId']),

  /**
   * Append-only XP ledger. `key` is a unique event ID (e.g. "verify:<evidenceId>:<userId>") so the same
   * activity can never be credited twice. Corrections are separate reversal rows, never edits.
   */
  xpEvents: defineTable({
    userId: v.id('users'),
    key: v.string(),
    activity: vXpActivity,
    xp: v.number(),
    reason: v.string(),
    complaintId: v.optional(v.id('complaints')),
    complaintCode: v.optional(v.string()),
    actorId: v.union(v.id('users'), v.literal('system')),
    reversalOf: v.optional(v.id('xpEvents')),
    at: v.number(),
  })
    .index('by_key', ['key'])
    .index('by_user', ['userId'])
    .index('by_complaint', ['complaintId']),

  notifications: defineTable({
    userId: v.id('users'),
    kind: v.union(v.literal('xp'), v.literal('level'), v.literal('milestone'), v.literal('achievement')),
    title: v.string(),
    body: v.string(),
    read: v.boolean(),
    at: v.number(),
  }).index('by_user', ['userId']),

  /** Additional evidence submitted by community members on disputed or unverified closures. */
  caseEvidence: defineTable({
    complaintId: v.id('complaints'),
    userId: v.id('users'),
    note: v.string(),
    photoId: v.optional(v.id('photos')),
    status: v.union(v.literal('pending'), v.literal('accepted'), v.literal('rejected')),
    reviewedBy: v.optional(v.id('users')),
    reviewedAt: v.optional(v.number()),
    reviewNote: v.optional(v.string()),
    at: v.number(),
  })
    .index('by_complaint', ['complaintId'])
    .index('by_user', ['userId']),

  champions: defineTable({
    month: v.string(),
    category: vChampionCategory,
    district: v.optional(v.string()),
    userId: v.id('users'),
    score: v.number(),
    approvedBy: v.id('users'),
    approvedAt: v.number(),
    demo: v.boolean(),
  }).index('by_month', ['month']),

  rateLimits: defineTable({ key: v.string(), windowStart: v.number(), count: v.number() }).index('by_key', ['key']),
});
