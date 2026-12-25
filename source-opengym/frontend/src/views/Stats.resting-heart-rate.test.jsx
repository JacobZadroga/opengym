// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Stats from './Stats.jsx'

const mocks = vi.hoisted(() => ({ state: {}, nav: vi.fn() }))
vi.mock('../store/useStore.js', () => ({ useStore: select => select({ S: mocks.state }) }))
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.nav }))
vi.mock('../sheets.jsx', () => ({
  bwSheet: vi.fn(), weighInsSheet: vi.fn(), goalSheet: vi.fn(), calendarSheet: vi.fn(), workoutDetailSheet: vi.fn(),
  exerciseHistorySheet: vi.fn(), WorkoutRow: () => null, bwDeltaColor: () => 'inherit',
}))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 21, 12))
  mocks.nav.mockClear()
  mocks.state = { unit: 'lb', workouts: [], routines: [], customEx: [], bodyweight: [], exWeights: {},
    restingHeartRate: [{ d: '2026-09-20', bpm: 64 },{ d: '2026-10-01', bpm: 61 },{ d: '2026-10-19', bpm: 59 },{ d: '2026-10-21', bpm: 66 }] }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})
const card = () => host.querySelector('section[aria-label="Resting heart rate"]')
const chart = () => card().querySelector('[role="img"]')
const click = label => act(() => [...card().querySelectorAll('button')].find(b => b.textContent === label).click())

it('shows the smoothed chart on Stats itself and switches to recorded points', () => {
  const readings = structuredClone(mocks.state.restingHeartRate)
  act(() => root.render(<Stats />))
  expect(chart().getAttribute('aria-label')).toContain('7-day moving average, 3 readings')
  expect(chart().querySelector('polyline')).not.toBeNull()
  click('Readings')
  expect(chart().getAttribute('aria-label')).toContain('individual readings, 3 readings')
  expect(chart().querySelectorAll('circle')).toHaveLength(3)
  expect(chart().querySelector('polyline')).toBeNull()
  click('7 days')
  expect(chart().getAttribute('aria-label')).toContain('2 readings')
  click('Smoothed')
  expect(chart().getAttribute('aria-label')).toContain('7-day moving average, 2 readings')
  expect(mocks.state.restingHeartRate).toEqual(readings)
  expect(mocks.nav).not.toHaveBeenCalled()
  click('Log & history')
  expect(mocks.nav).toHaveBeenCalledWith('/resting-heart-rate')
})

it('keeps log and history available before there are readings', () => {
  mocks.state.restingHeartRate = []
  act(() => root.render(<Stats />))
  expect(chart()).toBeNull()
  expect(card().textContent).toContain('No readings in this range.')
  click('Log & history')
  expect(mocks.nav).toHaveBeenCalledWith('/resting-heart-rate')
})

it('leads with weight without displaying waist trends; preserves measurement data and navigation', () => {
  mocks.state.bodyweight = [{ d:'2026-10-18', w:180 }, { d:'2026-10-21', w:179 }]
  mocks.state.measurements = [{ d:'2026-09-24', waist:93 }, { d:'2026-10-21', waist:88 }]
  const measurements = structuredClone(mocks.state.measurements)
  act(() => root.render(<Stats />))
  const hero = host.querySelector('section[aria-label="Body weight"]')
  expect(hero).toBeTruthy()
  expect(hero.textContent).toContain('179.5 lb')
  expect(hero.textContent).not.toMatch(/waist/i)
  expect(hero.querySelectorAll('.chart').length).toBeLessThan(2)
  act(() => [...hero.querySelectorAll('button')].find(b => b.textContent === 'Measurements').click())
  expect(mocks.nav).toHaveBeenCalledWith('/measurements')
  expect(mocks.state.measurements).toEqual(measurements)
})
