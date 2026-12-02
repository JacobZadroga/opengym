import {handleGym} from './gym-api.mjs';
import {validHeartRateDate} from '../source-opengym/frontend/src/lib/resting-heart-rate.js';
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const MAX_BYTES=1024*1024;
async function readImportBody(request){
 const reader=request.body?.getReader();
 if(!reader)throw new Error('Missing body');
 const chunks=[];let size=0;
 for(;;){
  const {value,done}=await reader.read();
  if(done)break;
  size+=value.byteLength;
  if(size>MAX_BYTES){await reader.cancel();throw new Error('Body too large')}
  chunks.push(value);
 }
 const bytes=new Uint8Array(size);let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
async function validGrant(request,grant){
 if(typeof grant?.uid!=='string'||!grant.uid||!/^([0-9a-f]{64})$/.test(grant.sha256??''))return false;
 if(grant.expires!=null&&(!Number.isFinite(grant.expires)||grant.expires<=Date.now()))return false;
 const auth=request.headers.get('authorization')??'';
 const token=/^Bearer ([0-9a-f]{64})$/.exec(auth)?.[1];
 if(!token)return false;
 const supplied=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
 let diff=0;
 for(let i=0;i<supplied.length;i++)diff|=supplied[i]^parseInt(grant.sha256.slice(i*2,i*2+2),16);
 return diff===0;
}
function validateEntries(entries){
 if(!Array.isArray(entries)||!entries.length||entries.length>10000)return 'Expected 1–10000 entries';
 const dates=new Set(),today=new Date().toISOString().slice(0,10);
 for(const e of entries){
  if(!e||!validHeartRateDate(e.d,today)||typeof e.bpm!=='number'||!Number.isFinite(e.bpm)||e.bpm<1||e.bpm>300||(e.note!==undefined&&(typeof e.note!=='string'||e.note.length>500))||dates.has(e.d))return 'Invalid or duplicate dated reading';
  dates.add(e.d);
 }
}
export async function importHeartRate(request,db,grantValue) {
 let grant;try{grant=JSON.parse(grantValue||'null')}catch{return json({error:'Import disabled or unauthorized'},403)}
 if(!await validGrant(request,grant))return json({error:'Import disabled or unauthorized'},403);
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 let body;try{body=await readImportBody(request)}catch{return json({error:'Invalid import payload'},400)}
 if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).some(k=>k!=='entries'&&k!=='dryRun')||(body.dryRun!==undefined&&typeof body.dryRun!=='boolean'))return json({error:'Invalid import payload'},400);
 if(body.dryRun){
  const error=validateEntries(body.entries);
  if(error)return json({error},400);
  const current=await handleGym(new Request(new URL('/api/data',request.url),{headers:{'oai-authenticated-user-id':grant.uid}}),db);
  if(!current.ok)return json({error:'Profile unavailable'},current.status);
  if(!(await current.json()).state)return json({error:'Existing profile required'},409);
  return json({dryRun:true,validated:body.entries.length,imported:0});
 }
 return importHeartRateEntries(request.url,db,grant.uid,body.entries);
}

export async function importHeartRateEntries(requestUrl,db,uid,entries) {
 const error=validateEntries(entries);if(error)return json({error},400);
 const url=new URL('/api/data',requestUrl),headers={'oai-authenticated-user-id':uid};
 for(let attempt=0;attempt<3;attempt++){
  const current=await handleGym(new Request(url,{headers}),db);
  if(!current.ok)return json({error:'Profile unavailable'},current.status);
  const {state,rev}=await current.json();
  if(!state)return json({error:'Existing profile required'},409);
  const existing=Array.isArray(state.restingHeartRate)?state.restingHeartRate:[];
  const have=new Set([...existing.map(e=>e?.d),...Object.keys(state.deleted?.restingHeartRate??{})]);
  const added=entries.filter(e=>!have.has(e.d));
  if(!added.length)return json({imported:0,skipped:entries.length,total:existing.length,revision:rev,verified:true});
  const now=Date.now();
  state.restingHeartRate=[...existing,...added.map(e=>({d:e.d,bpm:e.bpm,note:e.note??'',t:now}))].sort((a,b)=>a.d.localeCompare(b.d));state._ts=Math.max(Number(state._ts)||0,now);
  const saved=await handleGym(new Request(url,{method:'PUT',headers,body:JSON.stringify({state,baseRev:rev,baseWid:state._wid,stamped:true})}),db);
  if(saved.status===409)continue;
  if(!saved.ok)return json({error:'Import failed'},saved.status);
  const check=await handleGym(new Request(url,{headers}),db);
  if(!check.ok)return json({error:'Could not verify import'},check.status);
  const after=await check.json();
  const verified=added.every(e=>after.state?.restingHeartRate?.some(v=>v.d===e.d&&v.bpm===e.bpm));
  return json({imported:added.length,skipped:entries.length-added.length,total:after.state.restingHeartRate.length,revision:after.rev,verified},verified?200:503);
 }
 return json({error:'Profile changed during import; retry'},409);
}
