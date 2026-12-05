'use strict';
const {digestExercise:digest,prepareCorrectionCandidate}=require('../../core/correction-candidate.cjs');
const {insertCatalogueRelease}=require('./catalogue-publisher.cjs');
const {analyzeCatalogueImport}=require('../../core/catalogue-import.cjs');
const {validateTerrainReport}=require('../../core/terrain-report-contract.cjs');
const {validateDosageBundle,dosageFromDetails}=require('../../core/correction-dosage.cjs');
const {evaluateExercise}=require('../../core/pedagogical-review.cjs');
const {prepareSafetyReassessment}=require('../../core/safety-reassessment.cjs');
const {describeEvidence}=require('../../core/science-source-registry.cjs');
const fail=status=>({ok:false,status});
const idPattern=/^[a-f0-9]{32}$/;
const hashPattern=/^[a-f0-9]{64}$/;
const clock="floor(extract(epoch FROM clock_timestamp())*1000)::bigint";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const versionPattern=/^[A-Za-z0-9_.-]{1,80}$/;
const referencePattern=/^JSB-TAISO-[A-Z0-9][A-Z0-9_-]{0,59}$/;
const correctionFields=new Set(['executionDescription','safety','dosage','successCriteria','easier','harder','accessibility','restrictions','objective']);
const validText=(v,max)=>typeof v==='string'&&v.trim().length>0&&v===v.trim()&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const validKey=(v,re)=>typeof v==='string'&&re.test(v);
const exerciseSql=`SELECT e.discipline,e.version,e.reference,e.name,e.family,e.pedagogical_details AS details
 FROM jsb_catalogue.exercises e JOIN jsb_catalogue.publications p USING(discipline,version)`;

