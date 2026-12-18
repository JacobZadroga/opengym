import { useMemo, useState } from 'react'
import { Button } from './ui.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exerciseNameText, todayISO, uid } from '../lib/format.js'
import { allExercises } from '../lib/exercises.js'
import { modeOf } from '../lib/history.js'
import { MUSCLES, MUSCLE_NAME } from '../lib/muscles.js'
import { muscleCredits } from '../lib/muscle-intelligence.js'
import { isWarmupRow } from '../lib/workout-model.js'
import { configuredSmartRow, editSmartRow, generateSmartWorkout, prepareSmartContext, smartDefaults } from '../lib/workout-generator.js'
import { estimateWorkoutSeconds } from '../lib/workout-duration.js'
import { t } from '../lib/i18n.js'

const labels = { auto:'Automatic', full:'Full body', upper:'Upper body', lower:'Lower body', push:'Push', pull:'Pull', legs:'Legs', custom:'Custom muscles' }
const Field = ({ label, children }) => <label style={{display:'grid',gap:6,minWidth:0}}><span>{t(label)}</span>{children}</label>
const modeInput = { reps:['reps','Reps'], time:['sec','Seconds'], cardio:['min','Minutes per set'] }
const safe = (input, min, max) => Math.max(min, Math.min(max, Number(input) || min))
const inputStyle = { minHeight:44, minWidth:0, width:'100%' }
const toggle = (list,v) => list.includes(v) ? list.filter(i=>i!==v) : [...list,v]

