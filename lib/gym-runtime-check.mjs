import {getPlatformProxy} from 'wrangler';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {handleGym} from './gym-api.mjs';
const proxy=await getPlatformProxy({configPath:'dist/server/wrangler.json',persist:false});
try{
 const db=proxy.env.DB;
 const migration=readFileSync('drizzle/0000_material_blockbuster.sql','utf8');
 for(const sql of migration.split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
 const put=name=>handleGym(new Request('https://gym.example/api/data',{method:'PUT',headers:{'oai-authenticated-user-id':'runtime-check'},body:JSON.stringify({state:{workouts:[],routines:[],name,restingHeartRate:[{d:'2026-10-21',bpm:62,t:123,note:'Watch'}],large:'x'.repeat(600000)},baseRev:0,stamped:true})}),db);
 const results=await Promise.all([put('A'),put('B')]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const response=await handleGym(new Request('https://gym.example/api/data',{headers:{'oai-authenticated-user-id':'runtime-check'}}),db);
 const saved=await response.json();assert.equal(response.status,200);assert.equal(saved.state.large.length,600000);assert.equal(saved.rev,1);assert.equal(saved.state.restingHeartRate[0].bpm,62);
 console.log('Real D1 runtime: chunked round trip and concurrent write guard passed');
}finally{await proxy.dispose()}
