import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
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
 const {importHeartRate}=await import('./heart-rate-import.mjs');const db=database(),token='a'.repeat(64),sha256=createHash('sha256').update(token).digest('hex'),grant=JSON.stringify({uid:'athlete',sha256,expires:Date.now()+60000});
 const entries=[{d:'2026-10-20',bpm:53.5,note:'Imported'},{d:'2026-10-21',bpm:55,note:'Imported'}];
 const request=(credential=token,values=entries,extra={})=>new Request('https://gym.example/api/resting-heart-rate/import',{method:'POST',headers:{authorization:'Bearer '+credential},body:JSON.stringify({entries:values,...extra})});
 assert.equal((await importHeartRate(request('bad'),db,grant)).status,403);assert.equal((await importHeartRate(request(),db,null)).status,403);
 assert.equal((await importHeartRate(request(token,[{d:'2026-02-30',bpm:60,note:''}]),db,grant)).status,400);
 const original={...state,workouts:[{id:'kept'}],deleted:{restingHeartRate:{'2026-10-19':20}},restingHeartRate:[{d:'2026-10-21',bpm:61,t:10,note:'Manual'}]};
 await call(db,'PUT',{state:original,baseRev:0,stamped:true});
 assert.equal((await importHeartRate(request(token,entries,{dryRun:true}),database(),grant)).status,409);
 const revisionBefore=(await(await call(db)).json()).rev;
 assert.deepEqual(await(await importHeartRate(request(token,entries,{dryRun:true}),db,grant)).json(),{dryRun:true,validated:2,imported:0});
 assert.equal((await(await call(db)).json()).rev,revisionBefore);
 assert.equal((await importHeartRate(request(token,entries,{uid:'other'}),db,grant)).status,400);
 assert.equal((await importHeartRate(request('b'.repeat(64)),db,grant)).status,403);
 const result=await(await importHeartRate(request(),db,grant)).json();assert.equal(result.imported,1);assert.equal(result.skipped,1);assert.equal(result.verified,true);
 const saved=await(await call(db)).json();assert.deepEqual(saved.state.workouts,[{id:'kept'}]);assert.equal(saved.state.restingHeartRate[0].bpm,53.5);assert.equal(saved.state.restingHeartRate[1].bpm,61);
 const blocked=await(await importHeartRate(request(token,[{d:'2026-10-19',bpm:59}]),db,grant)).json();assert.equal(blocked.skipped,1);
 const retry=await(await importHeartRate(request(),db,grant)).json();assert.equal(retry.imported,0);assert.equal(retry.total,2);
 const expired=JSON.stringify({uid:'athlete',sha256,expires:1});assert.equal((await importHeartRate(request(),db,expired)).status,403);
});

