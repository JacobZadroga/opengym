import { expect,it } from 'vitest'
import { eligibility } from './exercise-eligibility.js'

const press = { id:'mock-press', tg:'pectorals', eq:'dumbbell', primaries:['pectorals'], secondaries:['triceps'] }
const history = { exerciseHistory:new Map([[press.id,{workingSets:1}]]) }
it('blocks all mapped muscles even at zero secondary credit',()=>{
  expect(eligibility({history})(press)).toBe(true)
  expect(eligibility({history,state:{muscleSecondaryCredit:0,muscleExcluded:['triceps']}})(press)).toBe(false)
  expect(eligibility({history,state:{muscleExcluded:['Pectorals']}})(press)).toBe(false)
})
it('enforces snapshot and active duplicates without silently relaxing mode',()=>{
  const state = { favEx:[], muscleExcluded:['triceps'], active:{smartFocus:'push',entries:[],smartConstraints:{equipment:['dumbbell'],selection:'favorites',favorites:[press.id],excludedMuscles:[]}}}
  expect(eligibility({state})(press)).toBe(true)
  expect(eligibility({state:{...state,active:{...state.active,entries:[{id:press.id}]}}})(press)).toBe(false)
  expect(eligibility({state:{...state,active:{...state.active,smartFocus:'pull'}}})(press)).toBe(false)
  expect(eligibility({state,selection:'history'})(press)).toBe(false)
})
