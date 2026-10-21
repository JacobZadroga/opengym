import { CATALOGUE, EXIDX } from './exercises.js'
import { parsePlan } from './plan-share.js'

export const SAMPLE_PLAN = {
  version: 1,
  name: 'Three-day strength plan',
  unit: 'kg',
  routines: [
    { key: 'full-body', name: 'Full body', exercises: [
      { exerciseId: '0043', name: 'barbell full squat', sets: 3, reps: 8, weight: 0, restSeconds: 120 },
      { exerciseId: '0025', name: 'barbell bench press', sets: 3, reps: 8, weight: 0, restSeconds: 120 },
      { exerciseId: '0027', name: 'barbell bent over row', sets: 3, reps: 10, weight: 0, restSeconds: 90 }
    ] }
  ],
  schedule: { monday: ['full-body'], wednesday: ['full-body'], friday: ['full-body'] }
}
export const SAMPLE_JSON = JSON.stringify(SAMPLE_PLAN, null, 2)
export const PLAN_PROMPT = `Create a workout plan for openGym using the JSON format below. Ask me about goals, training experience, available equipment, days per week, session length, limitations and preferred weight unit first. Return only one JSON object, with no explanation or Markdown. Use version 1. Use unique routine keys and reference them in schedule. Exercise names must exactly match openGym's exercise catalogue; use the IDs and names I provide from its exercise lookup. Do not invent IDs. Use weight 0 when a starting load is not known; I will choose my working weight. sets and reps are positive integers. Optional mode is "reps" (default), "time" (use durationSeconds instead of reps), or "cardio" (use durationMinutes instead of reps). restSeconds is optional (1–600). Optional notes is a string. Use unit "kg" or "lb". Keep the same field names as this example; change the routines and schedule to fit my needs.\n\n${SAMPLE_JSON}`
const normalize = s => s.trim().toLowerCase().replace(/\s+/g, ' ')
const byName = new Map()
for (const ex of CATALOGUE) { const key=normalize(ex.n); byName.set(key,[...(byName.get(key)||[]),ex]) }
const fail = (path, message) => { throw new Error(`${path}: ${message}`) }
const object = v => v && typeof v==='object' && !Array.isArray(v)
function text(v,path,max=120) { if(typeof v!=='string' || !v.trim() || v.length>max) fail(path,`use text between 1 and ${max} characters`);return v.trim() }
function number(v,path,min,max,integer=false) { if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||(integer&&!Number.isInteger(v)))fail(path,`use ${integer?'a whole number':'a number'} from ${min} to ${max}`);return v }
function keys(o, allowed, path) { for(const key of Object.keys(o))if(!allowed.includes(key))fail(`${path}.${key}`,'unknown field; follow the sample JSON') }
const DAYS = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
export function parsePlanJSON(raw,unit='kg') {
  if(typeof raw!=='string'||new TextEncoder().encode(raw).length>512*1024)fail('JSON','paste a plan under 512 KB')
  let data;try {data=JSON.parse(raw.trim().replace(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i,'$1'))}catch{fail('JSON','invalid JSON; check commas, quotes, and brackets')}
  if(!object(data))fail('Plan','use a JSON object')
  keys(data,['version','name','unit','routines','schedule'],'Plan')
  if(data.version!==1)fail('version','must be 1')
  const name=text(data.name,'name')
  if(!['kg','lb'].includes(data.unit))fail('unit','must be "kg" or "lb"')
  if(!Array.isArray(data.routines)||!data.routines.length||data.routines.length>30)fail('routines','include 1–30 routines')
  const routineKeys=new Set(), exerciseNames=[]
  const routines=data.routines.map((r,i)=>{
    const path=`routines[${i}]`;if(!object(r))fail(path,'use an object');keys(r,['key','name','exercises'],path)
    const id=text(r.key,`${path}.key`,60);if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(id)||['constructor','prototype'].includes(id))fail(`${path}.key`,'use a routine key with letters, numbers and hyphens, starting with a letter or number');if(routineKeys.has(id))fail(`${path}.key`,'must be unique');routineKeys.add(id)
    const routineName=text(r.name,`${path}.name`)
    if(!Array.isArray(r.exercises)||!r.exercises.length||r.exercises.length>40)fail(`${path}.exercises`,'include 1–40 exercises')
    const ex=r.exercises.map((e,j)=>{
      const p=`${path}.exercises[${j}]`;if(!object(e))fail(p,'use an object');keys(e,['exerciseId','name','sets','reps','weight','restSeconds','notes','mode','durationSeconds','durationMinutes'],p)
      let found
      if(e.exerciseId!=null) {if(typeof e.exerciseId!=='string'||!Object.hasOwn(EXIDX,e.exerciseId))fail(`${p}.exerciseId`,'unknown ID; use the exercise lookup');found=EXIDX[e.exerciseId];if(e.name!=null&&normalize(text(e.name,`${p}.name`,200))!==normalize(found.n))fail(`${p}.name`, `ID ${e.exerciseId} is "${found.n}"; use its exact name`)}
      else {const matches=byName.get(normalize(text(e.name,`${p}.name`,200)))||[];if(matches.length!==1)fail(`${p}.name`,matches.length?'ambiguous name; use an exerciseId from the lookup':'unknown exercise; use an exact name or ID from the lookup');found=matches[0]}
      const mode=e.mode??'reps';if(!['reps','time','cardio'].includes(mode))fail(`${p}.mode`,'must be reps, time, or cardio')
      const out={id:found.id,sets:number(e.sets,`${p}.sets`,1,50,true),mode}
      if(mode==='reps'){out.reps=number(e.reps,`${p}.reps`,1,1000,true);if(e.durationSeconds!=null||e.durationMinutes!=null)fail(p,'reps mode uses reps, not duration')}
      if(mode==='time'){out.sec=number(e.durationSeconds,`${p}.durationSeconds`,1,86400,true);if(e.reps!=null||e.durationMinutes!=null)fail(p,'time mode uses durationSeconds only')}
      if(mode==='cardio'){out.min=number(e.durationMinutes,`${p}.durationMinutes`,0.1,1440);if(e.reps!=null||e.durationSeconds!=null)fail(p,'cardio mode uses durationMinutes only')}
      if(e.weight!=null)out.weight=number(e.weight,`${p}.weight`,0,2000)
      if(e.restSeconds!=null)out.restSec=number(e.restSeconds,`${p}.restSeconds`,1,600,true)
      if(e.notes!=null)out.note=text(e.notes,`${p}.notes`,500)
      exerciseNames.push(found.n);return out
    })
    return {id,name:routineName,ex}
  })
  const week={}
  if(data.schedule!=null){if(!object(data.schedule))fail('schedule','use an object keyed by weekday names');for(const [day,refs] of Object.entries(data.schedule)){const index=DAYS.indexOf(day);if(index<0)fail(`schedule.${day}`,'use lowercase weekday names, monday through sunday');if(!Array.isArray(refs)||refs.length>30)fail(`schedule.${day}`,'use an array of routine keys');if(new Set(refs).size!==refs.length)fail(`schedule.${day}`,'each routine key may appear once per day');for(const ref of refs)if(!routineKeys.has(ref))fail(`schedule.${day}`,`unknown routine key "${String(ref)}"`);if(refs.length)week[index]=refs}}
  const bundle=parsePlan({opengym_plan:1,name,unit:data.unit,routines,week,customEx:[]},unit)
  if(bundle.dropped)fail('exercises','some exercises could not be resolved; nothing was imported')
  return {...bundle,exerciseNames}
}
