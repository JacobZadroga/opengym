import { bestSetOf, formulaOf } from './onerm.js'
import { currentDbLoad, entryAs } from './dumbbells.js'
import { MUSCLES } from './muscles.js'

const MIN_SESSIONS = 3
const CHANGE_CAP = 0.35

// Comparable per-exercise estimates are normalized to their own starting level.
// Use medians at both ends, cap outliers, and give stronger evidence more weight.
const median = values => {
  const sorted = values.slice().sort((a, b) => a - b)
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2
}
const changeOf = (value, base) => Math.max(-CHANGE_CAP, Math.min(CHANGE_CAP, value / base - 1))
const point = (d, y) => ({ d, t: Date.parse(d + 'T12:00:00'), y })

export function musclePerformance(history, state, { startDate, endDate } = {}) {
  const out = Object.fromEntries(MUSCLES.map(m => [m, { exercises: [], points: [], change: null }]))
  const formula = formulaOf(state)
  for (const [id, exercise] of history.exerciseHistory) {
    const days = new Map()
    const weights = {}
    const as = currentDbLoad(state, id)
    for (const item of exercise.records) {
      if (item.active || (startDate && item.date < startDate) || (endDate && item.date > endDate)) continue
      const entry = { ...item.entry, id, sets: item.sets }
      const normalized = entryAs(entry, as)
      const best = bestSetOf(normalized, formula)
      const value = best?.est
      if (!(value > 0)) continue
      days.set(item.date, Math.max(days.get(item.date) || 0, value))
      for (const [m, c] of Object.entries(item.contributions)) {
        const weight = c.effective / Math.max(1, item.workingSets ?? item.sets.length)
        weights[m] = Math.max(weights[m] || 0, weight)
      }
    }
    if (days.size < MIN_SESSIONS) continue
    const observed = [...days.entries()].sort(([a], [b]) => a.localeCompare(b))
    const n = Math.max(1, Math.min(3, Math.floor(observed.length / 3)))
    const from = median(observed.slice(0, n).map(r => r[1]))
    const to = median(observed.slice(-n).map(r => r[1]))
    for (const [m, contribution] of Object.entries(weights)) {
      if (!out[m] || contribution <= 0) continue
      out[m].exercises.push({
        id, name: exercise.records[0]?.exercise?.n || exercise.records[0]?.entry?.n || id,
        from, to, best: observed.reduce((best, [, value]) => Math.max(best, value), 0), change: changeOf(to, from) * 100,
        weight: contribution * Math.min(8, days.size), observations: days.size,
        points: observed.map(([d, value]) => point(d, changeOf(value, from) * 100)),
      })
    }
  }
  for (const row of Object.values(out)) {
    if (!row.exercises.length) continue
    row.exercises.sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))
    const w = row.exercises.reduce((sum, exercise) => sum + exercise.weight, 0)
    row.change = row.exercises.reduce((sum, exercise) => sum + exercise.change * exercise.weight, 0) / w
    // Keep dated observations missing rather than forward-filling an exercise that wasn't tested.
    const byDay = new Map()
    for (const exercise of row.exercises) for (const p of exercise.points) {
      const day = byDay.get(p.d) || { sum: 0, w: 0 }
      day.sum += p.y * exercise.weight
      day.w += exercise.weight
      byDay.set(p.d, day)
    }
    row.points = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, day]) => point(d, day.sum / day.w))
  }
  return out
}

export function muscleActivity(history, muscle, { startDate, endDate } = {}) {
  const dates = new Map()
  const exercises = new Map()
  for (const record of history.records) {
    if (record.active || (startDate && record.date < startDate) || (endDate && record.date > endDate)) continue
    const credit = record.contributions[muscle]
    if (!(credit?.effective > 0)) continue
    const date = dates.get(record.date) || { volume: 0, sessions: new Set() }
    date.volume += credit.effective
    date.sessions.add(record.sessionKey ?? record.workoutId)
    dates.set(record.date, date)
    const key = record.exerciseId
    const row = exercises.get(key) || { id: key, name: record.exercise?.n || record.entry?.n || key, direct: 0, secondary: 0, secondarySets: 0, effective: 0, records: [] }
    for (const k of ['direct', 'secondary', 'secondarySets', 'effective']) row[k] += credit[k] || 0
    row.records.push({ date: record.date, ...credit, count: record.workingSets ?? record.sets.length })
    exercises.set(key, row)
  }
  const ordered = [...dates.entries()].sort(([a], [b]) => a.localeCompare(b))
  return {
    volume: ordered.map(([d, data]) => point(d, data.volume)),
    frequency: ordered.map(([d, data]) => point(d, data.sessions.size)),
    exercises: [...exercises.values()].sort((a, b) => b.effective - a.effective || a.id.localeCompare(b.id)),
  }
}
