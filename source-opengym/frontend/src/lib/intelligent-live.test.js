import { describe, expect, it } from 'vitest'
import { detectPlateau, plateauStatus, rankLiveExercises } from './intelligent-live.js'

const press = { id: 'press', tg: 'pectorals', bp: 'chest' }
const fly = { ...press, id: 'fly' }
const squat = { id: 'squat', tg: 'quads', bp: 'upper legs' }
const leg = { ...squat, id: 'leg' }
const entry = (id, sets) => ({ id, sets: sets || [{ done: true }] })
const record = (date, w, extras = {}) => ({ date, entry: { id: press.id, ...extras }, sets: [{ done: true, w, r: 8 }] })
const samples = () => [1, 6, 12, 18, 24].map(d => record(`2026-01-${String(d).padStart(2, '0')}`, 100))

describe('live ranking and exercise history', () => {
  const date = '2026-01-20'
  const catalogue = [press, fly, squat, leg]
  const prior = [{ id: 'chest', d: '2026-01-01', entries: [entry(fly.id)] }, { id: 'legs', d: '2026-01-18', entries: [entry(squat.id), entry(leg.id, [{ done: false }])] }]
  const ids = options => rankLiveExercises({ workouts: prior, catalogue, available: catalogue, date, ...options }).map(x => x.exercise.id)

  it('balances completed working sets regardless of when they were logged', () => {
    const activeWorkout = { id: 'live', d: date, entries: [entry(press.id, Array(6).fill({ done: true, loggedAt: 1000 }))] }
    expect(ids({ activeWorkout, workouts: [...prior, activeWorkout] })[0]).toBe(squat.id)
    const undone = { ...activeWorkout, entries: [entry(press.id, [{ done: false }, { done: true, phase: 'warmup' }])] }
    expect(ids({ activeWorkout: undone })[0]).toBe(fly.id)
  })

  it('keeps eligibility, equipment and exclusions independent of history ranking', () => {
    expect(ids({ available: [squat, leg] })).toEqual([squat.id])
    expect(ids({ excludedExercises: [squat.id] })).toEqual([fly.id])
    expect(ids({ workouts: [] })).toEqual([])
  })

  it('respects named and custom live training focuses', () => {
    expect(ids({ focus: 'push' })).toEqual([fly.id])
    expect(ids({ focus: 'legs' })).toEqual([squat.id])
    expect(ids({ focus: ['quadriceps'] })).toEqual([squat.id])
  })

  it('estimates projected working set credit and accounts for keeping logged sets', () => {
    const activeWorkout = { d: date, entries: [entry(press.id, [{ done: true, r: 8 }])] }
    const [choice] = rankLiveExercises({ workouts: prior, catalogue, available: catalogue, date,
      activeWorkout, source: press, goal: 'growth',
      swapContext: { entries: activeWorkout.entries, index: 0, budget: 45,
        replacement: exercise => ({ id: exercise.id, sets: [{ side: 'L', sec: 30 }, { side: 'R', sec: 30 }] }) } })
    expect(choice.projection.chest).toBe(1)
    expect(choice.reason).toContain('over your time budget')
    expect(activeWorkout.entries).toHaveLength(1)
  })

  it('retains favorites-only and include-new on live adds and swaps', () => {
    const activeWorkout = { d: date, entries: [entry(press.id)], smartConstraints: {selection:'favorites', favorites:[leg.id, fly.id], excludedMuscles:[]} }
    expect(ids({activeWorkout})).toEqual(expect.arrayContaining([leg.id, fly.id]))
    expect(ids({activeWorkout})).not.toContain(squat.id)
    expect(ids({activeWorkout, source:press})).toEqual([fly.id])
    const includeNew = { ...activeWorkout, smartConstraints: { selection:'new' } }
    expect(ids({activeWorkout:includeNew})).toContain(leg.id)
  })

  it('offers similar swaps without suggesting an existing active entry', () => {
    const activeWorkout = { d: date, entries: [entry(press.id), entry(squat.id)] }
    expect(ids({ activeWorkout, source: press })).toEqual([fly.id])
  })
})

describe('potential performance plateau', () => {
  it('needs five comparable sessions and rejects meaningful gains, duplicate dates and deloads', () => {
    const stable = samples()
    expect(detectPlateau(stable)).toMatchObject({ sessions: 5, spread: 0 })
    expect(detectPlateau(stable.slice(1))).toBeNull()
    expect(plateauStatus(stable.slice(1)).status).toBe('insufficient')
    expect(plateauStatus([...stable.slice(0, -1), record('2026-01-24', 105)]).status).toBe('varying')
    expect(detectPlateau([...stable.slice(1), stable[1]])).toBeNull()
    expect(detectPlateau([...stable.slice(0, -1), record('2026-01-24', 105)])).toBeNull()
    expect(detectPlateau([...stable.slice(0, -1), record('2026-01-24', 100, { plan: { kind: 'deload' } })])).toBeNull()
    expect(detectPlateau([...stable.slice(0, -1), record('2026-04-24', 100)])).toBeNull()
  })
})
