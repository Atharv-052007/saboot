import type { Area, Category, Role, Status } from '../../src/types';

export interface DemoUser { key: string; name: string; role: Role; affiliation: string; email: string }

export const DEMO_USERS: DemoUser[] = [
  { key: 'u_asha', name: 'Asha Kulkarni', role: 'community', affiliation: 'Kothrud resident', email: 'asha@demo.saboot' },
  { key: 'u_rohan', name: 'Rohan Deshpande', role: 'community', affiliation: 'Shivajinagar resident', email: 'rohan@demo.saboot' },
  { key: 'u_meera', name: 'Meera Joshi', role: 'community', affiliation: 'Student, FC Road', email: 'meera@demo.saboot' },
  { key: 'u_kabir', name: 'Kabir Shaikh', role: 'community', affiliation: 'Hadapsar resident', email: 'kabir@demo.saboot' },
  { key: 'u_sana', name: 'Sana Patel', role: 'community', affiliation: 'Baner commuter', email: 'sana@demo.saboot' },
  { key: 'u_pmc_elec', name: 'Vikram Rao', role: 'authority', affiliation: 'PMC Electrical', email: 'electrical@demo.saboot' },
  { key: 'u_pmc_roads', name: 'Neha Iyer', role: 'authority', affiliation: 'PMC Roads', email: 'roads@demo.saboot' },
  { key: 'u_admin', name: 'Platform Admin', role: 'admin', affiliation: 'SABOOT operations', email: 'admin@demo.saboot' },
];

