'use strict';
const {authorize}=require('../../core/platform-permissions.cjs');
const fail=status=>({ok:false,status});
function createAdminAccountActions(pool){
 if(typeof pool?.connect!=='function')throw TypeError('Pool requis');
 async function execute(actor,sessionHash,body){
  if(!authorize(actor,'platformAccounts','read'))return fail(403);
  if(typeof sessionHash!=='string'||!/^[a-f0-9]{64}$/.test(sessionHash))return fail(401);
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['action','targetId','expectedStatus','expectedRevision','confirmationEmail','reason','confirmed'].includes(k)))return fail(400);
  const {action,targetId,expectedStatus,expectedRevision,confirmationEmail,reason,confirmed}=body;
  if(!['suspend','reactivate','revoke'].includes(action)||typeof targetId!=='string'||!/^[a-f0-9]{32}$/.test(targetId)||typeof expectedRevision!=='string'||!/^[1-9][0-9]{0,18}$/.test(expectedRevision)||BigInt(expectedRevision)>=9223372036854775807n||!['active','suspended'].includes(expectedStatus)||typeof confirmationEmail!=='string'||confirmationEmail.length>254||confirmed!==true||typeof reason!=='string'||!reason.trim()||reason.length>500||/[\u0000-\u001f\u007f]/.test(reason))return fail(400);
  if(targetId===actor.id)return fail(403);
  if(!authorize(actor,'platformAccounts',action==='reactivate'?'reactivate':'suspend'))return fail(403);
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   const locked=await c.query("SELECT id,role,status,email,email_verified,credential_version::text AS revision FROM jsb_auth.accounts WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE",[[actor.id,targetId]]);
   const admin=locked.rows.find(a=>a.id===actor.id),target=locked.rows.find(a=>a.id===targetId);
   if(admin?.role!=='admin'||admin.status!=='active'||!admin.email_verified||!target||!['coach','individual'].includes(target.role)){await c.query('ROLLBACK');return fail(403);}
   const valid=async()=> (await c.query("SELECT 1 FROM jsb_auth.sessions WHERE hash=$1 AND account_id=$2 AND role_at_issue='admin' AND credential_version=$3 AND issued_at<=floor(extract(epoch FROM clock_timestamp())*1000)::bigint AND expires_at>floor(extract(epoch FROM clock_timestamp())*1000)::bigint FOR UPDATE",[sessionHash,actor.id,admin.revision])).rowCount===1;
   if(!await valid()){await c.query('ROLLBACK');return fail(401);}
   if(target.status!==expectedStatus||target.revision!==expectedRevision||target.email!==confirmationEmail||!target.email_verified||(action==='reactivate'?target.status!=='suspended':target.status!=='active')){await c.query('ROLLBACK');return fail(409);}
   const next=action==='suspend'?'suspended':'active';
   const updated=await c.query('UPDATE jsb_auth.accounts SET status=$2,credential_version=credential_version+1 WHERE id=$1 RETURNING credential_version::text AS revision',[targetId,next]);
   const revoked=await c.query('DELETE FROM jsb_auth.sessions WHERE account_id=$1',[targetId]);
   // Invalidate any outstanding password-reset links, without changing the password or private data.
   await c.query("DELETE FROM jsb_auth.action_tokens WHERE account_id=$1 AND purpose='password-reset'",[targetId]);
   await c.query("DELETE FROM jsb_auth.delivery_outbox WHERE account_id=$1 AND purpose='password-reset'",[targetId]);
   const log=await c.query("INSERT INTO jsb_auth.admin_account_actions(actor_id,target_id,action,previous_status,next_status,expected_version,new_version,reason,occurred_at,revoked_sessions) VALUES($1,$2,$3,$4,$5,$6,$7,$8,floor(extract(epoch FROM clock_timestamp())*1000)::bigint,$9) RETURNING id::text AS id",[actor.id,targetId,action,target.status,next,expectedRevision,updated.rows[0].revision,reason.trim(),revoked.rowCount]);
   if(!await valid()){await c.query('ROLLBACK');return fail(401);}
   await c.query('COMMIT');
   return {ok:true,status:200,action:{id:log.rows[0].id,targetId,status:next,revision:updated.rows[0].revision,revokedSessions:revoked.rowCount}};
  }catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}finally{c.release();}
 }
 return Object.freeze({execute});
}
module.exports=Object.freeze({createAdminAccountActions});
