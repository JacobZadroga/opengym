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
    expect(pick).toHaveBeenCalledWith(ex, true)
  } finally {
    act(() => root.unmount())
    useUI.setState({ sheets: [] })
    useStore.setState({ S: structuredClone(DEF), user: null })
  }
})
