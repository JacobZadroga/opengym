import { hasCompletedWork, isSideSet, isWarmupRow } from './workout-model.js'

const DAY = 86_400_000
const day = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? Date.parse(value + 'T00:00:00Z') : NaN
const groupOf = exercise => exercise?.tg || exercise?.bp

// Rank eligible exercises by completed working sets for their target in the last 14
// calendar days; ties favor targets that have gone longest without training.
export function suggestFreestyleExercises(workouts, catalogue, available, entries, date, limit = 5, activeId = null) {
  const exercises = new Map(catalogue.map(ex => [ex.id, ex]))
  const inSession = new Set((entries || []).map(entry => entry.id))
  const trained = new Map()
  const seen = new Map()
  const today = day(date)
  if (!Number.isFinite(today)) return []
  const countWork = (entries, when, historical) => {
    for (const entry of entries || []) {
      const group = groupOf(exercises.get(entry.id))
      if (!group) continue
      const done = (entry.sets || []).filter(set => !isWarmupRow(set) &&
        (!historical && isSideSet(set)
          ? set.sides.L.done === true && set.sides.R.done === true
          : hasCompletedWork(set))).length
      if (!done) continue
      const stat = trained.get(group) || { sets: 0, latest: -Infinity }
      stat.latest = Math.max(stat.latest, when)
      if (when >= today - 13 * DAY) stat.sets += done
      trained.set(group, stat)
      if (historical) seen.set(entry.id, Math.max(seen.get(entry.id) ?? -Infinity, when))
    }
  }
  for (const workout of workouts || []) {
    if (activeId != null && workout.id === activeId) continue
    const when = day(workout.d)
    if (Number.isFinite(when) && when <= today) countWork(workout.entries, when, true)
  }
  // Current sets affect ranking without making new exercises historically eligible.
  countWork(entries, today, false)
  const ranked = available.filter(ex => seen.has(ex.id) && !inSession.has(ex.id)).sort((a, b) => {
    const A = trained.get(groupOf(a)), B = trained.get(groupOf(b))
    return A.sets - B.sets || A.latest - B.latest || seen.get(b.id) - seen.get(a.id) || a.id.localeCompare(b.id)
  })
  const groups = new Set()
  const first = [], repeat = []
  for (const ex of ranked) {
    const group = groupOf(ex)
    if (groups.has(group)) repeat.push(ex)
    else { groups.add(group); first.push(ex) }
  }
  return first.concat(repeat).slice(0, limit)
}