export interface Spec {
  code: string;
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

/** Fictional demonstration records. Every complaint created from these is flagged demo = true. */
export const SPECS: Spec[] = [
  { code: 'SB-1001', title: 'Two streetlights dead near bus stop', category: 'Streetlight', area: 'Kothrud', landmark: 'Karve Road, opp. Kothrud depot stop', description: 'Both poles next to the bus shelter have been dark for a week. The stretch is used by students returning after 9 pm.', reporter: 'u_meera', daysAgo: 1, path: ['REPORTED'], before: 'p_underpass_b' },
  { code: 'SB-1002', title: 'Footpath slabs missing outside school', category: 'Broken footpath', area: 'Shivajinagar', landmark: 'Model Colony, lane 3', description: 'Three slabs are missing and the gap is hidden after dark. Pedestrians are forced onto the road.', reporter: 'u_kabir', daysAgo: 9, path: ['REPORTED', 'ASSIGNED'], before: 'p_footpath_b' },
  { code: 'SB-1003', title: 'Deep pothole at underpass exit', category: 'Pothole', area: 'Hadapsar', landmark: 'Magarpatta underpass, east exit', description: 'Two-wheelers swerve into the walking lane to avoid it. Filled with water after rain.', reporter: 'u_sana', daysAgo: 3, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS'], before: 'p_pothole_b' },
  { code: 'SB-1004', title: 'Pedestrian underpass completely unlit', category: 'Unlit underpass', area: 'Kothrud', landmark: 'Paud Road pedestrian underpass', description: 'All tube lights inside the underpass are off. Women avoid it after sunset and cross the highway instead.', reporter: 'u_asha', daysAgo: 6, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION'], before: 'p_underpass_b', after: 'p_underpass_a', notes: 'Replaced 6 tube fittings with LED battens and repaired the feeder cable.' },
  { code: 'SB-1005', title: 'Broken footpath near railway station', category: 'Broken footpath', area: 'Shivajinagar', landmark: 'Station Road, gate 2', description: 'Uneven broken paving with exposed rebar near the station gate.', reporter: 'u_rohan', daysAgo: 21, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'VERIFIED_FIXED'], before: 'p_footpath_b', after: 'p_footpath_a', notes: 'Relaid 14 m of paver blocks and installed a bollard.', votes: [['u_meera', 'FIXED', 'Walked it this morning, new paving is even.'], ['u_kabir', 'FIXED', 'Fixed. The rebar is gone.']] },
  { code: 'SB-1006', title: 'Open drain beside walking path', category: 'Open drain', area: 'Hadapsar', landmark: 'Sasane Nagar, near the temple', description: 'Uncovered drain right next to the path with no barrier. Very hard to see at night.', reporter: 'u_asha', daysAgo: 18, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'DISPUTED'], before: 'p_drain_b', after: 'p_drain_a', notes: 'Installed precast covers over the full drain length.', votes: [['u_sana', 'FIXED', 'Covers look installed near the temple.'], ['u_rohan', 'NOT_FIXED', 'Only the first stretch is covered; about 20 m further down is still open.']], escalate: 'Verifiers disagree about coverage. Requesting a joint site inspection.' },
  { code: 'SB-1007', title: 'Pothole cluster on service road', category: 'Pothole', area: 'Baner', landmark: 'Baner–Balewadi service road', description: 'Several potholes in a row, forcing walkers into traffic.', reporter: 'u_kabir', daysAgo: 25, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'NOT_VERIFIED'], before: 'p_pothole_b', after: 'p_pothole_a', notes: 'Patched with cold mix.', votes: [['u_asha', 'NOT_FIXED', 'Patch already broke apart after rain.'], ['u_meera', 'NOT_FIXED', 'Still broken, two potholes reopened.']], escalate: 'Repair failed community verification twice. Needs a permanent resurfacing.' },
  { code: 'SB-1008', title: 'Streetlight flickering at lane entrance', category: 'Streetlight', area: 'Kothrud', landmark: 'Mayur Colony, lane 2', description: 'Light flickers and goes off for long stretches.', reporter: 'u_sana', daysAgo: 12, path: ['REPORTED', 'ASSIGNED'] },
  { code: 'SB-0990', title: 'Streetlight out near park gate', category: 'Streetlight', area: 'Kothrud', landmark: 'Dahanukar Colony park', description: 'Gate light off for two weeks.', reporter: 'u_rohan', daysAgo: 40, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'VERIFIED_FIXED'], votes: [['u_asha', 'FIXED', ''], ['u_kabir', 'FIXED', '']] },
  { code: 'SB-0991', title: 'Feels unsafe near closed shops at night', category: 'Harassment hotspot', area: 'Kothrud', landmark: 'Ideal Colony back lane', description: 'Groups loiter here after 10 pm and pass comments.', reporter: 'u_meera', anonymous: true, daysAgo: 5, path: ['REPORTED'] },
  { code: 'SB-0992', title: 'Lights off along canal road', category: 'Streetlight', area: 'Kothrud', landmark: 'Canal Road stretch', description: 'Six poles dark.', reporter: 'u_kabir', daysAgo: 30, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'VERIFIED_FIXED'], votes: [['u_sana', 'FIXED', ''], ['u_meera', 'FIXED', '']] },
  { code: 'SB-0993', title: 'Old report: lamp post leaning', category: 'Streetlight', area: 'Kothrud', landmark: 'Karishma Society', description: 'Leaning post with no light.', reporter: 'u_asha', daysAgo: 120, path: ['REPORTED'] },
  { code: 'SB-0994', title: 'Bus stop dark after 8 pm', category: 'Streetlight', area: 'Viman Nagar', landmark: 'Datta Mandir chowk stop', description: 'Single light at the stop is dead.', reporter: 'u_sana', daysAgo: 15, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'VERIFIED_FIXED'], votes: [['u_rohan', 'FIXED', ''], ['u_kabir', 'FIXED', '']] },
  { code: 'SB-0995', title: 'Uneven footpath outside college', category: 'Broken footpath', area: 'Shivajinagar', landmark: 'FC Road, near college gate', description: 'Tiles uprooted by tree roots.', reporter: 'u_meera', daysAgo: 4, path: ['REPORTED'] },
  { code: 'SB-0996', title: 'Drain cover missing on main road', category: 'Open drain', area: 'Baner', landmark: 'Baner Road, near the petrol pump', description: 'Cover missing in the walking lane.', reporter: 'u_rohan', daysAgo: 7, path: ['REPORTED', 'ASSIGNED', 'IN_PROGRESS'] },
  { code: 'SB-0997', title: 'Underpass light fixtures broken', category: 'Unlit underpass', area: 'Hadapsar', landmark: 'Hadapsar railway underpass', description: 'Fixtures smashed.', reporter: 'u_meera', daysAgo: 10, path: ['REPORTED', 'ASSIGNED'] },
];
