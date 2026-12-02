import { env } from 'cloudflare:workers';
import { readWorkoutHistory } from '../../../lib/workout-history.mjs';

export function GET(request: Request) {
  const bindings = env as unknown as {DB: D1Database; WORKOUT_READ_GRANT?: string};
  return readWorkoutHistory(request, bindings.DB, bindings.WORKOUT_READ_GRANT);
}
