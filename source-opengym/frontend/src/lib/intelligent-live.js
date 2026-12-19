import { buildMuscleHistory, muscleCredits, muscleIntelligence } from './muscle-intelligence.js'
import { estimateSmartWorkoutSeconds, estimateWorkoutSeconds } from './workout-duration.js'
import { epley1RM } from './progression.js'
import { swapActiveExercise } from './active-exercise-swap.js'
import { isWarmupRow } from './workout-model.js'
import { modeOf, setSpanAt } from './history.js'
import { isAssisted } from './exercises.js'
import { eligibility, workoutFocusMuscles } from './exercise-eligibility.js'

const DAY = 86400000
const days = (a, b) => (Date.parse(a) - Date.parse(b)) / DAY
const main = (ex, credit) => Object.entries(muscleCredits(ex, credit)).filter(([, c]) => c.primary > 0).map(([slug]) => slug)
// Match obvious patterns from catalogue labels without pretending to classify ambiguous lifts.
const MOVEMENTS = [/\b(squat|leg press)\b/i, /\b(deadlift|good morning|hip hinge)\b/i, /\b(row|rowing)\b/i, /\b(pulldown|pull[- ]?up|chin[- ]?up)\b/i, /\b(overhead press|shoulder press)\b/i, /\b(bench press|chest press|push[- ]?up)\b/i, /\b(fly|flyes)\b/i, /\b(curl|curls)\b/i]
const movement = ex => MOVEMENTS.findIndex(pattern => pattern.test(ex?.n || ''))
const nameOrder = (a, b) => a.exercise.id < b.exercise.id ? -1 : a.exercise.id > b.exercise.id ? 1 : 0

export function rankLiveExercises({ workouts, catalogue, available, activeWorkout, state, date, secondaryCredit, excludedMuscles = [], excludedExercises = [], focus, goal, source, swapContext, limit = 5, unit }) {
  const focusedMuscles = workoutFocusMuscles(focus)
  const h = buildMuscleHistory({ workouts, catalogue, activeWorkout, date, secondaryCredit })
  const intel = muscleIntelligence(h, { excludedMuscles: activeWorkout?.smartConstraints?.excludedMuscles ?? excludedMuscles, unit })
  const eligible = eligibility({ state, history: h, active: activeWorkout, available, excludedMuscles, excludedExercises, focus: focusedMuscles })
  const original = source && muscleCredits(source, h.secondaryCredit)
  const candidates = available.flatMap(exercise => {
    const seen = h.exerciseHistory.get(exercise.id)
    if (!eligible(exercise)) return []
    const credits = muscleCredits(exercise, h.secondaryCredit)
    const mapped = main(exercise, h.secondaryCredit)
    const primary = mapped.length ? mapped : [exercise.tg || exercise.bp].filter(Boolean)
    if (!primary.length) return []
    const muscle = [...primary].sort((a, b) => (intel[b]?.priority ?? 0) - (intel[a]?.priority ?? 0))[0]
    const stats = intel[muscle]
    const age = seen ? days(date, seen.lastDate) : 0
    const liftTrend = age >= 21 && seen ? comparableTrend(seen.records) : null
    const rotation = age >= 21 && seen && (!liftTrend || liftTrend.change <= PLATEAU_SPREAD)
    const rotationBoost = rotation ? Math.min(8, age / 7) : 0
    let score = (stats?.priority ?? 50) + rotationBoost
    let reason = seen ? stats?.explanation || 'You’ve logged completed working sets for this exercise.' : 'Eligible for this workout; no previous working sets logged.'
    let projection = null
    if (source) {
      const shared = primary.filter(m => original[m]?.primary)
      if (!shared.length) return []
      const similarity = Object.entries(credits).reduce((sum, [m, c]) => sum + Math.min(c.primary + c.secondary, (original[m]?.primary || 0) + (original[m]?.secondary || 0)), 0)
      score = 40 * similarity + (source.eq === exercise.eq ? 6 : 0) + (source.cat && source.cat === exercise.cat ? 6 : 0) + (seen ? Math.min(12, seen.sessions * 2) : 0) + (stats?.priority || 0) / 10
      const pattern = movement(source)
      if (pattern >= 0 && movement(exercise) === pattern) score += 14
      const mode = modeOf({ id: exercise.id })
      if (goal === 'strength' && mode === 'reps' && (exercise.eq === 'barbell' || primary.length > 1)) score += 7
      if (goal === 'endurance' && (mode === 'time' || mode === 'cardio')) score += 6
      if (goal === 'growth' && mode === 'reps') score += 4
      reason = seen ? 'Similar target muscles; you’ve performed it before.' : 'Similar target muscles; no previous working sets logged.'
      if (swapContext) {
        const planned = swapContext.replacement(exercise)
        const projected = { entries: [...swapContext.entries] }
        let seconds = null
        if (swapActiveExercise(projected, swapContext.index, planned, { loggedConfirmed: true, groupDisposition: 'keep' })) {
          seconds = (swapContext.budget > 0 ? estimateSmartWorkoutSeconds : estimateWorkoutSeconds)(projected.entries)
        }
        const count = planned.sets.reduce((total, set, i, sets) => total + (!isWarmupRow(set) && setSpanAt(sets, i)[0] === i ? 1 : 0), 0)
        projection = Object.fromEntries(Object.entries(credits).map(([m, c]) => [m, count * (c.primary + c.secondary)]))
        if (seconds == null) return [{ exercise, score, muscle, reason, projection }]
        const minutes = Math.ceil(seconds / 60)
        const over = swapContext.budget > 0 && seconds > swapContext.budget
        if (over) score -= 12
        reason += ` Est. ${minutes} min for the workout${over ? ', over your time budget' : ''}.`
      }
    } else if (rotation) reason = `Familiar alternative last performed ${age} days ago.`
    return [{ exercise, score, muscle, reason, projection }]
  }).sort((a, b) => b.score - a.score || nameOrder(a, b))
  if (source) return candidates.slice(0, limit)
  const groups = new Set()
  const diverse = [], spare = []
  for (const option of candidates) {
    if (groups.has(option.muscle)) spare.push(option)
    else { groups.add(option.muscle); diverse.push(option) }
  }
  return diverse.concat(spare).slice(0, limit)
}

