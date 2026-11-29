import type { AppData, Area, Category, Complaint, Photo, Status, TimelineEntry, User, Verification } from '../types';
import { processUrl } from '../services/hashing/image';
import { evidenceChecks } from '../services/evidence/checks';
import { DATA_VERSION } from '../services/storage/local';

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
export const SLA_HOURS: Record<Category, number> = {
  Streetlight: 72, 'Unlit underpass': 72, 'Broken footpath': 168, Pothole: 120, 'Open drain': 96, 'Harassment hotspot': 48,
};

export const USERS: User[] = [
  { id: 'u_asha', name: 'Asha Kulkarni', role: 'community', affiliation: 'Kothrud resident', email: 'asha@demo.saboot' },
  { id: 'u_rohan', name: 'Rohan Deshpande', role: 'community', affiliation: 'Shivajinagar resident', email: 'rohan@demo.saboot' },
  { id: 'u_meera', name: 'Meera Joshi', role: 'community', affiliation: 'Student, FC Road', email: 'meera@demo.saboot' },
  { id: 'u_kabir', name: 'Kabir Shaikh', role: 'community', affiliation: 'Hadapsar resident', email: 'kabir@demo.saboot' },
  { id: 'u_sana', name: 'Sana Patel', role: 'community', affiliation: 'Baner commuter', email: 'sana@demo.saboot' },
  { id: 'u_pmc_elec', name: 'Vikram Rao', role: 'authority', affiliation: 'PMC Electrical', email: 'electrical@demo.saboot' },
  { id: 'u_pmc_roads', name: 'Neha Iyer', role: 'authority', affiliation: 'PMC Roads', email: 'roads@demo.saboot' },
  { id: 'u_admin', name: 'Platform Admin', role: 'admin', affiliation: 'SABOOT operations', email: 'admin@demo.saboot' },
];
export const DEMO_PASSWORD = 'demo123';
export const SYSTEM_USER = 'system';

export function authorityFor(dept: string) {
  return USERS.find((u) => u.role === 'authority' && u.affiliation === dept)?.id ?? null;
}

const H = 3600_000;
const D = 24 * H;

const DEMO_PHOTOS: Record<string, string> = {
  p_footpath_b: '/demo/footpath-broken.jpg',
  p_footpath_a: '/demo/footpath-fixed.jpg',
  p_underpass_b: '/demo/underpass-dark.jpg',
  p_underpass_a: '/demo/underpass-lit.jpg',
  p_drain_b: '/demo/drain-open.jpg',
  p_drain_a: '/demo/drain-fixed.jpg',
  p_pothole_b: '/demo/pothole.jpg',
  p_pothole_a: '/demo/pothole-fixed.jpg',
};

interface Spec {
  id: string;
  title: string;
  category: Category;
  area: Area;
  landmark: string;
  description: string;
  reporter: string;
  anonymous?: boolean;
  daysAgo: number;
  path: Status[];
  before?: string;
  after?: string;
  notes?: string;
  votes?: [string, 'FIXED' | 'NOT_FIXED', string][];
  escalate?: string;
}

