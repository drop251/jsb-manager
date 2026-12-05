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
  await pool.query("INSERT INTO jsb_catalogue.current_release(discipline,version) VALUES ('taiso',$1)",[version]);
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
  // Correction decisions are separate from the published catalogue.
  const proposal={id:randomUUID(),version,reference,baseHash:dossier.dossier.baseHash,field:'safety',afterValue:'Synthetic correction',reason:'Synthetic review only',evidence:[{sourceId:'CERT-2016',locator:'Methods',rationale:'Fixture documentation',relation:'context'}],confirmed:true};
  assert.match(proposal.baseHash,/^[a-f0-9]{64}$/);
  assert.equal((await store.proposeCorrection(coach,session,proposal)).status,403);
  assert.equal((await store.proposeCorrection(admin,session,proposal)).status,401);
  assert.equal((await store.proposeCorrection(admin,adminSession,{...proposal,baseHash:'0'.repeat(64)})).status,409);
  assert.equal((await store.proposeCorrection(admin,adminSession,{...proposal,confirmed:false})).status,400);
  assert.equal((await store.proposeCorrection(admin,adminSession,{...proposal,field:'reference'})).status,400);
  assert.equal((await store.proposeCorrection(admin,adminSession,{...proposal,evidence:[{...proposal.evidence[0],sourceId:'nonexistent'}]})).status,400);
  const proposed=await store.proposeCorrection(admin,adminSession,proposal);
  assert.equal(proposed.status,200);assert.equal(proposed.proposal.publishable,false);
  assert.equal((await store.proposeCorrection(admin,adminSession,proposal)).status,409);
  const decision={id:proposal.id,decision:'approve-for-review',reason:'Synthetic approval for review',confirmed:true};
  assert.equal((await store.decideCorrection(coach,session,decision)).status,403);
  assert.equal((await store.decideCorrection(admin,adminSession,{...decision,confirmed:false})).status,400);
  const decisions=await Promise.all([store.decideCorrection(admin,adminSession,decision),store.decideCorrection(admin,adminSession,decision)]);
  assert.deepEqual(decisions.map(d=>d.status).sort(),[200,409]);
  assert.equal(decisions.find(d=>d.ok).decision.publishable,false);
  const history=await store.correctionHistory(admin,adminSession,{version,reference});
  assert.equal(history.status,200);assert.equal(history.history.items.length,1);
  assert.equal(history.history.items[0].beforeValue,null);assert.equal(history.history.items[0].afterValue,proposal.afterValue);
  assert.equal(history.history.items[0].decision,'approve-for-review');assert.equal(history.history.items[0].proposedBy,admin.id);
  assert.equal(history.history.items[0].evidence[0].assessment,'admin-assertion-not-independently-verified');
  assert.equal((await store.correctionHistory(coach,session,{version,reference})).status,403);
  const approved=await store.approvedCorrections(admin,adminSession,{offset:0});
  assert.equal(approved.status,200);assert.equal(approved.approved.baseVersion,version);assert.equal(approved.approved.generation,'1');
  assert.equal(approved.approved.items.length,1);assert.equal(approved.approved.items[0].id,proposal.id);assert.equal(approved.approved.publishable,false);
  assert.equal((await store.approvedCorrections(coach,session,{offset:0})).status,403);
  assert.equal((await store.approvedCorrections(admin,session,{offset:0})).status,401);
  const previewInput={baseVersion:version,expectedGeneration:'1',targetVersion:'terrain-ci-fixture-next',proposalIds:[proposal.id]};
  assert.equal((await store.previewCorrections(coach,session,previewInput)).status,403);
  assert.equal((await store.previewCorrections(admin,session,previewInput)).status,401);
  assert.equal((await store.previewCorrections(admin,adminSession,{...previewInput,expectedGeneration:'2'})).status,409);
  assert.equal((await store.previewCorrections(admin,adminSession,{...previewInput,proposalIds:[randomUUID()]})).status,409);
  // This fixture has intentionally incomplete pedagogical details.
  // A proposal cannot turn it into a valid catalogue candidate.
  const refused=await store.previewCorrections(admin,adminSession,previewInput);
  assert.equal(refused.status,409);assert.equal(refused.code,'invalid-base');
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=$1",[previewInput.targetVersion])).rows[0].n,0);
  const unchanged=await store.dossier(admin,adminSession,{version,reference});
  assert.equal(unchanged.dossier.baseHash,proposal.baseHash);
  const stale={...proposal,id:randomUUID(),field:'objective'};
  assert.equal((await store.proposeCorrection(admin,adminSession,stale)).status,200);
  await pool.query("DELETE FROM jsb_catalogue.current_release WHERE discipline='taiso' AND version=$1",[version]);
  assert.equal((await store.decideCorrection(admin,adminSession,{...decision,id:stale.id})).status,409);
  assert.equal((await store.decideCorrection(admin,adminSession,{...decision,id:stale.id,decision:'reject'})).status,200);
  assert.equal((await store.proposeCorrection(admin,adminSession,{...proposal,id:randomUUID()})).status,409);
  await pool.query('DELETE FROM jsb_auth.sessions WHERE hash=$1',[session]);
  assert.equal((await store.submit(coach,session,report())).status,401);
  await pool.query("UPDATE jsb_auth.accounts SET status='suspended' WHERE id=$1",[other.id]);
  assert.equal((await store.submit(other,otherSession,report())).status,403);
  await pool.query('DELETE FROM jsb_auth.sessions WHERE hash=$1',[adminSession]);
  assert.equal((await store.review(admin,adminSession)).status,401);
  assert.equal((await store.dossier(admin,adminSession,{version,reference})).status,401);
  assert.equal((await store.correctionHistory(admin,adminSession,{version,reference})).status,401);
 }finally{
  try{if(safe){
   await pool.query("DELETE FROM jsb_terrain.correction_decisions WHERE proposal_id IN (SELECT id FROM jsb_terrain.correction_proposals WHERE discipline='taiso' AND catalogue_version=$1)",[version]);
   await pool.query("DELETE FROM jsb_terrain.correction_proposals WHERE discipline='taiso' AND catalogue_version=$1",[version]);
   await pool.query("DELETE FROM jsb_catalogue.current_release WHERE discipline='taiso' AND version=$1",[version]);
   await pool.query('DELETE FROM jsb_auth.accounts WHERE id=ANY($1::text[])',[actors.map(a=>a.id)]);
   await pool.query("DELETE FROM jsb_catalogue.publications WHERE discipline='taiso' AND version=$1",[version]);
   await pool.query("DELETE FROM jsb_terrain.safety_reassessments WHERE discipline='taiso' AND catalogue_version=$1",[version]);
   await pool.query("DELETE FROM jsb_terrain.safety_reviews WHERE discipline='taiso' AND catalogue_version=$1",[version]);
   await pool.query("DELETE FROM jsb_terrain.safety_holds WHERE discipline='taiso' AND catalogue_version=$1",[version]);
   await pool.query("DELETE FROM jsb_catalogue.exercises WHERE discipline='taiso' AND version=$1",[version]);
   await pool.query("DELETE FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=$1",[version]);
  }}finally{await pool.end();}
 }
});