test('MCP imports a plan and resting readings into the authenticated profile', async () => {
 const {handleMcp}=await import('./gym-mcp.mjs');
 const {SAMPLE_PLAN}=await import('../source-opengym/frontend/src/lib/plan-json.js');
 const db=database();
 const rpc=async(method,params,uid='athlete')=>{
  const response=await handleMcp(new Request('https://gym.example/mcp',{
   method:'POST',
   headers:{'content-type':'application/json',...(uid?{'oai-authenticated-user-id':uid}:{})},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})
  }),db);
  return (await response.json()).result;
 };
 const tool=(name,args,uid)=>rpc('tools/call',{name,arguments:args},uid);
 const unpack=result=>{assert.equal(result.isError,undefined,result.content[0].text);return JSON.parse(result.content[0].text)};
 assert.equal((await rpc('server/discover')).supportedVersions[0],'2026-07-28');
 assert.equal((await rpc('tools/list')).tools.length,5);
 assert.equal(unpack(await tool('search_exercises',{query:'barbell full squat'}))[0].id,'0043');
 assert.equal((await tool('save_workout_plan',{plan:SAMPLE_PLAN},null)).isError,true);
 assert.equal((await tool('save_workout_plan',{plan:SAMPLE_PLAN},'other')).isError,true);
 await call(db,'PUT',{state:{...state,unit:'lb',routines:[{id:'existing',name:'Existing'}],week:{2:['existing']},workouts:[{id:'kept'}]},baseRev:0,stamped:true});
 assert.equal((await tool('save_workout_plan',{plan:{...SAMPLE_PLAN,version:2}})).isError,true);
 assert.equal(unpack(await tool('save_workout_plan',{plan:SAMPLE_PLAN})).added,1);
 assert.equal(unpack(await tool('save_workout_plan',{plan:SAMPLE_PLAN})).alreadyImported,true);
 let profile=(await(await call(db)).json()).state;
 assert.deepEqual(profile.week,{2:['existing']});
 assert.equal(profile.routines[1].ex[0].id,'0043');
 assert.equal(unpack(await tool('save_workout_plan',{plan:{...SAMPLE_PLAN,name:'Scheduled plan'},replaceSchedule:true})).scheduleReplaced,true);
 const entries=[{d:'2026-10-20',bpm:53.5}];
 assert.equal(unpack(await tool('import_resting_heart_rate',{entries})).imported,1);
 assert.equal(unpack(await tool('import_resting_heart_rate',{entries:[{...entries[0],bpm:70}]})).skipped,1);
 profile=(await(await call(db)).json()).state;
 assert.deepEqual(profile.week,{1:[profile.routines[2].id],3:[profile.routines[2].id],5:[profile.routines[2].id]});
 assert.equal(profile.scheduleMode,'week');
 assert.deepEqual(profile.workouts,[{id:'kept'}]);
 assert.equal(profile.restingHeartRate[0].bpm,53.5);
 assert.equal((await(await call(db,'GET',null,'other')).json()).state,null);
});

