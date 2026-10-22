// @vitest-environment happy-dom
import React,{act} from 'react'
import {createRoot} from 'react-dom/client'
import {MemoryRouter} from 'react-router-dom'
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest'
import PlanJSON from './PlanJSON.jsx'
import {DEF,useStore} from '../store/useStore.js'
import {useUI} from '../store/useUI.js'
import {SAMPLE_JSON} from '../lib/plan-json.js'
globalThis.IS_REACT_ACT_ENVIRONMENT=true
let host,root,update,originalUpdate,clipboard
function button(text){const found=[...host.querySelectorAll('button')].find(b=>b.textContent.trim()===text);expect(found,`button ${text}`).toBeTruthy();return found}
function click(text){act(()=>button(text).click())}
function type(selector,value){act(()=>{const el=host.querySelector(selector);Object.getOwnPropertyDescriptor(el.constructor.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))})}
beforeEach(()=>{
 originalUpdate=useStore.getState().update
 const S=structuredClone(DEF);S.routines=[{id:'existing',name:'Existing routine',ex:[]}];S.week={2:['existing']};S.workouts=[{id:'logged',d:'2026-01-01',ex:[]}]
 update=vi.fn(mut=>{const draft=structuredClone(useStore.getState().S);mut(draft);useStore.setState({S:draft})})
 useStore.setState({S,update});useUI.setState({sheets:[],toastMsg:''})
 clipboard=vi.fn().mockResolvedValue(undefined);Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:clipboard}})
 host=document.createElement('div');document.body.appendChild(host);root=createRoot(host)
 act(()=>root.render(<MemoryRouter><PlanJSON/></MemoryRouter>))
})
afterEach(()=>{act(()=>root.unmount());host.remove();useStore.setState({update:originalUpdate});vi.restoreAllMocks()})
describe('JSON importer screen',()=>{
 it('pastes, previews and adds routines without replacing existing data',()=>{
  type('textarea',SAMPLE_JSON);click('Validate & preview');expect(update).not.toHaveBeenCalled();expect(host.textContent).toContain('barbell full squat');expect(host.querySelector('input[type=checkbox]').checked).toBe(false)
  click('Add routines to my plan');expect(update).toHaveBeenCalledTimes(1)
  const S=useStore.getState().S;expect(S.routines).toHaveLength(2);expect(S.routines[0].id).toBe('existing');expect(S.workouts[0].id).toBe('logged');expect(S.week).toEqual({2:['existing']})
 })
 it('only replaces weekday assignments after opt-in',()=>{
  type('textarea',SAMPLE_JSON);click('Validate & preview');act(()=>host.querySelector('input[type=checkbox]').click());click('Add routines to my plan')
  const S=useStore.getState().S,id=S.routines[1].id;expect(S.week).toEqual({1:[id],3:[id],5:[id]});expect(S.scheduleMode).toBe('week');expect(S.workouts[0].id).toBe('logged')
 })
 it('rejects malformed input and invalidates a preview when the payload changes',()=>{
  type('textarea','{bad');click('Validate & preview');expect(host.querySelector('[role=alert]').textContent).toContain('invalid JSON');expect(update).not.toHaveBeenCalled()
  type('textarea',SAMPLE_JSON);click('Validate & preview');expect(host.querySelector('input[type=checkbox]')).not.toBeNull()
  type('textarea','{}');expect(host.querySelector('input[type=checkbox]')).toBeNull();expect([...host.querySelectorAll('button')].some(b=>b.textContent==='Add routines to my plan')).toBe(false)
 })
 it('copies sample JSON and allows trying it without saving',async()=>{
  click('Sample & ChatGPT prompt');await act(async()=>button('Copy sample JSON').click());expect(clipboard).toHaveBeenCalledWith(SAMPLE_JSON)
  click('Try sample');expect(host.querySelector('textarea').value).toBe(SAMPLE_JSON);expect(update).not.toHaveBeenCalled()
 })
 it('includes selected catalogue exercises in the copied ChatGPT prompt',async()=>{
  click('Sample & ChatGPT prompt');type('#plan-exercise-search','barbell bench press')
  const row=[...host.querySelectorAll('.pj-lookup li')].find(li=>li.querySelector('strong')?.textContent==='barbell bench press');expect(row).toBeTruthy();act(()=>row.querySelector('button').click())
  await act(async()=>button('Copy ChatGPT prompt + 1 exercises').click());const copied=clipboard.mock.calls[0][0];expect(copied).toContain('"exerciseId": "0025"');expect(copied).toContain('Use these exercises from my catalogue')
 })
})
