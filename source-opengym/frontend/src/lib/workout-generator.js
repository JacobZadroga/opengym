import { allExercises, canonicalExId } from './exercises.js'
import { exAvailable, activeProfile, profileEquipment, eqAvailable } from './equipment.js'
import { muscleGroupsOf } from './muscles.js'
import { buildMuscleHistory, muscleIntelligence, muscleCredits } from './muscle-intelligence.js'
import { plannedOf, weightIncrement } from './progression.js'
import { applyBackoff } from './backoff.js'
import { buildPlannedEntry } from './session-start.js'
import { buildSets, defaultConfig, modeOf, effectiveRoutines, entryExcluded, entryRoutineId } from './history.js'
import { dbLoadFor, historyAs } from './dumbbells.js'
import { isWarmupRow } from './workout-model.js'
import { todayISO } from './format.js'
import { estimateSmartWorkoutSeconds } from './workout-duration.js'

import { eligibility, FOCUSES, selectionMode } from './exercise-eligibility.js'
export { FOCUSES }

export const smartDefaults = Object.freeze({ minutes: 30, focus: 'auto', goal: 'general', selection: 'history', excludedExercises: [], muscles: [], profileId: '' })
const prescriptions = {
  growth: { reps: 10, sec: 40, sets: 3, restSec: 90 },
  strength: { reps: 5, sec: 30, sets: 3, restSec: 150 },
  endurance: { reps: 15, sec: 60, sets: 2, restSec: 60 },
  general: { reps: 10, sec: 45, sets: 3, restSec: 90 },
}
const pattern = ex => (ex.n || '').toLowerCase().match(/deadlift|squat|row|pulldown|pull.up|curl|press|raise|fly|lunge|extension|crunch|plank/)?.[0] || ex.id
const goalRepRange = { growth: [6, 15], strength: [3, 6], endurance: [12, 30] }
const stable = (id, generation) => [...id].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619), 2166136261 ^ generation) >>> 0
const primaryOf = c => Object.keys(c).filter(m => c[m].primary > 0)
const countWork = row => row.sets.filter(s => !isWarmupRow(s)).length

export function configuredSmartRow(S, ex, history, goal = 'general') {
  const all = history.exerciseHistory.get(ex.id)?.records || []
  const source = rec => history.workoutById?.get(rec.workoutId) || {}
  const records = all.filter(rec => !entryExcluded(source(rec), rec.entry))
  const latest = records[0]
  const base = { ...defaultConfig(ex.id), ...prescriptions[goal], id: ex.id, ...(Number.isFinite(S.restSec) && S.restSec >= 0 ? {restSec:S.restSec} : {}) }
  const cfg = { ...base }
  const own = latest?.entry?.target || {}
  // Reuse settings that belong to this exercise, not its old routine, superset or weight.
  for (const key of ['prog','inc','repsMin','restSec','warmupSets','warmupRestSec','bodyweight','side','mode','sec','min','speed','deloadAfter','deloadFactor','backoffSets']) {
    if (own[key] != null) cfg[key] = own[key]
  }
  const [minReps, maxReps] = goalRepRange[goal] || [1, 100]
  const recordedReps = own.reps ?? latest?.sets.find(set => set.r > 0)?.r
  if (recordedReps >= minReps && recordedReps <= maxReps) cfg.reps = recordedReps
  if (cfg.repsMin != null && (cfg.repsMin < minReps || cfg.repsMin >= cfg.reps)) delete cfg.repsMin
  const mode = modeOf(cfg)
  if (mode === 'cardio') { cfg.sets = 1; cfg.min = own.min || 8 }
  else if (latest) cfg.sets = Math.min(5, latest.sets.filter(set=>set.side !== 'R').length || cfg.sets)
  const snapshot = { ...S, workouts: [...records].reverse().map(rec => ({ ...source(rec), id: rec.workoutId, d: rec.date, entries: [{ ...rec.entry, sets: rec.sets }] })) }
  const normalized = historyAs(snapshot, ex.id, dbLoadFor(snapshot, cfg))
  const lastWeight = normalized.workouts.at(-1)?.entries?.[0]?.sets?.find(s => Number.isFinite(s.w))?.w
  if (latest && Number.isFinite(lastWeight)) cfg.weight = lastWeight
  const routinePolicy = latest && S.routines?.find(r => r.id === entryRoutineId(source(latest), latest.entry))
  const built = buildPlannedEntry(snapshot, cfg, routinePolicy, { noProg: !latest })
  return { id: ex.id, exercise: ex, setupSeconds: ex.eq === 'barbell' ? 60 : 40, defaultRestSec: S.restSec, ...built }
}

export function validWorkoutMinutes(input) {
  return typeof input === 'number' || (typeof input === 'string' && input.trim() !== '')
    ? Number.isInteger(Number(input)) && Number(input) >= 1 && Number(input) <= 180
    : false
}

