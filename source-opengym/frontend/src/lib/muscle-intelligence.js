import { todayISO } from './format.js'
import { EXIDX } from './exercises.js'
import { MUSCLES, muscleCredits } from './muscles.js'
import { fatigueOf } from './recovery.js'
import { dropsOf, hasCompletedWork, isSideSet, isWarmupRow } from './workout-model.js'

export { muscleCredits }
export const DEFAULT_SECONDARY_CREDIT = 0.4
export const MUSCLE_PRIORITY_WEIGHTS = Object.freeze({ deficit: .35, recency: .25, recovery: .2, balance: .1, variety: .1 })
const DAY = 86400000
const dayOf = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? Date.parse(value + 'T00:00:00Z') / DAY : NaN
const dateOf = day => new Date(day * DAY).toISOString().slice(0, 10)
const clamp = value => Math.max(0, Math.min(1, value))
const list = value => Array.isArray(value) ? value : []
const validDate = value => Number.isFinite(dayOf(value)) && dateOf(dayOf(value)) === value
const byMuscle = fn => Object.fromEntries(MUSCLES.map(slug => [slug, fn(slug)]))
const median = values => {
  const ordered = [...values].sort((a, b) => a - b)
  const mid = Math.floor(ordered.length / 2)
  return ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2
}

const finished = set => !isWarmupRow(set) && (isSideSet(set)
  ? set.sides.L.done === true && set.sides.R.done === true : hasCompletedWork(set))

function workingGroups(entry) {
  const rows = list(entry?.sets)
  const groups = []
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], next = rows[i + 1]
    // Legacy timed unilateral plans used consecutive L/R rows for each working set.
    if (row?.side === 'L' && next?.side === 'R' && isWarmupRow(row) === isWarmupRow(next)) {
      if (finished(row) && finished(next)) groups.push([row, next])
      i++
    } else if (finished(row)) groups.push([row])
  }
  return groups
}

export const completedWorkingSets = entry => workingGroups(entry).flat()

// Drop-set drops add work; a rest-pause row already combines its bursts. Pair
// drops on opposite sides by index rather than awarding two units of work.
const workingBouts = rows => {
  const set = rows[0]
  return 1 + (isSideSet(set)
    ? Math.min(dropsOf(set.sides.L).length, dropsOf(set.sides.R).length)
    : Math.min(...rows.map(row => dropsOf(row).length)))
}
const emptyCounts = () => ({ direct: 0, secondary: 0, secondarySets: 0, effective: 0 })
function addCounts(target, counts) {
  for (const key of Object.keys(emptyCounts())) target[key] += counts[key]
}

/** Build a single history index. Active work affects volume, never familiarity. */
export function buildMuscleHistory({ workouts, catalogue, activeWorkout, date = todayISO(), secondaryCredit = DEFAULT_SECONDARY_CREDIT } = {}) {
  if (!validDate(date)) date = todayISO()
  secondaryCredit = Number.isFinite(secondaryCredit) ? clamp(secondaryCredit) : DEFAULT_SECONDARY_CREDIT
  const index = catalogue instanceof Map ? catalogue : new Map((Array.isArray(catalogue)
    ? catalogue : Object.values(catalogue || {})).filter(ex => ex?.id != null).map(ex => [ex.id, ex]))
  const records = [], exerciseHistory = new Map(), recoveryWorkouts = []
  const historical = list(workouts).filter(w => w && (activeWorkout?.id == null || w.id !== activeWorkout.id))
  const seen = new Set()
  const ingest = (workout, active, sessionKey) => {
    const d = workout?.d || (active ? date : null)
    if (!validDate(d) || d > date) return
    const dateDay = dayOf(d)
    const recoveryEntries = []
    for (const entry of list(workout.entries)) {
      if (entry?.id == null) continue
      const groups = workingGroups(entry)
      if (!groups.length) continue
      const sets = groups.flat()
      const exercise = index.get(entry.id) || EXIDX[entry.id] || entry.muscleSnapshot || entry
      const credits = muscleCredits(exercise, secondaryCredit)
      const work = groups.reduce((count, rows) => count + workingBouts(rows), 0)
      const contributions = Object.fromEntries(Object.entries(credits).map(([slug, c]) => [slug, {
        direct: work * c.primary, secondary: work * c.secondary, secondarySets: c.primary === 0 ? work : 0,
        effective: work * (c.primary + c.secondary),
      }]))
      const record = { date: d, day: dateDay, workoutId: workout.id ?? null, sessionKey, exerciseId: entry.id, exercise, entry, sets, workingSets: work, active, contributions }
      records.push(record)
      recoveryEntries.push({ ...entry, sets: groups.map(rows => rows[0]), intelligenceCredits: credits })
      if (active) continue
      const stat = exerciseHistory.get(entry.id) || { lastDate: null, workingSets: 0, records: [], _sessions: new Set() }
      if (!stat.lastDate || d > stat.lastDate) stat.lastDate = d
      stat.workingSets += work
      stat.records.push(record)
      stat._sessions.add(sessionKey)
      exerciseHistory.set(entry.id, stat)
    }
    if (recoveryEntries.length) recoveryWorkouts.push({ ...workout, d, entries: recoveryEntries })
  }
  historical.forEach((w, i) => {
    if (w.id != null) {
      if (seen.has(w.id)) return
      seen.add(w.id)
    }
    ingest(w, false, 'history:' + (w.id == null ? 'legacy:' + i : 'id:' + w.id))
  })
  if (activeWorkout) ingest(activeWorkout, true, 'active')
  for (const stat of exerciseHistory.values()) {
    stat.sessions = stat._sessions.size
    delete stat._sessions
    stat.records.sort((a, b) => b.day - a.day)
  }
  return { date, secondaryCredit, records, exerciseHistory, recoveryWorkouts }
}

