'use strict';
// Deliberately CI-only: no real account deletion or production API is authorized.
// Operator must tie a single report to a reviewed erasure request. Do not copy
// the observation into a journal, and never query private sessions.
const id=/^[a-f0-9]{32}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const clock="floor(extract(epoch FROM clock_timestamp())*1000)::bigint";
async function eraseTestTerrainReport(pool,{accountId,requestId,revision,submissionId,apply=false,approved=false,expectedDatabase='jsb_ci'}={}){
 if(typeof accountId!=='string'||!id.test(accountId)||typeof requestId!=='string'||!id.test(requestId)||typeof submissionId!=='string'||!uuid.test(submissionId)||!Number.isSafeInteger(revision)||revision<1||typeof apply!=='boolean'||typeof approved!=='boolean'||apply&&!approved||expectedDatabase!=='jsb_ci')throw Error('Paramètres d’effacement de recette invalides');
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  if((await c.query('SELECT current_database() AS name')).rows[0].name!==expectedDatabase)throw Error('Base CI dédiée requise');
  await c.query("SET LOCAL lock_timeout='3s'");
  await c.query("SET LOCAL statement_timeout='15s'");
  const a=await c.query("SELECT id FROM jsb_auth.accounts WHERE id=$1 AND role='coach' AND status IN ('active','suspended') FOR UPDATE",[accountId]);
  if(a.rowCount!==1)throw Error('Compte non éligible');
  const req=await c.query("SELECT id FROM jsb_legal.rights_requests WHERE id=$1 AND account_id=$2 AND kind='erasure' AND status='in_progress' AND revision=$3 FOR UPDATE",[requestId,accountId,revision]);
  if(req.rowCount!==1)throw Error('Demande individuelle non confirmée');
  const report=await c.query("SELECT id FROM jsb_terrain.reports WHERE owner_id=$1 AND submission_id=$2 FOR UPDATE",[accountId,submissionId]);
  const prior=await c.query("SELECT 1 FROM jsb_terrain.erased_submissions WHERE owner_id=$1 AND submission_id=$2",[accountId,submissionId]);
  if(report.rowCount!==1||prior.rowCount!==0)throw Error('Retour non éligible');
  if(apply){
   const deleted=await c.query('DELETE FROM jsb_terrain.reports WHERE owner_id=$1 AND submission_id=$2',[accountId,submissionId]);
   if(deleted.rowCount!==1)throw Error('Effacement non confirmé');
   await c.query('INSERT INTO jsb_terrain.erased_submissions(owner_id,submission_id,erased_at) VALUES($1,$2,'+clock+')',[accountId,submissionId]);
  }
  await c.query('COMMIT');
  return {mode:apply?'applied-test-only':'preview-test-only',reports:1,markerRetained:apply,scope:'single-report',requestResolved:false,backupErasureConfirmed:false};
 }catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}finally{c.release();}
}
module.exports=Object.freeze({eraseTestTerrainReport});
