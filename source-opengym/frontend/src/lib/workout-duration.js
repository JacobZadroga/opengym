import { dropsOf, clustersOf, isWarmupRow } from './workout-model.js'

// Estimate planned work only. No elapsed or set logging timestamps enter this model.
const nonnegative = (value, fallback) => value != null && value !== '' && Number.isFinite(+value) && +value >= 0 ? +value : fallback

export function estimateWorkoutSeconds(rows = []) {
  let total = 0
  for (let i = 0; i < rows.length;) {
    const first = i
    const group = rows[i].sg
    const members = [rows[i++]]
    while (group != null && i < rows.length && rows[i].sg === group) members.push(rows[i++])
    // Model transitions once, including equipment changes inside each superset round.
    if (first) total += 30
    const reps = members.map(row => Array.isArray(row.sets) ? row.sets : [])
    const groupRest = members.length > 1 ? Number(members.find(r=>r.target?.sgRest > 0)?.target.sgRest) || null : null
    const rounds = Math.max(...reps.map(sets => sets.length))
    total += members.reduce((sum, row) => sum + nonnegative(row.setupSeconds, 45), 0)
    for (let round = 0; round < rounds; round++) {
      let rest = 0, performed = 0
      for (let j = 0; j < members.length; j++) {
        const row = members[j], set = reps[j][round]
        if (!set) continue
        if (performed++) total += 15
        const actual = set.sides ? [set.sides.L, set.sides.R] : [set]
        for (const item of actual) {
          total += item.min != null ? nonnegative(item.min, 0) * 60 : item.sec != null
            ? nonnegative(item.sec, 45) : 4 * nonnegative(item.r, 10)
          for (const d of dropsOf(item)) total += 4 * nonnegative(d.r, 0)
          for (const c of clustersOf(item)) total += 4 * nonnegative(c.r, 0) + nonnegative(c.restSec, 15)
        }
        if (actual.length === 2) total += 10
        const next = reps[j][round + 1]
        if (round + 1 < rounds) rest = Math.max(rest, set.side === 'L' && next?.side === 'R' ? 10 : nonnegative(
          (set.restSec > 0 ? set.restSec : undefined) ?? (isWarmupRow(set) && next && isWarmupRow(next) ? row.target?.warmupRestSec : undefined) ??
          (row.defaultRestSec != null ? row.target?.restSec || row.defaultRestSec : row.target?.restSec), 90))
      }
      total += round + 1 < rounds ? (groupRest ?? rest) : 0
    }
  }
  return Math.ceil(total)
}

// The base prescription assumes an uninterrupted gym. Budget separately for
// finding/loading stations, getting into position between sets, and short delays.
// These are planning allowances, not timer changes or estimates from log times.
const STATION_ALLOWANCE_SEC = 60
const SET_ALLOWANCE_SEC = 30
const SESSION_BUFFER = 0.15

export function estimateSmartWorkoutSeconds(rows = []) {
  const planned = estimateWorkoutSeconds(rows)
  let allowance = 0
  for (const row of rows) {
    if (!row.sets?.length) continue
    allowance += STATION_ALLOWANCE_SEC
    for (const set of row.sets) allowance += SET_ALLOWANCE_SEC * (set.sides ? 2 : 1)
  }
  return Math.ceil((planned + allowance) * (1 + SESSION_BUFFER))
}
