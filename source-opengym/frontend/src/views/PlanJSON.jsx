import {useMemo,useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {useStore} from '../store/useStore.js'
import {useUI} from '../store/useUI.js'
import {Button,Segmented,TextArea,TextField} from '../components/ui.jsx'
import {CATALOGUE,EXIDX} from '../lib/exercises.js'
import {mergePlan} from '../lib/plan-share.js'
import {parsePlanJSON,SAMPLE_JSON,PLAN_PROMPT} from '../lib/plan-json.js'
import {chooseFixedWeek} from '../lib/rotation.js'
import './plan-json.css'

const DAY_NAMES=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
export default function PlanJSON(){
 const nav=useNavigate(), unit=useStore(s=>s.S.unit)||'kg'
 const [tab,setTab]=useState('import'),[raw,setRaw]=useState(''),[preview,setPreview]=useState(null),[error,setError]=useState(''),[schedule,setSchedule]=useState(false),[query,setQuery]=useState(''),[chosen,setChosen]=useState([]),[busy,setBusy]=useState(false)
 const matches=useMemo(()=>query.trim()?CATALOGUE.filter(e=>`${e.n} ${e.eq} ${e.id}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0,12):[],[query])
 const toast=message=>useUI.getState().toast(message)
 async function copy(value){try{await navigator.clipboard.writeText(value);toast('Copied')}catch{toast('Copy unavailable. Select the text and copy it manually.')}}
 function validate(){setError('');setPreview(null);setSchedule(false);try{setPreview(parsePlanJSON(raw,unit))}catch(e){setError(e.message)}}
 function apply(){if(busy||!preview)return;setBusy(true);try{const current=parsePlanJSON(raw,useStore.getState().S.unit||'kg');useStore.getState().update(s=>{mergePlan(s,current,{schedule});if(schedule)chooseFixedWeek(s)});setPreview(null);setRaw('');toast(`Added ${current.routineCount} ${current.routineCount===1?'routine':'routines'}. Sync follows your normal connection status.`);nav('/plan')}catch(e){setError(e.message);setBusy(false)}}
 const selection=JSON.stringify(chosen.map(id=>({exerciseId:id,name:EXIDX[id].n})),null,2)
 return <div className="narrow plan-json">
  <div className="hdr"><div><button className="pj-back" onClick={()=>nav('/plan')}>← Plan</button><h1>Import JSON plan</h1><div className="sub">Create a plan with ChatGPT. Paste it here.</div></div></div>
  <Segmented value={tab} onChange={setTab} options={[{value:'import',label:'Import plan'},{value:'guide',label:'Sample & ChatGPT prompt'}]}/>
  {tab==='import'?<>
   <div className="card pj-card"><h2>Paste your plan</h2><p className="muted">Use the sample format on the next tab. You can paste JSON with or without a Markdown code fence.</p>
    <label htmlFor="plan-json-payload" className="pj-label">Plan JSON</label>
    <TextArea id="plan-json-payload" value={raw} onChange={e=>{setRaw(e.target.value);setPreview(null);setError('');setSchedule(false)}} rows={14} maxLength={524288} placeholder={'{\n  "version": 1,\n  "name": "My plan",\n  ...\n}'} spellCheck={false} autoCapitalize="off" autoCorrect="off"/>
    <div className="pj-actions"><Button variant="primary" onClick={validate} disabled={!raw.trim()}>Validate & preview</Button><Button variant="ghost" onClick={()=>setTab('guide')}>View sample JSON</Button></div>
    {error&&<p className="pj-error" role="alert">{error}</p>}
   </div>
   {preview&&<div className="card pj-card" aria-live="polite"><h2>{preview.name}</h2><p className="muted">{preview.routineCount} routines · {preview.exerciseCount} exercises · {preview.scheduledDays} scheduled days</p>
    {preview.sourceUnit!==preview.destinationUnit&&<p className="muted">Weights converted from {preview.sourceUnit} to your {preview.destinationUnit} setting.</p>}
    {preview.routines.map(r=><section className="pj-routine" key={r.id}><h3>{r.name}</h3><ul>{r.ex.map((e,i)=><li key={i}><strong>{EXIDX[e.id]?.n}</strong><span>{e.sets} × {e.mode==='time'?`${e.sec} sec`:e.mode==='cardio'?`${e.min} min`:`${e.reps} reps`}{e.weight>0?` · ${e.weight} ${preview.unit}`:''}{e.restSec?` · ${e.restSec}s rest`:''}</span>{e.note&&<span className="muted">{e.note}</span>}</li>)}</ul></section>)}
    {preview.scheduledDays>0&&<><h3>Suggested schedule</h3><ul>{Object.entries(preview.week).sort(([a],[b])=>((+a+6)%7)-((+b+6)%7)).map(([day,ids])=><li key={day}>{DAY_NAMES[day]}: {ids.map(id=>preview.routines.find(r=>r.id===id)?.name).join(', ')}</li>)}</ul><label className="pj-check"><input type="checkbox" checked={schedule} onChange={e=>setSchedule(e.target.checked)}/><span>Replace my weekly schedule with this plan<span className="muted">This switches to a fixed week and replaces all weekday assignments. Unlisted days become rest days.</span></span></label></>}
    <p className="muted">Adds new routines. Existing routines and workout history are kept. Importing the same JSON again adds another copy.</p>
    <Button variant="primary" onClick={apply} disabled={busy}>{busy?'Adding…':'Add routines to my plan'}</Button>
   </div>}
  </>:<>
   <div className="card pj-card"><h2>1. Ask ChatGPT for a plan</h2><p className="muted">Copy this prompt, add your goals and equipment, then paste ChatGPT’s JSON into the Import plan tab. Use the lookup below to give ChatGPT exact exercise IDs.</p><Button variant="primary" onClick={()=>copy(PLAN_PROMPT+(chosen.length?`\n\nUse these exercises from my catalogue:\n${selection}`:''))}>Copy ChatGPT prompt{chosen.length?` + ${chosen.length} exercises`:''}</Button><details><summary>Read the prompt</summary><pre tabIndex={0}>{PLAN_PROMPT}</pre></details></div>
   <div className="card pj-card"><h2>2. Sample JSON</h2><p className="muted">The sample demonstrates the format. Weight 0 means no prescribed load; choose your working weights in the routine editor.</p><div className="pj-actions"><Button onClick={()=>copy(SAMPLE_JSON)}>Copy sample JSON</Button><Button variant="ghost" onClick={()=>{setRaw(SAMPLE_JSON);setPreview(null);setError('');setTab('import')}}>Try sample</Button></div><pre tabIndex={0} aria-label="Sample workout plan JSON">{SAMPLE_JSON}</pre>
    <h3>Field reference</h3><dl className="pj-fields"><dt>version / name / unit</dt><dd>Required. Version 1, a plan name, and kg or lb. Weights convert to your app unit on import.</dd><dt>routines</dt><dd>1–30 routines. Each needs a unique key, a name, and 1–40 exercises.</dd><dt>exerciseId / name</dt><dd>Use an ID from the lookup, or an exact catalogue name. If you supply both, they must match.</dd><dt>sets / reps / weight</dt><dd>Sets: 1–50. Reps: 1–1000. Weight is optional, 0–2000 in the declared unit.</dd><dt>mode</dt><dd>Optional: reps (default), time (durationSeconds, 1–86400), or cardio (durationMinutes, 0.1–1440). For time/cardio, omit reps.</dd><dt>restSeconds / notes</dt><dd>Optional. Rest: 1–600 seconds. Notes: up to 500 characters.</dd><dt>schedule</dt><dd>Optional. Lowercase weekday names map to arrays of routine keys. Use [] or omit a day for rest. Schedule replacement requires your selection in the preview.</dd></dl>
   </div>
   <div className="card pj-card"><h2>Exercise lookup</h2><p className="muted">Search by name, equipment, or ID. Add exercises, then copy the list or the prompt above.</p><label htmlFor="plan-exercise-search" className="pj-label">Find an exercise</label><TextField id="plan-exercise-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="e.g. barbell bench press"/>
    {query.trim()&&!matches.length&&<p>No matches. Try fewer words.</p>}
    <ul className="pj-lookup">{matches.map(e=><li key={e.id}><span><strong>{e.n}</strong><small>{e.id} · {e.eq}</small></span><button className="pj-pick" disabled={chosen.includes(e.id)||chosen.length>=100} onClick={()=>setChosen([...chosen,e.id])}>{chosen.includes(e.id)?'Added':'Add'}</button></li>)}</ul>
    {chosen.length>0&&<><h3>{chosen.length} selected exercises</h3><ul className="pj-lookup">{chosen.map(id=><li key={id}><span>{EXIDX[id].n}</span><button className="pj-pick" aria-label={`Remove ${EXIDX[id].n}`} onClick={()=>setChosen(chosen.filter(x=>x!==id))}>Remove</button></li>)}</ul><Button onClick={()=>copy(selection)}>Copy exercise list</Button><pre tabIndex={0}>{selection}</pre></>}
   </div>
  </>}
 </div>
}
