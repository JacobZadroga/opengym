import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleGym} from './gym-api.mjs';
function database(){const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../drizzle/0000_material_blockbuster.sql',import.meta.url),'utf8'));return {prepare(query){return {query,args:[],bind(...args){this.args=args.map(a=>a instanceof ArrayBuffer?new Uint8Array(a):a);return this},async first(){return sql.prepare(query).get(...this.args)}}},async batch(ops){sql.exec('BEGIN');try{const r=ops.map(o=>o.query.startsWith('SELECT')?{results:sql.prepare(o.query).all(...o.args).map(x=>({...x,...(x.data?{data:[...x.data]}:{})}))}:(sql.prepare(o.query).run(...o.args),{results:[]}));sql.exec('COMMIT');return r}catch(e){sql.exec('ROLLBACK');throw e}}}}
function call(db,method='GET',body,uid='athlete'){return handleGym(new Request('https://gym.example/api/data',{method,headers:{...(uid?{'oai-authenticated-user-id':uid}:{}),'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),db)}
const state={workouts:[],routines:[],settings:{units:'kg'}};
test('auth, user isolation and conflict handling',async()=>{const db=database();assert.equal((await call(db,'GET',null,null)).status,401);assert.equal((await call(db,'PUT',{state,baseRev:0,stamped:true})).status,200);assert.equal((await(await call(db)).json()).rev,1);assert.equal((await(await call(db,'GET',null,'other')).json()).state,null);assert.equal((await call(db,'PUT',{state,baseRev:0})).status,409)});
test('concurrent writes preserve winning state',async()=>{const db=database();const results=await Promise.all(['A','B'].map(name=>call(db,'PUT',{state:{...state,name},baseRev:0,stamped:true})));assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal((await results.find(r=>r.status===409).json()).state.name,(await(await call(db)).json()).state.name)});
test('chunked state and failure recovery',async()=>{const db=database(),content='x'.repeat(600000);assert.equal((await call(db,'PUT',{state:{...state,content},baseRev:0,stamped:true})).status,200);assert.equal((await(await call(db)).json()).state.content,content);const batch=db.batch;db.batch=async ops=>{if(!ops[0].query.startsWith('SELECT'))throw Error('outage');return batch(ops)};assert.equal((await call(db,'PUT',{state:{...state,content:'lost'},baseRev:1,stamped:true})).status,503);assert.equal((await(await call(db)).json()).state.content,content)});
test('invalid states rejected',async()=>{const db=database();for(const state of [{},[],{workouts:'bad'}])assert.equal((await call(db,'PUT',{state})).status,400)});
test('resting heart rate round trips in D1 and survives writes from a cached older app',async()=>{const db=database(),restingHeartRate=[{d:'2026-10-21',bpm:62,t:123,note:'Watch'}];assert.equal((await call(db,'PUT',{state:{...state,restingHeartRate},baseRev:0,stamped:true})).status,200);let saved=await(await call(db)).json();assert.deepEqual(saved.state.restingHeartRate,restingHeartRate);assert.equal((await call(db,'PUT',{state:{...state,name:'older app'},baseRev:saved.rev,stamped:true})).status,200);saved=await(await call(db)).json();assert.deepEqual(saved.state.restingHeartRate,restingHeartRate);assert.equal((await call(db,'PUT',{state:{...saved.state,restingHeartRate:[]},baseRev:saved.rev,stamped:true})).status,200);saved=await(await call(db)).json();assert.deepEqual(saved.state.restingHeartRate,[])});
test('scoped heart rate import rejects unauthorized access and preserves existing profile data',async()=>{
 const {importHeartRate}=await import('./heart-rate-import.mjs');const db=database(),grant=JSON.stringify({uid:'athlete',token:'test-only-grant',expires:Date.now()+60000});
 const entries=[{d:'2026-10-20',bpm:53.5,note:'Imported'},{d:'2026-10-21',bpm:55,note:'Imported'}];
 const request=(token='test-only-grant',values=entries)=>new Request('https://gym.example/api/resting-heart-rate/import',{method:'POST',headers:{'x-opengym-import-token':token},body:JSON.stringify({entries:values})});
 assert.equal((await importHeartRate(request('bad'),db,grant)).status,403);assert.equal((await importHeartRate(request(),db,null)).status,403);
 assert.equal((await importHeartRate(request('test-only-grant',[{d:'2026-02-30',bpm:60,note:''}]),db,grant)).status,400);
 const original={...state,workouts:[{id:'kept'}],restingHeartRate:[{d:'2026-10-21',bpm:61,t:10,note:'Manual'}]};
 await call(db,'PUT',{state:original,baseRev:0,stamped:true});
 const result=await(await importHeartRate(request(),db,grant)).json();assert.equal(result.imported,1);assert.equal(result.skipped,1);assert.equal(result.verified,true);
 const saved=await(await call(db)).json();assert.deepEqual(saved.state.workouts,[{id:'kept'}]);assert.equal(saved.state.restingHeartRate[0].bpm,53.5);assert.equal(saved.state.restingHeartRate[1].bpm,61);
 const retry=await(await importHeartRate(request(),db,grant)).json();assert.equal(retry.imported,0);assert.equal(retry.total,2);
 const expired=JSON.stringify({uid:'athlete',token:'test-only-grant',expires:1});assert.equal((await importHeartRate(request(),db,expired)).status,403);
});
