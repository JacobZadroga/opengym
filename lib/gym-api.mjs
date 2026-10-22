import {stampPut} from '../source-opengym/api/sync-stamps.js';
const LIMIT=5*1024*1024;
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const client=s=>{if(!s)return null;const {_unstamped,_prior,...rest}=s;return rest};
async function read(db,uid){
 const [meta,parts]=await db.batch([db.prepare('SELECT revision,wid FROM gym_profiles WHERE uid=?').bind(uid),db.prepare('SELECT part,data FROM gym_chunks WHERE uid=? ORDER BY part').bind(uid)]);
 const row=meta.results[0];if(!row){if(parts.results.length)throw Error('orphan chunks');return null}
 if(!parts.results.length)throw Error('missing chunks');
 const data=parts.results.map((p,i)=>{if(p.part!==i)throw Error('missing chunk');return new Uint8Array(p.data)});
 const bytes=new Uint8Array(data.reduce((n,x)=>n+x.length,0));let offset=0;for(const x of data){bytes.set(x,offset);offset+=x.length}
 const s=JSON.parse(new TextDecoder().decode(bytes));if(!s||Array.isArray(s)||s._rev!==row.revision||s._wid!==row.wid)throw Error('invalid state');return s;
}
async function bodyJSON(req){const chunks=[];let size=0;const reader=req.body?.getReader();if(reader)while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>LIMIT){await reader.cancel();throw Error('too large')}chunks.push(value)}const bytes=new Uint8Array(size);let offset=0;for(const x of chunks){bytes.set(x,offset);offset+=x.length}return JSON.parse(new TextDecoder().decode(bytes))}
export async function handleGym(req,db){
 const path=new URL(req.url).pathname,method=req.method;
 if(path==='/api/config'&&method==='GET')return json({invite_only:false,allow_guest:false,auth_mode:'chatgpt',coach:null});
 const uid=req.headers.get('oai-authenticated-user-id');if(!uid)return json({error:'Sign in with ChatGPT'},401);
 if(!db)return json({error:'Datastore unavailable'},503);
 if(!['GET','HEAD','OPTIONS'].includes(method)&&req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin)return json({error:'Invalid origin'},403);
 try{
 if(path==='/api/me'&&method==='GET'){let name=req.headers.get('oai-authenticated-user-full-name');try{if(name&&req.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8')name=decodeURIComponent(name)}catch{}return json({user:{id:uid,name:name||req.headers.get('oai-authenticated-user-email')?.split('@')[0]||'Athlete',admin:false}})}
 if(path==='/api/health'&&method==='GET'){await db.prepare('SELECT 1').first();return json({ok:true})}
 if(path==='/api/activity'&&method==='POST')return json({ok:true});
 if(path==='/api/push/public-key'&&method==='GET')return json({key:null});
 if(path==='/api/data/rev'&&method==='GET'){const r=await db.prepare('SELECT revision,wid FROM gym_profiles WHERE uid=?').bind(uid).first();return json({rev:r?.revision||0,...(r?{wid:r.wid}:{})})}
 if(path==='/api/data'&&method==='GET'){const s=await read(db,uid);return json({state:client(s),rev:s?._rev||0})}
 if(path!=='/api/data'||method!=='PUT')return json({error:'Unavailable in this hosted version'},404);
 let b;try{b=await bodyJSON(req)}catch(e){return json({error:e.message==='too large'?'State too large':'Invalid JSON'},e.message==='too large'?413:400)}
 const s=b?.state;if(!s||typeof s!=='object'||!Object.keys(s).some(k=>k!=='_rev'&&k!=='_ts'))return json({error:'state required'},400);
 if(Array.isArray(s)||['workouts','routines'].some(k=>s[k]!=null&&!Array.isArray(s[k])))return json({error:'invalid state'},400);
 for(const k of ['workouts','routines'])if(Array.isArray(s[k]))s[k]=s[k].filter(v=>v&&typeof v==='object'&&!Array.isArray(v));
 const cur=await read(db,uid),rev=cur?._rev||0;
 const conflict=async()=>{const latest=await read(db,uid);return json({error:'conflict',rev:latest?._rev||0,state:client(latest)},409)};
 if(b.baseRev!=null&&(b.baseRev!==rev||(typeof b.baseWid==='string'&&cur?._wid&&b.baseWid!==cur._wid)))return conflict();
 delete s.active;
 // A cached app from before the tracker cannot intentionally clear an unknown field.
 if(cur?.restingHeartRate && !Object.hasOwn(s,'restingHeartRate') && !((Number(s.resetAt)||0)>(Number(cur.resetAt)||0)))s.restingHeartRate=structuredClone(cur.restingHeartRate);
 if((Number(cur?.resetAt)||0)>(Number(s.resetAt)||0)){s.resetAt=cur.resetAt;if(cur.resetIds&&typeof cur.resetIds==='object')s.resetIds=cur.resetIds;else delete s.resetIds}
 const report={};let bytes;
 try{stampPut(cur,s,{overRead:b.baseRev!=null&&b.baseRev===rev,stamped:b.stamped===true,report});s._rev=rev+(report.changed?2:1);s._wids=[...(Array.isArray(cur?._wids)?cur._wids:[]),...(cur?._wid?[cur._wid]:[])].filter(x=>typeof x==='string').slice(-50);s._wid=crypto.randomUUID();bytes=new TextEncoder().encode(JSON.stringify(s))}catch(e){if(e instanceof RangeError)return json({error:'invalid state'},400);throw e}
 if(bytes.length>LIMIT)return json({error:'State too large'},413);
 const ops=[db.prepare('INSERT OR REPLACE INTO gym_write_guards(uid,expected) VALUES(?,?)').bind(uid,rev),db.prepare('DELETE FROM gym_chunks WHERE uid=?').bind(uid)];
 for(let start=0,part=0;start<bytes.length;start+=256*1024,part++)ops.push(db.prepare('INSERT INTO gym_chunks(uid,part,data) VALUES(?,?,?)').bind(uid,part,bytes.slice(start,start+256*1024).buffer));
 ops.push(db.prepare('INSERT INTO gym_profiles(uid,revision,wid) VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET revision=excluded.revision,wid=excluded.wid').bind(uid,s._rev,s._wid));
 try{await db.batch(ops)}catch(e){if(String(e.message).includes('gym_revision_conflict'))return conflict();throw e}
 return json({ok:true,ts:s._ts||null,rev:rev+1,wid:s._wid});
 }catch(e){console.error('openGym datastore:',e.message);return json({error:'Datastore unavailable. Your local data is preserved; retry sync.'},503)}
}