export const PLATEAU_SESSIONS = 5
export const PLATEAU_SPREAD = 0.02
const BREAK_DAYS = 28

// Conservative: same target/loading signature, reps close enough for Epley,
// similar recorded effort, regular weighted sets only, no flagged deloads.
function comparableTrend(records = []) {
  const ordered = [...records].sort((a,b) => b.date.localeCompare(a.date))
  const dates = new Set()
  const samples = []
  for (const { date, entry, sets, exercise } of ordered) {
    if (dates.has(date)) continue
    if (entry?.noProg || entry?.deload || ['deload', 'off', 'maintenance'].includes(entry?.plan?.kind) || /deload|maintenance/i.test(String(entry?.plan?.phase ?? '')) || isAssisted(entry) || isAssisted(exercise)) break
    const lift = (sets || []).filter(s => !s.sides && s.done === true && s.w > 0 && s.r >= 1 && s.r <= 12)
      .map(s => ({ ...s, estimate: epley1RM(s.w, s.r) })).sort((a,b) => b.estimate-a.estimate)[0]
    if (!lift) break
    const loading = JSON.stringify([entry?.dbLoad ?? entry?.target?.dbLoad, entry?.target?.perSide, exercise?.eq, entry?.rid])
    const effort = Number.isFinite(lift.rir) ? 10 - lift.rir : Number.isFinite(lift.rpe) ? lift.rpe : null
    const recent = samples[0]
    if (recent && (days(samples.at(-1).date, date) > BREAK_DAYS || loading !== recent.loading || Math.abs(lift.r - recent.r) > 2 || (effort === null) !== (recent.effort === null) || (effort != null && Math.abs(effort - recent.effort) > 1))) break
    dates.add(date)
    samples.push({ date, loading, effort, r: lift.r, estimate: lift.estimate })
    if (samples.length === PLATEAU_SESSIONS) break
  }
  if (samples.length < PLATEAU_SESSIONS) return null
  const values = samples.map(s => s.estimate)
  const spread = Math.max(...values) / Math.min(...values) - 1
  const change = values[0] / values.at(-1) - 1
  return { spread, change, sessions: samples.length, lastDate: samples[0].date }
}

export function detectPlateau(records) {
  const trend = comparableTrend(records)
  return trend && trend.spread <= PLATEAU_SPREAD + Number.EPSILON ? trend : null
}

export function plateauStatus(records) {
  const trend = comparableTrend(records)
  if (!trend) return { status: 'insufficient' }
  return { ...trend, status: trend.spread <= PLATEAU_SPREAD + Number.EPSILON ? 'plateau' : 'varying' }
}
