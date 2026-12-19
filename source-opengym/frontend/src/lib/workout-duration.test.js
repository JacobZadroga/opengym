import { expect, test } from 'vitest'
import { estimateSmartWorkoutSeconds, estimateWorkoutSeconds } from './workout-duration.js'

test('uses planned reps, setup and inter-set rest only',()=>{
  const row={setupSeconds:60,target:{restSec:90},sets:[{r:10},{r:10},{r:10}]}
  expect(estimateWorkoutSeconds([row])).toBe(360)
  for(const timestamps of [[1,2,3],[0,0,0],[99,101,108]]) {
    expect(estimateWorkoutSeconds([{...row,sets:row.sets.map((s,i)=>({...s,done:true,loggedAt:timestamps[i]}))}])).toBe(360)
  }
})

test('superset rests once per round and ordinary transitions are counted once',()=>{
  const member={sg:'A',setupSeconds:0,target:{sgRest:120},sets:[{r:10},{r:10}]}
  expect(estimateWorkoutSeconds([member,member])).toBe(310)
  expect(estimateWorkoutSeconds([{...member,sg:null},{...member,sg:null}])).toBe(370)
})

test('timed rows use duration rather than repetitions',()=>{
  expect(estimateWorkoutSeconds([{setupSeconds:0,target:{restSec:0},sets:[{min:2},{sec:30}]}])).toBe(150)
})

test('an identical mixed plan times the same logged set by set, in batches, or all at the end',()=>{
  const plan=[
    {sg:'A',setupSeconds:60,target:{sgRest:100,warmupRestSec:45},sets:[{r:6,phase:'warmup'},{r:8},{r:8}]},
    {sg:'A',setupSeconds:40,target:{sgRest:100},sets:[{sec:30},{sec:30}]},
    {setupSeconds:15,target:{restSec:80},sets:[{sec:25,side:'L'},{sec:25,side:'R'}]},
    {setupSeconds:10,sets:[{min:3}]},
  ]
  const expected=estimateWorkoutSeconds(plan)
  const scenarios=[
    [[100,180,240],[160,220],[300,330],[600]],
    [[275,276,277],[278,279],[380,381],[580]],
    [[801,802,803],[804,805],[806,807],[808]],
  ]
  const stamp=(rows,times)=>rows.map((row,i)=>({...row,start:times[i][0],
    sets:row.sets.map((set,j)=>({...set,done:true,loggedAt:times[i][j],completedAt:times[i][j],updatedAt:times[i][j]+1}))}))
  expect(expected).toBeGreaterThan(500)
  for(const times of scenarios) {
    expect(estimateWorkoutSeconds(stamp(plan,times))).toBe(expected)
    expect(estimateSmartWorkoutSeconds(stamp(plan,times))).toBe(estimateSmartWorkoutSeconds(plan))
  }
})

test('a generator row with no custom rest uses the same global rest fallback as active logging',()=>{
  const row={setupSeconds:0,target:{restSec:0},sets:[{r:10},{r:10}]}
  expect(estimateWorkoutSeconds([{...row,defaultRestSec:0}])).toBe(80)
  expect(estimateWorkoutSeconds([{...row,defaultRestSec:90}])).toBe(170)
})

test('smart planning makes room for real gym overhead without changing configured rest',()=>{
  const base={setupSeconds:60,target:{restSec:90},sets:[{r:10},{r:10},{r:10}]}
  expect(estimateSmartWorkoutSeconds([])).toBe(0)
  expect(estimateSmartWorkoutSeconds([base])).toBe(587)
  const longer={...base,target:{restSec:150}}
  expect(estimateSmartWorkoutSeconds([longer]) - estimateSmartWorkoutSeconds([base])).toBe(138)
  expect(base.target.restSec).toBe(90)
})
