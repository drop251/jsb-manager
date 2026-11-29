'use strict';
const {authorize}=require('../../core/platform-permissions.cjs');
function createAdminJournal(pool){
 if(typeof pool?.query!=='function')throw TypeError('Pool requis');
 async function list(actor,body){
  if(!authorize(actor,'platformAccounts','read'))return {ok:false,status:403};
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['action','targetId','offset'].includes(k)))return {ok:false,status:400};
  const {action='all',targetId='',offset=0}=body;
  if(!['all','suspend','reactivate','revoke'].includes(action)||typeof targetId!=='string'||(targetId!==''&&!/^[a-f0-9]{32}$/.test(targetId))||!Number.isSafeInteger(offset)||offset<0||offset>1000000||offset%25!==0)return {ok:false,status:400};
  let result;
  try{
   result=await pool.query(`WITH filtered AS (
    SELECT id::text AS id,actor_id AS "actorId",target_id AS "targetId",action,previous_status AS "previousStatus",next_status AS "nextStatus",reason,occurred_at AS "occurredAt",revoked_sessions AS "revokedSessions"
    FROM jsb_auth.admin_account_actions WHERE ($1='all' OR action=$1) AND ($2='' OR target_id=$2)
   ), page AS (SELECT * FROM filtered ORDER BY "occurredAt" DESC,id::bigint DESC LIMIT 25 OFFSET $3)
   SELECT (SELECT count(*)::integer FROM filtered) AS total,
    COALESCE((SELECT json_agg(row_to_json(page) ORDER BY "occurredAt" DESC,id::bigint DESC) FROM page),'[]'::json) AS items`,[action,targetId,offset]);
  }catch(e){if(e?.code==='42P01')return {ok:false,status:503};throw e;}
  if(result.rowCount!==1)throw Error('Journal indisponible');
  return {ok:true,status:200,journal:{...result.rows[0],offset,limit:25}};
 }
 return Object.freeze({list});
}
module.exports=Object.freeze({createAdminJournal});
