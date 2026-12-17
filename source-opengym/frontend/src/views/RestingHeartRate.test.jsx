// @vitest-environment happy-dom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {MemoryRouter} from 'react-router-dom'
import {beforeEach,afterEach,it,expect,vi} from 'vitest'
import RestingHeartRate from './RestingHeartRate.jsx'
import {DEF,useStore,hasData} from '../store/useStore.js'
import {todayISO} from '../lib/format.js'
const dialog=vi.hoisted(()=>({pending:null}))
vi.mock('../sheets.jsx',()=>({confirmSheet:options=>{dialog.pending=options}}))
globalThis.IS_REACT_ACT_ENVIRONMENT=true
let root,host,originalUpdate
function type(selector,value){act(()=>{const el=host.querySelector(selector);Object.getOwnPropertyDescriptor(el.constructor.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))})}
function submit(){act(()=>host.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))}
beforeEach(()=>{originalUpdate=useStore.getState().update;useStore.setState({S:structuredClone(DEF),update:fn=>{const s=structuredClone(useStore.getState().S);fn(s);useStore.setState({S:s})}});host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);act(()=>root.render(<MemoryRouter><RestingHeartRate/></MemoryRouter>))})
afterEach(()=>{act(()=>root.unmount());host.remove();useStore.setState({update:originalUpdate});dialog.pending=null})
it('logs, charts, edits and deletes a reading through the screen',()=>{type('input[type=number]','62');type('textarea','From watch');submit();expect(useStore.getState().S.restingHeartRate[0]).toMatchObject({d:todayISO(),bpm:62,note:'From watch'});expect(hasData(useStore.getState().S)).toBe(true);expect(host.querySelector('[role=img]')).not.toBeNull();act(()=>host.querySelector('[aria-label^="Edit reading"]').click());expect(host.querySelector('input[type=date]').disabled).toBe(true);type('input[type=number]','60');submit();expect(useStore.getState().S.restingHeartRate).toHaveLength(1);expect(useStore.getState().S.restingHeartRate[0].bpm).toBe(60);act(()=>host.querySelector('[aria-label^="Delete reading"]').click());expect(useStore.getState().S.restingHeartRate).toHaveLength(1);act(()=>dialog.pending.onConfirm());expect(useStore.getState().S.restingHeartRate).toEqual([])})
it('rejects missing values and duplicate dates without overwriting history',()=>{submit();expect(host.querySelector('[role=alert]').textContent).toContain('number');type('input[type=number]','65');submit();type('input[type=number]','70');submit();expect(host.querySelector('[role=alert]').textContent).toContain('already');expect(useStore.getState().S.restingHeartRate[0].bpm).toBe(65)})
it('preserves resting readings through a JSON backup restore',()=>{type('input[type=number]','62');submit();const saved=JSON.stringify(useStore.getState().S);const restored=Object.assign(structuredClone(DEF),JSON.parse(saved));expect(restored.restingHeartRate[0].bpm).toBe(62);expect(restored.unit).toBe(DEF.unit)})
it('shows trend direction for 7, 30 and 90 day windows',()=>{
 const today=todayISO()
 const day=offset=>{const date=new Date(`${today}T12:00:00`);date.setDate(date.getDate()-offset);return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`}
 const entries=[[85,81],[60,79],[26,46],[20,48],[4,64],[2,63],[0,64]].map(([offset,bpm])=>({d:day(offset),bpm}))
 act(()=>useStore.getState().update(s=>{s.restingHeartRate=entries}))
 const pick=label=>act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent===label).click())
 const trend=()=>host.querySelector('[aria-live="polite"]').textContent
 expect(trend()).toContain('Trending up')
 pick('7 days');expect(trend()).toContain('Holding steady')
 pick('90 days');expect(trend()).toContain('Trending down')
})
it('shows limited coverage rather than a confident trend for a cluster of readings',()=>{
 const day=offset=>{const date=new Date(`${todayISO()}T12:00:00`);date.setDate(date.getDate()-offset);return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`}
 act(()=>useStore.getState().update(s=>{s.restingHeartRate=[{d:day(4),bpm:55},{d:day(2),bpm:60},{d:day(0),bpm:65}]}))
 expect(host.querySelector('[aria-live="polite"]').textContent).toContain('Limited coverage')
 act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='7 days').click())
 expect(host.querySelector('[aria-live="polite"]').textContent).toContain('Trending up')
})

it('labels three consecutive readings limited in 7-, 30-, and 90-day windows, but not All time',()=>{
 const today=todayISO()
 const day=offset=>{const date=new Date(`${today}T12:00:00`);date.setDate(date.getDate()-offset);return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`}
 act(()=>useStore.getState().update(s=>{s.restingHeartRate=[{d:day(2),bpm:55},{d:day(1),bpm:60},{d:today,bpm:65}]}))
 for(const range of ['7 days','30 days','90 days','All time']){
  act(()=>[...host.querySelectorAll('button')].find(b=>b.textContent===range).click())
  expect(host.querySelector('[aria-live="polite"]').textContent).toContain(range==='All time'?'Trending up':'Limited coverage')
  expect(host.querySelector('[role="img"]').getAttribute('aria-label')).toContain('3 readings')
 }
})
