// @vitest-environment happy-dom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {afterEach,beforeAll,expect,it,vi} from 'vitest'
import Stats from './Stats.jsx'
import {CATALOGUE} from '../lib/exercises.js'
const mocks=vi.hoisted(()=>({state:{},nav:vi.fn(),detail:vi.fn()}))
vi.mock('../store/useStore.js',()=>({useStore:Object.assign(select=>select({S:mocks.state}),{getState:()=>({update: fn=>fn(mocks.state)})})}))
vi.mock('react-router-dom',()=>({useNavigate:()=>mocks.nav}))
vi.mock('../sheets.jsx',()=>({bwSheet:vi.fn(),goalSheet:vi.fn(),calendarSheet:vi.fn(),workoutDetailSheet:mocks.detail,exerciseHistorySheet:vi.fn(),WorkoutRow:()=>null,bwDeltaColor:()=> 'inherit'}))
beforeAll(()=>import('../lib/body-paths.js'))
globalThis.IS_REACT_ACT_ENVIRONMENT=true
// This checks DOM interactions, not visual layout or physical touch geometry.
let root,host
afterEach(()=>{if (root) act(()=>root.unmount()); host?.remove(); vi.useRealTimers(); delete document.documentElement.dataset.theme})
const matrix=[375,390,430,1024].flatMap(width=>['light','dark'].map(theme=>[width,theme]))
it.each(matrix)('renders the DOM and enters muscle/profile and HR flows at %s with %s theme setting', async (width,theme)=>{
  vi.useFakeTimers({toFake:['Date']})
  vi.setSystemTime(new Date(2026,9,21,12))
  window.happyDOM.setInnerWidth(width)
  document.documentElement.dataset.theme=theme
  const pick=re=>CATALOGUE.find(e=>re.test(e.n.toLowerCase())).id
  const chest=pick(/barbell bench press/), back=pick(/lat pulldown/), arms=pick(/barbell curl/)
  const entry=(id,w)=>({id,sets:[{done:true,w,r:5}],target:{mode:'reps'}})
  const workouts=[11,14,17,20].map((d,i)=>({id:'qa'+i,d:'2026-10-'+d,entries:[entry(chest,145+i*5),entry(back,125-i*5),entry(arms,55)]}))
  mocks.state={unit:'lb',workouts,theme,routines:[],customEx:[],bodyweight:[],active:{id:'qa-active',entries:[]},exWeights:{},muscleDevelopmentMode:'strength',restingHeartRate:[{d:'2026-10-18',bpm:63},{d:'2026-10-19',bpm:59},{d:'2026-10-20',bpm:64}]}
  host=document.createElement('div');document.body.appendChild(host); root=createRoot(host)
  await act(async()=>root.render(<Stats/>))
  const card=host.querySelector('[aria-label="Muscle development"]')
  const signed=()=>[...card.querySelectorAll('.bodymap .bm-m')]
  expect(signed().some(el=>el.classList.contains('bm-up'))).toBe(true)
  expect(signed().some(el=>el.classList.contains('bm-down'))).toBe(true)
  expect(signed().some(el=>el.classList.contains('bm-steady'))).toBe(true)
  expect(signed().some(el=>el.classList.contains('bm-missing'))).toBe(true)
  act(()=>signed().find(el=>el.getAttribute('aria-label').startsWith('Chest:')).dispatchEvent(new Event('click',{bubbles:true})))
  const profile=card.querySelector('[aria-label="Muscle profile"]')
  expect(profile.textContent).toContain('Exercise contributions')
  const add=[...profile.querySelectorAll('button')].find(b=>b.textContent.includes('Add to current workout'))
  act(()=>add.click());expect(mocks.nav.mock.lastCall[0]).toBe('/workout?suggestedExercise='+chest)
  const select=card.querySelector('select')
  act(()=>{select.value='custom';select.dispatchEvent(new Event('change',{bubbles:true}))})
  expect(card.querySelectorAll('input[type=date]')).toHaveLength(2)
  const hr=host.querySelector('section[aria-label="Resting heart rate"]')
  expect(hr.querySelector('polyline')).toBeTruthy()
  act(()=>[...hr.querySelectorAll('button')].find(b=>b.textContent==='Readings').click())
  expect(hr.querySelectorAll('circle')).toHaveLength(3)
  expect(hr.querySelector('polyline')).toBeNull()
})
