'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
// Independent additive Admin extension. Never append to the shared migration ledger.
async function migrateAdmin(pool,{database='jsb_preprod'}={}){
 if(!['jsb_preprod','jsb_ci'].includes(database))throw Error('Base dédiée requise');
 const name='001_account_actions.sql';
 const sql=await fs.readFile(path.join(__dirname,'../backend/db/admin-migrations',name),'utf8');
 const sha=createHash('sha256').update(sql).digest('hex');
 const controls=sql.match(/^\s*(BEGIN|COMMIT|ROLLBACK);\s*$/gm)||[];
 if(controls.length!==2||!/^\s*BEGIN;/.test(controls[0])||!/^\s*COMMIT;/.test(controls[1]))throw Error('Migration administrative non transactionnelle');
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  if((await c.query('SELECT current_database() AS name')).rows[0]?.name!==database)throw Error('Base dédiée requise');
  await c.query('SELECT pg_advisory_xact_lock(183201773,36)');
  await c.query('CREATE SCHEMA IF NOT EXISTS jsb_deploy');
  await c.query('REVOKE ALL ON SCHEMA jsb_deploy FROM PUBLIC');
  await c.query('CREATE TABLE IF NOT EXISTS jsb_deploy.admin_migrations(name text PRIMARY KEY, sha256 text NOT NULL)');
  await c.query('REVOKE ALL ON jsb_deploy.admin_migrations FROM PUBLIC');
  const previous=(await c.query('SELECT name,sha256 FROM jsb_deploy.admin_migrations ORDER BY name')).rows;
  if(previous.length>1||(previous.length===1&&(previous[0].name!==name||previous[0].sha256!==sha)))throw Error('Historique Admin incompatible');
  if(!previous.length){
   // CREATE TABLE deliberately has no IF NOT EXISTS: unregistered data cannot be silently adopted.
   await c.query(sql.replace(/^BEGIN;\s*$/m,'').replace(/^COMMIT;\s*$/m,''));
   await c.query('INSERT INTO jsb_deploy.admin_migrations(name,sha256) VALUES ($1,$2)',[name,sha]);
  }
  await c.query('SELECT id,action,expected_version FROM jsb_auth.admin_account_actions WHERE false');
  await c.query('COMMIT');
 }catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}finally{c.release();}
}
module.exports=Object.freeze({migrateAdmin});
