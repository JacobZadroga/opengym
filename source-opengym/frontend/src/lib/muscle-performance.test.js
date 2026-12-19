import { describe, it, expect } from 'vitest'
import { buildMuscleHistory } from './muscle-intelligence.js'
import { muscleActivity, musclePerformance } from './muscle-performance.js'

const catalogue = [
  { id: 'press', n: 'Press', tg: 'pectorals' },
  { id: 'fly', n: 'Fly', tg: 'pectorals' },
]
const entry = (id,w) => ({ id, sets: [{ w, r: 5, done: true }, { w:900,r:5,done:false }] })
const dates = ['2026-12-01','2026-12-04','2026-12-07']
const workouts = dates.map((d,i) => ({ d, id: 'day'+i, entries: [entry('press', 200 + i*10), entry('fly', 20 + i)] }))
const history = buildMuscleHistory({ catalogue, date: '2026-12-08', workouts })

describe('muscle progress analytics', () => {
  it('normalizes exercise changes before combining very different loads', () => {
    const result = musclePerformance(history, { unit: 'lb' }).chest
    expect(result.change).toBeCloseTo(10, 0)
    expect(result.exercises).toHaveLength(2)
    expect(result.points.map(p => p.d)).toEqual(dates)
    expect(result.exercises.find(e => e.id === 'fly').best).toBeLessThan(30)
  })
  it('does not invent a trend when only two days are visible', () => {
    expect(musclePerformance(history, {}, {startDate:dates[1]}).chest.change).toBeNull()
  })
  it('uses actual contributing days and counts the workout only once', () => {
    const result = muscleActivity(history, 'chest', { startDate: dates[1] })
    expect(result.volume.map(p => [p.d,p.y])).toEqual(dates.slice(1).map(d => [d,2]))
    expect(result.frequency.map(p => p.y)).toEqual([1,1])
    expect(result.exercises.map(e => e.effective)).toEqual([2,2])
  })
})
