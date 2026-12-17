import {useMemo,useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {useStore} from '../store/useStore.js'
import {useUI} from '../store/useUI.js'
import {todayISO,fmtDate} from '../lib/format.js'
import {heartRateEntries,heartRatePoints,heartRateSummary,heartRateTrend,saveHeartRate} from '../lib/resting-heart-rate.js'
import {Button,TextField,TextArea,Segmented} from '../components/ui.jsx'
import LineChart from '../components/LineChart.jsx'
import {confirmSheet} from '../sheets.jsx'
import './resting-heart-rate.css'
export default function RestingHeartRate(){
 const displayBpm=value=>value==null?'—':new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(value)
 const nav=useNavigate(),stored=useStore(s=>s.S.restingHeartRate),today=todayISO()
 const entries=useMemo(()=>heartRateEntries(stored),[stored]),summary=useMemo(()=>heartRateSummary(entries,today),[entries,today])
 const [date,setDate]=useState(today),[bpm,setBpm]=useState(''),[note,setNote]=useState(''),[editing,setEditing]=useState(false),[error,setError]=useState(''),[range,setRange]=useState(30),[shown,setShown]=useState(30)
 const points=useMemo(()=>heartRatePoints(entries,range,today),[entries,range,today])
 const trend=useMemo(()=>heartRateTrend(points,range),[points,range])
 const trendLabel={up:"Trending up",down:"Trending down",steady:"Holding steady",insufficient:"Not enough readings yet",limited:"Limited coverage"}[trend.direction]
 const trendAmount=trend.direction==='steady'&&Math.abs(trend.change)>=1.95?'under 2 bpm':`${trend.change>0?'+':''}${displayBpm(trend.change===0?0:trend.change)} bpm`
 const clear=()=>{setDate(today);setBpm('');setNote('');setEditing(false);setError('')}
 const save=e=>{e.preventDefault();setError('');try{useStore.getState().update(s=>saveHeartRate(s,{date,bpm,note,editing},today));clear();useUI.getState().toast(editing?'Reading updated':'Resting heart rate saved')}catch(e){setError(e.message)}}
 const edit=entry=>{setDate(entry.d);setBpm(String(entry.bpm));setNote(entry.note||'');setEditing(true);setError('');document.getElementById('rhr-entry')?.scrollIntoView?.({behavior:'smooth',block:'start'})}
 const remove=entry=>confirmSheet({title:'Delete resting heart rate?',message:`Remove the reading for ${fmtDate(entry.d)}?`,confirmText:'Delete reading',danger:true,onConfirm:()=>{useStore.getState().update(s=>{s.restingHeartRate=(s.restingHeartRate||[]).filter(e=>e.d!==entry.d)});if(date===entry.d)clear();useUI.getState().toast('Reading deleted')}})
 return <div className="narrow rhr-page">
  <div className="hdr"><div><button className="rhr-back" onClick={()=>nav('/stats')}>← Stats</button><h1>Resting heart rate</h1><div className="sub">Your readings over time · bpm</div></div></div>
  <p className="muted small">Log readings from your watch or monitor. Imported daily averages keep their original precision. Saved readings use your normal account sync.</p>
  <div className="tiles rhr-tiles"><div className="tile"><div className="l">Latest reading</div><div className="v">{displayBpm(summary.latest?.bpm)} <small>bpm</small></div><div className="muted small">{summary.latest?fmtDate(summary.latest.d,true):'No readings yet'}</div></div><div className="tile"><div className="l">7-day average</div><div className="v">{summary.weekAverage??'—'} <small>bpm</small></div><div className="muted small">{summary.weekCount} {summary.weekCount===1?'reading':'readings'} in the last 7 calendar days</div></div></div>
  <div className="card rhr-card"><div className="row between"><h2>Trend</h2></div><Segmented value={range} onChange={setRange} options={[{value:7,label:'7 days'},{value:30,label:'30 days'},{value:90,label:'90 days'},{value:0,label:'All time'}]}/>
   {points.length>0&&<div aria-live="polite"><strong>{trendLabel}</strong><p className="muted small">{trend.direction==='insufficient'?'At least 3 recorded days are needed.':trend.direction==='limited'?`${points.length} readings span ${trend.span} days. A trend needs readings across at least half the selected period.`:`${points.length} readings · fitted change ${trendAmount} over the recorded dates. Changes under 2 bpm count as steady.`}</p></div>}
   {points.length?<div className="rhr-chart" role="img" aria-label={`Resting heart rate trend, ${points.length} readings in bpm`}><LineChart points={points} unit="bpm" h={190}/></div>:<p className="muted">No readings in this range. Add a reading below to start your trend.</p>}
  </div>
  <form id="rhr-entry" className="card rhr-card" onSubmit={save} noValidate><h2>{editing?'Edit reading':'Log a reading'}</h2><div className="rhr-inputs"><label>Date<TextField type="date" value={date} max={today} disabled={editing} onChange={e=>setDate(e.target.value)} required/></label><label>Resting heart rate (bpm)<TextField type="number" inputMode="decimal" min="1" max="300" step="any" value={bpm} onChange={e=>setBpm(e.target.value)} placeholder="bpm" required/></label></div><label className="rhr-note">Notes (optional)<TextArea rows={2} value={note} maxLength={500} onChange={e=>setNote(e.target.value)} placeholder="Source or anything you want to remember"/></label><p className="muted small">One reading per day. To correct a saved reading, choose Edit in History.</p>{error&&<p role="alert" className="rhr-error">{error}</p>}<div className="rhr-actions"><Button type="submit" variant="primary">{editing?'Save changes':'Save reading'}</Button>{editing&&<Button type="button" variant="ghost" onClick={clear}>Cancel edit</Button>}</div></form>
  <div className="card rhr-card"><h2>History <span className="muted small">({entries.length})</span></h2>{!entries.length?<p className="muted">No resting heart rate readings logged yet.</p>:<><ul className="rhr-history">{[...entries].reverse().slice(0,shown).map(entry=><li key={entry.d}><div><strong>{displayBpm(entry.bpm)} bpm</strong><div>{fmtDate(entry.d,true)}</div>{entry.note&&<p className="muted small">{entry.note}</p>}</div><div className="rhr-actions"><Button type="button" size="sm" onClick={()=>edit(entry)} aria-label={`Edit reading ${entry.d}`}>Edit</Button><Button type="button" size="sm" variant="ghost" onClick={()=>remove(entry)} aria-label={`Delete reading ${entry.d}`}>Delete</Button></div></li>)}</ul>{shown<entries.length&&<Button onClick={()=>setShown(shown+30)}>Show more</Button>}</>}</div>
 </div>
}
