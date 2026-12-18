import { expect, test } from 'vitest'
import { estimateWorkoutSeconds } from './workout-duration.js'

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
