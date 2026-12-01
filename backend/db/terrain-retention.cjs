'use strict';
// Separate from the existing technical purge. A candidate retention duration
// is a simulation parameter, not an approved policy or an erasure instruction.
async function previewTerrainRetention(pool,{days,expectedDatabase='jsb_preprod'}={}){
 if(!Number.isSafeInteger(days)||days<1||days>3650||!['jsb_preprod','jsb_ci'].includes(expectedDatabase))throw TypeError('Simulation de conservation invalide');
 const c=await pool.connect();
 try{
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  if((await c.query('SELECT current_database() AS name')).rows[0].name!==expectedDatabase)throw Error('Base dédiée requise');
  await c.query("SET LOCAL statement_timeout='15s'");
  const r=await c.query(`WITH boundary AS (SELECT floor(extract(epoch FROM transaction_timestamp())*1000)::bigint-$1::bigint*86400000 AS cutoff)
   SELECT count(*)::int AS total,
    count(*) FILTER(WHERE created_at<=boundary.cutoff)::int AS eligible,
    count(*) FILTER(WHERE created_at<=boundary.cutoff AND safety IN ('interrupted','adaptation-needed'))::int AS safety
   FROM jsb_terrain.reports CROSS JOIN boundary`,[days]);
  const {total,eligible,safety}=r.rows[0];
  await c.query('COMMIT');
  return {mode:'preview-only',days,total,eligible,safetySignalsAmongEligible:safety,remaining:total-eligible,policyApproved:false,applied:false};
 }catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}finally{c.release();}
}
module.exports=Object.freeze({previewTerrainRetention});
