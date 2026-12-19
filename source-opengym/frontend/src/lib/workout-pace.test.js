import { expect, test } from 'vitest'
import { generateSmartWorkout, prepareSmartContext } from './workout-generator.js'
import { CATALOGUE } from './exercises.js'
import { isWarmupRow } from './workout-model.js'
const state={workouts:[],resumes:[],routines:[],dayPlan:{},week:[],unit:'lb',restSec:90,favEx:[]}
const familiar = [...new Set(CATALOGUE.map(ex=>ex.tg))].flatMap(tg=>CATALOGUE.filter(ex=>ex.tg===tg&&['barbell','cable','dumbbell','machine'].includes(ex.eq)).slice(0,3))
state.workouts=[{id:'prior',d:'2026-12-16',entries:familiar.map(ex=>({id:ex.id,target:{sets:3,reps:10,prog:'off'},sets:Array.from({length:3},()=>({r:10,w:40,done:true}))}))}]
test.each([[45,4,12],[60,5,15]])('%i min: caps volume despite ample eligible exercises',(minutes,maxExercises,maxSets)=>{
  const p=generateSmartWorkout(prepareSmartContext(state,'2026-12-18',{minutes,focus:'full'}))
  const workingSets=p.rows.reduce((n,row)=>n+row.sets.filter(set=>!isWarmupRow(set)&&set.side!=='R').length,0)
  expect(p.rows.length).toBeGreaterThanOrEqual(3)
  expect(p.rows.length).toBeLessThanOrEqual(maxExercises)
  expect(workingSets).toBeLessThanOrEqual(maxSets)
  expect(p.seconds).toBeLessThanOrEqual(minutes*60)
  expect(p.rows.every(row=>row.target.restSec===90)).toBe(true)
})
