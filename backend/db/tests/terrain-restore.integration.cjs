'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {Pool}=require('pg');
const {eraseTestTerrainReport}=require('../terrain-erasure.cjs');
const {manifestHash,reconcileTestTerrainRestore}=require('../terrain-restore-reconcile.cjs');
test('Sauvegarde antérieure à un effacement : restauration et réconciliation contrôlées',async()=>{
 assert.equal(process.env.PGDATABASE,'jsb_ci');
 const pool=new Pool({max:2}),target='jsb_restore_terrain_ci',dir=mkdtempSync(join(tmpdir(),'jsb-terrain-ci-')),dump=join(dir,'fixture.dump');
 const id=()=>randomBytes(16).toString('hex'),owner=id(),other=id(),admin=id(),request=id(),submission=randomUUID(),otherSubmission=randomUUID();
 const version='restore-terrain-fixture',reference='JSB-TAISO-FICTIF-RESTORE',now=Date.now();
 let safe=false,created=false,restored;
 const run=(cmd,args)=>execFileSync(cmd,args,{stdio:['ignore','pipe','pipe'],env:{...process.env,PGDATABASE:'jsb_ci'}});
 try{
  assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'jsb_ci');safe=true;
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM jsb_terrain.reports')).rows[0].n,0);
  for(const [a,role] of [[owner,'coach'],[other,'coach'],[admin,'admin']])await pool.query("INSERT INTO jsb_auth.accounts(id,email,password_hash,role,status,email_verified,created_at) VALUES($1,$2,'fixture-only',$3,'active',true,$4)",[a,a+'@example.test',role,now]);
  await pool.query("INSERT INTO jsb_legal.rights_requests(id,account_id,kind,status,created_at,updated_at,revision,handled_by) VALUES($1,$2,'erasure','in_progress',$3,$3,2,$4)",[request,owner,now,admin]);
  await pool.query("INSERT INTO jsb_catalogue.releases(discipline,version,source_hash,published_at) VALUES('taiso',$1,$2,$3)",[version,randomBytes(32).toString('hex'),now]);
  await pool.query("INSERT INTO jsb_catalogue.exercises(discipline,version,reference,name,family) VALUES('taiso',$1,$2,'Synthetic fixture','Renforcement')",[version,reference]);
  for(const [a,s] of [[owner,submission],[other,submission],[owner,otherSubmission]])await pool.query("INSERT INTO jsb_terrain.reports(owner_id,submission_id,discipline,catalogue_version,reference,subgroup,level,participants,successful,sets,repetitions,quality,difficulty,safety,suggestion,created_at) VALUES($1,$2,'taiso',$3,$4,'training','intermediate',20,16,3,8,'acceptable','adapted','no-signal','none',$5)",[a,s,version,reference,now]);
  // Capture the backup BEFORE the deletion. The approved marker comes from
  // the source AFTER deletion, separately from this dump.
  run('pg_dump',['--format=custom','--no-owner','--no-acl','--file='+dump,'jsb_ci']);
  await eraseTestTerrainReport(pool,{accountId:owner,requestId:request,revision:2,submissionId:submission,apply:true,approved:true});
  const markers=(await pool.query('SELECT owner_id AS "ownerId",submission_id::text AS "submissionId",erased_at AS "erasedAt" FROM jsb_terrain.erased_submissions WHERE owner_id=$1',[owner])).rows.map(r=>({...r,erasedAt:Number(r.erasedAt)}));
  assert.equal(markers.length,1);
  const manifest={schema:'JSB-TERRAIN-RECOVERY-TEST-1',markers},expectedHash=manifestHash(manifest);
  run('createdb',[target]);created=true;
  run('pg_restore',['--exit-on-error','--no-owner','--no-acl','--dbname='+target,dump]);
  restored=new Pool({database:target,max:2});
  const count=async()=>Number((await restored.query('SELECT count(*) AS n FROM jsb_terrain.reports')).rows[0].n);
  assert.equal(await count(),3);
  assert.equal((await restored.query('SELECT count(*)::int AS n FROM jsb_terrain.erased_submissions')).rows[0].n,0);
  await assert.rejects(reconcileTestTerrainRestore(pool,{manifest,expectedHash,apply:true,approved:true}),/Base de restauration CI/);
  await assert.rejects(reconcileTestTerrainRestore(restored,{manifest,expectedHash:'0'.repeat(64),apply:true,approved:true}),/invalide/);
  await assert.rejects(reconcileTestTerrainRestore(restored,{manifest,expectedHash,apply:true}),/invalide/);
  assert.throws(()=>manifestHash({...manifest,markers:[...markers,...markers]}),/dupliqué/);
  assert.deepEqual(await reconcileTestTerrainRestore(restored,{manifest,expectedHash}),{mode:'preview-test-only',markers:1,ownersPresent:1,reportsFound:1,reportsRemoved:0,productionRestoreAuthorized:false});
  assert.equal(await count(),3);
  // Failure between deletion and marker insertion must roll back deletion.
  const faultPool={async connect(){const c=await restored.connect();return {query(sql,args){if(sql.startsWith('INSERT INTO jsb_terrain.erased_submissions'))throw Error('fixture marker failure');return c.query(sql,args);},release(){c.release();}};}};
  await assert.rejects(reconcileTestTerrainRestore(faultPool,{manifest,expectedHash,apply:true,approved:true}),/fixture marker failure/);
  assert.equal(await count(),3);
  const applied=await reconcileTestTerrainRestore(restored,{manifest,expectedHash,apply:true,approved:true});
  assert.equal(applied.reportsRemoved,1);assert.equal(await count(),2);
  assert.equal((await restored.query('SELECT count(*)::int AS n FROM jsb_terrain.reports WHERE owner_id=$1 AND submission_id=$2',[other,submission])).rows[0].n,1);
  assert.equal((await restored.query('SELECT count(*)::int AS n FROM jsb_terrain.reports WHERE owner_id=$1 AND submission_id=$2',[owner,otherSubmission])).rows[0].n,1);
  assert.equal((await restored.query('SELECT count(*)::int AS n FROM jsb_terrain.erased_submissions WHERE owner_id=$1 AND submission_id=$2',[owner,submission])).rows[0].n,1);
  assert.equal((await reconcileTestTerrainRestore(restored,{manifest,expectedHash,apply:true,approved:true})).reportsRemoved,0);
  assert.equal(await count(),2);
 }finally{
  try{if(restored)await restored.end();if(created)run('dropdb',[target]);}
  finally{try{if(safe){
   await pool.query('DELETE FROM jsb_legal.rights_requests WHERE id=$1',[request]);
   await pool.query('DELETE FROM jsb_auth.accounts WHERE id=ANY($1::text[])',[[owner,other,admin]]);
   await pool.query("DELETE FROM jsb_catalogue.exercises WHERE discipline='taiso' AND version=$1",[version]);
   await pool.query("DELETE FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=$1",[version]);
  }}finally{await pool.end();rmSync(dir,{recursive:true,force:true});}}
 }
});