const columns=['discipline','catalogue_version','reference','subgroup','level','participants','successful','sets','effort_seconds','repetitions','quality','difficulty','safety','suggestion','suitability'];
const values=r=>[r.discipline,r.version,r.reference,r.group,r.level,r.participants,r.successful,r.sets,r.effortSeconds,r.repetitions,r.quality,r.difficulty,r.safety,r.suggestion,r.suitability];
// Caller must authenticate the session and enforce origin/CSRF, rate limits and
// the Admin MFA policy. Corrected-release publication remains internal only.
function createTerrainReportStore(pool,{publicationScope}={}){
 if(typeof pool?.connect!=='function')throw TypeError('Pool requis');
 const validSelection=input=>exact(input,['baseVersion','expectedGeneration','targetVersion','proposalIds'])&&validKey(input.baseVersion,versionPattern)&&
  validKey(input.targetVersion,versionPattern)&&input.baseVersion!==input.targetVersion&&!/^recette[-_]/i.test(input.targetVersion)&&
  typeof input.expectedGeneration==='string'&&/^[1-9][0-9]{0,18}$/.test(input.expectedGeneration)&&
  Array.isArray(input.proposalIds)&&input.proposalIds.length>=1&&input.proposalIds.length<=100&&
  input.proposalIds.every(id=>validKey(id,uuid))&&new Set(input.proposalIds).size===input.proposalIds.length;
 let scope=null;
 if(publicationScope!==undefined){
  if(!exact(publicationScope,['baseVersion','expectedGeneration','targetVersion','proposalIds','hash']))throw TypeError('Autorisation de publication invalide');
  const {hash,...selection}=publicationScope;
  if(!validSelection(selection)||!validKey(hash,hashPattern))throw TypeError('Autorisation de publication invalide');
  scope=Object.freeze({...selection,proposalIds:Object.freeze([...selection.proposalIds].sort()),hash});
 }
 const matchesScope=(selection,hash)=>!!scope&&scope.baseVersion===selection.baseVersion&&scope.expectedGeneration===selection.expectedGeneration&&scope.targetVersion===selection.targetVersion&&scope.hash===hash&&
  JSON.stringify([...selection.proposalIds].sort())===JSON.stringify(scope.proposalIds);
 async function execute(actor,sessionHash,role,operation,{publicationLock=false}={}){

  if(!actor||actor.authenticated!==true||actor.status!=='active'||actor.role!==role||typeof actor.id!=='string'||!idPattern.test(actor.id))return fail(403);
  if(typeof sessionHash!=='string'||!hashPattern.test(sessionHash))return fail(401);
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
   if(publicationLock)await client.query("SELECT pg_advisory_xact_lock(hashtextextended('jsb-catalogue-publish-v1:'||$1,0))",['taiso']);
   const a=await client.query("SELECT credential_version FROM jsb_auth.accounts WHERE id=$1 AND role=$2 AND status='active' AND email_verified=true FOR UPDATE",[actor.id,role]);
   if(a.rowCount!==1){await client.query('ROLLBACK');return fail(403);}
   const session=await client.query(`SELECT hash FROM jsb_auth.sessions WHERE hash=$1 AND account_id=$2 AND role_at_issue=$3 AND credential_version=$4 AND issued_at<=${clock} AND expires_at>${clock} FOR UPDATE`,[sessionHash,actor.id,role,a.rows[0].credential_version]);
   if(session.rowCount!==1){await client.query('ROLLBACK');return fail(401);}
   const result=await operation(client);
   if(!result.ok){await client.query('ROLLBACK');return result;}
   const alive=await client.query(`SELECT 1 FROM jsb_auth.sessions WHERE hash=$1 AND expires_at>${clock}`,[sessionHash]);
   if(alive.rowCount!==1){await client.query('ROLLBACK');return fail(401);}
   await client.query('COMMIT');return result;
  }catch(e){try{await client.query('ROLLBACK');}catch{}throw e;}finally{client.release();}
 }
 async function submit(actor,sessionHash,input){
  const checked=validateTerrainReport(actor,input);
  if(!checked.ok)return checked;
  const r=checked.report,data=values(r);
  return execute(actor,sessionHash,'coach',async client=>{
   // Serialisation by account row lock makes retries deterministic.
   const erased=await client.query('SELECT 1 FROM jsb_terrain.erased_submissions WHERE owner_id=$1 AND submission_id=$2',[actor.id,r.submissionId]);
   if(erased.rowCount)return fail(409);
   const prior=await client.query('SELECT '+columns.join(',')+' FROM jsb_terrain.reports WHERE owner_id=$1 AND submission_id=$2',[actor.id,r.submissionId]);
   if(prior.rowCount){
    if(!columns.every((key,i)=>prior.rows[0][key]===data[i]))return fail(409);
    return {ok:true,status:200,receipt:{submissionId:r.submissionId,state:'transmitted'}};
   }
   const published=await client.query(`SELECT 1 FROM jsb_catalogue.exercises e JOIN jsb_catalogue.publications p USING(discipline,version)
     WHERE e.discipline=$1 AND e.version=$2 AND e.reference=$3 AND e.pedagogical_details->>'contractVersion'='JSB-EXCEL-1'`,[r.discipline,r.version,r.reference]);
   if(published.rowCount!==1)return fail(409);
   const count=await client.query(`SELECT count(*)::int AS n FROM jsb_terrain.reports WHERE owner_id=$1 AND created_at>=${clock}-86400000`,[actor.id]);
   if(count.rows[0].n>=200)return fail(429);
   const args=[actor.id,r.submissionId,...data];
   await client.query('INSERT INTO jsb_terrain.reports(owner_id,submission_id,'+columns.join(',')+',created_at) VALUES ('+args.map((_,i)=>'$'+(i+1)).join(',')+','+clock+')',args);
   if(r.safety==='interrupted')await client.query(`INSERT INTO jsb_terrain.safety_holds(discipline,catalogue_version,reference,revision)
    VALUES($1,$2,$3,1) ON CONFLICT(discipline,catalogue_version,reference)
    DO UPDATE SET revision=jsb_terrain.safety_holds.revision+1`,[r.discipline,r.version,r.reference]);
   return {ok:true,status:200,receipt:{submissionId:r.submissionId,state:'transmitted'}};
  },{publicationLock:r.safety==='interrupted'});
 }
 async function review(actor,sessionHash,{offset=0}={}){
  if(!actor||actor.role!=='admin')return fail(403);
  if(!Number.isSafeInteger(offset)||offset<0||offset>100000)return fail(400);
  return execute(actor,sessionHash,'admin',async client=>{
   // Projection only: never query private sessions, account details or owner_id.
   const rows=await client.query(`SELECT id::text AS id,discipline,version,reference,subgroup,level,participants,successful,sets,
     effort_seconds AS "effortSeconds",repetitions,quality,difficulty,safety,suggestion,suitability
     FROM jsb_terrain.admin_review
     ORDER BY CASE safety WHEN 'interrupted' THEN 0 WHEN 'adaptation-needed' THEN 1 ELSE 2 END,id::bigint DESC LIMIT 30 OFFSET $1`,[offset]);
   return {ok:true,status:200,review:{items:rows.rows,offset}};
  });
 }
 async function dossier(actor,sessionHash,{version,reference}={}){
  if(!actor||actor.role!=='admin')return fail(403);
  if(typeof version!=='string'||!/^[A-Za-z0-9_.-]{1,80}$/.test(version)||typeof reference!=='string'||!/^JSB-TAISO-[A-Z0-9][A-Z0-9_-]{0,59}$/.test(reference))return fail(400);
  return execute(actor,sessionHash,'admin',async client=>{
   const exercise=await client.query(`SELECT e.discipline,e.version,e.reference,e.name,e.family,e.pedagogical_details AS details
    FROM jsb_catalogue.exercises e JOIN jsb_catalogue.publications p USING(discipline,version)
    WHERE e.discipline='taiso' AND e.version=$1 AND e.reference=$2`,[version,reference]);
   if(exercise.rowCount!==1)return fail(409);
   const rows=await client.query(`SELECT discipline,version,reference,subgroup,level,participants,successful,sets,
     effort_seconds AS "effortSeconds",repetitions,quality,difficulty,safety,suggestion,suitability
     FROM jsb_terrain.admin_review WHERE discipline='taiso' AND version=$1 AND reference=$2
     ORDER BY id LIMIT 2001`,[version,reference]);
   if(rows.rowCount>2000)return fail(409); // no silent truncation
   const evaluated=evaluateExercise(actor,exercise.rows[0],rows.rows);
   if(!evaluated.ok)return evaluated;
   const sources=evaluated.assessment.evidence.sourceIds.map(id=>describeEvidence(actor,id).source);
   const {name,family}=exercise.rows[0];
   const fields=Object.fromEntries([...correctionFields].map(key=>[key,typeof exercise.rows[0].details?.[key]==='string'?exercise.rows[0].details[key]:null]));
   return {ok:true,status:200,dossier:{name,family,baseHash:digest(exercise.rows[0]),fields,structuredDosage:dosageFromDetails(exercise.rows[0].details),assessment:evaluated.assessment,sources}};
  });
 }
 // These operations write only the independent correction journal.
 // They deliberately cannot approve a catalogue release or certify evidence.
 async function proposeCorrection(actor,sessionHash,input){
  if(!actor||actor.role!=='admin')return fail(403);
  const dosage=input?.field==='dosage';
  const keys=['id','version','reference','baseHash','field','afterValue','reason','evidence','confirmed',...(dosage?['afterDosage']:[])];
  if(!exact(input,keys)||(dosage&&!validateDosageBundle(input.afterDosage))||
    input.confirmed!==true||!validKey(input.id,uuid)||!validKey(input.version,versionPattern)||!validKey(input.reference,referencePattern)||
    !validKey(input.baseHash,hashPattern)||!correctionFields.has(input.field)||!validText(input.afterValue,1800)||!validText(input.reason,1000)||
    !Array.isArray(input.evidence)||input.evidence.length>9)return fail(400);
  const seen=new Set(),evidence=[];
  for(const entry of input.evidence){
   if(!exact(entry,['sourceId','locator','rationale','relation'])||typeof entry.sourceId!=='string'||seen.has(entry.sourceId)||
      !validText(entry.locator,300)||!validText(entry.rationale,700)||!['direct','indirect','contradictory','context'].includes(entry.relation))return fail(400);
   const found=describeEvidence(actor,entry.sourceId);if(!found.ok)return fail(400);
   seen.add(entry.sourceId);evidence.push({sourceId:entry.sourceId,url:found.source.url,locator:entry.locator,rationale:entry.rationale,relation:entry.relation,assessment:'admin-assertion-not-independently-verified'});
  }
  if(Buffer.byteLength(JSON.stringify(evidence),'utf8')>18000)return fail(400);
  return execute(actor,sessionHash,'admin',async client=>{
   const base=await client.query(exerciseSql+` JOIN jsb_catalogue.current_release c ON c.discipline=e.discipline AND c.version=e.version
    WHERE e.discipline='taiso' AND e.version=$1 AND e.reference=$2 FOR SHARE OF c`,[input.version,input.reference]);
   if(base.rowCount!==1||digest(base.rows[0])!==input.baseHash)return fail(409);
   const details=base.rows[0].details;
   if(!details||typeof details!=='object'||Array.isArray(details))return fail(409);
   const before=details[input.field]??null;
   if((before!==null&&typeof before!=='string')||before===input.afterValue)return fail(400);
   const beforeDosage=dosage?dosageFromDetails(details):null,afterDosage=dosage?validateDosageBundle(input.afterDosage):null;
   if(dosage&&!beforeDosage)return fail(409);
   const row=await client.query(`INSERT INTO jsb_terrain.correction_proposals
    (id,discipline,catalogue_version,reference,base_hash,field,before_value,after_value,reason,evidence,actor_id,created_at,before_dosage,after_dosage)
    VALUES ($1,'taiso',$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,${clock},$11::jsonb,$12::jsonb)
    ON CONFLICT(id) DO NOTHING RETURNING id::text AS id`,
    [input.id,input.version,input.reference,input.baseHash,input.field,before,input.afterValue,input.reason,JSON.stringify(evidence),actor.id,beforeDosage?JSON.stringify(beforeDosage):null,afterDosage?JSON.stringify(afterDosage):null]);
   if(row.rowCount!==1)return fail(409);
   return {ok:true,status:200,proposal:{id:row.rows[0].id,state:'pending-review',publishable:false}};
  });
 }
 async function decideCorrection(actor,sessionHash,input){
  if(!actor||actor.role!=='admin')return fail(403);
  if(!exact(input,['id','decision','reason','confirmed'])||!validKey(input.id,uuid)||input.confirmed!==true||
    !['approve-for-review','reject'].includes(input.decision)||!validText(input.reason,1000))return fail(400);
  return execute(actor,sessionHash,'admin',async client=>{
   const proposal=await client.query('SELECT catalogue_version AS version,reference,base_hash,field,before_dosage AS "beforeDosage",after_dosage AS "afterDosage" FROM jsb_terrain.correction_proposals WHERE id=$1 FOR UPDATE',[input.id]);
   if(proposal.rowCount!==1)return fail(409);
   const p=proposal.rows[0];
   if(input.decision==='approve-for-review'){
    if(p.field==='dosage'&&(!validateDosageBundle(p.beforeDosage)||!validateDosageBundle(p.afterDosage)))return fail(409);
    const base=await client.query(exerciseSql+` JOIN jsb_catalogue.current_release c ON c.discipline=e.discipline AND c.version=e.version
     WHERE e.discipline='taiso' AND e.version=$1 AND e.reference=$2 FOR SHARE OF c`,[p.version,p.reference]);
    if(base.rowCount!==1||digest(base.rows[0])!==p.base_hash)return fail(409);
   }
   const row=await client.query(`INSERT INTO jsb_terrain.correction_decisions(proposal_id,decision,reason,actor_id,decided_at)
    VALUES ($1,$2,$3,$4,${clock}) ON CONFLICT(proposal_id) DO NOTHING RETURNING proposal_id::text AS id`,[input.id,input.decision,input.reason,actor.id]);
   if(row.rowCount!==1)return fail(409);
   return {ok:true,status:200,decision:{id:row.rows[0].id,state:input.decision,publishable:false}};
  });
 }
 async function correctionHistory(actor,sessionHash,{version,reference,offset=0}={}){
  if(!actor||actor.role!=='admin')return fail(403);
  if(!validKey(version,versionPattern)||!validKey(reference,referencePattern)||!Number.isSafeInteger(offset)||offset<0||offset>100000)return fail(400);
  return execute(actor,sessionHash,'admin',async client=>{
   const rows=await client.query(`SELECT p.id::text AS id,p.field,p.before_value AS "beforeValue",p.after_value AS "afterValue",
    p.before_dosage AS "beforeDosage",p.after_dosage AS "afterDosage",p.reason,p.evidence,p.actor_id AS "proposedBy",p.created_at AS "createdAt",
    d.decision,d.reason AS "decisionReason",d.actor_id AS "decidedBy",d.decided_at AS "decidedAt"
    FROM jsb_terrain.correction_proposals p LEFT JOIN jsb_terrain.correction_decisions d ON d.proposal_id=p.id
    WHERE p.discipline='taiso' AND p.catalogue_version=$1 AND p.reference=$2
    ORDER BY p.created_at DESC,p.id LIMIT 30 OFFSET $3`,[version,reference,offset]);
   return {ok:true,status:200,history:{version,reference,offset,items:rows.rows,publishable:false}};
  });
 }
 // Durable precautionary hold; a review records the reason for keeping it.
 async function reviewSafety(actor,sessionHash,input){
  if(!actor||actor.role!=='admin')return fail(403);
  if(!exact(input,['version','reference','revision','reason','confirmed'])||!validKey(input.version,versionPattern)||!validKey(input.reference,referencePattern)||
   !Number.isSafeInteger(input.revision)||input.revision<1||input.revision>2147483647||!validText(input.reason,1000)||input.confirmed!==true)return fail(400);
  return execute(actor,sessionHash,'admin',async client=>{
   const held=await client.query("SELECT revision FROM jsb_terrain.safety_holds WHERE discipline='taiso' AND catalogue_version=$1 AND reference=$2 FOR UPDATE",[input.version,input.reference]);
   if(held.rowCount!==1||held.rows[0].revision!==input.revision)return fail(409);
   const result=await client.query(`INSERT INTO jsb_terrain.safety_reviews(discipline,catalogue_version,reference,hold_revision,actor_id,reason,reviewed_at)
    VALUES('taiso',$1,$2,$3,$4,$5,${clock}) ON CONFLICT DO NOTHING`,[input.version,input.reference,input.revision,actor.id,input.reason]);
   if(result.rowCount!==1)return fail(409);
   return {ok:true,status:200,review:{version:input.version,reference:input.reference,revision:input.revision,state:'hold-maintained',publishable:false}};
  },{publicationLock:true});
 }
 async function listSafety(actor,sessionHash,input){
  if(!actor||actor.role!=='admin')return fail(403);
  if(!exact(input,['offset'])||!Number.isSafeInteger(input.offset)||input.offset<0||input.offset>100000)return fail(400);
  return execute(actor,sessionHash,'admin',async client=>{
   const result=await client.query(`SELECT h.catalogue_version AS version,h.reference,e.name,h.revision,
    CASE WHEN d.hold_revision IS NULL THEN 'review-required' ELSE 'hold-maintained' END AS state,d.reason
    FROM jsb_terrain.safety_holds h JOIN jsb_catalogue.exercises e ON e.discipline=h.discipline AND e.version=h.catalogue_version AND e.reference=h.reference
    LEFT JOIN jsb_terrain.safety_reviews d ON d.discipline=h.discipline AND d.catalogue_version=h.catalogue_version AND d.reference=h.reference AND d.hold_revision=h.revision
    ORDER BY (d.hold_revision IS NOT NULL),h.catalogue_version,h.reference LIMIT 31 OFFSET $1`,[input.offset]);
   return {ok:true,status:200,safety:{items:result.rows.slice(0,30),offset:input.offset,hasMore:result.rowCount>30,publishable:false}};
  });
 }
 async function hasCriticalSafetySignal(client,baseVersion){
  const result=await client.query(`SELECT EXISTS(
    SELECT 1 FROM jsb_terrain.safety_holds r
    JOIN jsb_catalogue.exercises e ON e.discipline=r.discipline AND e.reference=r.reference
    WHERE e.discipline='taiso' AND e.version=$1
   ) AS held`,[baseVersion]);
  if(result.rowCount!==1||typeof result.rows[0].held!=='boolean')throw Error('Contrôle sécurité indisponible');
  return result.rows[0].held;
 }
 // The same server-side reconstruction is used for preview and publication.
 async function loadCandidateInput(client,input){
   const base=await client.query(`SELECT c.version,c.generation::text AS generation,p.exercise_count
    FROM jsb_catalogue.current_release c JOIN jsb_catalogue.publications p USING(discipline,version)
    WHERE c.discipline='taiso' FOR SHARE OF c`);
   if(base.rowCount!==1||base.rows[0].version!==input.baseVersion||base.rows[0].generation!==input.expectedGeneration)return fail(409);
   const target=await client.query("SELECT 1 FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=$1",[input.targetVersion]);
   if(target.rowCount!==0)return fail(409);
   const exercises=await client.query(exerciseSql+" WHERE e.discipline='taiso' AND e.version=$1 ORDER BY e.reference LIMIT 2001",[input.baseVersion]);
   const proposals=await client.query(`SELECT p.id::text AS id,p.discipline,p.catalogue_version AS version,p.reference,p.base_hash AS "baseHash",
    p.field,p.before_value AS "beforeValue",p.after_value AS "afterValue",p.before_dosage AS "beforeDosage",p.after_dosage AS "afterDosage",d.decision
    FROM jsb_terrain.correction_proposals p JOIN jsb_terrain.correction_decisions d ON d.proposal_id=p.id
    WHERE p.id=ANY($1::uuid[]) ORDER BY p.id`,[input.proposalIds]);
   if(proposals.rowCount!==input.proposalIds.length)return fail(409);
   return {ok:true,selection:{baseVersion:input.baseVersion,targetVersion:input.targetVersion,baseCount:base.rows[0].exercise_count,exercises:exercises.rows,proposals:proposals.rows}};
 }
 async function loadCandidate(actor,client,input){
  const loaded=await loadCandidateInput(client,input);
  return loaded.ok?prepareCorrectionCandidate(actor,loaded.selection):loaded;
 }
 async function saveSafetyReassessment(actor,sessionHash,input){
  if(!actor||actor.role!=='admin')return fail(403);
  if(!exact(input,['id','version','reference','selection','review'])||!validKey(input.id,uuid)||!validKey(input.version,versionPattern)||!validKey(input.reference,referencePattern)||!validSelection(input.selection)||!input.review||typeof input.review!=='object'||Array.isArray(input.review)||Buffer.byteLength(JSON.stringify(input.review),'utf8')>48000)return fail(400);
  return execute(actor,sessionHash,'admin',async client=>{
   const held=await client.query("SELECT revision FROM jsb_terrain.safety_holds WHERE discipline='taiso' AND catalogue_version=$1 AND reference=$2 FOR UPDATE",[input.version,input.reference]);
   if(held.rowCount!==1)return fail(409);
   const loaded=await loadCandidateInput(client,input.selection);
   if(!loaded.ok)return loaded;
   const result=prepareSafetyReassessment(actor,{hold:{version:input.version,reference:input.reference,revision:held.rows[0].revision},selection:loaded.selection,review:input.review});
   if(!result.ok)return result;
   const dossier=result.reassessment;
   // Only server-derived candidate fields and reviewed, bounded assertions are stored.
   const serialized=JSON.stringify(dossier);
   if(Buffer.byteLength(serialized,'utf8')>60000)return fail(400);
   const inserted=await client.query(`INSERT INTO jsb_terrain.safety_reassessments
    (id,discipline,catalogue_version,reference,hold_revision,base_version,generation,target_version,candidate_hash,proposal_ids,dossier,actor_id,created_at)
    VALUES($1,'taiso',$2,$3,$4,$5,$6,$7,$8,$9::uuid[],$10::jsonb,$11,${clock}) ON CONFLICT(id) DO NOTHING`,
    [input.id,input.version,input.reference,held.rows[0].revision,input.selection.baseVersion,input.selection.expectedGeneration,input.selection.targetVersion,dossier.candidateHash,[...input.selection.proposalIds].sort(),serialized,actor.id]);
   if(inserted.rowCount!==1)return fail(409);
   return {ok:true,status:200,reassessment:{id:input.id,...dossier,generation:input.selection.expectedGeneration}};
  },{publicationLock:true});
 }
 async function safetyReassessmentHistory(actor,sessionHash,input){
  if(!actor||actor.role!=='admin')return fail(403);
  if(!exact(input,['version','reference','offset'])||!validKey(input.version,versionPattern)||!validKey(input.reference,referencePattern)||!Number.isSafeInteger(input.offset)||input.offset<0||input.offset>100000)return fail(400);
  return execute(actor,sessionHash,'admin',async client=>{
   const held=await client.query("SELECT revision FROM jsb_terrain.safety_holds WHERE discipline='taiso' AND catalogue_version=$1 AND reference=$2",[input.version,input.reference]);
   if(held.rowCount!==1)return fail(409);
   const result=await client.query(`SELECT a.id::text AS id,a.hold_revision AS revision,a.base_version AS "baseVersion",a.generation::text AS generation,a.target_version AS "targetVersion",a.candidate_hash AS "candidateHash",a.dossier,a.actor_id AS "reviewedBy",a.created_at::text AS "createdAt",
    (a.hold_revision=h.revision AND c.version=a.base_version AND c.generation=a.generation AND NOT EXISTS(SELECT 1 FROM jsb_catalogue.releases r WHERE r.discipline=a.discipline AND r.version=a.target_version)) IS TRUE AS current
    FROM jsb_terrain.safety_reassessments a JOIN jsb_terrain.safety_holds h ON h.discipline=a.discipline AND h.catalogue_version=a.catalogue_version AND h.reference=a.reference
    LEFT JOIN jsb_catalogue.current_release c ON c.discipline=a.discipline
    WHERE a.discipline='taiso' AND a.catalogue_version=$1 AND a.reference=$2
    ORDER BY a.created_at DESC,a.id LIMIT 11 OFFSET $3`,[input.version,input.reference,input.offset]);
   return {ok:true,status:200,history:{version:input.version,reference:input.reference,offset:input.offset,items:result.rows.slice(0,10),hasMore:result.rowCount>10,holdRevision:held.rows[0].revision,publishable:false}};
  });
 }
 async function previewCorrections(actor,sessionHash,input){
  if(!actor||actor.role!=='admin')return fail(403);
  if(!validSelection(input))return fail(400);
  return execute(actor,sessionHash,'admin',async client=>{
   const checked=await loadCandidate(actor,client,input);
   if(!checked.ok)return checked;
   const safetyHold=await hasCriticalSafetySignal(client,input.baseVersion);
   return {ok:true,status:200,preview:{...checked.preview,generation:input.expectedGeneration,safetyHold,publicationAuthorized:!safetyHold&&matchesScope(input,checked.preview.hash)}};
  });
 }
 // Optional internal service: runtime route requires an exact operator scope;
 // no deployment configuration enables this.
 // An operator-supplied scope must pin the precise candidate and proposal set.
 async function publishCorrections(actor,sessionHash,input){
  if(!actor||actor.role!=='admin'||!scope)return fail(403);
  if(!exact(input,['baseVersion','expectedGeneration','targetVersion','proposalIds','expectedHash','confirmed','confirmationVersion','reviewConfirmed']))return fail(400);
  const {expectedHash,confirmed,confirmationVersion,reviewConfirmed,...selection}=input;
  if(!validSelection(selection)||!validKey(expectedHash,hashPattern)||confirmed!==true||reviewConfirmed!==true||confirmationVersion!==selection.targetVersion)return fail(400);
  if(!matchesScope(selection,expectedHash))return fail(409);
  return execute(actor,sessionHash,'admin',async client=>{
   const checked=await loadCandidate(actor,client,selection);
   if(!checked.ok)return checked;
   if(checked.preview.hash!==expectedHash||await hasCriticalSafetySignal(client,selection.baseVersion))return fail(409);
   const publication=await insertCatalogueRelease(client,{discipline:'taiso',version:selection.targetVersion,exercises:checked.canonical.exercises,expectedHash,previous:selection.baseVersion,actorId:actor.id});
   if(!publication)return fail(409);
   // Journal and activation share one transaction: either both commit or neither.
   const links=await client.query(`INSERT INTO jsb_terrain.correction_release_items(discipline,version,proposal_id)
    SELECT 'taiso',$1,p.id FROM unnest($2::uuid[]) AS p(id)`,[selection.targetVersion,selection.proposalIds]);
   if(links.rowCount!==selection.proposalIds.length)return fail(409);
   const verify=await client.query(`SELECT c.version,c.generation::text AS generation,r.source_hash,p.exercise_count,
    (SELECT count(*)::int FROM jsb_catalogue.exercises e WHERE e.discipline=c.discipline AND e.version=c.version) AS stored_count
    FROM jsb_catalogue.current_release c JOIN jsb_catalogue.releases r USING(discipline,version)
    JOIN jsb_catalogue.publications p USING(discipline,version) WHERE c.discipline='taiso'`);
   const v=verify.rows[0];
   if(verify.rowCount!==1||v.version!==selection.targetVersion||v.generation!==(BigInt(selection.expectedGeneration)+1n).toString()||
     v.source_hash!==expectedHash||v.exercise_count!==checked.preview.count||v.stored_count!==checked.preview.count)return fail(409);
   // Metadata and row count alone cannot detect an incorrect stored field.
   // Read the actual persisted candidate, in the same reference order, and
   // canonicalize JSONB before recalculating the complete release fingerprint.
   const persisted=await client.query("SELECT reference,name,family,pedagogical_details AS details FROM jsb_catalogue.exercises WHERE discipline='taiso' AND version=$1 ORDER BY reference LIMIT 2001",[selection.targetVersion]);
   const actual=analyzeCatalogueImport(JSON.stringify({discipline:'taiso',version:selection.targetVersion,exercises:persisted.rows}),'taiso');
   if(!actual.ok||actual.report.count!==checked.preview.count||actual.report.hash!==expectedHash)return fail(409);
   return {ok:true,status:200,publication:{...publication,generation:v.generation,correctionCount:links.rowCount}};
  },{publicationLock:true});
 }
 async function approvedCorrections(actor,sessionHash,input){
  if(!actor||actor.role!=='admin')return fail(403);
  if(!exact(input,['offset'])||!Number.isSafeInteger(input.offset)||input.offset<0||input.offset>100000)return fail(400);
  return execute(actor,sessionHash,'admin',async client=>{
   const base=await client.query(`SELECT c.version,c.generation::text AS generation,p.exercise_count
    FROM jsb_catalogue.current_release c JOIN jsb_catalogue.publications p USING(discipline,version)
    WHERE c.discipline='taiso' FOR SHARE OF c`);
   if(base.rowCount===0)return {ok:true,status:200,approved:{baseVersion:null,generation:null,count:0,offset:input.offset,items:[],hasMore:false,publishable:false}};
   if(base.rowCount!==1)return fail(409);
   const b=base.rows[0];
   const rows=await client.query(`SELECT p.id::text AS id,p.reference,e.name,p.field,p.before_value AS "beforeValue",p.after_value AS "afterValue",
    p.before_dosage AS "beforeDosage",p.after_dosage AS "afterDosage",p.reason,d.reason AS "decisionReason"
    FROM jsb_terrain.correction_proposals p JOIN jsb_terrain.correction_decisions d ON d.proposal_id=p.id
    JOIN jsb_catalogue.exercises e ON e.discipline=p.discipline AND e.version=p.catalogue_version AND e.reference=p.reference
    WHERE p.discipline='taiso' AND p.catalogue_version=$1 AND d.decision='approve-for-review'
    ORDER BY p.reference,p.field,p.id LIMIT 31 OFFSET $2`,[b.version,input.offset]);
   return {ok:true,status:200,approved:{baseVersion:b.version,generation:b.generation,count:b.exercise_count,offset:input.offset,
    items:rows.rows.slice(0,30),hasMore:rows.rowCount>30,publishable:false}};
  });
 }
 return Object.freeze({submit,review,dossier,proposeCorrection,decideCorrection,correctionHistory,previewCorrections,approvedCorrections,publishCorrections,reviewSafety,listSafety,saveSafetyReassessment,safetyReassessmentHistory});
}
module.exports=Object.freeze({createTerrainReportStore});
