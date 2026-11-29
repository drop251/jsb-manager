'use strict';
const {authorize}=require('../../core/platform-permissions.cjs');
const DAY=86400000;
function createAdminStatistics(pool,{now=Date.now}={}){
 if(typeof pool?.query!=='function'||typeof now!=='function')throw TypeError('Configuration requise');
 async function read(actor,body){
  if(!authorize(actor,'aggregateStats','read'))return {ok:false,status:403};
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>k!=='days')||![7,30,90].includes(body.days))return {ok:false,status:400};
  const at=now(),days=body.days;
  if(!Number.isSafeInteger(at)||at<90*DAY)throw Error('Horloge invalide');
  // Calendar days in UTC, including today; never count deleted accounts or future registrations.
  const start=Math.floor(at/DAY)*DAY-(days-1)*DAY;
  const r=await pool.query(`WITH series AS (
   SELECT day::bigint AS day FROM generate_series($1::bigint,$1::bigint+($3::bigint-1)*86400000,86400000::bigint) day
  ), public_accounts AS (
   SELECT role,status,created_at FROM jsb_auth.accounts WHERE role IN ('coach','individual') AND status<>'deleted' AND created_at<=$2
  ), daily AS (
   SELECT (created_at/86400000)*86400000 AS day,count(*) FILTER(WHERE role='coach')::integer AS coaches,count(*) FILTER(WHERE role='individual')::integer AS individuals
   FROM public_accounts WHERE created_at>=$1 GROUP BY 1
  ), totals AS (
   SELECT count(*) FILTER(WHERE role='coach' AND status='active')::integer AS active_coaches,
   count(*) FILTER(WHERE role='individual' AND status='active')::integer AS active_individuals,
   count(*) FILTER(WHERE status='pending')::integer AS pending,
   count(*) FILTER(WHERE status='suspended')::integer AS suspended
   FROM public_accounts
  )
  SELECT row_to_json(totals) AS totals,
  (SELECT json_agg(json_build_object('day',s.day,'coaches',coalesce(d.coaches,0),'individuals',coalesce(d.individuals,0)) ORDER BY s.day) FROM series s LEFT JOIN daily d USING(day)) AS daily
  FROM totals`,[start,at,days]);
  if(r.rowCount!==1)throw Error('Statistiques indisponibles');
  return {ok:true,status:200,statistics:{at,start,days,...r.rows[0]}};
 }
 return Object.freeze({read});
}
module.exports=Object.freeze({createAdminStatistics});
