import { describe, expect, it } from 'vitest'
import { buildMuscleHistory, completedWorkingSets, muscleBaselines, muscleCredits, muscleIntelligence, summarizeMuscles } from './muscle-intelligence.js'

const date = '2026-12-18'
const press = { id: 'p', name: 'Press', primaries: ['pectorals', 'chest'], secondaries: ['triceps', 'biceps', 'chest', 'triceps'] }
const row = { id: 'r', name: 'Row', tg: 'lats', sm: ['biceps'] }
const normal = { done: true, w: 50, r: 10 }
const setList = n => Array.from({ length: n }, () => normal)
const entry = (id, sets) => ({ id, sets: typeof sets === 'number' ? setList(sets) : sets })
const workout = (id, d, ...entries) => ({ id, d, entries })
const history = (workouts, options) => buildMuscleHistory({ date, workouts, catalogue: [press, row], ...options })
const since = n => new Date(Date.parse(date) - n * 86400000).toISOString().slice(0, 10)

describe('muscle training history', () => {
  it('assigns a muscle once, with primary credit winning and true fractional secondary credit', () => {
    expect(muscleCredits(press, .25)).toEqual({ chest: { primary: 1, secondary: 0 }, triceps: { primary: 0, secondary: .25 }, biceps: { primary: 0, secondary: .25 } })
    const w = workout(1, date, entry('p', 3))
    expect(summarizeMuscles(history([w], { secondaryCredit: .25 })).triceps).toMatchObject({ effective: .75, direct: 0, secondarySets: 3, sessions: 1 })
    expect(summarizeMuscles(history([w], { secondaryCredit: 0 })).triceps).toMatchObject({ effective: 0, lastDate: null })
    expect(summarizeMuscles(history([w])).triceps.effective).toBeCloseTo(1.2)
  })
  it('excludes warmups and unfinished rows, counts a complete pair once, and respects intensifiers', () => {
    const sets = [normal, { ...normal, phase: 'warmup' }, { ...normal, done: false },
      { sides: { L: normal, R: { done: false } } }, { sides: { L: normal, R: normal } },
      { ...normal, type: 'dropset', drops: [{ w: 35, r: 4 }] },
      { ...normal, type: 'restpause', clusters: [{ r: 2 }, { r: 1 }] }]
    expect(completedWorkingSets({ sets })).toHaveLength(4)
    expect(summarizeMuscles(history([workout(1, date, entry('p', sets))])).chest.direct).toBe(5)
  })
  it('counts consecutive timed left/right rows as one completed set', () => {
    const left = { side: 'L', sec: 30, done: true }
    const right = { side: 'R', sec: 30, done: true }
    const w = workout(1, date, entry('p', [left, right, left, { ...right, done: false }]))
    expect(summarizeMuscles(history([w])).chest.direct).toBe(1)
  })
  it('uses inclusive calendar windows, historical dates and excludes the future', () => {
    const h = history([workout(1, since(7), entry('p', 4)), workout(2, since(6), entry('p', 2)),
      workout(3, date, entry('p', 1)), workout(4, since(-1), entry('p', 10))])
    expect(summarizeMuscles(h, { days: 7 }).chest.direct).toBe(3)
    expect(summarizeMuscles(h, { days: 1 }).chest.direct).toBe(1)
    expect(summarizeMuscles(h, { startDate: since(7), endDate: since(6) }).chest.direct).toBe(6)
  })
  it('replaces rather than duplicates the edited workout, with no new historical eligibility', () => {
    const original = workout(1, date, entry('p', 8))
    const activeWorkout = workout(1, date, entry('p', 3), entry('r', 2))
    const h = history([original, original], { activeWorkout })
    expect(summarizeMuscles(h).chest.direct).toBe(3)
    expect(summarizeMuscles(h, { excludeActive: true }).chest.direct).toBe(0)
    expect(h.exerciseHistory.size).toBe(0)
    expect(summarizeMuscles(history([original], { activeWorkout: { ...activeWorkout, entries: [] } })).chest.direct).toBe(0)
  })
  it('uses deleted custom snapshots and does not guess unrecognizable metadata', () => {
    const legacy = { id: 'removed', muscleSnapshot: { bp: 'upper legs' }, sets: setList(5) }
    const h = history([workout(1, date, legacy, entry('unmapped', 1))])
    expect(summarizeMuscles(h).quadriceps.direct).toBe(2)
    expect(h.exerciseHistory.get('unmapped').sessions).toBe(1)
    expect(h.records[1].contributions).toEqual({})
  })
})

