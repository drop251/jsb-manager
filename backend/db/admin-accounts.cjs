'use strict';
const {authorize}=require('../../core/platform-permissions.cjs');
const fail=status=>({ok:false,status});
function createAdminAccounts(pool,{actionsEnabled=false}={}){
 if(typeof pool?.query!=='function')throw TypeError('Pool requis');
 async function list(actor,body={}){
  if(!authorize(actor,'platformAccounts','read'))return fail(403);
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['query','role','status','offset'].includes(k)))return fail(400);
  const {query='',role='all',status='all',offset=0}=body;
  if(typeof query!=='string'||query.length>254||/[\u0000-\u001f\u007f]/.test(query)||!['all','coach','individual'].includes(role)||!['all','pending','active','suspended'].includes(status)||!Number.isSafeInteger(offset)||offset<0||offset>1000000||offset%25!==0)return fail(400);
  const result=await pool.query(`WITH filtered AS (
   SELECT id,email,role,status,email_verified AS "emailVerified",created_at AS "createdAt",credential_version::text AS "revision"
   FROM jsb_auth.accounts WHERE role IN ('coach','individual') AND status<>'deleted'
    AND ($1='all' OR role=$1) AND ($2='all' OR status=$2)
    AND strpos(email,$3)>0
  ), page AS (SELECT * FROM filtered ORDER BY "createdAt" DESC,id LIMIT 25 OFFSET $4)
  SELECT (SELECT count(*)::integer FROM filtered) AS total,
   COALESCE((SELECT json_agg(row_to_json(page) ORDER BY "createdAt" DESC,id) FROM page),'[]'::json) AS items`,[role,status,query.trim().toLowerCase(),offset]);
  if(result.rowCount!==1)throw Error('Liste indisponible');
  return {ok:true,status:200,accounts:{...result.rows[0],offset,limit:25,actionsEnabled}};
 }
 return Object.freeze({list});
}
module.exports=Object.freeze({createAdminAccounts});
