import { expect, test } from 'vitest'
import { buildCompletedWorkout } from './finish-workout.js'
import { generateSmartWorkout, prepareSmartContext, editSmartRow } from './workout-generator.js'
import { CATALOGUE } from './exercises.js'
const date = '2026-12-18'
const row = CATALOGUE.find(ex=>ex.tg==='upper back' && ex.eq==='cable')
const press = CATALOGUE.find(ex=>ex.tg==='pectorals' && ex.eq==='barbell')
const entry=(ex,done=true)=>({id:ex.id,target:{sets:3,reps:10,prog:'off'},sets:Array.from({length:3},()=>({r:10,w:40,done}))})
const state={workouts:[{id:'w1',d:'2026-12-16',entries:[entry(row),entry(press,false)]}],
  resumes:[],routines:[],dayPlan:{},week:[],unit:'lb',restSec:90,favEx:[press.id]}
test.each([15,30,45,60,90,27])('deterministic %i minute plan respects completed-work filters',minutes=>{
  const ctx=prepareSmartContext(state,date,{minutes})
  const a=generateSmartWorkout(ctx)
  expect(a.rows.map(r=>r.id)).toEqual([row.id])
  expect(a.rows[0].sets.find(s=>s.w)?.w).toBe(40)
  expect(a.seconds).toBeLessThanOrEqual(minutes*60)
  expect(generateSmartWorkout(ctx).rows).toEqual(a.rows)
})
test('custom focus, favorites and unavailable equipment are independent filters',()=>{
  expect(generateSmartWorkout(prepareSmartContext(state,date,{focus:'custom',muscles:['chest']})).rows).toEqual([])
  expect(generateSmartWorkout(prepareSmartContext(state,date,{selection:'favorites'})).rows.map(r=>r.id)).toEqual([press.id])
  const home={...state,equipProfiles:[{id:'home',equipment:[],accV:1}]}
  expect(generateSmartWorkout(prepareSmartContext(home,date,{profileId:'home'})).rows).toEqual([])
})
test('keeps edited locked exercises and flags a time conflict through the estimate',()=>{
  const ctx=prepareSmartContext(state,date,{minutes:15})
  const [base]=generateSmartWorkout(ctx).rows
  const locked={...editSmartRow(base,{sets:20,restSec:120},state),locked:true}
  const result=generateSmartWorkout(ctx,{generation:2,locked:[locked]})
  expect(result.rows).toEqual([locked])
  expect(result.seconds).toBeGreaterThan(result.budget)
  expect(locked.sets.every(s=>!s.done)).toBe(true)
})

test('goals use suitable reps without overriding disabled progression',()=>{
  const ctx=prepareSmartContext(state,date,{goal:'strength'})
  const [strength]=generateSmartWorkout(ctx).rows
  expect(strength.target.reps).toBe(5)
  expect(strength.target.weight).toBe(40)
  expect(strength.plan.kind).toBe('off')
  const [endurance]=generateSmartWorkout(prepareSmartContext(state,date,{goal:'endurance'})).rows
  expect(endurance.target.reps).toBe(15)
})

test('zero-weight secondary mapping still respects anatomical exclusions',()=>{
  const blocked={...state,muscleExcluded:['biceps'],muscleSecondaryCredit:0}
  expect(generateSmartWorkout(prepareSmartContext(blocked,date)).rows.map(r=>r.id)).toEqual([])
})

test('an automatic focus without a feasible pair falls back to full body',()=>{
  const ctx=prepareSmartContext(state,date,{minutes:1})
  expect(generateSmartWorkout(ctx).focus).toBe('full')
})

test('uses the completed Smart Workout focus when generating the next automatic plan',()=>{
  const back = CATALOGUE.find(e=>e.tg==='upper back' && e.eq==='cable')
  const curl = CATALOGUE.find(e=>e.tg==='biceps' && e.eq==='cable' && !/bench|incline|decline/i.test(e.n))
  const wt = { id:'prior', d:date, start:1, smartFocus:'pull', entries:[entry(back), entry(curl)] }
  const next = { ...state, workouts:[wt] }
  const make = s => {
    const context = prepareSmartContext(s,date)
    for (const muscle of Object.values(context.stats)) muscle.priority = 61
    return generateSmartWorkout(context)
  }
  expect(make({ ...next, workouts:[{...wt, smartFocus:undefined}] }).focus).toBe('pull')
  const completed = buildCompletedWorkout(wt, {end:2})
  expect(completed.smartFocus).toBe('pull')
  expect(make({ ...next, workouts:[completed] }).focus).toBe('full')
  expect(buildCompletedWorkout({...wt, smartFocus:undefined},{end:2})).not.toHaveProperty('smartFocus')
})

test.each(['', '  ', 0, -1, 181, 1.5, 'abc', Infinity, NaN])('rejects invalid duration %s rather than substituting a budget',minutes=>{
  const ctx=prepareSmartContext(state,date,{minutes})
  expect(generateSmartWorkout(ctx)).toMatchObject({invalidDuration:true,rows:[],budget:0})
})

test('rest-only edits preserve exactly the recommendation, rows and original plan snapshot',()=>{
  const original={ id:row.id, target:{id:row.id,sets:2,reps:12,repsMin:8,rowReps:[12,10],weight:50},
    planned:{sets:2,reps:10,repsMin:8,weight:45}, plan:{policy:'triple',kind:'up',why:['Previous target reached']},
    sets:[{r:12,w:50,done:false},{r:10,w:47,done:false}]}
  const rest=editSmartRow(original,{restSec:80},state)
  expect(rest.plan).toBe(original.plan)
  expect(rest.planned).toBe(original.planned)
  expect(rest.sets).toBe(original.sets)
  expect(rest.target.rowReps).toEqual([12,10])
  const revised=editSmartRow(rest,{sets:3,reps:8,weight:45},state)
  expect(revised.plan).toMatchObject({policy:'triple',kind:'hold'})
  expect(revised.target.rowReps).toBeUndefined()
  expect(revised.planned).toMatchObject({sets:3,reps:8,weight:45})
  expect(revised.planned.repsMin).toBeUndefined()
  expect(revised.sets).toHaveLength(3)
  expect(revised.sets.every(s=>s.r===8 && s.w===45 && !s.done)).toBe(true)
})

test('regeneration preserves a compatible lock, never one that is now excluded', () => {
  const previous = prepareSmartContext(state, date, { minutes: 30 })
  const locked = generateSmartWorkout(previous).rows[0]
  expect(generateSmartWorkout(previous, { generation: 2, locked: [locked] }).rows[0]).toEqual(locked)
  const changed = prepareSmartContext(state, date, { minutes: 30, excludedExercises: [locked.id] })
  expect(generateSmartWorkout(changed, { generation: 2, locked: [locked] })).toMatchObject({
    rows: [], incompatibleLocks: 1,
  })
})
