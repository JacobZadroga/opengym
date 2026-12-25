import { expect, it } from 'vitest'
import { bodySignals, weekHeartRate, liftSignals, muscleStatus, nextMuscles } from './stats-overview.js'
import { buildMuscleHistory } from './muscle-intelligence.js'
const today='2026-12-28'
it('separates steady body weight from a shrinking waist',()=>{
  const body=bodySignals([
    ...[22,24,28].map(d=>({d:'2026-12-'+d,w:180})),
    ...[22,25,28].map(d=>({d:'2026-11-'+d,w:180.5})),
  ],[{d:'2026-12-03',waist:95},{d:'2026-12-25',waist:92}],today,'lb')
  expect(body.delta).toBe(-.5)
  expect(body.waistDelta).toBe(-3)
  expect(body.steadyAndShrinking).toBe(true)
  expect(bodySignals([{d:today,w:180}],[],today,'lb').delta).toBeNull()
})
it('counts actual resting heart rate days without filling gaps',()=>{
  const rows=[22,24,28,16,18,20].map(d=>({d:'2026-12-'+d,bpm:d>21?61:64}))
  expect(weekHeartRate(rows,today)).toEqual({current:61,prior:64,count:3,previousCount:3,delta:-3})
  expect(weekHeartRate(rows.slice(0,-1),today).delta).toBeNull()
})
it('compares only completed comparable working sets in familiar lifts',()=>{
  const exercise={id:'press',n:'Bench',tg:'pectorals'}
  const workouts=[2,10,20].map((d,i)=>({id:'s'+i,d:'2026-12-'+String(d).padStart(2,'0'),entries:[{id:exercise.id,sets:[
    {w:120+i*5,r:10,done:true},{w:220,r:2,done:true},{w:500,r:10,done:false},{w:350,r:10,done:true,phase:'warmup'},
  ]}]}))
  const history=buildMuscleHistory({workouts,date:today,catalogue:[exercise]})
  expect(liftSignals(history,{},30)[0]).toMatchObject({reps:2,trend:'steady'})
  for(const w of workouts) w.entries[0].sets.splice(1,1)
  expect(liftSignals(buildMuscleHistory({workouts,date:today,catalogue:[exercise]}),{},30)[0]).toMatchObject({reps:10,from:120,to:130,trend:'improving'})
})
it('uses personal frequency and keeps unknown history distinct from overdue',()=>{
  const base={baselineDetails:{confidence:1,typicalGap:5}}
  expect([null,1,3,5,9].map(daysSince=>muscleStatus({...base,daysSince},'recency'))).toEqual(['unknown','green','yellow','orange','red'])
  expect(muscleStatus({...base,relative:.35},'volume')).toBe('red')
  expect(muscleStatus({...base,relative:1.1},'volume')).toBe('green')
})

it('only recommends priorities with a compatible familiar exercise and excludes opted-out muscles',()=>{
  const issue={baselineDetails:{confidence:1,typicalGap:5},daysSince:10}
  const score={chest:{...issue,priority:99,excluded:true},calves:{...issue,priority:96},back:{...issue,priority:90},biceps:{...issue,priority:89},quads:{...issue,priority:80},forearms:{...issue,priority:78}}
  const suggestions=nextMuscles(score,{chest:['press'],back:['row'],biceps:['curl'],quads:['squat'],forearms:['carry']})
  expect(suggestions.map(([slug])=>slug)).toEqual(['back','biceps','quads'])
})