export function summarizeMuscles(history, { days = 14, startDate, endDate, excludeActive = false } = {}) {
  const end = Math.min(dayOf(history.date), validDate(endDate) ? dayOf(endDate) : Infinity)
  const from = validDate(startDate) ? dayOf(startDate) : end - Math.max(1, Math.floor(Number(days) || 14)) + 1
  const stats = byMuscle(() => ({ ...emptyCounts(), sessions: 0, lastDate: null, daysSince: null, exercises: {} }))
  const sessions = byMuscle(() => new Set())
  const exerciseMaps = byMuscle(() => new Map())
  for (const record of history.records) {
    if ((excludeActive && record.active) || record.day > end) continue
    for (const [slug, counts] of Object.entries(record.contributions)) {
      const stat = stats[slug]
      if (counts.effective > 0 && (!stat.lastDate || record.date > stat.lastDate)) stat.lastDate = record.date
      if (record.day < from || (counts.effective <= 0 && counts.secondarySets === 0)) continue
      addCounts(stat, counts)
      if (counts.effective > 0) sessions[slug].add(record.sessionKey)
      const breakdown = exerciseMaps[slug].get(record.exerciseId) || { ...emptyCounts(), exercise: record.exercise, exerciseId: record.exerciseId, records: [] }
      addCounts(breakdown, counts)
      breakdown.records.push(record)
      exerciseMaps[slug].set(record.exerciseId, breakdown)
    }
  }
  for (const slug of MUSCLES) {
    const stat = stats[slug]
    stat.sessions = sessions[slug].size
    stat.daysSince = stat.lastDate == null ? null : end - dayOf(stat.lastDate)
    stat.exercises = Object.fromEntries(exerciseMaps[slug])
  }
  return stats
}

// Confidence is based on completed training anywhere in the program, not on
// whether any particular muscle was skipped. Missing weeks aren't zero sets.
function baselineContext(history, end, horizon) {
  const trainingDays = [...new Set(history.records.filter(r =>
    !r.active && r.day <= end && r.day >= end - Math.max(horizon, 112),
  ).map(r => r.day))].sort((a, b) => a - b)
  if (!trainingDays.length) return { confidence: 0, inactiveDays: null, resuming: false }
  const intervals = trainingDays.slice(1).map((d, i) => d - trainingDays[i])
  const grace = Math.min(28, Math.max(7, intervals.length >= 3 ? 1.5 * median(intervals) : 7))
  // Leave normal cadence alone, then taper to zero by an eight-week absence.
  const confidenceForGap = gap => clamp((56 - gap) / (56 - grace))
  const inactiveDays = end - trainingDays.at(-1)
  let returnDay
  let interruption
  for (let i = intervals.length - 1; i >= 0; i--) {
    if (trainingDays[i + 1] < end - 56) break
    if (intervals[i] < Math.max(21, grace)) continue
    returnDay = trainingDays[i + 1]
    interruption = intervals[i]
    break
  }
  // One workout doesn't restore confidence in a pre-break pattern. Let up to
  // three weeks with actual training gradually restore the original influence.
  const resumedWeeks = returnDay == null ? 0 : new Set(trainingDays
    .filter(d => d >= returnDay).map(d => Math.floor((d - returnDay) / 7))).size
  const resuming = returnDay != null && resumedWeeks < 3
  const oldConfidence = interruption == null ? 1 : confidenceForGap(interruption)
  const returnConfidence = resuming ? oldConfidence + (1 - oldConfidence) * resumedWeeks / 3 : 1
  return { confidence: Math.min(confidenceForGap(inactiveDays), returnConfidence), inactiveDays, resuming }
}