test('workout history only reads authorized profile fields, filters and pages', async () => {
 const {readWorkoutHistory}=await import('./workout-history.mjs');
 const db=database(),key='c'.repeat(64),sha256=createHash('sha256').update(key).digest('hex');
 const grant=JSON.stringify({uid:'athlete',sha256});
 const callHistory=(query='',method='GET',k=key,visitor)=>readWorkoutHistory(new Request('https://gym.example/api/workout-history'+query,{
   method,headers:{authorization:'Bearer '+k,...(visitor?{'oai-authenticated-user-id':visitor}:{})}
 }),db,grant);
 const sample={...state,unit:'lb',restingHeartRate:[{d:'2026-10-21',bpm:61}],bodyweight:[{w:80}],customEx:[{id:'cx1',n:'Garage Press'}],workouts:[
   {d:'2026-11-20',name:'Push',start:1000,end:61000,note:'private',media:['private'],entries:[{id:'cx1',note:'private',sets:[{w:45,r:8,done:true,note:'private'},{w:0,r:0,done:false}]},{id:'0043',sets:[{w:50,r:10,done:true}]}]},
   {d:'2026-11-19',name:'Full Body',entries:[{id:'0043',sets:[{w:100,r:5,done:true,type:'dropset',drops:[{w:80,r:6}]}]}]},
 ]};
 await call(db,'PUT',{state:sample,baseRev:0,stamped:true});
 await call(db,'PUT',{state:{...state,workouts:[{d:'2026-11-22',name:'wrong account'}]},baseRev:0,stamped:true},'someone-else');
 let writes=0;
 const batch=db.batch;
 db.batch=async ops=>{if(ops.some(op=>!op.query.startsWith('SELECT'))) writes++;return batch(ops)};
 assert.equal((await callHistory('','GET','a'.repeat(64))).status,403);
 assert.equal((await callHistory('','GET',key,'someone-else')).status,403);
 assert.equal((await callHistory('','POST')).status,405);
 for(const q of ['?uid=someone-else','?limit=999','?from=2026-02-31','?from=2026-11-22&to=2026-11-20','?limit=1&limit=1'])
   assert.equal((await callHistory(q)).status,400,q);
 const first=await callHistory('?limit=1');
 assert.equal(first.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(await first.json(),{unit:'lb',detailsTruncated:false,nextOffset:1,workouts:[
  {date:'2026-11-20',name:'Push',durationSeconds:60,exercises:[
   {exerciseId:'cx1',name:'Garage Press',sets:[{weight:45,reps:8}]},
   {exerciseId:'0043',name:'barbell full squat',sets:[{weight:50,reps:10}]},
  ]},
 ]});
 const filtered=await(await callHistory('?from=2026-11-19&to=2026-11-19&exercise=squat')).json();
 assert.deepEqual(filtered.workouts[0].exercises[0].sets[0].drops,[{weight:80,reps:6}]);
 assert.equal((await(await callHistory('?offset=1')).json()).workouts[0].name,'Full Body');
 assert.equal(writes,0);
});

test('one-off MCP workout appears in the app for only that date without replacing the week', async () => {
 const {handleMcp}=await import('./gym-mcp.mjs');
 const {effectiveRoutines}=await import('../source-opengym/frontend/src/lib/history.js');
 const db=database();
 const routine={id:'weekly',name:'Weekly',ex:[]};
 const original={...state,unit:'lb',routines:[routine],week:{1:['weekly']},dayPlan:{'2099-01-02':'rest'},workouts:[{id:'kept'}]};
 await call(db,'PUT',{state:original,baseRev:0,stamped:true});
 await call(db,'PUT',{state:{...state,unit:'kg',dayPlan:{},week:{}},baseRev:0,stamped:true},'other');
 const read=async uid=>(await(await call(db,'GET',null,uid)).json());
 const initial=await read('athlete');
 const payload={date:'2099-01-03',name:'Hamstrings and back',unit:'lb',exercises:[
  {exerciseId:'0586',sets:2,reps:10,weight:80,restSeconds:90},
  {exerciseId:'0218',sets:2,reps:12,weight:90}
 ]};
 const rpc=async (args=payload,uid='athlete')=>{
  const response=await handleMcp(new Request('https://gym.example/mcp',{
   method:'POST',headers:{'content-type':'application/json',...(uid?{'oai-authenticated-user-id':uid}:{})},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'schedule_one_off_workout',arguments:args}})
  }),db);
  const result=(await response.json()).result;
  return result.isError?{error:result.content[0].text}:JSON.parse(result.content[0].text);
 };
 assert.match((await rpc(payload,null)).error,/Connect/);
 assert.match((await rpc({...payload,date:'2099-02-29'})).error,/valid calendar/);
 assert.match((await rpc({...payload,exercises:[{...payload.exercises[0],exerciseId:'invented'}]})).error,/unknown ID/);
 assert.match((await rpc({...payload,replaceDate:'true'})).error,/booleans/);
 assert.equal((await rpc({...payload,date:'2099-01-02'})).conflict,true);
 assert.equal((await rpc({...payload,date:'2099-01-05'})).conflict,true); // Monday, existing weekly workout
 assert.equal((await rpc({...payload,dryRun:true})).canSchedule,true);
 assert.deepEqual(await read('athlete'),initial);
 assert.equal((await rpc()).scheduled,true);
 let saved=await read('athlete');
 const dated=effectiveRoutines(saved.state,payload.date)[0];
 assert.equal(dated.name,'Hamstrings and back');
 assert.deepEqual(dated.ex.map(e=>[e.id,e.sets,e.reps,e.weight]),[['0586',2,10,80],['0218',2,12,90]]);
 assert.equal(effectiveRoutines(saved.state,'2099-01-05')[0].id,'weekly');
 assert.deepEqual(saved.state.week,original.week);
 assert.deepEqual(saved.state.workouts,original.workouts);
 assert.equal(saved.state.dayPlan['2099-01-02'],'rest');
 assert.equal((await read('other')).state.dayPlan[payload.date],undefined);
 assert.equal((await rpc()).alreadyScheduled,true);
 assert.deepEqual(await read('athlete'),saved);
 assert.equal((await rpc({...payload,date:'2099-01-05',replaceDate:true,dryRun:true})).wouldReplaceDate,true);
 assert.deepEqual(await read('athlete'),saved);
 assert.equal((await rpc({...payload,date:'2099-01-05',replaceDate:true})).replacedDate,true);
 saved=await read('athlete');
 assert.equal(effectiveRoutines(saved.state,'2099-01-05')[0].name,payload.name);
 assert.equal(effectiveRoutines(saved.state,'2099-01-12')[0].id,'weekly');
 assert.deepEqual(saved.state.week,original.week);
 assert.ok(saved.state.edited['dayPlan.2099-01-05']);
});