const SPECS: Spec[] = [
  { id: 'SB-1001', title: 'Two streetlights dead near bus stop', category: 'Streetlight', area: 'Kothrud', landmark: 'Karve Road, opp. Kothrud depot stop', description: 'Both poles next to the bus shelter have been dark for a week. The stretch is used by students returning after 9 pm.', reporter: 'u_meera', daysAgo: 1, path: ['REPORTED'], before: 'p_underpass_b' },
  { id: 'SB-1002', title: 'Footpath slabs missing outside school', category: 'Broken footpath', area: 'Shivajinagar', landmark: 'Model Colony, lane 3', description: 'Three slabs are missing and the gap is hidden after dark. Pedestrians are forced onto the road.', reporter: 'u_kabir', daysAgo: 9, path: ['REPORTED', 'ASSIGNED'], before: 'p_footpath_b' },
  { id: 'SB-1003', title: 'Deep pothole at underpass exit', category: 'Pothole', area: 'Hadapsar', landmark: 'Magarpatta underpass, east exit', description: 'Two-wheelers swerve into the walking lane to avoid it. Filled with water after rain.', reporter: 'u_sana', daysAgo: 3, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS'], before: 'p_pothole_b' },
  { id: 'SB-1004', title: 'Pedestrian underpass completely unlit', category: 'Unlit underpass', area: 'Kothrud', landmark: 'Paud Road pedestrian underpass', description: 'All tube lights inside the underpass are off. Women avoid it after sunset and cross the highway instead.', reporter: 'u_asha', daysAgo: 6, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION'], before: 'p_underpass_b', after: 'p_underpass_a', notes: 'Replaced 6 tube fittings with LED battens and repaired the feeder cable.' },
  { id: 'SB-1005', title: 'Broken footpath near railway station', category: 'Broken footpath', area: 'Shivajinagar', landmark: 'Station Road, gate 2', description: 'Uneven broken paving with exposed rebar near the station gate.', reporter: 'u_rohan', daysAgo: 21, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'VERIFIED_FIXED'], before: 'p_footpath_b', after: 'p_footpath_a', notes: 'Relaid 14 m of paver blocks and installed a bollard.', votes: [['u_meera', 'FIXED', 'Walked it this morning, new paving is even.'], ['u_kabir', 'FIXED', 'Fixed. The rebar is gone.']] },
  { id: 'SB-1006', title: 'Open drain beside walking path', category: 'Open drain', area: 'Hadapsar', landmark: 'Sasane Nagar, near the temple', description: 'Uncovered drain right next to the path with no barrier. Very hard to see at night.', reporter: 'u_asha', daysAgo: 18, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'DISPUTED'], before: 'p_drain_b', after: 'p_drain_a', notes: 'Installed precast covers over the full drain length.', votes: [['u_sana', 'FIXED', 'Covers look installed near the temple.'], ['u_rohan', 'NOT_FIXED', 'Only the first stretch is covered; about 20 m further down is still open.']], escalate: 'Verifiers disagree about coverage. Requesting a joint site inspection.' },
  { id: 'SB-1007', title: 'Pothole cluster on service road', category: 'Pothole', area: 'Baner', landmark: 'Baner–Balewadi service road', description: 'Several potholes in a row, forcing walkers into traffic.', reporter: 'u_kabir', daysAgo: 25, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'NOT_VERIFIED'], before: 'p_pothole_b', after: 'p_pothole_a', notes: 'Patched with cold mix.', votes: [['u_asha', 'NOT_FIXED', 'Patch already broke apart after rain.'], ['u_meera', 'NOT_FIXED', 'Still broken, two potholes reopened.']], escalate: 'Repair failed community verification twice. Needs a permanent resurfacing.' },
  { id: 'SB-1008', title: 'Streetlight flickering at lane entrance', category: 'Streetlight', area: 'Kothrud', landmark: 'Mayur Colony, lane 2', description: 'Light flickers and goes off for long stretches.', reporter: 'u_sana', daysAgo: 12, path: ['REPORTED', 'ASSIGNED'] },
  // Lightweight area-insight records (no photos).
  { id: 'SB-0990', title: 'Streetlight out near park gate', category: 'Streetlight', area: 'Kothrud', landmark: 'Dahanukar Colony park', description: 'Gate light off for two weeks.', reporter: 'u_rohan', daysAgo: 40, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'VERIFIED_FIXED'], votes: [['u_asha', 'FIXED', ''], ['u_kabir', 'FIXED', '']] },
  { id: 'SB-0991', title: 'Feels unsafe near closed shops at night', category: 'Harassment hotspot', area: 'Kothrud', landmark: 'Ideal Colony back lane', description: 'Groups loiter here after 10 pm and pass comments.', reporter: 'u_meera', anonymous: true, daysAgo: 5, path: ['REPORTED'] },
  { id: 'SB-0992', title: 'Lights off along canal road', category: 'Streetlight', area: 'Kothrud', landmark: 'Canal Road stretch', description: 'Six poles dark.', reporter: 'u_kabir', daysAgo: 30, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'VERIFIED_FIXED'], votes: [['u_sana', 'FIXED', ''], ['u_meera', 'FIXED', '']] },
  { id: 'SB-0993', title: 'Old report: lamp post leaning', category: 'Streetlight', area: 'Kothrud', landmark: 'Karishma Society', description: 'Leaning post with no light.', reporter: 'u_asha', daysAgo: 120, path: ['REPORTED'] },
  { id: 'SB-0994', title: 'Bus stop dark after 8 pm', category: 'Streetlight', area: 'Viman Nagar', landmark: 'Datta Mandir chowk stop', description: 'Single light at the stop is dead.', reporter: 'u_sana', daysAgo: 15, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'VERIFIED_FIXED'], votes: [['u_rohan', 'FIXED', ''], ['u_kabir', 'FIXED', '']] },
  { id: 'SB-0995', title: 'Uneven footpath outside college', category: 'Broken footpath', area: 'Shivajinagar', landmark: 'FC Road, near college gate', description: 'Tiles uprooted by tree roots.', reporter: 'u_meera', daysAgo: 4, path: ['REPORTED'] },
  { id: 'SB-0996', title: 'Drain cover missing on main road', category: 'Open drain', area: 'Baner', landmark: 'Baner Road, near the petrol pump', description: 'Cover missing in the walking lane.', reporter: 'u_rohan', daysAgo: 7, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS'] },
  { id: 'SB-0997', title: 'Underpass light fixtures broken', category: 'Unlit underpass', area: 'Hadapsar', landmark: 'Hadapsar railway underpass', description: 'Fixtures smashed.', reporter: 'u_meera', daysAgo: 10, path: ['REPORTED', 'ASSIGNED'] },
];