/** Eight full 7-day buckets before the analysis window; weight confidence by continuity. */
export function muscleBaselines(history, comparisonDays = 14, endDate = history.date) {
  const days = Math.max(1, Math.floor(Number(comparisonDays) || 14))
  const end = validDate(endDate) ? Math.min(dayOf(endDate), dayOf(history.date)) : dayOf(history.date)
  const cutoff = end - days
  const context = baselineContext(history, end, days + 56)
  const weeks = Array.from({ length: 8 }, () => ({ active: false, volume: byMuscle(() => 0) }))
  const muscleDays = byMuscle(() => new Set())
  for (const record of history.records) {
    const n = Math.floor((cutoff - record.day) / 7)
    if (record.active || n < 0 || n >= weeks.length) continue
    weeks[n].active = true
    for (const [slug, counts] of Object.entries(record.contributions)) {
      weeks[n].volume[slug] += counts.effective
      if (counts.effective > 0) muscleDays[slug].add(record.day)
    }
  }
  const active = weeks.filter(w => w.active)
  return byMuscle(slug => {
    const dates = [...muscleDays[slug]].sort((a, b) => a - b)
    const gaps = dates.slice(1).map((d, i) => d - dates[i])
    const volumes = active.map(w => w.volume[slug])
    const enough = active.length >= 3 && dates.length >= 3
    // Include zeros within otherwise active weeks, not wholly unrecorded weeks.
    const weekly = enough ? median(volumes) : null
    return { ...context, expected: weekly > 0 && context.confidence > 0 ? weekly * days / 7 : null, activeWeeks: active.length, recordedDays: dates.length, typicalGap: gaps.length >= 2 ? median(gaps) : null }
  })
}

export function muscleIntelligence(history, { excludedMuscles, now, unit, bodyweightKg } = {}) {
  const recent = summarizeMuscles(history)
  const baseline = muscleBaselines(history)
  const long = summarizeMuscles(history, { days: 90, excludeActive: true })
  const excluded = new Set(list(excludedMuscles))
  const clock = Number.isFinite(now) ? now : Date.parse(history.date + 'T23:59:59')
  const fatigue = fatigueOf(history.recoveryWorkouts, clock, {
    unit, bodyweightKg, muscleWeightsFor: (_ex, entry) => Object.fromEntries(
      Object.entries(entry.intelligenceCredits || {}).map(([slug, c]) => [slug, c.primary + c.secondary])),
  })
  return byMuscle(slug => {
    const stat = recent[slug], typical = baseline[slug]
    const relative = typical.expected == null ? null : stat.effective / typical.expected
    const known = long[slug].lastDate != null
    const gap = Math.max(2, typical.typicalGap ?? 7)
    const towardNeutral = value => .5 + (value - .5) * typical.confidence
    const components = {
      deficit: relative == null ? .5 : towardNeutral(clamp(1 - relative)),
      recency: stat.daysSince == null ? .4 : towardNeutral(clamp(stat.daysSince / (gap * 2))),
      recovery: known ? 1 - (fatigue[slug] || 0) : .5,
      balance: relative == null ? .5 : towardNeutral(clamp(.5 + (1 - relative) / 3)),
      variety: known ? clamp(.5 + (Object.keys(long[slug].exercises).length - Object.keys(stat.exercises).length) * .075) : .5,
    }
    const isExcluded = excluded.has(slug)
    const priority = isExcluded ? 0 : Math.round(100 * clamp(Object.entries(MUSCLE_PRIORITY_WEIGHTS).reduce((sum, [k, weight]) => sum + weight * components[k], 0)))
    const neglected = !isExcluded && typical.confidence >= .65 && relative != null && relative < .6 && (stat.daysSince ?? 0) >= Math.max(5, gap * 1.4)
    const num = n => Number(n.toFixed(1))
    const explanation = isExcluded ? 'Excluded from recommendations.' :
      `${num(stat.effective)} effective sets in the last 14 days${relative == null ? '' : `, compared with your ${typical.confidence < .65 ? "older baseline of" : "usual"} ${num(typical.expected)}`}.` +
      (stat.daysSince == null ? ' No completed training recorded.' : stat.daysSince === 0 ? ' Last trained today.' : ` Last trained ${stat.daysSince} day${stat.daysSince === 1 ? '' : 's'} ago.`)
    return { ...stat, baseline: typical.expected, baselineDetails: typical, relative, fatigue: fatigue[slug] ?? 0, priority, components, neglected, excluded: isExcluded, explanation }
  })
}
