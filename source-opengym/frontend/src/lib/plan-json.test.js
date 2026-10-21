import {describe,it,expect} from 'vitest'
import {parsePlanJSON,SAMPLE_JSON,SAMPLE_PLAN,PLAN_PROMPT} from './plan-json.js'
import {mergePlan} from './plan-share.js'
const sample=()=>JSON.parse(SAMPLE_JSON)
const parse=data=>parsePlanJSON(JSON.stringify(data))
describe('ChatGPT JSON plan import',()=>{
 it('imports the documented sample without changing history or existing routines',()=>{
  const bundle=parsePlanJSON(SAMPLE_JSON), old={id:'old',name:'Existing',ex:[]}
  const state={unit:'kg',routines:[old],customEx:[],week:{2:['old']},workouts:[{id:'logged'}]}
  mergePlan(state,bundle)
  expect(bundle).toMatchObject({routineCount:1,exerciseCount:3,scheduledDays:3,dropped:0})
  expect(state.routines[0]).toBe(old);expect(state.routines[1].id).not.toBe('full-body')
  expect(state.routines[1].ex[0]).toMatchObject({id:'0043',sets:3,reps:8,restSec:120})
  expect(state.week).toEqual({2:['old']});expect(state.workouts).toEqual([{id:'logged'}])
  expect(PLAN_PROMPT).toContain(SAMPLE_JSON);expect(SAMPLE_PLAN.version).toBe(1)
 })
 it('only replaces the weekly schedule when selected and remaps fresh routine IDs',()=>{
  const state={unit:'kg',routines:[],customEx:[],week:{2:['existing']}}
  mergePlan(state,parsePlanJSON(SAMPLE_JSON),{schedule:true})
  const id=state.routines[0].id;expect(state.week).toEqual({1:[id],3:[id],5:[id]})
 })
 it('accepts Markdown code fences and resolves exact exercise names',()=>{
  const data=sample();delete data.routines[0].exercises[0].exerciseId
  data.routines[0].exercises[0].name='  BARBELL FULL SQUAT '
  expect(parsePlanJSON('```json\n'+JSON.stringify(data)+'\n```').exerciseCount).toBe(3)
 })
 it('converts lb prescriptions to the current unit',()=>{
  const data=sample();data.unit='lb';data.routines[0].exercises[0].weight=135
  expect(parse(data).routines[0].ex[0].weight).toBeCloseTo(61.25,1)
 })
 it('handles time and cardio prescriptions',()=>{
  const data=sample(),ex=data.routines[0].exercises
  ex[0]={exerciseId:'0043',sets:2,mode:'time',durationSeconds:30}
  ex[1]={exerciseId:'0025',sets:1,mode:'cardio',durationMinutes:20}
  const result=parse(data).routines[0].ex
  expect(result[0]).toMatchObject({mode:'time',sec:30});expect(result[1]).toMatchObject({mode:'cardio',min:20})
 })
 it.each([
  ['unknown ID',d=>d.routines[0].exercises[0].exerciseId='not-real','unknown ID'],
  ['mismatched name',d=>d.routines[0].exercises[0].name='deadlift','exact name'],
  ['unknown name',d=>{delete d.routines[0].exercises[0].exerciseId;d.routines[0].exercises[0].name='not-an-exercise'},'unknown exercise'],
  ['string sets',d=>d.routines[0].exercises[0].sets='3','whole number'],
  ['negative weight',d=>d.routines[0].exercises[0].weight=-1,'number'],
  ['unknown fields',d=>d.routines[0].exercises[0].setss=3,'unknown field'],
  ['duplicate keys',d=>d.routines.push(structuredClone(d.routines[0])),'unique'],
  ['bad schedule key',d=>d.schedule.Monday=['full-body'],'lowercase'],
  ['unknown routine reference',d=>d.schedule.monday=['missing'],'unknown routine key'],
  ['empty routines',d=>d.routines=[],'1–30'],
  ['bad unit',d=>d.unit='stones','kg'],
  ['version',d=>d.version=2,'must be 1'],
  ['wrong duration field',d=>d.routines[0].exercises[0].durationMinutes=20,'not duration'],
  ['invalid key',d=>d.routines[0].key='__proto__','routine key'],
  ['prototype ID',d=>d.routines[0].exercises[0].exerciseId='__proto__','unknown ID']
 ])('rejects %s with actionable errors',(_,mutate,error)=>{const data=sample();mutate(data);expect(()=>parse(data)).toThrow(error)})
 it('refuses malformed JSON, non-objects and oversized input',()=>{expect(()=>parsePlanJSON('{oops')).toThrow('invalid JSON');expect(()=>parsePlanJSON('[]')).toThrow('JSON object');expect(()=>parsePlanJSON('x'.repeat(512*1024+1))).toThrow('512 KB')})
})
