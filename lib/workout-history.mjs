import { handleGym } from './gym-api.mjs';
import { validGrant } from './scoped-site-grant.mjs';
import { EXDB } from '../source-opengym/frontend/src/lib/exercises-data.js';

const builtinNames = new Map(EXDB.map(ex => [ex.id, ex.n]));
const json = (body, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});
const list = value => Array.isArray(value) ? value : [];
const text = value => typeof value === 'string' ? value.trim().slice(0, 100) : '';
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const validDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
};

function strengthSet(s) {
  return {
    weight: number(s.w),
    reps: number(s.r),
    durationSeconds: number(s.sec),
    type: text(s.type) || undefined,
    ...(list(s.drops).length ? { drops: list(s.drops).filter(Boolean).slice(0, 10).map(x => ({
      weight: number(x.w), reps: number(x.r),
    })) } : {}),
    ...(list(s.clusters).length ? { clusters: list(s.clusters).filter(Boolean).slice(0, 10).map(x => ({
      reps: number(x.r), restSeconds: number(x.restSec),
    })) } : {}),
  };
}

export async function readWorkoutHistory(request, db, serializedGrant) {
  let grant;
  try { grant = JSON.parse(serializedGrant ?? 'null'); } catch { grant = null; }
  if (!await validGrant(request, grant)) return json({ error: 'Workout reading disabled or unauthorized' }, 403);
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  const visitor = request.headers.get('oai-authenticated-user-id');
  if (visitor && visitor !== grant.uid) return json({ error: 'Workout reading disabled or unauthorized' }, 403);

  const url = new URL(request.url);
  const params = url.searchParams;
  const allowed = ['from', 'to', 'limit', 'offset', 'exercise'];
  for (const key of params.keys()) {
    if (!allowed.includes(key) || params.getAll(key).length !== 1) return json({ error: 'Invalid query parameters' }, 400);
  }
  const from = params.get('from'), to = params.get('to');
  const rawLimit = params.get('limit') ?? '10', rawOffset = params.get('offset') ?? '0';
  const limit = Number(rawLimit), offset = Number(rawOffset);
  const exercise = params.get('exercise')?.trim().toLowerCase();
  if ((from !== null && !validDate(from)) || (to !== null && !validDate(to)) ||
      (from && to && from > to) || !/^\d{1,2}$/.test(rawLimit) || limit < 1 || limit > 25 ||
      !/^\d{1,6}$/.test(rawOffset) || (params.has('exercise') && (!exercise || exercise.length > 100))) {
    return json({ error: 'Invalid date range, page size, or exercise filter' }, 400);
  }

  const source = await handleGym(new Request(new URL('/api/data', url), {
    headers: { 'oai-authenticated-user-id': grant.uid },
  }), db);
  if (!source.ok) return json({ error: 'Workout history unavailable' }, source.status);
  const { state } = await source.json();
  if (!state) return json({ error: 'Existing OpenGym profile required' }, 404);
  const customNames = new Map(list(state.customEx).filter(x => x?.id).map(x => [x.id, text(x.n)]));
  const nameOf = entry => text(customNames.get(entry.id) || builtinNames.get(entry.id) || entry.n || entry.id);
  const exerciseMatches = entry => !!entry && (!exercise ||
    text(entry.id).toLowerCase() === exercise || nameOf(entry).toLowerCase().includes(exercise));
  const matching = list(state.workouts)
    .filter(w => validDate(w?.d) && (!from || w.d >= from) && (!to || w.d <= to) &&
      (!exercise || list(w.entries).some(exerciseMatches)))
    .sort((a, b) => b.d.localeCompare(a.d) || (number(b.start) ?? 0) - (number(a.start) ?? 0));
  const page = matching.slice(offset, offset + limit);
  let detailsTruncated = false;
  const workouts = page.map(w => {
    const exercises = list(w.entries).filter(exerciseMatches);
    if (exercises.length > 30) detailsTruncated = true;
    return {
      date: w.d,
      name: text(w.name) || undefined,
      durationSeconds: number(w.start) !== undefined && number(w.end) !== undefined && w.end >= w.start
        ? Math.round((w.end - w.start) / 1000) : undefined,
      exercises: exercises.slice(0, 30).map(entry => {
        const sets = list(entry.sets).filter(s => s && typeof s === 'object' && s.done !== false);
        if (sets.length > 25 || sets.some(s => list(s.drops).length > 10 || list(s.clusters).length > 10)) detailsTruncated = true;
        return { exerciseId: text(entry.id), name: nameOf(entry), sets: sets.slice(0, 25).map(strengthSet) };
      }),
    };
  });
  const unit = state.unit === 'lb' || state.unit === 'kg' ? state.unit : null;
  return json({ unit, workouts, nextOffset: offset + page.length < matching.length ? offset + page.length : null, detailsTruncated });
}
