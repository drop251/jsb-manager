'use strict';
const {validateTerrainReport}=require('../../core/terrain-report-contract.cjs');
const {evaluateExercise}=require('../../core/pedagogical-review.cjs');
const {describeEvidence}=require('../../core/science-source-registry.cjs');
const fail=status=>({ok:false,status});
const idPattern=/^[a-f0-9]{32}$/;
const hashPattern=/^[a-f0-9]{64}$/;
const clock="floor(extract(epoch FROM clock_timestamp())*1000)::bigint";
const columns=['discipline','catalogue_version','reference','subgroup','level','participants','successful','sets','effort_seconds','repetitions','quality','difficulty','safety','suggestion'];
const values=r=>[r.discipline,r.version,r.reference,r.group,r.level,r.participants,r.successful,r.sets,r.effortSeconds,r.repetitions,r.quality,r.difficulty,r.safety,r.suggestion];
// Caller must authenticate the session and enforce origin/CSRF, rate limits and
// the Admin MFA policy. This service is not connected to any HTTP route yet.
function createTerrainReportStore(pool){
 if(typeof pool?.connect!=='function')throw TypeError('Pool requis');
 async function execute(actor,sessionHash,role,operation){
  if(!actor||actor.authenticated!==true||actor.status!=='active'||actor.role!==role||typeof actor.id!=='string'||!idPattern.test(actor.id))return fail(403);
  if(typeof sessionHash!=='string'||!hashPattern.test(sessionHash))return fail(401);
  const client=await pool.connect();
  try{
   await client.query('BEGIN');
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
   return {ok:true,status:200,receipt:{submissionId:r.submissionId,state:'transmitted'}};
  });
 }
 async function review(actor,sessionHash,{offset=0}={}){
  if(!actor||actor.role!=='admin')return fail(403);
  if(!Number.isSafeInteger(offset)||offset<0||offset>100000)return fail(400);
  return execute(actor,sessionHash,'admin',async client=>{
   // Projection only: never query private sessions, account details or owner_id.
   const rows=await client.query(`SELECT id::text AS id,discipline,version,reference,subgroup,level,participants,successful,sets,
     effort_seconds AS "effortSeconds",repetitions,quality,difficulty,safety,suggestion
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
     effort_seconds AS "effortSeconds",repetitions,quality,difficulty,safety,suggestion
     FROM jsb_terrain.admin_review WHERE discipline='taiso' AND version=$1 AND reference=$2
     ORDER BY id LIMIT 2001`,[version,reference]);
   if(rows.rowCount>2000)return fail(409); // no silent truncation
   const evaluated=evaluateExercise(actor,exercise.rows[0],rows.rows);
   if(!evaluated.ok)return evaluated;
   const sources=evaluated.assessment.evidence.sourceIds.map(id=>describeEvidence(actor,id).source);
   const {name,family}=exercise.rows[0];
   return {ok:true,status:200,dossier:{name,family,assessment:evaluated.assessment,sources}};
  });
 }
 return Object.freeze({submit,review,dossier});
}
module.exports=Object.freeze({createTerrainReportStore});
