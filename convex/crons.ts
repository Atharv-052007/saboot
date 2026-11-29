import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();
crons.daily('remove abandoned uploads', { hourUTC: 21, minuteUTC: 30 }, internal.storage.cleanupOrphans, {});

export default crons;