test('concurrent one-off requests for the same date cannot silently replace each other', async () => {
 const {handleMcp}=await import('./gym-mcp.mjs');
 const db=database();
 await call(db,'PUT',{state:{...state,unit:'lb',week:{},dayPlan:{}},baseRev:0,stamped:true});
 const schedule=async name=>{
  const response=await handleMcp(new Request('https://gym.example/mcp',{
   method:'POST',headers:{'content-type':'application/json','oai-authenticated-user-id':'athlete'},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'schedule_one_off_workout',arguments:{
    date:'2099-01-03',name,unit:'lb',exercises:[{exerciseId:'0586',sets:2,reps:10}]
   }}})
  }),db);
  return JSON.parse((await response.json()).result.content[0].text);
 };
 const results=await Promise.all([schedule('A'),schedule('B')]);
 assert.equal(results.filter(r=>r.scheduled).length,1);
 assert.equal(results.filter(r=>r.conflict).length,1);
 assert.equal((await(await call(db)).json()).state.routines.length,1);
});

test('owner-only REST scheduling has its own credential and a no-write dry run', async () => {
 const {writeWorkoutSchedule}=await import('./workout-schedule.mjs');
 const db=database(), token='d'.repeat(64), sha256=createHash('sha256').update(token).digest('hex');
 const ownerBinding=JSON.stringify({uid:'athlete',sha256:'e'.repeat(64)});
 await call(db,'PUT',{state:{...state,unit:'lb',week:{},dayPlan:{}},baseRev:0,stamped:true});
 const payload={date:'2099-01-03',name:'Back',unit:'lb',exercises:[{exerciseId:'0218',sets:2,reps:12}]};
 const req=(data, {method='POST', key=token, visitor, grant=ownerBinding}={})=>{
  return writeWorkoutSchedule(new Request('https://gym.example/api/workout-schedule',{
   method,headers:{'content-type':'application/json',authorization:'Bearer '+key,...(visitor?{'oai-authenticated-user-id':visitor}:{})},
   ...(method==='POST'?{body:JSON.stringify(data)}:{})
  }),db,sha256,grant);
 };
 assert.equal((await req(null,{method:'GET'})).status,405);
 assert.equal((await req(payload,{key:'e'.repeat(64)})).status,403);
 assert.equal((await req(payload,{visitor:'other'})).status,403);
 assert.equal((await req(payload,{grant:'invalid'})).status,403);
 assert.equal((await req({...payload,uid:'other'})).status,400);
 const before=await(await call(db)).json();
 assert.equal((await(await req({...payload,dryRun:true})).json()).canSchedule,true);
 assert.deepEqual(await(await call(db)).json(),before);
 assert.equal((await req(payload)).status,201);
 assert.equal((await req({...payload,name:'Conflict'})).status,409);
 assert.equal((await(await req(payload)).json()).alreadyScheduled,true);
 assert.equal((await(await call(db)).json()).state.routines.length,1);
});
