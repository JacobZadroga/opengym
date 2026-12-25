import { heartRatePoints, validHeartRateDate } from './resting-heart-rate.js'
import { metricRowsForEntry, completedRepsOf } from './history.js'
import { currentDbLoad, entryAs } from './dumbbells.js'
import { isAssisted } from './exercises.js'
import { isSideSet, isDropSet, isRestPauseSet } from './workout-model.js'

const DAY = 86400000
const dateMinus = (d, n) => new Date(Date.parse(d) - n * DAY).toISOString().slice(0, 10)
const average = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
const within = (d, today, from, to) => d >= dateMinus(today, to) && d <= dateMinus(today, from)
const distinctDaily = (rows, today, field) => {
  const days = new Map()
  for (const row of rows || []) {
    if (!validHeartRateDate(row?.d, today) || !(row[field] > 0) || !Number.isFinite(row[field])) continue
    if (!days.has(row.d) || (row.t || 0) >= (days.get(row.d).t || 0)) days.set(row.d, row)
  }
  return [...days.values()].sort((a, b) => a.d.localeCompare(b.d))
}
const point = (d, y) => ({ d, t: Date.parse(d + 'T12:00:00'), y })

export function bodySignals(weight, measurements, today, unit) {
  const weights = distinctDaily(weight, today, 'w')
  const recent = weights.filter(e => within(e.d, today, 0, 6))
  const previous = weights.filter(e => within(e.d, today, 30, 36))
  const current = average(recent.map(e => e.w))
  const delta = recent.length >= 3 && previous.length >= 3 ? current - average(previous.map(e => e.w)) : null
  const waist = distinctDaily(measurements, today, 'waist')
  const latest = waist.at(-1)
  const earlier = waist.filter(e => within(e.d, today, 15, 36)).at(0)
  const waistDelta = latest && within(latest.d, today, 0, 14) && earlier ? latest.waist - earlier.waist : null
  const weightBand = unit === 'lb' ? 1 : .45
  return { current, count: recent.length, previousCount: previous.length, delta, latestWaist: latest, earlierWaist: earlier,
    waistDelta, steadyAndShrinking: delta != null && Math.abs(delta) < weightBand && waistDelta != null && waistDelta <= -.5,
    weightPoints: weights.filter(e => within(e.d, today, 0, 36)).map(e => point(e.d, e.w)),
    waistPoints: waist.filter(e => within(e.d, today, 0, 36)).map(e => point(e.d, e.waist)),
  }
}

export function weekHeartRate(entries, today) {
  const points = heartRatePoints(entries, 14, today)
  const recent = points.filter(p => within(p.d, today, 0, 6))
  const previous = points.filter(p => within(p.d, today, 7, 13))
  const current = average(recent.map(p => p.y))
  const prior = average(previous.map(p => p.y))
  return { current, prior, count: recent.length, previousCount: previous.length,
    delta: recent.length >= 3 && previous.length >= 3 ? current - prior : null }
}

// Compare the same repetition count in the same known lift and loading convention.
// No e1RM assumptions or mixed assistance/unilateral/intensifier modes here.
export function liftSignals(history, state, days, limit = 5) {
  const cutoff = dateMinus(history.date, days - 1)
  const lifts = []
  for (const [id, item] of history.exerciseHistory) {
    const exercise = item.records[0]?.exercise
    if (!exercise || isAssisted(exercise)) continue
    const meaning = currentDbLoad(state, id)
    const byReps = new Map()
    const sessions = new Set()
    for (const r of item.records) {
      if (r.date < cutoff || r.active || r.entry.noProg) continue
      const entry = entryAs({ ...r.entry, sets: r.sets }, meaning)
      let found = false
      for (const set of metricRowsForEntry(entry, 'reps')) {
        if (isSideSet(set) || isDropSet(set) || isRestPauseSet(set)) continue
        const reps = completedRepsOf(set)
        const weight = Number(set.w)
        if (!(reps > 0) || !(weight > 0) || !Number.isFinite(weight)) continue
        const dates = byReps.get(reps) || new Map()
        dates.set(r.date, Math.max(weight, dates.get(r.date) || 0))
        byReps.set(reps, dates)
        found = true
      }
      if (found) sessions.add(r.date)
    }
    if (!sessions.size) continue
    const comparable = [...byReps.entries()].sort((a, b) => b[1].size - a[1].size || a[0] - b[0])[0]
    const [reps, dates] = comparable
    const samples = [...dates.entries()].sort(([a], [b]) => a.localeCompare(b))
    const [fromDate, from] = samples[0], [toDate, to] = samples.at(-1)
    const enough = samples.length >= 3
    const delta = enough ? (to - from) / from : null
    lifts.push({id, exercise, reps, from, to, fromDate, toDate, sessions: sessions.size,
      comparable: samples.length, trend: delta == null ? 'limited' : delta >= .02 ? 'improving' : delta <= -.02 ? 'declining' : 'steady'})
  }
  return lifts.sort((a,b) => b.sessions - a.sessions || b.comparable - a.comparable || b.toDate.localeCompare(a.toDate) || String(a.id).localeCompare(String(b.id))).slice(0, limit)
}

export function muscleStatus(row, mode) {
  const personal = row.baselineDetails
  if (!personal || personal.confidence < .5) return 'unknown'
  if (mode === 'volume') {
    if (row.relative == null) return 'unknown'
    return row.relative < .45 ? 'red' : row.relative < .75 ? 'orange' : row.relative < 1 ? 'yellow' : 'green'
  }
  if (personal.typicalGap == null || row.daysSince == null) return 'unknown'
  const ratio = row.daysSince / Math.max(1, personal.typicalGap)
  return ratio > 1.25 ? 'red' : ratio >= .85 ? 'orange' : ratio > .4 ? 'yellow' : 'green'
}

export function nextMuscles(score, eligibleExercises) {
  return Object.entries(score).filter(([slug, row]) => !row.excluded && eligibleExercises[slug]?.length &&
    (row.neglected || ['red', 'orange'].includes(muscleStatus(row, 'recency'))))
    .sort(([slugA, a], [slugB, b]) => b.priority - a.priority || slugA.localeCompare(slugB)).slice(0, 3)
}
