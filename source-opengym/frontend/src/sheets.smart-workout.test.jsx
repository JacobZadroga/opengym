// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, expect, test } from 'vitest'
import { createRoot } from 'react-dom/client'
import SmartWorkout from './components/SmartWorkout.jsx'
import { startSmartWorkout, finishWorkout } from './sheets.jsx'
import { useStore, DEF } from './store/useStore.js'
import { CATALOGUE } from './lib/exercises.js'
import { smartLiveFilters } from './lib/workout-generator.js'
import { rankLiveExercises } from './lib/intelligent-live.js'
import { setNav } from './lib/nav.js'
import { todayISO } from './lib/format.js'

let root
afterEach(()=>{ if (root) act(()=>root.unmount()) })
test('preview saves a standalone routine and starts without replacing history or scheduled routines',()=>{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true
  setNav(()=>{})
  const ex=CATALOGUE.find(e=>e.tg==='pectorals' && e.eq==='barbell')
  const saved={id:'existing',name:'Existing',ex:[{id:ex.id,sets:3,reps:10}]}
  const date=todayISO()
  const history=[{id:'logged',d:date,entries:[{id:ex.id,target:{prog:'off'},sets:[{r:10,w:25,done:true}]}]}]
  useStore.setState({user:null,S:{...DEF,workouts:history,active:null,weighIn:false,dayPlan:{[date]:'existing'},routines:[saved]}})
  const el=document.createElement('div')
  root=createRoot(el)
  act(()=>root.render(<SmartWorkout onStart={startSmartWorkout}/>))
  const button=text=>[...el.querySelectorAll('button')].find(b=>b.textContent.trim()===text)
  const click=text=>act(()=>button(text).click())
  const field=label=>[...el.querySelectorAll('label')].find(l=>l.firstChild?.textContent===label)
  const setInput=(input,value)=>act(()=>{
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,value)
    input.dispatchEvent(new Event('input',{bubbles:true}))
  })
  act(()=>{
    const select=field('Duration').querySelector('select')
    select.value='custom'
    select.dispatchEvent(new Event('change',{bubbles:true}))
  })
  const custom=field('Custom minutes').querySelector('input')
  for(const bad of ['',0,-1,181,1.5]) {
    setInput(custom,bad)
    expect(button('Generate').disabled).toBe(true)
    expect(el.textContent).toContain('Enter a duration from 1 to 180 whole minutes.')
  }
  setInput(custom,30)
  expect(button('Generate').disabled).toBe(false)
  click('Generate')
  expect(el.textContent).toContain('Estimated')
  const sets=field('Sets').querySelector('input')
  setInput(sets,'')
  expect(button('Start smart workout').disabled).toBe(true)
  setInput(sets,2)
  const rest=field('Rest seconds').querySelector('input')
  setInput(rest,75)
  click('Save as new routine')
  expect(useStore.getState().S.routines).toHaveLength(2)
  click('Start smart workout')
  const S=useStore.getState().S
  expect(S.active.entries.map(e=>e.id)).toEqual([ex.id])
  expect(S.active.smartBudgetSec).toBe(1800)
  expect(S.active.routineIds).toEqual([])
  expect(S.active.entries[0].sets[0].done).toBe(false)
  expect(S.dayPlan).toEqual({[date]:'existing'})
  expect(S.routines[0]).toEqual(saved)
  expect(S.workouts).toEqual(history)
  expect(S.active.entries[0].sets).toHaveLength(2)
  expect(S.active.entries[0].target).toMatchObject({restSec:75,prog:'off'})
  expect(S.active.entries[0].planned.sets).toBe(2)
  act(()=>useStore.getState().update(draft=>draft.active.entries[0].sets.forEach(set=>{set.done=true})))
  act(()=>finishWorkout())
  const after=useStore.getState().S
  expect(after.active).toBeNull()
  expect(after.workouts.find(w=>w.id==='logged')).toEqual(history[0])
  expect(after.workouts.find(w=>w.id!=='logged').entries[0]).toMatchObject({planned:{sets:2},target:{restSec:75,prog:'off'}})
  expect(after.routines[0]).toEqual(saved)
})

test('preview equipment and exclusions survive starting and resuming in live Add and Swap',()=>{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true
  setNav(()=>{})
  const db = CATALOGUE.filter(e=>e.tg==='pectorals' && e.eq==='dumbbell' && !/bench|incline|decline/i.test(e.n)).slice(0,3)
  const [chosen, kept, excluded] = db
  const gymOnly = CATALOGUE.find(e=>e.tg==='pectorals' && e.eq==='barbell')
  const date=todayISO()
  const history=[{id:'logged',d:date,entries:[...db,gymOnly].map(e=>({id:e.id,target:{prog:'off'},sets:[{r:10,w:25,done:true}]}))}]
  useStore.setState({user:null,S:{...DEF,workouts:history,active:null,weighIn:false,equipFilterOn:true,activeEquipId:'gym',
    equipProfiles:[{id:'gym',equipment:['barbell','bench'],accV:1},{id:'home',equipment:['dumbbell'],accV:1}],
    smartWorkoutPrefs:{profileId:'home',excludedExercises:[excluded.id],focus:'push'}}})
  const el=document.createElement('div')
  root=createRoot(el)
  const start = (name, rows, ...args)=>startSmartWorkout(name,[rows.find(r=>r.id===chosen.id)],...args)
  act(()=>root.render(<SmartWorkout onStart={start}/>))
  const click=text=>act(()=>[...el.querySelectorAll('button')].find(b=>b.textContent.trim()===text).click())
  click('Generate')
  click('Start smart workout')
  const live=JSON.parse(JSON.stringify(useStore.getState().S))
  expect(live.activeEquipId).toBe('gym')
  expect(live.active.smartConstraints).toMatchObject({ equipment:['dumbbell'], excludedExercises:[excluded.id], selection:'history', excludedMuscles:[] })
  // The same JSON round-trip the saved active state takes on resume.
  live.equipProfiles[1].equipment=[]
  live.muscleExcluded=['chest']
  live.smartWorkoutPrefs.selection='favorites'
  const base={state:live,workouts:live.workouts,catalogue:[...db,gymOnly],activeWorkout:live.active,date,focus:live.active.smartFocus,...smartLiveFilters(live,[...db,gymOnly])}
  expect(rankLiveExercises(base).map(x=>x.exercise.id)).toEqual([kept.id])
  expect(rankLiveExercises({...base,source:chosen}).map(x=>x.exercise.id)).toEqual([kept.id])
})
