// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { EXDB } from './lib/exercises.js'
import { exercisePicker } from './sheets.jsx'
import { suggestFreestyleExercises } from './lib/freestyle-suggestions.js'

const set = { done: true }
const workout = (d, ...entries) => ({ d, entries: entries.map(ex => ({ id: ex.id, sets: ex.sets || [set] })) })

it('ranks lower 14-day training, excludes unfinished, future, unavailable and current exercises', () => {
  const leg = { id: 'leg', tg: 'quads' }, back = { id: 'back', tg: 'lats' }
  const moreLeg = { id: 'moreLeg', tg: 'quads' }, unfinished = { id: 'unfinished', tg: 'chest', sets: [{ done: false }] }
  const current = { id: 'current', tg: 'arms' }, future = { id: 'future', tg: 'arms' }, noKit = { id: 'noKit', tg: 'chest' }
  const catalogue = [leg, back, moreLeg, unfinished, current, future, noKit]
  const history = [workout('2026-01-01', back, current, noKit), workout('2026-01-15', moreLeg, unfinished), workout('2026-01-17', leg), workout('2026-01-21', future)]
  expect(suggestFreestyleExercises(history, catalogue, catalogue.filter(ex => ex !== noKit), [current], '2026-01-20')).toEqual([back, leg, moreLeg])
  expect(suggestFreestyleExercises([], catalogue, catalogue, [], '2026-01-20')).toEqual([])
})

it('uses six completed active chest sets once and skips active warm-ups and unchecked sets', () => {
  const chest = { id: 'chest', tg: 'chest' }, fly = { id: 'fly', tg: 'chest' }
  const legs = { id: 'legs', tg: 'quads' }, back = { id: 'back', tg: 'lats', sets: Array(8).fill(set) }
  const catalogue = [chest, fly, legs, back]
  const active = { id: 'active', ...workout('2026-01-20', {
    ...chest, sets: [...Array(6).fill(set), ...Array(9).fill({ done: false }),
      { done: true, phase: 'warmup' }, { sides: { L: { done: true }, R: { done: false } } }],
  }) }
  const history = [workout('2026-01-01', fly, legs), workout('2026-01-19', back)]
  expect(suggestFreestyleExercises(history, catalogue, catalogue, [], active.d)).toEqual([fly, legs, back])
  expect(suggestFreestyleExercises([...history, active], catalogue, catalogue, active.entries, active.d, 5, active.id))
    .toEqual([legs, fly, back])
})

it('offers one exercise per muscle first, then fills the remainder in rank order', () => {
  const lats = ['pulldown', 'row', 'pullup'].map(id => ({ id, tg: 'lats' }))
  const quads = { id: 'squat', tg: 'quads' }
  const catalogue = [...lats, quads]
  const history = [...lats.map(ex => workout('2026-01-01', ex)), workout('2026-01-19', quads)]
  const rank = limit => suggestFreestyleExercises(history, catalogue, catalogue, [], '2026-01-20', limit)
  expect(rank(2).map(ex => ex.id)).toEqual(['pulldown', 'squat'])
  expect(rank(5).map(ex => ex.id)).toEqual(['pulldown', 'squat', 'pullup', 'row'])
})

it('suggests past exercises in the opted-in Add exercise picker and adds only on click', () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const ex = EXDB.find(e => e.tg)
  const pick = vi.fn()
  useUI.setState({ sheets: [] })
  useStore.setState({ S: { ...structuredClone(DEF), workouts: [workout('2026-01-01', ex)], active: { d: '2026-01-20', entries: [] } }, user: null })
  exercisePicker(pick, { freestyleSuggestions: true })
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(useUI.getState().sheets.at(-1).render(() => {})))
    const section = host.querySelector('[aria-label="Suggested from your history"]')
    expect(section).toBeTruthy()
    expect(host.querySelector('input[placeholder^="Search "]')).toBeTruthy()
    expect(pick).not.toHaveBeenCalled()
    act(() => section.querySelector('button').click())
    expect(pick).toHaveBeenCalledWith(ex, true, true)
  } finally {
    act(() => root.unmount())
    useUI.setState({ sheets: [] })
    useStore.setState({ S: structuredClone(DEF), user: null })
  }
})

it('reorders the picker on reopen after six working sets are checked off', () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const [press, fly] = EXDB.filter(e => e.bp === 'chest' && e.tg === 'pectorals')
  const legs = EXDB.find(e => e.tg === 'quads')
  useUI.setState({ sheets: [] })
  const state = { ...structuredClone(DEF), workouts: [workout('2026-01-01', fly), workout('2026-01-19', legs)],
    active: { id: 'current', d: '2026-01-20', entries: [{ id: press.id, sets: Array(6).fill({ done: false }) }] } }
  useStore.setState({ S: state, user: null })
  const host = document.createElement('div')
  const root = createRoot(host)
  const open = () => act(() => {
    exercisePicker(vi.fn(), { freestyleSuggestions: true })
    root.render(useUI.getState().sheets.at(-1).render(() => {}))
  })
  const firstLabel = () => host.querySelector('[aria-label="Suggested from your history"] button').getAttribute('aria-label')
  try {
    open()
    const chestFirst = firstLabel()
    act(() => root.render(null))
    useUI.setState({ sheets: [] })
    useStore.setState({ S: { ...state, active: { ...state.active, entries: [{ id: press.id, sets: Array(6).fill(set) }] } } })
    open()
    expect(firstLabel()).not.toBe(chestFirst)
    expect(host.querySelectorAll('[aria-label="Suggested from your history"] button').item(1).getAttribute('aria-label')).toBe(chestFirst)
  } finally {
    act(() => root.unmount())
    useUI.setState({ sheets: [] })
    useStore.setState({ S: structuredClone(DEF), user: null })
  }
})
