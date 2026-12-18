// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, expect, test } from 'vitest'
import { createRoot } from 'react-dom/client'
import SmartWorkout from './components/SmartWorkout.jsx'
import { startSmartWorkout } from './sheets.jsx'
import { useStore, DEF } from './store/useStore.js'
import { CATALOGUE } from './lib/exercises.js'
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
  const click=text=>act(()=>[...el.querySelectorAll('button')].find(b=>b.textContent.trim()===text).click())
  click('Generate')
  expect(el.textContent).toContain('Estimated')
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
})
