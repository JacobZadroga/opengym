import { hasCompletedWork, isWarmupRow } from './workout-model.js'

const DAY = 86_400_000
const day = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? Date.parse(value + 'T00:00:00Z') : NaN
const groupOf = exercise => exercise?.tg || exercise?.bp

// Rank eligible exercises by completed working sets for their target in the last 14
// calendar days; ties favor targets that have gone longest without training.
export function suggestFreestyleExercises(workouts, catalogue, available, entries, date, limit = 5) {
  const exercises = new Map(catalogue.map(ex => [ex.id, ex]))
  const inSession = new Set((entries || []).map(entry => entry.id))
  const trained = new Map()
  const seen = new Map()
  const today = day(date)
  if (!Number.isFinite(today)) return []
  for (const workout of workouts || []) {
    const when = day(workout.d)
    if (!Number.isFinite(when) || when > today) continue
    for (const entry of workout.entries || []) {
      const ex = exercises.get(entry.id)
      const group = groupOf(ex)
      if (!group) continue
      const done = (entry.sets || []).filter(set => !isWarmupRow(set) && hasCompletedWork(set)).length
      if (!done) continue
      const stat = trained.get(group) || { sets: 0, latest: -Infinity }
      stat.latest = Math.max(stat.latest, when)
      if (when >= today - 13 * DAY) stat.sets += done
      trained.set(group, stat)
      seen.set(entry.id, Math.max(seen.get(entry.id) ?? -Infinity, when))
    }
  }
  return available.filter(ex => seen.has(ex.id) && !inSession.has(ex.id)).sort((a, b) => {
    const A = trained.get(groupOf(a)), B = trained.get(groupOf(b))
    return A.sets - B.sets || A.latest - B.latest || seen.get(b.id) - seen.get(a.id) || a.id.localeCompare(b.id)
  }).slice(0, limit)
}
