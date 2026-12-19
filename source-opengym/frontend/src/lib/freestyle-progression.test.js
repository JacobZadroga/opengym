import { describe, expect, it } from 'vitest'
import { freestyleProgression, keepsFreestylePrescription } from './session-start.js'
import { CATALOGUE } from './exercises.js'

const lift = CATALOGUE.find(ex => ex.tg === 'pectorals' && ex.eq === 'barbell')
const config = { id: lift.id, sets: 3, reps: 8, weight: 50, mode: 'reps', inc: 2.5, prog: 'linear' }
const history = { unit: 'kg', workouts: [{ d: '2026-12-01', entries: [{ id: lift.id, target: config,
  sets: Array.from({ length: 3 }, () => ({ done: true, r: 8, w: 50 })) }] }] }

describe('freestyle prescriptions', () => {
  it('uses the configured policy and does not apply a recommendation over a manual edit', () => {
    const proposal = freestyleProgression(history, config)
    expect(proposal?.plan.why.length).toBeGreaterThan(0)
    expect(proposal.sets.every(set => !set.done)).toBe(true)
    expect(keepsFreestylePrescription(proposal.target, proposal.target)).toBe(true)
    expect(keepsFreestylePrescription({ ...proposal.target, weight: 47.5 }, proposal.target)).toBe(false)
    expect(history.workouts[0].entries[0].sets[0].w).toBe(50)
  })
  it('does not override a disabled or missing policy, or invent a starting load', () => {
    expect(freestyleProgression(history, { ...config, prog: 'off' })).toBeNull()
    expect(freestyleProgression(history, { ...config, prog: undefined })).toBeNull()
    expect(freestyleProgression({ unit: 'kg', workouts: [] }, config)).toBeNull()
  })
})
