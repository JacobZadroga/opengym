// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import MuscleDevelopment from './MuscleDevelopment.jsx'

const mocks = vi.hoisted(() => ({ update: vi.fn() }))
vi.mock('../store/useStore.js', () => ({ useStore: { getState: () => ({ update: mocks.update }) } }))
vi.mock('../sheets.jsx', () => ({ workoutDetailSheet: vi.fn() }))
vi.mock('./BodyMap.jsx', () => ({ default: ({ onMuscle }) => <button onClick={() => onMuscle('chest')}>Map: Chest</button>, BodyMapLegend: () => null }))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
const state = { workouts: [], unit: 'lb', bodyweight: [], muscleExcluded: [] }
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  mocks.update.mockReset()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const choose = (select, value) => act(() => {
  select.value = value
  select.dispatchEvent(new Event('change', { bubbles: true }))
})

it('shows a profile when a muscle is tapped and gives a useful sparse-data state', () => {
  act(() => root.render(<MuscleDevelopment S={state} />))
  act(() => host.querySelector('button').click())
  const profile = host.querySelector('[aria-label="Muscle profile"]')
  expect(profile.textContent).toContain('Chest')
  expect(profile.textContent).toContain('No completed working sets in this period.')
  expect(profile.textContent).toContain('At least three comparable training days')
  act(() => [...profile.querySelectorAll('button')].find(b => b.textContent.includes('Exclude from')).click())
  const copy = { ...state }
  mocks.update.mock.calls.at(-1)[0](copy)
  expect(copy.muscleExcluded).toEqual(['chest'])
})

it('saves the visualization preference and exposes custom dates', () => {
  act(() => root.render(<MuscleDevelopment S={state} />))
  const [period, mode] = host.querySelectorAll('select')
  choose(mode, 'strength')
  const copy = { ...state }
  mocks.update.mock.calls.at(-1)[0](copy)
  expect(copy.muscleDevelopmentMode).toBe('strength')
  choose(period, 'custom')
  expect(host.querySelectorAll('input[type=date]')).toHaveLength(2)
})