test('Simulation PostgreSQL complète : catalogue conforme, corrections approuvées, aucune publication',async()=>{
 assert.equal(process.env.PGDATABASE,'jsb_ci');
 const pool=new Pool({max:4});
 const version='terrain-ci-complete',targetVersion='terrain-ci-complete-next',reference='JSB-TAISO-FICTIF-11';
 const admin={id:randomBytes(16).toString('hex'),role:'admin',authenticated:true,status:'active'},session=randomBytes(32).toString('hex');
 const coach={id:randomBytes(16).toString('hex'),role:'coach',authenticated:true,status:'active'},coachSession=randomBytes(32).toString('hex');
 const {CONTRACTS,OPTIONAL}=require('../../../core/catalogue-workbook-contract.cjs');
 const details={...Object.fromEntries(CONTRACTS.taiso.filter(([,k])=>!OPTIONAL.has(k)&&!['reference','name','family','discipline'].includes(k)).map(([,k])=>[k,'Fixture'])),contractVersion:'JSB-EXCEL-1',level:'Intermédiaire',subgroup:'Training',sheetType:'Exercice',dosageMode:'Répétitions',repetitions:'8'};
 let safe=false;
 try{
  assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'jsb_ci');safe=true;
  const now=Date.now();
  await pool.query("INSERT INTO jsb_auth.accounts(id,email,password_hash,role,status,email_verified,created_at) VALUES ($1,$2,'fixture-only','admin','active',true,$3)",[admin.id,admin.id+'@example.test',now]);
  await pool.query("INSERT INTO jsb_auth.sessions(hash,account_id,role_at_issue,credential_version,issued_at,expires_at) VALUES ($1,$2,'admin',1,$3,$4)",[session,admin.id,now-1000,now+600000]);
  await pool.query("INSERT INTO jsb_catalogue.releases(discipline,version,source_hash,published_at) VALUES ('taiso',$1,$2,$3)",[version,randomBytes(32).toString('hex'),now]);
  for(const ref of [reference,'JSB-TAISO-FICTIF-12'])await pool.query("INSERT INTO jsb_catalogue.exercises(discipline,version,reference,name,family,pedagogical_details) VALUES ('taiso',$1,$2,'Synthetic fixture','Renforcement',$3)",[version,ref,JSON.stringify(details)]);
  await pool.query("INSERT INTO jsb_catalogue.publications(discipline,version,actor_id,published_at,exercise_count) VALUES ('taiso',$1,$2,$3,2)",[version,admin.id,now]);
  await pool.query("INSERT INTO jsb_catalogue.current_release(discipline,version) VALUES ('taiso',$1)",[version]);
  const store=createTerrainReportStore(pool),d=await store.dossier(admin,session,{version,reference});
  assert.equal(d.status,200);
  const proposal={id:randomUUID(),version,reference,baseHash:d.dossier.baseHash,field:'safety',afterValue:'Synthetic revised instruction',reason:'Fixture only',evidence:[],confirmed:true};
  assert.equal((await store.proposeCorrection(admin,session,proposal)).status,200);
  const input={baseVersion:version,expectedGeneration:'1',targetVersion,proposalIds:[proposal.id]};
  assert.equal((await store.previewCorrections(admin,session,input)).status,409);
  assert.equal((await store.approvedCorrections(admin,session,{offset:0})).approved.items.length,0);
  assert.equal((await store.decideCorrection(admin,session,{id:proposal.id,decision:'approve-for-review',reason:'Fixture approval',confirmed:true})).status,200);
  const dosageProposal={...proposal,id:randomUUID(),field:'dosage',afterValue:'Synthetic duration prescription',afterDosage:{dosageMode:'Durée',effortSeconds:'20',repetitions:null}};
  const {afterDosage,...legacy}=dosageProposal;
  assert.equal((await store.proposeCorrection(admin,session,legacy)).status,400);
  assert.equal((await store.proposeCorrection(admin,session,{...dosageProposal,afterDosage:{...afterDosage,repetitions:'8'}})).status,400);
  assert.equal((await store.proposeCorrection(admin,session,dosageProposal)).status,200);
  assert.equal((await store.decideCorrection(admin,session,{id:dosageProposal.id,decision:'approve-for-review',reason:'Fixture dosage approval',confirmed:true})).status,200);
  const history=await store.correctionHistory(admin,session,{version,reference});
  const dosageEntry=history.history.items.find(p=>p.id===dosageProposal.id);
  assert.deepEqual(dosageEntry.beforeDosage,{dosageMode:'Répétitions',effortSeconds:null,repetitions:'8'});
  assert.deepEqual(dosageEntry.afterDosage,afterDosage);
  const dosageInput={...input,targetVersion:'terrain-ci-dosage-next',proposalIds:[dosageProposal.id]};
  const dosagePreview=await store.previewCorrections(admin,session,dosageInput);
  assert.equal(dosagePreview.status,200);assert.deepEqual(dosagePreview.preview.changes[0].afterDosage,afterDosage);
  const ready=await store.approvedCorrections(admin,session,{offset:0});
  assert.equal(ready.approved.items.length,2);assert.ok(ready.approved.items.some(p=>p.id===proposal.id));assert.deepEqual(ready.approved.items.find(p=>p.id===dosageProposal.id).afterDosage,afterDosage);
  const result=await store.previewCorrections(admin,session,input);
  assert.equal(result.status,200);assert.equal(result.preview.count,2);assert.equal(result.preview.changes.length,1);assert.equal(result.preview.publishable,false);
  assert.equal(result.preview.scientificValidation,false);assert.equal(result.preview.generation,'1');
  assert.equal((await store.previewCorrections(admin,session,input)).preview.hash,result.preview.hash);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=$1",[targetVersion])).rows[0].n,0);
  assert.equal((await store.dossier(admin,session,{version,reference})).dossier.baseHash,d.dossier.baseHash);
  const scope={...input,hash:result.preview.hash};
  const publishInput={...input,expectedHash:scope.hash,confirmed:true,confirmationVersion:targetVersion,reviewConfirmed:true};
  const publisher=createTerrainReportStore(pool,{publicationScope:scope});
  assert.equal(result.preview.publicationAuthorized,false);
  assert.equal((await publisher.previewCorrections(admin,session,input)).preview.publicationAuthorized,true);
  assert.equal((await publisher.previewCorrections(admin,session,{...input,targetVersion:'terrain-ci-other-target'})).preview.publicationAuthorized,false);
  assert.equal((await store.publishCorrections(admin,session,publishInput)).status,403);
  assert.equal((await publisher.publishCorrections({...admin,role:'coach'},session,publishInput)).status,403);
  assert.equal((await publisher.publishCorrections(admin,randomBytes(32).toString('hex'),publishInput)).status,401);
  assert.equal((await publisher.publishCorrections(admin,session,{...publishInput,reviewConfirmed:false})).status,400);
  assert.equal((await publisher.publishCorrections(admin,session,{...publishInput,confirmationVersion:version})).status,400);
  assert.equal((await publisher.publishCorrections(admin,session,{...publishInput,expectedHash:'0'.repeat(64)})).status,409);
  assert.equal((await publisher.publishCorrections(admin,session,{...publishInput,proposalIds:[randomUUID()]})).status,409);
  const incorrect=createTerrainReportStore(pool,{publicationScope:{...scope,hash:'0'.repeat(64)}});
  assert.equal((await incorrect.publishCorrections(admin,session,{...publishInput,expectedHash:'0'.repeat(64)})).status,409);
  // Fault after the shared release writer, before the correction links: real
  // PostgreSQL transaction must roll back both the new release and activation.
  const faultPool={async connect(){
   const client=await pool.connect();
   return {query(sql,args){
    if(typeof sql==='string'&&sql.includes('INSERT INTO jsb_terrain.correction_release_items'))throw Error('fixture injected journal failure');
    return client.query(sql,args);
   },release(){client.release();}};
  }};
  await assert.rejects(createTerrainReportStore(faultPool,{publicationScope:scope}).publishCorrections(admin,session,publishInput),/fixture injected journal failure/);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=$1",[targetVersion])).rows[0].n,0);
  assert.equal((await pool.query("SELECT version FROM jsb_catalogue.current_release WHERE discipline='taiso'")).rows[0].version,version);
  // Inject a change to an actual stored field after the release writer.
  // Counts and recorded source_hash remain correct; the re-read must reject it.
  const corruptPool={async connect(){
   const client=await pool.connect();
   return {async query(sql,args){
    if(typeof sql==='string'&&sql.includes('INSERT INTO jsb_terrain.correction_release_items')){
     await client.query("UPDATE jsb_catalogue.exercises SET pedagogical_details=jsonb_set(pedagogical_details,'{safety}',to_jsonb('Synthetic mismatch'::text)) WHERE discipline='taiso' AND version=$1 AND reference=$2",[targetVersion,reference]);
    }
    return client.query(sql,args);
   },release(){client.release();}};
  }};
  assert.equal((await createTerrainReportStore(corruptPool,{publicationScope:scope}).publishCorrections(admin,session,publishInput)).status,409);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=$1",[targetVersion])).rows[0].n,0);
  assert.equal((await pool.query("SELECT version FROM jsb_catalogue.current_release WHERE discipline='taiso'")).rows[0].version,version);
  // A critical observation received AFTER the exact preview must still block activation.
  await pool.query("INSERT INTO jsb_auth.accounts(id,email,password_hash,role,status,email_verified,created_at) VALUES ($1,$2,'fixture-only','coach','active',true,$3)",[coach.id,coach.id+'@example.test',now]);
  await pool.query("INSERT INTO jsb_auth.sessions(hash,account_id,role_at_issue,credential_version,issued_at,expires_at) VALUES ($1,$2,'coach',1,$3,$4)",[coachSession,coach.id,now-1000,now+600000]);
  assert.equal((await publisher.previewCorrections(admin,session,input)).preview.safetyHold,false);
  const interruption={contract:CONTRACT,confirmed:true,submissionId:randomUUID(),discipline:'taiso',version,reference:'JSB-TAISO-FICTIF-12',group:'training',level:'intermediate',participants:3,successful:1,sets:1,effortSeconds:null,repetitions:8,quality:'acceptable',difficulty:'hard',safety:'interrupted',suggestion:'easier-variant'};
  assert.equal((await store.submit(coach,coachSession,interruption)).status,200);
  const held=await publisher.previewCorrections(admin,session,input);
  assert.equal(held.status,200);assert.equal(held.preview.safetyHold,true);
  assert.equal(held.preview.publicationAuthorized,false);assert.equal(held.preview.hash,scope.hash);
  assert.equal((await publisher.publishCorrections(admin,session,publishInput)).status,409);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=$1",[targetVersion])).rows[0].n,0);
  assert.equal((await pool.query("SELECT version FROM jsb_catalogue.current_release WHERE discipline='taiso'")).rows[0].version,version);
  const safety=await store.listSafety(admin,session,{offset:0});
  assert.equal(safety.status,200);assert.equal(safety.safety.items.length,1);
  assert.equal(safety.safety.items[0].state,'review-required');assert.equal(safety.safety.items[0].revision,1);
  const review={version,reference:interruption.reference,revision:1,reason:'Maintien fictif en recette',confirmed:true};
  assert.equal((await store.listSafety(coach,coachSession,{offset:0})).status,403);
  assert.equal((await store.reviewSafety(coach,coachSession,review)).status,403);
  assert.equal((await store.reviewSafety(admin,coachSession,review)).status,401);
  assert.equal((await store.reviewSafety(admin,session,{...review,confirmed:false})).status,400);
  assert.equal((await store.reviewSafety(admin,session,review)).review.state,'hold-maintained');
  assert.equal((await store.reviewSafety(admin,session,review)).status,409);
  assert.equal((await store.submit(coach,coachSession,interruption)).status,200);
  assert.equal((await store.listSafety(admin,session,{offset:0})).safety.items[0].revision,1);
  // A reassessment must be linked to the actual held exercise, not another correction.
  const heldDossier=await store.dossier(admin,session,{version,reference:interruption.reference});
  const heldProposal={...proposal,id:randomUUID(),reference:interruption.reference,baseHash:heldDossier.dossier.baseHash,afterValue:'Synthetic held exercise correction'};
  assert.equal((await store.proposeCorrection(admin,session,heldProposal)).status,200);
  assert.equal((await store.decideCorrection(admin,session,{id:heldProposal.id,decision:'approve-for-review',reason:'Fixture review',confirmed:true})).status,200);
  const reassessmentSelection={...input,targetVersion:'terrain-ci-reassessed',proposalIds:[heldProposal.id]};
  const reassessmentPreview=await store.previewCorrections(admin,session,reassessmentSelection);
  assert.equal(reassessmentPreview.status,200);
  const reassessment={id:randomUUID(),version,reference:interruption.reference,selection:reassessmentSelection,review:{
   holdRevision:1,candidateHash:reassessmentPreview.preview.hash,audiences:['Training'],risk:'Synthetic risk',mitigation:'Synthetic adaptation',
   technical:Object.fromEntries(['execution','dosage','progression','accessibility','stopCriteria'].map(k=>[k,{state:'reviewed',rationale:'Fixture review'}])),
   evidence:[{sourceId:'ACSM-RT-2026',audience:'Training',locator:'Fixture',finding:'Fixture finding',limitations:'Fixture limitations',relation:'direct',reading:'full-text'}],
   uncertainty:'Fixture uncertainty',confirmed:true
  }};
  assert.equal((await store.saveSafetyReassessment(coach,coachSession,reassessment)).status,403);
  assert.equal((await store.saveSafetyReassessment(admin,coachSession,reassessment)).status,401);
  assert.equal((await store.saveSafetyReassessment(admin,session,{...reassessment,selection:{...reassessmentSelection,expectedGeneration:'2'}})).status,409);
  assert.equal((await store.saveSafetyReassessment(admin,session,{...reassessment,review:{...reassessment.review,candidateHash:'0'.repeat(64)}})).status,409);
  const saved=await store.saveSafetyReassessment(admin,session,reassessment);
  assert.equal(saved.status,200);assert.equal(saved.reassessment.state,'ready-for-independent-review');
  assert.equal(saved.reassessment.clearanceAuthorized,false);
  assert.equal((await store.saveSafetyReassessment(admin,session,reassessment)).status,409);
  const query={version,reference:interruption.reference,offset:0};
  assert.equal((await store.safetyReassessmentHistory(coach,coachSession,query)).status,403);
  const reassessmentHistory=await store.safetyReassessmentHistory(admin,session,query);
  assert.equal(reassessmentHistory.history.items.length,1);assert.equal(reassessmentHistory.history.items[0].current,true);
  assert.equal(reassessmentHistory.history.items[0].dossier.publishable,false);
  assert.equal((await publisher.publishCorrections(admin,session,publishInput)).status,409);
    assert.equal((await store.submit(coach,coachSession,{...interruption,submissionId:randomUUID()})).status,200);
  assert.equal((await store.safetyReassessmentHistory(admin,session,query)).history.items[0].current,false);
  assert.equal((await store.saveSafetyReassessment(admin,session,{...reassessment,id:randomUUID()})).status,409);
  const reopened=(await store.listSafety(admin,session,{offset:0})).safety.items[0];
  assert.equal(reopened.revision,2);assert.equal(reopened.state,'review-required');
  assert.equal((await store.reviewSafety(admin,session,review)).status,409);
  assert.equal((await store.reviewSafety(admin,session,{...review,revision:2})).status,200);
  assert.equal((await publisher.publishCorrections(admin,session,publishInput)).status,409);
  // Erasure of personal reports never resolves the durable safety record.
  await pool.query('DELETE FROM jsb_auth.accounts WHERE id=$1',[coach.id]);
  assert.equal((await publisher.previewCorrections(admin,session,input)).preview.safetyHold,true);
  assert.equal((await publisher.publishCorrections(admin,session,publishInput)).status,409);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM jsb_terrain.safety_reviews WHERE discipline='taiso' AND catalogue_version=$1",[version])).rows[0].n,2);
  // Explicit fixture cleanup in jsb_ci only, not a real clearance protocol.
  await pool.query("DELETE FROM jsb_terrain.safety_reassessments WHERE discipline='taiso' AND catalogue_version=$1",[version]);
  await pool.query("DELETE FROM jsb_terrain.safety_reviews WHERE discipline='taiso' AND catalogue_version=$1",[version]);
  await pool.query("DELETE FROM jsb_terrain.safety_holds WHERE discipline='taiso' AND catalogue_version=$1",[version]);
  const outcomes=await Promise.all([publisher.publishCorrections(admin,session,publishInput),publisher.publishCorrections(admin,session,publishInput)]);
  assert.deepEqual(outcomes.map(x=>x.status).sort(),[200,409]);
  const published=outcomes.find(x=>x.ok).publication;
  assert.equal(published.version,targetVersion);assert.equal(published.previousVersion,version);assert.equal(published.hash,scope.hash);
  assert.equal(published.generation,'2');assert.equal(published.count,2);assert.equal(published.correctionCount,1);
  assert.equal((await pool.query("SELECT proposal_id::text AS id FROM jsb_terrain.correction_release_items WHERE discipline='taiso' AND version=$1",[targetVersion])).rows[0].id,proposal.id);
  const old=await store.dossier(admin,session,{version,reference}),corrected=await store.dossier(admin,session,{version:targetVersion,reference});
  assert.equal(old.dossier.baseHash,d.dossier.baseHash);assert.equal(old.dossier.fields.safety,details.safety);assert.equal(corrected.dossier.fields.safety,proposal.afterValue);
  const rows=await pool.query("SELECT reference,pedagogical_details AS details FROM jsb_catalogue.exercises WHERE discipline='taiso' AND version=$1 ORDER BY reference",[targetVersion]);
  assert.equal(rows.rowCount,2);assert.deepEqual(rows.rows[1].details,details);
 }finally{
  try{if(safe){
   await pool.query("DELETE FROM jsb_terrain.correction_release_items WHERE discipline='taiso' AND version=$1",[targetVersion]);
   await pool.query("DELETE FROM jsb_catalogue.current_release WHERE discipline='taiso' AND version=$1",[targetVersion]);
   await pool.query("DELETE FROM jsb_catalogue.publications WHERE discipline='taiso' AND version=$1",[targetVersion]);
   await pool.query("DELETE FROM jsb_catalogue.exercises WHERE discipline='taiso' AND version=$1",[targetVersion]);
   await pool.query("DELETE FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=$1",[targetVersion]);
   await pool.query("DELETE FROM jsb_terrain.correction_decisions WHERE proposal_id IN (SELECT id FROM jsb_terrain.correction_proposals WHERE discipline='taiso' AND catalogue_version=$1)",[version]);
   await pool.query("DELETE FROM jsb_terrain.correction_proposals WHERE discipline='taiso' AND catalogue_version=$1",[version]);
   await pool.query('DELETE FROM jsb_auth.accounts WHERE id=$1',[coach.id]);
   await pool.query("DELETE FROM jsb_catalogue.current_release WHERE discipline='taiso' AND version=$1",[version]);
   await pool.query("DELETE FROM jsb_catalogue.publications WHERE discipline='taiso' AND version=$1",[version]);
   await pool.query("DELETE FROM jsb_terrain.safety_reassessments WHERE discipline='taiso' AND catalogue_version=$1",[version]);
   await pool.query("DELETE FROM jsb_terrain.safety_reviews WHERE discipline='taiso' AND catalogue_version=$1",[version]);
   await pool.query("DELETE FROM jsb_terrain.safety_holds WHERE discipline='taiso' AND catalogue_version=$1",[version]);
   await pool.query("DELETE FROM jsb_catalogue.exercises WHERE discipline='taiso' AND version=$1",[version]);
   await pool.query("DELETE FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=$1",[version]);
   await pool.query('DELETE FROM jsb_auth.accounts WHERE id=$1',[admin.id]);
  }}finally{await pool.end();}
 }
});
