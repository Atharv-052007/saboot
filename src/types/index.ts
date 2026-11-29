export type Role = 'community' | 'authority' | 'admin';

export interface User {
  id: string;
  name: string;
  role: Role;
  /** Short label such as a ward or department. */
  affiliation: string;
  email: string;
  /** Demo identity: may only act on demo records. */
  isDemo?: boolean;
  /** Only reported to admins. */
  suspended?: boolean;
}

export type Status =
  | 'REPORTED'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'PENDING_VERIFICATION'
  | 'VERIFIED_FIXED'
  | 'NOT_VERIFIED'
  | 'DISPUTED';

export type Category =
  | 'Streetlight'
  | 'Broken footpath'
  | 'Pothole'
  | 'Open drain'
  | 'Unlit underpass'
  | 'Harassment hotspot';

/** Locality label used for area comparisons, e.g. "Kothrud". Free text since locations are map-based. */
export type Area = string;

/** Geocoded place details for a reported incident. Coordinates live on the complaint itself. */
export interface ComplaintLocation {
  district: string | null;
  city: string | null;
  taluka: string | null;
  locality: string | null;
  formattedAddress: string | null;
  /** When the reporter confirmed the pin. */
  selectedAt: string;
  /** How the pin was chosen. */
  source: 'map' | 'search' | 'device';
}

export interface Photo {
  id: string;
  /** Image source: Convex storage URL once uploaded, or a local data URL while previewing. */
  dataUrl: string;
  /** SHA-256 hex of the normalized 256x256 grayscale pixel buffer. */
  sha256: string;
  /** 64-bit average hash as a 16 char hex string. */
  aHash: string;
  /** ISO date from EXIF DateTimeOriginal, if present. */
  exifDate: string | null;
  uploadedAt: string;
  fileName: string;
  width: number;
  height: number;
  uploadedBy: string;
}

export type CheckResult = 'PASS' | 'WARN' | 'FAIL' | 'INFO';

export interface EvidenceCheck {
  code: 'E1' | 'E2' | 'E3' | 'E4';
  label: string;
  result: CheckResult;
  detail: string;
  /** Photo id of a matching photo, for duplicate checks. */
  matchPhotoId?: string;
  matchComplaintId?: string;
  distance?: number;
}

export interface RepairEvidence {
  id: string;
  photoId: string;
  notes: string;
  submittedBy: string;
  submittedAt: string;
  checks: EvidenceCheck[];
}

export type Vote = 'FIXED' | 'NOT_FIXED';

export interface Verification {
  id: string;
  complaintId: string;
  evidenceId: string;
  userId: string;
  vote: Vote;
  comment: string;
  at: string;
  /** A moderator accepted the explanation as helpful. */
  helpful?: boolean;
}

export interface TimelineEntry {
  id: string;
  at: string;
  from: Status | null;
  to: Status;
  byUserId: string;
  note: string;
}

export interface Escalation {
  id: string;
  at: string;
  byUserId: string;
  reason: string;
  level: number;
}

export interface Complaint {
  id: string;
  title: string;
  category: Category;
  description: string;
  area: Area;
  landmark: string;
  /** When the issue was observed (entered by reporter). */
  observedAt: string;
  createdAt: string;
  reporterId: string;
  anonymous: boolean;
  status: Status;
  department: string;
  assigneeId: string | null;
  assignedAt: string | null;
  slaHours: number;
  beforePhotoId: string | null;
  evidence: RepairEvidence[];
  timeline: TimelineEntry[];
  escalations: Escalation[];
  verifiedAt: string | null;
  demo: boolean;
  /** Incident pin chosen by the reporter (not the reporter's own position). */
  latitude?: number | null;
  longitude?: number | null;
  locationAccuracy?: number | null;
  district?: string | null;
  location?: ComplaintLocation | null;
  moderation?: Moderation;
  moderationNote?: string | null;
  duplicateOf?: string | null;
  /** Automated review signals; only sent to moderators. */
  reviewFlags?: string[];
  evidenceAccepted?: boolean;
  caseEvidence?: CaseEvidence[];
}

export type Moderation = 'pending' | 'genuine' | 'duplicate' | 'insufficient' | 'false' | 'spam' | 'rejected';

export interface CaseEvidence {
  id: string;
  userId: string;
  note: string;
  photoId: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  reviewNote: string | null;
  at: string;
}

export interface AppData {
  users: User[];
  complaints: Complaint[];
  photos: Record<string, Photo>;
  verifications: Verification[];
  confidence: { yes: number; no: number; answered: boolean };
}

export interface VerdictResult {
  status: Status;
  rule: string;
  reason: string;
  fixed: number;
  notFixed: number;
  lines: { kind: CheckResult; text: string }[];
}

export type Result<T = void> = { ok: true; value: T } | { ok: false; error: string };