export function editSmartRow(row, patch, S) {
  const target = { ...row.target, ...patch }
  if (Object.keys(patch).every(key => key === 'restSec')) return { ...row, target }
  if ('reps' in patch && target.repsMin >= target.reps) delete target.repsMin
  if ('sets' in patch || 'reps' in patch) delete target.rowReps
  const step = modeOf(target) === 'reps' ? weightIncrement(target,S.unit) : undefined
  let sets = buildSets({ ...S, workouts: [] }, target, { useTarget: true, planReps: true, step })
  if (target.backoffStep > 0) sets = applyBackoff(sets,target.backoffStep)
  // The new explicit target, not the original automated recommendation, was used to open the
  // workout. Keep the chosen policy available to future workouts without repeating its old rationale.
  const plan = row.plan?.policy === 'off' || row.plan?.kind === 'off'
    ? row.plan : { policy: row.plan?.policy, kind: 'hold', why: ['Manually adjusted in Smart Workout preview.'] }
  return { ...row, target, planned: plannedOf(target), plan, sets }
}

// Snapshot the actual preview filter: later global settings or a profile edit do not
// change a running Smart Workout. null is explicitly unrestricted; [] permits bodyweight.
export function smartSessionConstraints(state, prefs) {
  const profile = activeProfile(state)
  return {
    equipment: profile ? [...profileEquipment(profile)] : null,
    ...(profile ? { profileId: profile.id } : {}),
    selection: selectionMode(prefs?.selection),
    excludedMuscles: [...new Set(Array.isArray(state.muscleExcluded) ? state.muscleExcluded : [])],
    ...(prefs?.selection === 'favorites' ? { favorites: [...new Set(state.favEx || [])] } : {}),
    excludedExercises: [...new Set((Array.isArray(prefs?.excludedExercises) ? prefs.excludedExercises : []).filter(id => typeof id === 'string'))],
  }
}

export function smartLiveFilters(state, catalogue = allExercises(state)) {
  const constraints = state.active?.smartConstraints
  return {
    excludedExercises: Array.isArray(constraints?.excludedExercises) ? constraints.excludedExercises : [],
    available: catalogue.filter(ex => Array.isArray(constraints?.equipment)
      ? eqAvailable(constraints.equipment, ex)
      : constraints?.equipment === null ? true : exAvailable(state, ex)),
  }
}

export function prepareSmartContext(S, date = todayISO(), prefs = {}) {
  prefs = { ...smartDefaults, ...prefs }
  const catalogue = allExercises(S)
  const state = prefs.profileId && S.equipProfiles?.some(p => p.id === prefs.profileId)
    ? { ...S, equipFilterOn: true, activeEquipId: prefs.profileId } : S
  const history = buildMuscleHistory({ workouts: S.workouts, catalogue, date, secondaryCredit: S.muscleSecondaryCredit })
  history.workoutById = new Map((S.workouts || []).filter(w => w?.id != null).map(w => [w.id,w]))
  const stats = muscleIntelligence(history, { excludedMuscles: S.muscleExcluded, unit: S.unit })
  const planned = new Set(effectiveRoutines(S, date).flatMap(r => r.ex.map(e => e.id)))
  const constraints = smartSessionConstraints(state, prefs)
  const eligible = eligibility({ state, history, active: null, constraints })
  const favorites = new Set(S.favEx || [])
  const candidates = catalogue.flatMap(ex => {
    if (!eligible(ex)) return []
    const past = history.exerciseHistory.get(ex.id)
    const credits = muscleCredits(ex, history.secondaryCredit)
    const primary = primaryOf(credits)
    const base = primary.length ? primary.reduce((sum, m) => sum + (stats[m]?.priority ?? 50), 0) / primary.length : 42
    const days = past ? (Date.parse(date) - Date.parse(past.lastDate)) / 86400000 : 0
    const variety = Math.min(6, Math.max(0, days - 10) / 5)
    const goalBoost = prefs.goal === 'strength' ? (ex.eq === 'barbell' || primary.length > 1 ? 6 : 0)
      : prefs.goal === 'endurance' && modeOf({ id: ex.id }) === 'cardio' ? 8 : 0
    return [{ ex, credits, primary, base: base + goalBoost + variety + (past ? Math.min(8, past.sessions * 2) : 0) +
      (favorites.has(ex.id) ? 5 : 0) - (planned.has(ex.id) ? 4 : 0) }]
  })
  return { state, prefs, history, stats, candidates, constraints }
}

