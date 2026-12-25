// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import MuscleDevelopment from './MuscleDevelopment.jsx'
import { bindUI } from './ui.jsx'

const mocks = vi.hoisted(() => ({ update: vi.fn(), fatigueOptions: vi.fn() }))
vi.mock('../store/useStore.js', () => ({ useStore: { getState: () => ({ update: mocks.update }) } }))
vi.mock('../sheets.jsx', () => ({ workoutDetailSheet: vi.fn() }))
vi.mock('./BodyMap.jsx', () => ({ default: ({ onMuscle }) => <button onClick={() => onMuscle('chest')}>Map: Chest</button>, BodyMapLegend: () => null }))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))

vi.mock('../lib/muscle-intelligence.js', async importOriginal => {
  const original = await importOriginal()
  return { ...original, muscleIntelligence(history, opts) {
    mocks.fatigueOptions(opts)
    return original.muscleIntelligence(history, opts)
  } }
})

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root, sheetHost, sheetRoot
const state = { workouts: [], unit: 'lb', bodyweight: [], muscleExcluded: [] }
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  sheetHost = document.createElement('div')
  document.body.appendChild(sheetHost)
  sheetRoot = createRoot(sheetHost)
  bindUI({ getState: () => ({ openSheet(render) {
    sheetRoot.render(render(() => sheetRoot.render(null)))
  } }) })
  mocks.update.mockReset()
  mocks.fatigueOptions.mockClear()
})
afterEach(() => {
  act(() => { root.unmount(); sheetRoot.unmount() })
  sheetHost.remove()
  host.remove()
})
const choose = (title, label) => {
  const trigger = [...host.querySelectorAll('button[aria-haspopup="dialog"]')].find(b => b.getAttribute('aria-label').startsWith(title + ':'))
  act(() => trigger.click())
  const sheet = sheetHost.querySelector('[role=dialog]')
  expect(sheet.getAttribute('aria-label')).toBe(title)
  const choice = [...sheet.querySelectorAll('button')].find(b => b.textContent === label)
  act(() => choice.click())
  expect(sheetHost.querySelector('[role=dialog]')).toBeNull()
}

it('shows a profile when a muscle is tapped and gives a useful sparse-data state', () => {
  act(() => root.render(<MuscleDevelopment S={state} />))
  act(() => [...host.querySelectorAll('button')].find(b => b.textContent === 'Map: Chest').click())
  const profile = host.querySelector('[aria-label="Muscle profile"]')
  expect(profile.textContent).toContain('Chest')
  expect(profile.textContent).toContain('No completed working sets in this period.')
  expect(profile.textContent).toContain('At least three comparable training days')
  act(() => [...profile.querySelectorAll('button')].find(b => b.textContent.includes('Exclude from')).click())
  const copy = { ...state }
  mocks.update.mock.calls.at(-1)[0](copy)
  expect(copy.muscleExcluded).toEqual(['chest'])
})

it('switches between distinct recency and volume legends without rewriting preferences', () => {
  act(() => root.render(<MuscleDevelopment S={state} />))
  expect(host.querySelector('[aria-label="Last trained legend"]')).toBeTruthy()
  act(() => [...host.querySelectorAll('button')].find(b => b.textContent === '14-day volume').click())
  expect(host.querySelector('[aria-label="14-day volume legend"]')).toBeTruthy()
  expect(mocks.update).not.toHaveBeenCalled()
})

it('does not use future weigh-ins for fatigue', () => {
  act(() => root.render(<MuscleDevelopment S={{ ...state, bodyweight: [
    { d: '2026-01-12', w: 180 }, { d: '9999-01-20', w: 195 }, { d: '2026-01-17', w: Infinity },
  ] }} />))
  expect(mocks.fatigueOptions.mock.lastCall[0].bodyweightKg).toBeCloseTo(81.65, 1)
})