describe('personal baselines and priority', () => {
  it('excludes the recent window, tolerates an outlier, and does not treat long breaks as zero-volume weeks', () => {
    const workouts = [14, 21, 28, 35, 42].map((day, i) => workout(i, since(day), entry('p', day === 28 ? 100 : 5)))
    const h = history([...workouts, workout(8, date, entry('p', 1))])
    expect(muscleBaselines(h).chest.expected).toBe(10)
    expect(muscleIntelligence(h).chest.relative).toBe(.1)
    expect(muscleIntelligence(history(workouts)).chest.neglected).toBe(true)
    expect(muscleIntelligence(history(workouts)).calves.neglected).toBe(false)
    expect(muscleIntelligence(h, { excludedMuscles: ['chest'] }).chest.priority).toBe(0)
  })
  it('reports insufficient baseline data and updates rankings after an edit', () => {
    const workouts = [14, 21].map((d, i) => workout(i, since(d), entry('p', 5), entry('r', 5)))
    expect(muscleBaselines(history(workouts)).chest.expected).toBeNull()
    workouts.push(workout(2, since(28), entry('p', 5), entry('r', 5)))
    const a = muscleIntelligence(history(workouts))
    const b = muscleIntelligence(history(workouts, { activeWorkout: workout(3, date, entry('p', 6)) }))
    expect(b.chest.priority).toBeLessThan(a.chest.priority)
    expect(b.chest.priority).toBeLessThan(b['upper-back'].priority)
    expect(b.calves.priority).toBeLessThanOrEqual(60)
  })
})

describe('baseline confidence after a training break', () => {
  const previousWeeks = (lastDay) => Array.from({ length: 8 }, (_, i) =>
    workout('previous-' + i, since(lastDay + i * 7), entry('p', 5)))
  it.each([[7, 1], [14, 42 / 45.5], [28, 28 / 45.5], [56, 0]])(
    'adapts to %i days off without imputing zero sets', (days, confidence) => {
      const h = history(previousWeeks(days))
      const b = muscleBaselines(h).chest
      expect(b.confidence).toBeCloseTo(confidence)
      expect(b.inactiveDays).toBe(days)
      if (confidence > 0) expect(b.expected).toBe(10)
      else expect(b.expected).toBeNull()
      if (days >= 28) expect(muscleIntelligence(h).chest.neglected).toBe(false)
    },
  )
  it('rebuilds confidence across recorded post-break weeks rather than after one workout', () => {
    const old = previousWeeks(42)
    const scores = [[0], [0, 7], [0, 7, 14]].map(days => muscleBaselines(history([
      ...old, ...days.map(day => workout('return-' + day, since(day), entry('r', 3))),
    ])).chest)
    expect(scores[0].resuming).toBe(true)
    expect(scores[0].confidence).toBeLessThan(scores[1].confidence)
    expect(scores[1].confidence).toBeLessThan(scores[2].confidence)
    expect(scores[2].resuming).toBe(false)
    expect(scores[2].confidence).toBe(1)
    expect(muscleBaselines(history([
      ...previousWeeks(56), workout('return', date, entry('r', 3)),
    ])).chest.confidence).toBeCloseTo(1 / 3)
  })
  it('learns irregular schedules and does not use future or in-progress records to erase a break', () => {
    const workouts = [17, 30, 45, 56, 70, 83].map(d => workout(d, since(d), entry('p', 5)))
    expect(muscleBaselines(history(workouts)).chest.confidence).toBe(1)
    const paused = history(previousWeeks(28), { activeWorkout: workout('live', date, entry('p', 1)) })
    expect(muscleBaselines(paused).chest.inactiveDays).toBe(28)
    expect(muscleBaselines(history([...previousWeeks(28), workout('later', date, entry('p', 1))]), 14, since(7)).chest.inactiveDays).toBe(21)
  })
})