const match = (candidate, focus, prefs) => {
  const muscles = focus === 'custom' ? muscleGroupsOf({ primaries: prefs.muscles }) : FOCUSES[focus]
  return muscles == null || candidate.primary.some(m => muscles.includes(m))
}
export function generateSmartWorkout(ctx, { generation = 0, locked: requestedLocks = [] } = {}) {
  const { state, prefs, candidates, stats, history } = ctx
  if (!validWorkoutMinutes(prefs.minutes)) return { rows: [], focus: prefs.focus, projection: {}, budget: 0, seconds: 0, allowed: [], invalidDuration: true }
  const budget = Number(prefs.minutes) * 60
  const ranked = candidates.slice().sort((a, b) => b.base - a.base || (a.ex.id < b.ex.id ? -1 : 1))
  const candidatesById = new Map(ranked.map(c => [canonicalExId(c.ex.id), c]))
  const seenLocks = new Set()
  const locked = requestedLocks.filter(row => {
    const id = canonicalExId(row.id)
    const candidate = candidatesById.get(id)
    if (!candidate || seenLocks.has(id) || !match(candidate, prefs.focus, prefs)) return false
    seenLocks.add(id)
    return true
  })
  const incompatibleLocks = requestedLocks.length - locked.length
  const plannedRows = new Map()
  function rowFor(c) {
    if (!plannedRows.has(c.ex.id)) plannedRows.set(c.ex.id, configuredSmartRow(state,c.ex,history,prefs.goal))
    return plannedRows.get(c.ex.id)
  }
  const lastFocus = (state.workouts || []).filter(w=>w.d<=history.date).reduce((last,w)=>
    !last || (w.d > last.d || w.d === last.d && (w.start || 0) > (last.start || 0)) ? w : last, null)
  let focus = prefs.focus
  if (focus === 'auto') {
    const groups = ['pull', 'push', 'legs'].map(key => {
      if (locked.some(row => !match(candidatesById.get(canonicalExId(row.id)), key, prefs))) return {key, score:0}
      const scored = ranked.filter(c => match(c, key, prefs) && !seenLocks.has(canonicalExId(c.ex.id))).slice(0,12)
      const feasible = scored.map(c => ({ c, row:rowFor(c) }))
        .filter(({row}) => estimateSmartWorkoutSeconds([...locked,row]) <= budget)
      const pairFits = feasible.some(({row},i) => feasible.slice(i+1)
        .some(({row:other}) => estimateSmartWorkoutSeconds([...locked,row,other]) <= budget))
      if (!pairFits) return {key, score:0}
      const best = new Map()
      for (const {c} of feasible) for (const m of c.primary) {
        if (FOCUSES[key].includes(m) && !best.has(m)) best.set(m, stats[m]?.priority ?? 50)
      }
      const top = [...best.values()].sort((a,b) => b-a).slice(0,3)
      return { key, score: top.length >= 2 ? top.reduce((s,n)=>s+n,0)/top.length - (lastFocus?.smartFocus === key ? 5 : 0) : 0 }
    }).sort((a,b)=>b.score-a.score)
    focus = (groups[0].score >= 58 && groups[0].score - groups[1].score >= 8) ? groups[0].key : 'full'
  }
  const allowed = ranked.filter(c => match(c, focus, prefs))
  const rows = locked.map(r => ({ ...r }))
  const projection = {}
  const used = new Set(rows.map(r => r.id))
  const motions = new Map()
  const add = row => {
    const n = countWork(row)
    const p = pattern(row.exercise)
    motions.set(p, (motions.get(p) || 0) + 1)
    for (const [m,c] of Object.entries(muscleCredits(row.exercise, history.secondaryCredit))) {
      projection[m] = (projection[m] || 0) + n * (c.primary + c.secondary)
    }
  }
  rows.forEach(add)
  while (rows.length < 16) {
    const score = c => c.base - 18 * (motions.get(pattern(c.ex)) || 0) -
      c.primary.reduce((sum,m) => sum + (projection[m] || 0) * 3, 0) +
      (generation ? (stable(c.ex.id, generation) % 100) / 10 : 0)
    const options = allowed.filter(c => !used.has(c.ex.id)).sort((a,b) => score(b)-score(a) || (a.ex.id < b.ex.id ? -1 : 1))
    let added = false
    for (const c of options) {
      used.add(c.ex.id)
      let row = rowFor(c)
      const muscle = c.primary.slice().sort((a,b) => (stats[b]?.priority || 0) - (stats[a]?.priority || 0))[0]
      row = { ...row, reason: stats[muscle]?.explanation || 'Matches the workout focus and available equipment.' }
      if (estimateSmartWorkoutSeconds([...rows,row]) > budget) {
        if (rows.length < 2 && row.target.sets > 1) {
          for (let n=row.target.sets-1; n>=1 && estimateSmartWorkoutSeconds([...rows,row]) > budget; n--) {
            row = editSmartRow(row, { sets: n }, state)
          }
          if (estimateSmartWorkoutSeconds([...rows,row]) > budget) continue
        } else continue
      }
      rows.push(row); add(row); added = true; break
    }
    if (!added) break
  }
  return { rows, focus, projection, budget, seconds: estimateSmartWorkoutSeconds(rows), allowed, incompatibleLocks }
}
