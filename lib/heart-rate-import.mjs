import {handleGym} from './gym-api.mjs';
import {validHeartRateDate} from '../source-opengym/frontend/src/lib/resting-heart-rate.js';
// Disabled unless the owner configures a short-lived, profile-scoped import grant.
export async function importHeartRate(request,db,grantValue) {
 let grant;try{grant=JSON.parse(grantValue||'null')}catch{return Response.json({error:'Import disabled'},{status:403})}
 if(!grant?.token||!grant.uid||!(grant.expires>Date.now())||request.headers.get('x-opengym-import-token')!==grant.token)return Response.json({error:'Import disabled or unauthorized'},{status:403});
 if(request.method!=='POST')return Response.json({error:'Method not allowed'},{status:405});
 let body;try{const text=await request.text();if(text.length>1024*1024)throw Error();body=JSON.parse(text)}catch{return Response.json({error:'Invalid import payload'},{status:400})}
 return importHeartRateEntries(request.url,db,grant.uid,body?.entries);
}

export async function importHeartRateEntries(requestUrl,db,uid,entries) {
 if(!Array.isArray(entries)||!entries.length||entries.length>10000)return Response.json({error:'Expected 1–10000 entries'},{status:400});
 const dates=new Set();
 for(const e of entries){
  if(!e||!validHeartRateDate(e.d,new Date().toISOString().slice(0,10))||typeof e.bpm!=='number'||!Number.isFinite(e.bpm)||e.bpm<1||e.bpm>300||typeof e.note!=='string'||e.note.length>500||dates.has(e.d))return Response.json({error:'Invalid or duplicate dated reading'},{status:400});
  dates.add(e.d);
 }
 const url=new URL('/api/data',requestUrl),headers={'oai-authenticated-user-id':uid};
 for(let attempt=0;attempt<3;attempt++){
  const current=await handleGym(new Request(url,{headers}),db);
  if(!current.ok)return current;
  const {state,rev}=await current.json();
  if(!state)return Response.json({error:'Existing profile required'},{status:409});
  const existing=Array.isArray(state.restingHeartRate)?state.restingHeartRate:[];
  const have=new Set(existing.map(e=>e?.d));
  const added=entries.filter(e=>!have.has(e.d));
  if(!added.length)return Response.json({imported:0,skipped:entries.length,total:existing.length,revision:rev,verified:true});
  const now=Date.now();
  state.restingHeartRate=[...existing,...added.map(e=>({d:e.d,bpm:e.bpm,note:e.note,t:now}))].sort((a,b)=>a.d.localeCompare(b.d));state._ts=Math.max(Number(state._ts)||0,now);
  const saved=await handleGym(new Request(url,{method:'PUT',headers,body:JSON.stringify({state,baseRev:rev,baseWid:state._wid,stamped:true})}),db);
  if(saved.status===409)continue;
  if(!saved.ok)return saved;
  const check=await handleGym(new Request(url,{headers}),db);
  if(!check.ok)return check;
  const after=await check.json();
  const verified=added.every(e=>after.state.restingHeartRate.some(v=>v.d===e.d&&v.bpm===e.bpm));
  return Response.json({imported:added.length,skipped:entries.length-added.length,total:after.state.restingHeartRate.length,revision:after.rev,verified},{status:verified?200:503});
 }
 return Response.json({error:'Profile changed during import; retry'},{status:409});
}
