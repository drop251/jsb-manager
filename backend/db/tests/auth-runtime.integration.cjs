'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {randomBytes}=require('node:crypto');
const {Pool}=require('pg');
const {createAuthRuntime}=require('../../auth-runtime.cjs');
const {createDeliveryVault}=require('../../delivery-vault.cjs');
const {createMfaVault}=require('../../mfa-vault.cjs');
const {codeForStep}=require('../../admin-mfa.cjs');
const {hashPassword}=require('../../passwords.cjs');
const publicOrigin='https://manager.example.test',adminOrigin='https://admin.example.test';
const password='Phrase de passe initiale JSB recette !',newPassword='Nouvelle phrase de passe JSB recette !';
const publicEmail='runtime-coach@example.test',adminEmail='runtime-admin@example.test';
const keyset=(name,byte)=>({activeKeyId:name,loadKey:async id=>id===name?Buffer.alloc(32,byte):undefined});
test('Runtime PostgreSQL : parcours HTTP publics et MFA administrateur',async()=>{
 assert.equal(process.env.PGDATABASE,'jsb_ci');
 const pool=new Pool({max:8});let safe=false,server;
 try{
  assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'jsb_ci');safe=true;
  const deliveryKeys=keyset('delivery-ci',11),mfaKeys=keyset('mfa-ci',12);
  const options={pool,publicOrigin,adminOrigin,sourceId:()=> 'runtime-ci',quotaSecret:Buffer.alloc(32,13),deliveryKeys,mfaKeys};
  assert.throws(()=>createAuthRuntime({...options,adminOrigin:publicOrigin}),/distincts/);
  await assert.rejects(createAuthRuntime({...options,mfaKeys:deliveryKeys}).checkReady(),/distinctes/);
  let runtime=createAuthRuntime(options);
  assert.throws(()=>createAuthRuntime({...options,taisoPublication:{version:'v1',hash:'a'.repeat(64)}}),/Autorisation Taïso/);
  assert.equal(await runtime.checkReady(),true);
  server=http.createServer((req,res)=>(req.headers.host==='admin.example.test'?runtime.adminHandler:runtime.publicHandler)(req,res));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  function request(origin,path,body,cookie){
   const method=body===undefined?'GET':'POST',data=body===undefined?undefined:JSON.stringify(body);
   return new Promise((resolve,reject)=>{
    const req=http.request({host:'127.0.0.1',port:server.address().port,path,method,headers:{Host:new URL(origin).host,...(data===undefined?{}:{Origin:origin,'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}),...(cookie?{Cookie:cookie}:{})}},res=>{
     let raw='';res.setEncoding('utf8');res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(raw),cookie:res.headers['set-cookie']?.[0]?.split(';')[0]}));
    });req.on('error',reject);req.end(data);
   });
  }
  const pub=(path,body,cookie)=>request(publicOrigin,path,body,cookie);
  const adm=(path,body,cookie)=>request(adminOrigin,path,body,cookie);
  const vault=createDeliveryVault(deliveryKeys);
  async function tokenFor(purpose){
   const r=await pool.query('SELECT o.account_id,o.purpose,o.encrypted_payload FROM jsb_auth.delivery_outbox o JOIN jsb_auth.accounts a ON a.id=o.account_id WHERE a.email=$1 AND o.purpose=$2',[publicEmail,purpose]);
   assert.equal(r.rowCount,1);
   const row=r.rows[0];
   return (await vault.decryptDelivery({accountId:row.account_id,purpose:row.purpose,encryptedPayload:row.encrypted_payload})).token;
  }
  assert.equal((await pub('/api/register',{email:publicEmail,password,role:'coach'})).status,202);
  assert.equal((await pub('/api/login',{email:publicEmail,password})).status,401);
  const first=await tokenFor('email-verification');
  assert.equal((await pub('/api/verify-email',{token:first})).status,200);
  const one=await pub('/api/login',{email:publicEmail,password}),two=await pub('/api/login',{email:publicEmail,password});
  assert.equal(one.status,200);assert.equal(two.status,200);assert.notEqual(one.cookie,two.cookie);
  assert.equal((await pub('/api/session',undefined,one.cookie)).body.account.role,'coach');
  assert.equal((await adm('/api/session',undefined,one.cookie.replace('__Host-jsb-public','__Host-jsb-admin'))).status,401);
  assert.equal((await pub('/api/password-reset/request',{email:publicEmail})).status,202);
  const old=await tokenFor('password-reset');
  assert.equal((await pub('/api/password-reset/request',{email:publicEmail})).status,202);
  const latest=await tokenFor('password-reset');assert.notEqual(old,latest);
  assert.equal((await pub('/api/password-reset/confirm',{token:old,password:newPassword})).status,400);
  const results=await Promise.all([pub('/api/password-reset/confirm',{token:latest,password:newPassword}),pub('/api/password-reset/confirm',{token:latest,password:newPassword})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);
  for(const r of [one,two])assert.equal((await pub('/api/session',undefined,r.cookie)).status,401);
  assert.equal((await pub('/api/login',{email:publicEmail,password})).status,401);
  const fresh=await pub('/api/login',{email:publicEmail,password:newPassword});
  assert.equal(fresh.status,200);assert.equal((await pub('/api/logout',{},fresh.cookie)).status,200);
  assert.equal((await pub('/api/session',undefined,fresh.cookie)).status,401);
  const adminId=randomBytes(16).toString('hex'),factorVersion='ci-v1',secret=randomBytes(20);
  const envelope=await createMfaVault(mfaKeys).seal({accountId:adminId,factorVersion,secret});
  await pool.query("INSERT INTO jsb_auth.accounts(id,email,password_hash,role,status,email_verified,created_at) VALUES ($1,$2,$3,'admin','active',true,$4)",[adminId,adminEmail,await hashPassword(password),Date.now()]);
  await pool.query('INSERT INTO jsb_auth.mfa_factors(account_id,factor_version,encrypted_secret,enabled) VALUES ($1,$2,$3,true)',[adminId,factorVersion,envelope]);
  const code=codeForStep(secret,Math.floor(Date.now()/30000));
  assert.equal((await pub('/api/login',{email:adminEmail,password,mfaCode:code})).status,401);
  assert.equal((await adm('/api/login',{email:adminEmail,password})).status,401);
  const adminResults=await Promise.all([adm('/api/login',{email:adminEmail,password,mfaCode:code}),adm('/api/login',{email:adminEmail,password,mfaCode:code})]);
  assert.deepEqual(adminResults.map(r=>r.status).sort(),[200,401]);
  const signed=adminResults.find(r=>r.status===200);
  assert.equal((await adm('/api/admin/overview')).status,401);
  assert.equal((await pub('/api/admin/overview',undefined,fresh.cookie)).status,404);
  assert.equal((await adm('/api/admin/accounts/list',{})).status,401);
  assert.equal((await pub('/api/admin/accounts/list',{},fresh.cookie)).status,404);
  const listing=await adm('/api/admin/accounts/list',{query:publicEmail,role:'coach',status:'active',offset:0},signed.cookie);
  assert.equal(listing.status,200);assert.equal(listing.body.accounts.total,1);
  assert.equal(listing.body.accounts.items[0].email,publicEmail);
  assert.deepEqual(Object.keys(listing.body.accounts.items[0]).sort(),['createdAt','email','emailVerified','id','revision','role','status'].sort());
  assert.equal((await adm('/api/admin/accounts/list',{query:'%'},signed.cookie)).body.accounts.total,0);
  assert.equal((await adm('/api/admin/accounts/list',{role:'admin'},signed.cookie)).status,400);
  assert.equal((await adm('/api/admin/accounts/list',{offset:1},signed.cookie)).status,400);
  assert.equal((await adm('/api/admin/accounts/list',{status:'deleted'},signed.cookie)).status,400);
  assert.equal((await adm('/api/admin/accounts/list',{query:adminEmail},signed.cookie)).body.accounts.total,0);
  assert.equal((await adm('/api/admin/accounts/list',{query:'_',offset:25},signed.cookie)).body.accounts.items.length,0);
  assert.equal((await adm('/api/admin/accounts/list',{ownerId:adminId},signed.cookie)).status,400);
  assert.equal((await adm('/api/admin/statistics',{days:7})).status,401);
  assert.equal((await pub('/api/admin/statistics',{days:7},fresh.cookie)).status,404);
  assert.equal((await adm('/api/admin/statistics',{days:31},signed.cookie)).status,400);
  for(const days of [7,30,90]){
   const result=await adm('/api/admin/statistics',{days},signed.cookie);
   assert.equal(result.status,200);const stats=result.body.statistics;
   assert.equal(stats.daily.length,days);assert.equal(stats.totals.active_coaches,1);assert.equal(stats.totals.active_individuals,0);
   assert.equal(stats.daily.reduce((n,d)=>n+d.coaches,0),1);
   assert.ok(stats.daily.every((d,i)=>Number(d.day)===stats.start+i*86400000));
   assert.doesNotMatch(JSON.stringify(stats),/email|owner_id|password_hash|actor_id/);
  }
  assert.equal((await adm('/api/admin/tests/generator',{discipline:'taiso'})).status,401);
  assert.equal((await pub('/api/admin/tests/generator',{discipline:'taiso'},fresh.cookie)).status,404);
  assert.equal((await adm('/api/admin/tests/generator',{discipline:'judo'},signed.cookie)).status,400);
  assert.equal((await adm('/api/admin/diagnostics',{})).status,401);
  assert.equal((await pub('/api/admin/diagnostics',{},fresh.cookie)).status,404);
  assert.equal((await adm('/api/admin/diagnostics',{path:'/tmp'},signed.cookie)).status,400);
  const diag=await adm('/api/admin/diagnostics',{},signed.cookie);
  assert.equal(diag.status,200);assert.equal(diag.body.diagnostics.database,'available');
  const cat=diag.body.diagnostics.catalogue;
  const active=await pool.query("SELECT version,generation::text AS generation FROM jsb_catalogue.current_release WHERE discipline='taiso'");
  if(!active.rowCount)assert.deepEqual(cat,{state:'unpublished'});
  else{
   assert.equal(cat.state,'published');assert.equal(cat.version,active.rows[0].version);assert.equal(cat.generation,active.rows[0].generation);
   const count=await pool.query("SELECT count(*)::integer AS n FROM jsb_catalogue.exercises WHERE discipline='taiso' AND version=$1",[cat.version]);
   assert.equal(cat.count,count.rows[0].n);
   for(const k of ['duplicateReferences','missingBasics','missingDetails'])assert.ok(Number.isSafeInteger(cat[k])&&cat[k]>=0&&cat[k]<=cat.count);
   assert.deepEqual(Object.keys(cat).sort(),['state','version','generation','count','duplicateReferences','missingBasics','missingDetails','contract'].sort());
   if(cat.count<=2000){
    assert.equal(cat.contract.state,'checked');assert.equal(cat.contract.checked,cat.count);
    assert.equal(cat.contract.conforming+cat.contract.nonconforming,cat.count);
   }else assert.equal(cat.contract.state,'limit');
  }
  assert.equal(diag.body.diagnostics.audit,'available');assert.equal(diag.body.diagnostics.excel,'not-configured');
  assert.equal(diag.body.diagnostics.accountActionsEnabled,false);assert.equal(diag.body.diagnostics.publicationConfigured,false);assert.equal(diag.body.diagnostics.restorationConfigured,false);
  const smoke=await adm('/api/admin/tests/generator',{discipline:'taiso'},signed.cookie);
  assert.equal(smoke.status,200);assert.equal(smoke.body.report.scope,'synthetic-taiso-v1');
  assert.equal(smoke.body.report.checks.length,10);
  assert.ok(smoke.body.report.passed,JSON.stringify(smoke.body.report.checks));
  const overview=await adm('/api/admin/overview',undefined,signed.cookie);
  assert.equal(overview.status,200);assert.equal(overview.body.ok,true);
  assert.equal(overview.body.overview.accounts.active,1);
  assert.equal(overview.body.overview.accounts.coaches,1);
  assert.equal(overview.body.overview.accounts.individuals,0);
  assert.equal(overview.body.overview.catalogues.length,2);
  assert.equal(overview.body.overview.openRights,0);
  assert.doesNotMatch(JSON.stringify(overview.body),/runtime-coach@example|runtime-admin@example|password_hash|owner_id|actor_id/);
  assert.equal((await adm('/api/session',undefined,signed.cookie)).body.account.role,'admin');
  assert.equal(listing.body.accounts.actionsEnabled,false);
  assert.equal((await adm('/api/admin/accounts/action',{},signed.cookie)).status,404);
  const actionRuntime=runtime;
  try{
   runtime=createAuthRuntime({...options,enableAdminAccountActions:true});
   const list=await adm('/api/admin/accounts/list',{query:publicEmail},signed.cookie);
   assert.equal(list.body.accounts.actionsEnabled,true);
   const target=list.body.accounts.items[0];
   const session1=await pub('/api/login',{email:publicEmail,password:newPassword}),session2=await pub('/api/login',{email:publicEmail,password:newPassword});
   assert.equal(session1.status,200);assert.equal(session2.status,200);
   const change={action:'suspend',targetId:target.id,expectedStatus:'active',expectedRevision:target.revision,confirmationEmail:target.email,confirmed:true,reason:'Synthetic account action'};
   assert.equal((await pub('/api/admin/accounts/action',change,session1.cookie)).status,404);
   assert.equal((await adm('/api/admin/accounts/action',{...change,targetId:adminId},signed.cookie)).status,403);
   assert.equal((await adm('/api/admin/accounts/action',{...change,confirmed:false},signed.cookie)).status,400);
   const race=await Promise.all([adm('/api/admin/accounts/action',change,signed.cookie),adm('/api/admin/accounts/action',change,signed.cookie)]);
   assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
   const suspended=race.find(r=>r.status===200).body.action;
   assert.equal(suspended.revokedSessions,2);
   for(const s of [session1,session2])assert.equal((await pub('/api/session',undefined,s.cookie)).status,401);
   assert.equal((await pub('/api/login',{email:publicEmail,password:newPassword})).status,401);
   const reactivate=await adm('/api/admin/accounts/action',{...change,action:'reactivate',expectedStatus:'suspended',expectedRevision:suspended.revision},signed.cookie);
   assert.equal(reactivate.status,200);
   const logged=await pub('/api/login',{email:publicEmail,password:newPassword});assert.equal(logged.status,200);
   const revoke=await adm('/api/admin/accounts/action',{...change,action:'revoke',expectedRevision:reactivate.body.action.revision},signed.cookie);
   assert.equal(revoke.status,200);assert.equal(revoke.body.action.revokedSessions,1);
   assert.equal((await pub('/api/session',undefined,logged.cookie)).status,401);
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM jsb_auth.admin_account_actions WHERE target_id=$1',[target.id])).rows[0].n,3);
   assert.equal((await adm('/api/admin/journal/accounts',{})).status,401);
   assert.equal((await pub('/api/admin/journal/accounts',{},logged.cookie)).status,404);
   const audit=await adm('/api/admin/journal/accounts',{targetId:target.id},signed.cookie);
   assert.equal(audit.status,200);assert.equal(audit.body.journal.total,3);
   assert.equal(audit.body.journal.items[0].action,'revoke');
   assert.equal(audit.body.journal.items[0].reason,'Synthetic account action');
   assert.doesNotMatch(JSON.stringify(audit.body),/password_hash|owner_id|email/);
   assert.equal((await adm('/api/admin/journal/accounts',{targetId:target.id,action:'suspend'},signed.cookie)).body.journal.total,1);
   assert.equal((await adm('/api/admin/journal/accounts',{offset:1},signed.cookie)).status,400);
  }finally{runtime=actionRuntime;}
  const historical=await adm('/api/admin/journal/accounts',{action:'revoke'},signed.cookie);
  assert.equal(historical.status,200);
  assert.equal(historical.body.journal.total,1);
  assert.equal((await adm('/api/admin/catalogue/publish',{},signed.cookie)).status,404);
  assert.equal((await adm('/api/admin/catalogue/restore',{},signed.cookie)).status,404);
  const original=runtime,scope={version:'runtime-archive',hash:'a'.repeat(64),expectedVersion:'runtime-current',expectedGeneration:'1'};
  assert.throws(()=>createAuthRuntime({...options,taisoRestoration:{...scope,hash:'invalid'}}),/Autorisation de restauration/);
  assert.throws(()=>createAuthRuntime({...options,enableCataloguePublication:true,taisoRestoration:scope}),/exclusive/);
  try{
   runtime=createAuthRuntime({...options,taisoRestoration:scope});
   const h=await adm('/api/admin/catalogue/history',{discipline:'taiso'},signed.cookie);
   assert.equal(h.status,200);assert.equal(h.body.history.restoreEnabled,false);assert.equal(h.body.history.restoreTarget,null);
   assert.equal((await adm('/api/admin/catalogue/publish',{},signed.cookie)).status,404);
   const request={discipline:'taiso',targetVersion:scope.version,expectedVersion:scope.expectedVersion,expectedGeneration:scope.expectedGeneration,confirmationVersion:scope.version,confirmed:true,reason:'Synthetic isolated HTTP check'};
   assert.equal((await adm('/api/admin/catalogue/restore',{...request,discipline:'judo'},signed.cookie)).status,403);
   assert.equal((await adm('/api/admin/catalogue/restore',{...request,expectedGeneration:'2'},signed.cookie)).status,403);
   assert.equal((await adm('/api/admin/catalogue/restore',request,signed.cookie)).status,409);
   assert.equal((await pub('/api/admin/catalogue/restore',request,signed.cookie)).status,404);
  }finally{runtime=original;}
  const correctedScope={baseVersion:'runtime-current',expectedGeneration:'1',targetVersion:'runtime-corrected',proposalIds:['b1d62224-3822-4c75-9c79-55ace069e952'],hash:'a'.repeat(64)};
  const correctedOptions={...options,enableTerrainReports:true,enableTerrainCorrections:true,terrainPublicationScope:correctedScope};
  const correctedInput={baseVersion:correctedScope.baseVersion,expectedGeneration:correctedScope.expectedGeneration,targetVersion:correctedScope.targetVersion,proposalIds:correctedScope.proposalIds,expectedHash:correctedScope.hash,confirmed:true,confirmationVersion:correctedScope.targetVersion,reviewConfirmed:true};
  const correctedPath='/api/admin/terrain/corrections/publish';
  assert.throws(()=>createAuthRuntime({...options,terrainPublicationScope:correctedScope}),/exclusive/);
  assert.throws(()=>createAuthRuntime({...correctedOptions,enableCataloguePublication:true}),/exclusive/);
  assert.throws(()=>createAuthRuntime({...correctedOptions,taisoRestoration:scope}),/exclusive/);
  assert.throws(()=>createAuthRuntime({...correctedOptions,terrainPublicationScope:{...correctedScope,hash:'invalid'}}),/Autorisation de publication invalide/);
  assert.equal((await adm(correctedPath,{expectedAccount:adminId,input:correctedInput},signed.cookie)).status,404);
  try{
   runtime=createAuthRuntime({...options,enableTerrainReports:true,enableTerrainCorrections:true});
   const limited=await adm('/api/session',undefined,signed.cookie);
   assert.equal(limited.body.terrainCorrections,true);assert.equal(limited.body.terrainPublication,undefined);
   assert.equal((await adm(correctedPath,{expectedAccount:adminId,input:correctedInput},signed.cookie)).status,404);
   runtime=createAuthRuntime(correctedOptions);
   const permitted=await adm('/api/session',undefined,signed.cookie);
   assert.equal(permitted.body.terrainPublication,true);
   assert.equal((await pub(correctedPath,{expectedAccount:adminId,input:correctedInput},signed.cookie)).status,404);
   assert.equal((await adm('/api/admin/catalogue/publish',{},signed.cookie)).status,404);
   assert.equal((await adm('/api/admin/catalogue/restore',{},signed.cookie)).status,404);
   assert.equal((await adm(correctedPath,{expectedAccount:adminId,input:{...correctedInput,reviewConfirmed:false}},signed.cookie)).status,400);
   assert.equal((await adm(correctedPath,{expectedAccount:adminId,input:{...correctedInput,expectedHash:'b'.repeat(64)}},signed.cookie)).status,409);
   assert.equal((await adm(correctedPath,{expectedAccount:adminId,input:correctedInput},signed.cookie)).status,409); // no active fixture catalogue
  }finally{runtime=original;}
  assert.equal((await pub('/api/session',undefined,signed.cookie.replace('__Host-jsb-admin','__Host-jsb-public'))).status,401);
  assert.equal((await pub('/api/password-reset/request',{email:adminEmail})).status,202);
  assert.equal((await pool.query('SELECT count(*) AS n FROM jsb_auth.action_tokens WHERE account_id=$1',[adminId])).rows[0].n,'0');
 }finally{
  try{
   if(server)await new Promise(resolve=>server.close(resolve));
   if(safe){await pool.query('DELETE FROM jsb_auth.accounts WHERE email=ANY($1::text[])',[[publicEmail,adminEmail]]);await pool.query('DELETE FROM jsb_auth.quota_events');}
  }finally{await pool.end();}
 }
});