export default function SmartWorkout({ onStart }) {
  const S = useStore(s=>s.S)
  const update = useStore(s=>s.update)
  const [prefs,setPrefs] = useState(() => ({ ...smartDefaults, ...S.smartWorkoutPrefs }))
  const [result,setResult] = useState(null)
  const [generation,setGeneration] = useState(0)
  const [add,setAdd] = useState('')
  const [exclude,setExclude] = useState('')
  const [query,setQuery] = useState('')
  const catalogue = useMemo(()=> allExercises(S),[S.customEx])
  const excluded = catalogue.filter(ex=>prefs.excludedExercises.includes(ex.id))
  const change = (key,value)=> { setPrefs({...prefs,[key]:value}); setResult(null) }
  const generate = (next,keep) => {
    const context = prepareSmartContext(S, todayISO(), prefs)
    const draft = generateSmartWorkout(context,{generation:next,locked:keep})
    setResult({...draft, context})
    setGeneration(next)
    if (!next) update(s=>{s.smartWorkoutPrefs = prefs})
  }
  const rows = result?.rows || []
  const put = rows => setResult({...result, rows})
  const transform = (index,fn)=> put(rows.map((row,i)=>i===index?fn(row):row))
  const addRow = id => {
    const ex = result.allowed.find(c=>c.ex.id===id)?.ex
    return ex ? configuredSmartRow(result.context.state,ex,result.context.history,prefs.goal) : null
  }
  const move = (i,j) => {
    const reordered=rows.slice()
    ;[reordered[i],reordered[j]]=[reordered[j],reordered[i]]
    put(reordered)
  }
  const title = t('Smart {0} workout',t(labels[result?.focus] || labels[prefs.focus]))
  const seconds = estimateWorkoutSeconds(rows)
  const sets = rows.reduce((n,r)=>n+r.sets.filter(s=>!isWarmupRow(s) && s.side !== 'R').length,0)
  const chosen = new Set(rows.map(r=>r.id))
  const available = (result?.allowed || []).filter(c=>!chosen.has(c.ex.id)).map(c=>c.ex)
  const contributions = {}
  for(const row of rows) for(const [m,c] of Object.entries(muscleCredits(row.exercise,result.context.history.secondaryCredit))) {
    contributions[m]=(contributions[m]||0)+(c.primary+c.secondary)*row.sets.filter(s=>!isWarmupRow(s) && s.side !== 'R').length
  }
  const save = () => {
    update(s=>{s.routines.push({id:uid(),name:title,emoji:'dumbbell',ex:rows.map(row=>({...row.target,id:row.id}))})})
    useUI.getState().toast(t('Saved as a new routine'))
  }
  return <section className="card" aria-label={t('Generate smart workout')} style={{marginTop:14}}>
    <h2>{t('Generate smart workout')}</h2>
    <div style={{display:'grid',gap:12}}>
      <Field label="Duration"><select value={[15,30,45,60,90].includes(prefs.minutes) && !prefs.customDuration ? prefs.minutes : 'custom'} onChange={e=> {
        const custom=e.target.value==='custom'
        setPrefs({...prefs,customDuration:custom,minutes:custom?prefs.minutes:+e.target.value});setResult(null)
      }} style={inputStyle}>{[15,30,45,60,90].map(n=><option key={n} value={n}>{n} {t('min')}</option>)}<option value="custom">{t('Custom')}</option></select></Field>
      {prefs.customDuration && <Field label="Custom minutes"><input style={inputStyle} type="number" min="1" max="180" value={prefs.minutes} onChange={e=>change('minutes',e.target.value)} /></Field>}
      <Field label="Training focus"><select style={inputStyle} value={prefs.focus} onChange={e=>change('focus',e.target.value)}>{Object.entries(labels).map(([v,l])=><option key={v} value={v}>{t(l)}</option>)}</select></Field>
      <details><summary style={{minHeight:44}}>{t('More options')}</summary><div style={{display:'grid',gap:12}}>
        <Field label="Training goal"><select style={inputStyle} value={prefs.goal} onChange={e=>change('goal',e.target.value)}>{Object.entries({general:'General fitness',growth:'Muscle growth',strength:'Strength',endurance:'Endurance'}).map(([v,l])=><option key={v} value={v}>{t(l)}</option>)}</select></Field>
        <Field label="Exercise selection"><select style={inputStyle} value={prefs.selection} onChange={e=>change('selection',e.target.value)}>{Object.entries({history:'Previously performed only',new:'Include new exercises',favorites:'Favorites only'}).map(([v,l])=><option key={v} value={v}>{t(l)}</option>)}</select></Field>
        {!!S.equipProfiles?.length && <Field label="Equipment"><select style={inputStyle} value={prefs.profileId} onChange={e=>change('profileId',e.target.value)}><option value="">{t('Current equipment profile')}</option>{S.equipProfiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
        <Field label="Search exercises to exclude"><input style={inputStyle} value={query} onChange={e=>{setQuery(e.target.value);setExclude('')}} /></Field>
        {query.trim().length>=2 && <Field label="Exercise to exclude"><select style={inputStyle} value={exclude} onChange={e=>setExclude(e.target.value)}><option value="">{t('Select exercise')}</option>{catalogue.filter(ex=>!prefs.excludedExercises.includes(ex.id) && exerciseNameText(ex).toLowerCase().includes(query.trim().toLowerCase())).slice(0,30).map(ex=><option key={ex.id} value={ex.id}>{exerciseNameText(ex)}</option>)}</select></Field>}
        {exclude && <Button onClick={()=>{change('excludedExercises',toggle(prefs.excludedExercises,exclude));setExclude('')}}>{t('Exclude exercise')}</Button>}
        {excluded.map(ex=><Button key={ex.id} onClick={()=>change('excludedExercises',toggle(prefs.excludedExercises,ex.id))}>{t('Allow {0}',exerciseNameText(ex))}</Button>)}
      </div></details>
      {prefs.focus==='custom' && <fieldset><legend>{t('Choose muscles')}</legend>{MUSCLES.map(m=><label key={m} style={{display:'inline-flex',alignItems:'center',minHeight:44,paddingInlineEnd:12}}><input type="checkbox" checked={prefs.muscles.includes(m)} onChange={()=>change('muscles',toggle(prefs.muscles,m))}/>{t(MUSCLE_NAME[m])}</label>)}</fieldset>}
      <Button variant="primary" onClick={()=>generate(0,[])} disabled={prefs.focus==='custom'&&!prefs.muscles.length}>{t('Generate')}</Button>
    </div>
    {result && <div aria-live="polite" style={{display:'grid',gap:12,marginTop:14}}>
      <h3>{title}</h3>
      <p className="muted">{t('Estimated {0} min · {1} exercises · {2} working sets',Math.ceil(seconds/60),rows.length,sets)}</p>
      {prefs.focus==='auto' && <p>{t(result.focus==='full'?'A balanced workout fits your recent training and available exercises.':'Recent training and available exercises favor this focus.')}</p>}
      {seconds>result.budget && <p role="status">{t('This plan exceeds your time budget. Adjust sets, unlock or remove exercises, or start it as shown.')}</p>}
      {!rows.length && <p>{t('No eligible exercises fit. Try more time, a different focus or equipment profile, or Include new exercises in More options.')}</p>}
      {rows.map((row,i)=>{
        const mode=modeOf(row.target)
        const [key,label]=modeInput[mode] || modeInput.reps
        return <div className="card" key={row.id} style={{display:'grid',gap:8}}>
          <b>{exerciseNameText(row.exercise)}</b>
          <span className="muted small">{t(row.reason || 'Matches your workout focus.')}</span>
          {row.plan?.why?.[0] && <span className="muted small">{t(...row.plan.why)}</span>}
          <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8}}>
            {[['sets','Sets',20,1], [key,label,key==='sec'?3600:120,1], ...(mode==='cardio'?[]:[['weight',t('Weight')+' ('+S.unit+')',1999,0]]),['restSec','Rest seconds',1800,0]].map(([k,l,max,min])=><Field key={k} label={l}><input style={inputStyle} type="number" min={min} max={max} step={k==='weight'?'any':1} value={row.target[k] ?? ''} onChange={e=>transform(i,r=>editSmartRow(r,{[k]:safe(e.target.value,min,max)},result.context.state))}/></Field>)}
          </div>
          <label style={{minHeight:44,display:'flex',alignItems:'center',gap:8}}><input type="checkbox" checked={!!row.locked} onChange={()=>transform(i,r=>({...r,locked:!r.locked}))}/>{t('Lock exercise')}</label>
          <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
            <Button disabled={!i} onClick={()=>move(i,i-1)}>{t('Move up')}</Button><Button disabled={i===rows.length-1} onClick={()=>move(i,i+1)}>{t('Move down')}</Button>
            <Button onClick={()=>put(rows.filter((_,j)=>i!==j))}>{t('Remove')}</Button>
          </div>
          {!!available.length && <Field label="Swap exercise"><select style={inputStyle} value="" onChange={e=>{const replacement=addRow(e.target.value);if(replacement) transform(i,()=>({...replacement,locked:row.locked}))}}><option value="">{t('Choose replacement')}</option>{available.map(ex=><option key={ex.id} value={ex.id}>{exerciseNameText(ex)}</option>)}</select></Field>}
        </div>
      })}
      {!!Object.keys(contributions).length && <p className="muted">{t('Estimated effective sets')}: {Object.entries(contributions).sort((a,b)=>b[1]-a[1]).map(([m,n])=>t(MUSCLE_NAME[m]||m)+': '+Number(n.toFixed(1))).join(' · ')}</p>}
      {!!available.length && <><Field label="Add exercise"><select style={inputStyle} value={add} onChange={e=>setAdd(e.target.value)}><option value="">{t('Choose exercise')}</option>{available.map(ex=><option key={ex.id} value={ex.id}>{exerciseNameText(ex)}</option>)}</select></Field><Button disabled={!add||chosen.has(add)} onClick={()=>{const row=addRow(add);if(row) put([...rows,row]);setAdd('')}}>{t('Add exercise')}</Button></>}
      <Button onClick={()=>generate(generation+1,rows.filter(r=>r.locked))}>{t('Regenerate')}</Button>
      {!!rows.length && <><Button onClick={save}>{t('Save as new routine')}</Button><Button variant="primary" onClick={()=>onStart(title,rows,result.focus,result.focus==='custom' ? prefs.muscles : undefined,result.budget,prefs.goal,result.context.constraints)}>{t('Start smart workout')}</Button></>}
    </div>}
  </section>
}