function at(daysAgo: number, offsetH: number, now: number) {
  return new Date(now - daysAgo * D + offsetH * H).toISOString();
}

/** Builds the demo dataset. Photo hashes and evidence checks are computed, never hand-written. */
export async function buildSeed(): Promise<AppData> {
  const now = Date.now();
  const photos: Record<string, Photo> = {};
  const results = await Promise.allSettled(
    Object.entries(DEMO_PHOTOS).map(async ([id, url]) => [id, await processUrl(url, id, SYSTEM_USER, new Date(now).toISOString())] as const),
  );
  for (const r of results) if (r.status === 'fulfilled') photos[r.value[0]] = r.value[1];

  const complaints: Complaint[] = [];
  const verifications: Verification[] = [];

  for (const s of SPECS) {
    const createdAt = at(s.daysAgo, 0, now);
    const dept = DEPARTMENT_FOR[s.category];
    const authority = authorityFor(dept) ?? 'u_pmc_roads';
    const c: Complaint = {
      id: s.id, title: s.title, category: s.category, description: s.description, area: s.area, landmark: s.landmark,
      observedAt: at(s.daysAgo, -3, now), createdAt, reporterId: s.reporter, anonymous: !!s.anonymous, status: 'REPORTED',
      department: dept, assigneeId: null, assignedAt: null, slaHours: SLA_HOURS[s.category],
      beforePhotoId: s.before && photos[s.before] ? s.before : null, evidence: [], timeline: [], escalations: [], verifiedAt: null, demo: true,
    };
    const timeline: TimelineEntry[] = [];
    const push = (from: Status | null, to: Status, by: string, note: string, when: string) =>
      timeline.push({ id: `${s.id}-t${timeline.length}`, at: when, from, to, byUserId: by, note });

    push(null, 'REPORTED', s.reporter, 'Complaint submitted by a community member.', createdAt);
    let prev: Status = 'REPORTED';
    s.path.slice(1).forEach((st, i) => {
      const when = at(s.daysAgo, 6 + i * 20, now);
      if (st === 'ASSIGNED') {
        c.assigneeId = authority;
        c.assignedAt = when;
        push(prev, st, authority, `Accepted by ${dept}.`, when);
      } else if (st === 'IN_PROGRESS') push(prev, st, authority, 'Work crew scheduled.', when);
      else if (st === 'PENDING_VERIFICATION') {
        const pid = s.after && photos[s.after] ? s.after : null;
        const evId = `${s.id}-ev1`;
        const ev = { id: evId, photoId: pid ?? '', notes: s.notes ?? 'Repair completed.', submittedBy: authority, submittedAt: when, checks: [] as Complaint['evidence'][number]['checks'] };
        c.evidence.push(ev);
        push(prev, st, authority, `Repair evidence submitted: ${ev.notes}`, when);
        (s.votes ?? []).forEach(([uid, vote, comment], k) =>
          verifications.push({ id: `${s.id}-v${k}`, complaintId: s.id, evidenceId: evId, userId: uid, vote, comment, at: at(s.daysAgo, 30 + i * 20 + k * 4, now) }),
        );
      } else {
        const when2 = at(s.daysAgo, 38 + i * 20, now);
        push(prev, st, SYSTEM_USER, 'Verdict calculated from two independent community verifications.', when2);
        if (st === 'VERIFIED_FIXED') c.verifiedAt = when2;
      }
      prev = st;
    });
    c.status = prev;
    c.timeline = timeline;
    if (s.escalate) c.escalations.push({ id: `${s.id}-x1`, at: at(s.daysAgo, 60, now), byUserId: s.reporter, reason: s.escalate, level: 1 });
    complaints.push(c);
  }

  // Compute evidence checks after all photos exist, in submission order.
  for (const c of complaints)
    for (const ev of c.evidence) {
      const p = photos[ev.photoId];
      ev.checks = p ? evidenceChecks(p, c, complaints, photos) : [{ code: 'E4', label: 'Photo', result: 'WARN', detail: 'Demo record without a stored repair photo.' }];
    }

  return { version: DATA_VERSION, users: USERS, complaints, photos, verifications, confidence: { yes: 7, no: 2 }, seededAt: new Date(now).toISOString() };
}
