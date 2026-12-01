'use strict';
// Recovery rehearsal ONLY. Never apply to an operational Render database.
// The expected hash must come from a separately trusted operator record, not
// from the restored database or the manifest itself. Hash != authentication.
const {createHash}=require('node:crypto');
const id=/^[a-f0-9]{32}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function manifestHash(manifest){
 if(!exact(manifest,['schema','markers'])||manifest.schema!=='JSB-TERRAIN-RECOVERY-TEST-1'||!Array.isArray(manifest.markers)||manifest.markers.length<1||manifest.markers.length>10000)throw Error('Registre de recette invalide');
 const seen=new Set(),rows=[];
 for(const m of manifest.markers){
  if(!exact(m,['ownerId','submissionId','erasedAt'])||typeof m.ownerId!=='string'||!id.test(m.ownerId)||typeof m.submissionId!=='string'||!uuid.test(m.submissionId)||!Number.isSafeInteger(m.erasedAt)||m.erasedAt<0)throw Error('Marqueur invalide');
  const key=m.ownerId+':'+m.submissionId;if(seen.has(key))throw Error('Marqueur dupliqué');seen.add(key);
  rows.push({ownerId:m.ownerId,submissionId:m.submissionId,erasedAt:m.erasedAt});
 }
 rows.sort((a,b)=>a.ownerId.localeCompare(b.ownerId)||a.submissionId.localeCompare(b.submissionId));
 return createHash('sha256').update(JSON.stringify({schema:manifest.schema,markers:rows})).digest('hex');
}
async function reconcileTestTerrainRestore(pool,{manifest,expectedHash,apply=false,approved=false,expectedDatabase='jsb_restore_terrain_ci'}={}){
 if(expectedDatabase!=='jsb_restore_terrain_ci'||typeof apply!=='boolean'||typeof approved!=='boolean'||apply&&!approved||typeof expectedHash!=='string'||!/^[a-f0-9]{64}$/.test(expectedHash)||manifestHash(manifest)!==expectedHash)throw Error('Autorisation de restauration invalide');
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  if((await c.query('SELECT current_database() AS name')).rows[0].name!==expectedDatabase)throw Error('Base de restauration CI requise');
  await c.query("SET LOCAL lock_timeout='3s'");
  await c.query("SET LOCAL statement_timeout='15s'");
  // Exclusive table locks are appropriate only for this offline rehearsal.
  await c.query('LOCK TABLE jsb_auth.accounts,jsb_terrain.reports,jsb_terrain.erased_submissions IN SHARE ROW EXCLUSIVE MODE');
  const rows=JSON.stringify(manifest.markers);
  const input='jsonb_to_recordset($1::jsonb) AS m("ownerId" text,"submissionId" uuid,"erasedAt" bigint)';
  const invalid=await c.query('SELECT count(*)::int AS n FROM '+input+" JOIN jsb_auth.accounts a ON a.id=m.\"ownerId\" WHERE a.role<>'coach' OR a.status NOT IN ('active','suspended')",[rows]);
  if(invalid.rows[0].n)throw Error('Compte restauré non éligible');
  const counts=(await c.query('SELECT count(*)::int AS markers,count(a.id)::int AS owners_present,count(r.id)::int AS reports_present FROM '+input+' LEFT JOIN jsb_auth.accounts a ON a.id=m."ownerId" LEFT JOIN jsb_terrain.reports r ON r.owner_id=m."ownerId" AND r.submission_id=m."submissionId"',[rows])).rows[0];
  if(apply){
   const deleted=await c.query('DELETE FROM jsb_terrain.reports r USING '+input+' WHERE r.owner_id=m."ownerId" AND r.submission_id=m."submissionId"',[rows]);
   if(deleted.rowCount!==counts.reports_present)throw Error('Réconciliation incomplète');
   await c.query('INSERT INTO jsb_terrain.erased_submissions(owner_id,submission_id,erased_at) SELECT m."ownerId",m."submissionId",m."erasedAt" FROM '+input+' JOIN jsb_auth.accounts a ON a.id=m."ownerId" ON CONFLICT(owner_id,submission_id) DO UPDATE SET erased_at=GREATEST(jsb_terrain.erased_submissions.erased_at,EXCLUDED.erased_at)',[rows]);
   const pending=await c.query('SELECT count(*)::int AS n FROM '+input+' JOIN jsb_terrain.reports r ON r.owner_id=m."ownerId" AND r.submission_id=m."submissionId"',[rows]);
   if(pending.rows[0].n!==0)throw Error('Retour effacé toujours présent');
  }
  await c.query('COMMIT');
  return {mode:apply?'applied-test-only':'preview-test-only',markers:counts.markers,ownersPresent:counts.owners_present,reportsFound:counts.reports_present,reportsRemoved:apply?counts.reports_present:0,productionRestoreAuthorized:false};
 }catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}finally{c.release();}
}
module.exports=Object.freeze({manifestHash,reconcileTestTerrainRestore});
