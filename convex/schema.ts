import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
import { authTables } from '@convex-dev/auth/server';
import { vArea, vCategory, vCheck, vLocation, vPhotoPurpose, vRole, vStatus, vVote } from './lib/validators';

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
    demo: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_code', ['code'])
    .index('by_createdAt', ['createdAt'])
    .index('by_demo', ['demo'])
    .index('by_district', ['district'])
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

  rateLimits: defineTable({ key: v.string(), windowStart: v.number(), count: v.number() }).index('by_key', ['key']),
});
