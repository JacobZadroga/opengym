import {describe,it,expect} from 'vitest'
import {heartRateEntries,heartRatePoints,heartRateSummary,heartRateTrend,smoothHeartRatePoints,saveHeartRate} from './resting-heart-rate.js'
import {mergeStates,stampChange,resetIdsOf,sinceReset,highestStamp} from './sync-merge.js'
import {stampPut,highestStamp as serverHighestStamp} from '../../../api/sync-stamps.js'
const today='2026-10-21', clone=x=>JSON.parse(JSON.stringify(x))
const base=()=>({_ts:10,unit:'lb',workouts:[{id:'logged'}],routines:[],bodyweight:[],restingHeartRate:[]})
const reading=(d,bpm=60,t=20)=>({d,bpm,t,note:''})
describe('resting heart rate',()=>{
 it('stores dated readings, preserves workout data, and corrects a date by editing',()=>{const s=base();saveHeartRate(s,{date:today,bpm:'62',note:'Watch'},today,20);expect(s.restingHeartRate).toEqual([{d:today,bpm:62,note:'Watch',t:20}]);expect(s.workouts).toEqual([{id:'logged'}]);expect(()=>saveHeartRate(s,{date:today,bpm:63},today)).toThrow('already');saveHeartRate(s,{date:today,bpm:61,editing:true},today,20);expect(s.restingHeartRate).toHaveLength(1);expect(s.restingHeartRate[0]).toMatchObject({bpm:61,t:21})})
 it.each([{date:'2026-02-30',bpm:60},{date:'2026-10-22',bpm:60},{date:today,bpm:''},{date:today,bpm:0},{date:today,bpm:301},{date:today,bpm:NaN}])('rejects invalid entry %j',data=>expect(()=>saveHeartRate(base(),data,today)).toThrow())
 it('calculates calendar-based averages and handles sparse/empty ranges',()=>{const entries=[reading('2026-10-14',90),reading('2026-10-15',60),reading('2026-10-21',64)];expect(heartRateSummary(entries,today)).toMatchObject({weekAverage:62,weekCount:2,latest:{bpm:64}});expect(heartRateSummary([],today).weekAverage).toBeNull();expect(heartRatePoints(entries,7,today)).toHaveLength(2);expect(heartRatePoints(entries,0,today)).toHaveLength(3);expect(heartRateEntries([null,reading('2026-02-30'),reading(today,60,1),reading(today,62,2)])).toEqual([reading(today,62,2)])})
 it('merges readings from independent devices and keeps later same-day edits',()=>{const a=base(),b=base();a.restingHeartRate=[reading('2026-10-20',62,20),reading(today,65,25)];b.restingHeartRate=[reading(today,61,30)];const result=mergeStates(a,b);expect(result.restingHeartRate).toEqual([reading('2026-10-20',62,20),reading(today,61,30)]);expect(result.workouts).toEqual([{id:'logged'}])})
 it('stamps deletes so stale devices cannot resurrect removed readings',()=>{const before=base();before.restingHeartRate=[reading(today,60,20)];const after=clone(before);after.restingHeartRate=[];after._ts=stampChange(before,after,30);expect(after.deleted.restingHeartRate[today]).toBe(30);expect(mergeStates(before,after).restingHeartRate).toEqual([])})
 it('uses logical edit clocks and keeps client/server stamp rules in agreement',()=>{const before=base();before.restingHeartRate=[reading(today,60,1000)];const after=clone(before);saveHeartRate(after,{date:today,bpm:61,editing:true},today,20);after._ts=stampChange(before,after,20);expect(after.restingHeartRate[0].t).toBeGreaterThan(1000);expect(highestStamp(after)).toBe(serverHighestStamp(after));const sent=clone(after);stampPut(before,sent,{stamped:true,overRead:true});expect(sent.restingHeartRate).toEqual(after.restingHeartRate)})
 it('honors profile resets and preserves new readings after the reset',()=>{const s=base();s.restingHeartRate=[reading(today,60,20)];const ids=resetIdsOf(s);expect(ids.restingHeartRate).toHaveLength(1);expect(sinceReset(s,30,ids).restingHeartRate).toEqual([]);const later=clone(s);later.restingHeartRate.push(reading('2026-10-20',62,40));expect(sinceReset(later,30,ids).restingHeartRate).toEqual([reading('2026-10-20',62,40)])})
})

describe('dated resting heart rate trend',()=>{
  const points=(delta)=>[{d:'2026-10-01',y:60},{d:'2026-10-08',y:60+delta/2},{d:'2026-10-15',y:60+delta}]
  it.each([[1.96,'steady'],[-1.96,'steady'],[2,'up'],[-2,'down'],[2.04,'up'],[-2.04,'down']])('classifies raw changes of %s bpm as %s',(delta,direction)=>{
    expect(heartRateTrend(points(delta),28).direction).toBe(direction)
  })
  it('distinguishes sparse samples from short coverage, without a span gate for all time',()=>{
    const dated=points(3)
    expect(heartRateTrend([...dated.slice(0,2),dated[0]],30).direction).toBe('insufficient')
    expect(heartRateTrend(dated,30)).toEqual({direction:'limited',change:null,span:14})
    expect(heartRateTrend(dated,0).direction).toBe('up')
  })
})

it('averages the trailing seven calendar days without creating or changing readings', ()=>{
 const raw=heartRatePoints([reading('2026-10-10',90),reading('2026-10-14',60),reading('2026-10-16',60),reading('2026-10-17',60),reading('2026-10-20',72)],0,today)
 const copy=structuredClone(raw)
 const smooth=smoothHeartRatePoints(raw)
 expect(smooth.map(p=>p.d)).toEqual(raw.map(p=>p.d))
 expect(smooth.map(p=>p.y)).toEqual([90,75,70,60,63])
 expect(raw).toEqual(copy)
})
