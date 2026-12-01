'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {Pool}=require('pg');
const {createTerrainReportStore}=require('../terrain-report-store.cjs');
const {createTaisoDraftStore}=require('../taiso-draft-store.cjs');
const {CONTRACT}=require('../../../core/terrain-report-contract.cjs');
test('Terrain : stockage indépendant, idempotence, rôles, révocation et projection minimale',async()=>{
 assert.equal(process.env.PGDATABASE,'jsb_ci');
 const pool=new Pool({max:4});let safe=false;
 const id=()=>randomBytes(16).toString('hex'),hash=()=>randomBytes(32).toString('hex');
 const actors=['coach','coach','individual','admin'].map(role=>({id:id(),role,authenticated:true,status:'active'}));
 const [coach,other,individual,admin]=actors,sessions=actors.map(hash),[session,otherSession,individualSession,adminSession]=sessions;
 const version='terrain-ci-fixture',reference='JSB-TAISO-FICTIF-01';
 const report=(patch={})=>({contract:CONTRACT,confirmed:true,submissionId:randomUUID(),discipline:'taiso',version,reference,group:'training',level:'intermediate',participants:20,successful:16,sets:3,effortSeconds:null,repetitions:8,quality:'acceptable',difficulty:'hard',safety:'adaptation-needed',suggestion:'easier-variant',...patch});
 try{
  assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'jsb_ci');safe=true;
  const now=Date.now();
  for(let i=0;i<actors.length;i++){
   const a=actors[i];
   await pool.query("INSERT INTO jsb_auth.accounts(id,email,password_hash,role,status,email_verified,created_at) VALUES ($1,$2,'fixture-only',$3,'active',true,$4)",[a.id,a.id+'@example.test',a.role,now]);
   await pool.query('INSERT INTO jsb_auth.sessions(hash,account_id,role_at_issue,credential_version,issued_at,expires_at) VALUES ($1,$2,$3,1,$4,$5)',[sessions[i],a.id,a.role,now-1000,now+600000]);
  }
  await pool.query("INSERT INTO jsb_catalogue.releases(discipline,version,source_hash,published_at) VALUES ('taiso',$1,$2,$3)",[version,hash(),now]);
  await pool.query("INSERT INTO jsb_catalogue.exercises(discipline,version,reference,name,family,pedagogical_details) VALUES ('taiso',$1,$2,'Synthetic fixture','Fixture',$3)",[version,reference,JSON.stringify({contractVersion:'JSB-EXCEL-1'})]);
  const store=createTerrainReportStore(pool),drafts=createTaisoDraftStore(pool),input=report();
  assert.equal((await store.submit(coach,session,input)).status,409); // unjournaled release
  assert.equal((await store.dossier(admin,adminSession,{version,reference})).status,409);
  await pool.query("INSERT INTO jsb_catalogue.publications(discipline,version,actor_id,published_at,exercise_count) VALUES ('taiso',$1,$2,$3,1)",[version,admin.id,now]);
  const empty=await store.dossier(admin,adminSession,{version,reference});
  assert.equal(empty.status,200);assert.equal(empty.dossier.assessment.terrain.reports,0);assert.equal(empty.dossier.assessment.publishable,false);
  assert.equal((await store.dossier(coach,session,{version,reference})).status,403);
  assert.equal((await store.dossier(individual,individualSession,{version,reference})).status,403);
  assert.equal((await store.dossier(admin,session,{version,reference})).status,401);
  assert.equal((await store.dossier(admin,adminSession,{version,reference:'JSB-TAISO-ABSENT'})).status,409);
  assert.equal((await store.submit(coach,session,{...input,reference:'JSB-TAISO-ABSENT'})).status,409);
  assert.equal((await store.submit(coach,session,{...input,sessionTitle:'Private fixture'})).status,400);
  assert.equal((await store.submit(coach,otherSession,input)).status,401);
  assert.equal((await store.submit(individual,individualSession,input)).status,403);
  assert.equal((await store.submit(admin,adminSession,input)).status,403);
  const receipts=await Promise.all([store.submit(coach,session,input),store.submit(coach,session,input)]);
  assert.deepEqual(receipts.map(r=>r.status),[200,200]);
  assert.deepEqual(receipts[0],receipts[1]);
  assert.equal((await store.submit(coach,session,{...input,repetitions:10})).status,409);
  // Same UUID can be used by a different owner without exposing either receipt.
  assert.equal((await store.submit(other,otherSession,{...input,participants:3,successful:2,safety:'interrupted'})).status,200);
  assert.equal((await store.review(coach,session)).status,403);
  assert.equal((await store.review(other,otherSession)).status,403);
  assert.equal((await store.review(individual,individualSession)).status,403);
  assert.equal((await store.review(admin,session)).status,401);
  assert.equal((await store.review(admin,adminSession,{offset:-1})).status,400);
  const review=await store.review(admin,adminSession);
  assert.equal(review.status,200);assert.equal(review.review.items.length,2);
  const [small,large]=review.review.items;
  assert.equal(small.safety,'interrupted');assert.equal(small.reference,reference);
  for(const key of ['subgroup','level','participants','successful','sets','effortSeconds','repetitions','quality','difficulty'])assert.equal(small[key],null);
  assert.equal(large.participants,20);assert.equal(large.successful,16);
  const dossier=await store.dossier(admin,adminSession,{version,reference});
  assert.equal(dossier.status,200);assert.equal(dossier.dossier.name,'Synthetic fixture');
  const a=dossier.dossier.assessment;
  assert.equal(a.priority,'urgent-review');assert.equal(a.terrain.reports,2);assert.equal(a.terrain.safety.interrupted,1);
  assert.equal(a.terrain.groups.length,1);assert.equal(a.terrain.groups[0].observedAttempts,20);assert.equal(a.publishable,false);
  assert.ok(dossier.dossier.sources.length>0);
  assert.ok(!JSON.stringify(dossier).includes(coach.id)&&!JSON.stringify(dossier).includes(other.id)&&!JSON.stringify(dossier).includes(input.submissionId));

  for(const item of review.review.items)for(const key of ['owner_id','ownerId','submission_id','submissionId','created_at','sessionId','sessionTitle','email'])assert.equal(Object.hasOwn(item,key),false);
  assert.equal((await drafts.execute(admin,adminSession,'list',{expectedAccount:admin.id})).status,403);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM jsb_terrain.reports')).rows[0].n,2);
  await pool.query('DELETE FROM jsb_auth.sessions WHERE hash=$1',[session]);
  assert.equal((await store.submit(coach,session,report())).status,401);
  await pool.query("UPDATE jsb_auth.accounts SET status='suspended' WHERE id=$1",[other.id]);
  assert.equal((await store.submit(other,otherSession,report())).status,403);
  await pool.query('DELETE FROM jsb_auth.sessions WHERE hash=$1',[adminSession]);
  assert.equal((await store.review(admin,adminSession)).status,401);
  assert.equal((await store.dossier(admin,adminSession,{version,reference})).status,401);
 }finally{
  try{if(safe){
   await pool.query('DELETE FROM jsb_auth.accounts WHERE id=ANY($1::text[])',[actors.map(a=>a.id)]);
   await pool.query("DELETE FROM jsb_catalogue.publications WHERE discipline='taiso' AND version=$1",[version]);
   await pool.query("DELETE FROM jsb_catalogue.exercises WHERE discipline='taiso' AND version=$1",[version]);
   await pool.query("DELETE FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=$1",[version]);
  }}finally{await pool.end();}
 }
});
