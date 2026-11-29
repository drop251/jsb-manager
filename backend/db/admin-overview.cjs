'use strict';
const {authorize}=require('../../core/platform-permissions.cjs');
// One read-only SQL statement; no account IDs, emails, credentials or private schemas.
function createAdminOverview(pool,{now=Date.now}={}){
 if(typeof pool?.query!=='function'||typeof now!=='function')throw TypeError('Configuration requise');
 async function read(actor){
  if(!authorize(actor,'aggregateStats','read'))return {ok:false,status:403};
  const at=now(),since=at-30*86400000;
  if(!Number.isSafeInteger(at)||at<0)throw Error('Horloge invalide');
  const result=await pool.query(`WITH counts AS (
   SELECT count(*) FILTER(WHERE status='active')::integer AS active,
    count(*) FILTER(WHERE status='active' AND role='coach')::integer AS coaches,
    count(*) FILTER(WHERE status='active' AND role='individual')::integer AS individuals,
    count(*) FILTER(WHERE status='pending')::integer AS pending,
    count(*) FILTER(WHERE status='suspended')::integer AS suspended,
    count(*) FILTER(WHERE status<>'deleted' AND created_at BETWEEN $1 AND $2)::integer AS recent
   FROM jsb_auth.accounts WHERE role IN ('coach','individual')
  ), catalogues AS (
   SELECT d.discipline,c.version,c.generation::text AS generation,
    (SELECT count(*)::integer FROM jsb_catalogue.exercises e WHERE e.discipline=c.discipline AND e.version=c.version) AS count,
    p.version IS NOT NULL AS journaled
   FROM (VALUES ('taiso'),('judo')) d(discipline)
   LEFT JOIN jsb_catalogue.current_release c ON c.discipline=d.discipline
   LEFT JOIN jsb_catalogue.publications p ON p.discipline=c.discipline AND p.version=c.version
  ), events AS (
   SELECT discipline,version,'publication' AS kind,published_at AS at FROM jsb_catalogue.publications
   UNION ALL SELECT discipline,restored_version AS version,'restoration' AS kind,restored_at AS at FROM jsb_catalogue.restorations
  ), recent_events AS (SELECT * FROM events ORDER BY at DESC,discipline,version,kind LIMIT 8)
  SELECT row_to_json(counts) AS accounts,
   (SELECT json_agg(row_to_json(catalogues) ORDER BY discipline) FROM catalogues) AS catalogues,
   (SELECT count(*)::integer FROM jsb_legal.rights_requests WHERE status IN ('submitted','in_progress')) AS "openRights",
   COALESCE((SELECT json_agg(row_to_json(recent_events) ORDER BY at DESC,discipline,version,kind) FROM recent_events),'[]'::json) AS events
  FROM counts`,[since,at]);
  if(result.rowCount!==1)throw Error('Vue administrative indisponible');
  return {ok:true,status:200,overview:{at,...result.rows[0]}};
 }
 return Object.freeze({read});
}
module.exports=Object.freeze({createAdminOverview});
