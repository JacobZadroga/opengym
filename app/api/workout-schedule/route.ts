import { env } from 'cloudflare:workers';
import { writeWorkoutSchedule } from '../../../lib/workout-schedule.mjs';

export function POST(request: Request) {
  const bindings = env as unknown as {
    DB: D1Database;
    WORKOUT_SCHEDULE_DIGEST?: string;
    WORKOUT_READ_GRANT?: string;
  };
  return writeWorkoutSchedule(request, bindings.DB, bindings.WORKOUT_SCHEDULE_DIGEST, bindings.WORKOUT_READ_GRANT);
}
