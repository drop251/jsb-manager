'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const https=require('node:https');
const {mkdtempSync,readFileSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {execFileSync}=require('node:child_process');
const {randomBytes,randomUUID}=require('node:crypto');
const {Pool}=require('pg');
const {chromium,webkit}=require('playwright');
const {createAuthRuntime}=require('../../auth-runtime.cjs');
const {createMfaVault}=require('../../mfa-vault.cjs');
const {codeForStep}=require('../../admin-mfa.cjs');
const {hashPassword}=require('../../passwords.cjs');
const {build}=require('../../../scripts/build-auth-preview.cjs');
const {createPreproductionHandler}=require('../../preproduction-http.cjs');
const {CONTRACTS,OPTIONAL}=require('../../../core/catalogue-workbook-contract.cjs');
const {generateTaisoDraft}=require('../../../core/taiso-versioned-planner.cjs');
const {analyzeCatalogueImport}=require('../../../core/catalogue-import.cjs');
const password='Phrase de passe fictive Terrain navigateur !';
const keys=(name,byte)=>({activeKeyId:name,loadKey:async id=>id===name?Buffer.alloc(32,byte):undefined});
const id=()=>randomBytes(16).toString('hex');
const wait=(locator,text)=>locator.filter({hasText:text}).waitFor({state:'visible',timeout:20000});
function fixtures(){
 const rows=[];
 for(const [family,moment,label,n] of [
  ['Mobilité articulaire (routine)','Échauffement','Mobilité',3],
  ['Cardio','Échauffement','Échauffement',4],
  ['Renforcement','Corps de séance','Renforcement',8],
  ['Mobilité complémentaire','Fin de séance','Respiration calme',4],
  ['Mobilité complémentaire','Fin de séance','Étirement',4]
 ]){
  for(let i=1;i<=n;i++){
   const details={...Object.fromEntries(CONTRACTS.taiso.filter(([,k])=>!OPTIONAL.has(k)&&!['reference','name','family','discipline'].includes(k)).map(([,k])=>[k,'Fixture '+k])),contractVersion:'JSB-EXCEL-1',level:'Intermédiaire',subgroup:'Gym douce, Training',sheetType:'Exercice',classification:family,moment,equipment:'Poids du corps',format:'Solo',dosageMode:'Répétitions',repetitions:'8',dosage:'8 répétitions',targetMuscles:'Quadriceps'};
   rows.push({reference:'JSB-TAISO-TERRAIN-CI-'+String(rows.length+1).padStart(2,'0'),name:'FICTIF '+label+' '+i,family,details});
  }
 }
 return rows;
}
async function signIn(page,email,code){
 await page.locator('#email').fill(email);await page.locator('#password').fill(password);
 if(code!==undefined)await page.locator('#mfa').fill(code);
 await page.locator('#login button[type=submit]').click();
 await wait(page.locator('#status'),code===undefined?'Session vérifiée : Coach':'Session vérifiée : Administrateur');
}
async function nav(page,key){
 const target=page.locator('[data-nav-page="'+key+'"]');
 if(!await target.isVisible()&&await page.locator('#admin-menu-toggle').isVisible())await page.locator('#admin-menu-toggle').click();
 await target.click();
}
for(const [engine,launcher] of [['Chromium',chromium],['WebKit',webkit]])test('Science & Terrain HTTPS : Coach vers Admin — '+engine,async()=>{
 assert.equal(process.env.PGDATABASE,'jsb_ci');
 const pool=new Pool({max:8}),dir=mkdtempSync(join(tmpdir(),'jsb-terrain-browser-ci-'));
 const coach=id(),admin=id(),version='terrain-browser-'+engine.toLowerCase(),targetVersion=version+'-corrected';
 const coachEmail=coach+'@example.test',adminEmail=admin+'@example.test';
 let safe=false,browser,runtime;const servers=[],handlers=new Map();
 const rows=fixtures(),source=analyzeCatalogueImport(JSON.stringify({discipline:'taiso',version,exercises:rows}),'taiso');
 assert.equal(source.ok,true);
 // Preflight the same real planning engine used by the API.
 const plan=generateTaisoDraft(rows,{groupe:'Training',niveau:'Intermédiaire',mode:'Répétitions',supervision:false,binome:false,sansMateriel:true,materiel:[],contraintes:[]},{minutes:60,seed:42,format:'Séries classiques',organization:{series:3,recoverySeconds:30,repWindowSeconds:30}});
 assert.ok(plan);assert.deepEqual(plan.missing,[]);assert.equal(plan.organizationPending,false);
 try{
  assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'jsb_ci');safe=true;
  const key=join(dir,'key.pem'),cert=join(dir,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=JSB Terrain CI','-addext','subjectAltName=IP:127.0.0.1,IP:127.0.0.2','-keyout',key,'-out',cert],{stdio:'ignore'});
  async function start(app,host){
   const server=https.createServer({key:readFileSync(key),cert:readFileSync(cert)},(req,res)=>handlers.get(app)(req,res));servers.push(server);
   await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,host,resolve);});
   return 'https://'+host+':'+server.address().port;
  }
  const publicOrigin=await start('public','127.0.0.1'),adminOrigin=await start('admin','127.0.0.2');
  const mfaKeys=keys('terrain-mfa-ci',41),secret=randomBytes(20),factorVersion='terrain-ci-v1';
  const options={pool,publicOrigin,adminOrigin,sourceId:req=>req.socket.remoteAddress,quotaSecret:Buffer.alloc(32,42),deliveryKeys:keys('terrain-mail-ci',43),mfaKeys,enableTerrainReports:true,enableTerrainCorrections:true};
  runtime=createAuthRuntime(options);assert.equal(await runtime.checkReady(),true);
  for(const [app,origin] of [['public',publicOrigin],['admin',adminOrigin]]){
   const directory=join(dir,app);await build(app,directory);
   handlers.set(app,await createPreproductionHandler({app,origin,directory,authHandler:(req,res)=>(app==='admin'?runtime.adminHandler:runtime.publicHandler)(req,res),otherOrigin:app==='admin'?publicOrigin:adminOrigin,authorizeAccess:req=>['127.0.0.1','127.0.0.2'].includes(req.socket.remoteAddress)}));
  }
  const now=Date.now(),hash=await hashPassword(password);
  for(const [account,email,role] of [[coach,coachEmail,'coach'],[admin,adminEmail,'admin']])await pool.query("INSERT INTO jsb_auth.accounts(id,email,password_hash,role,status,email_verified,created_at) VALUES($1,$2,$3,$4,'active',true,$5)",[account,email,hash,role,now]);
  const envelope=await createMfaVault(mfaKeys).seal({accountId:admin,factorVersion,secret});
  await pool.query('INSERT INTO jsb_auth.mfa_factors(account_id,factor_version,encrypted_secret,enabled) VALUES($1,$2,$3,true)',[admin,factorVersion,envelope]);
  await pool.query("INSERT INTO jsb_catalogue.releases(discipline,version,source_hash,published_at) VALUES('taiso',$1,$2,$3)",[version,source.report.hash,now]);
  for(const e of source.canonical.exercises)await pool.query("INSERT INTO jsb_catalogue.exercises(discipline,version,reference,name,family,pedagogical_details) VALUES('taiso',$1,$2,$3,$4,$5)",[version,e.reference,e.name,e.family,JSON.stringify(e.details)]);
  await pool.query("INSERT INTO jsb_catalogue.publications(discipline,version,actor_id,published_at,exercise_count) VALUES('taiso',$1,$2,$3,$4)",[version,admin,now,rows.length]);
  await pool.query("INSERT INTO jsb_catalogue.current_release(discipline,version) VALUES('taiso',$1)",[version]);
  browser=await launcher.launch(engine==='Chromium'?{args:['--ignore-certificate-errors']}:{});
  const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:390,height:844}});
  const page=await context.newPage(),dashboard=await context.newPage(),errors=[];
  for(const p of [page,dashboard])p.on('pageerror',e=>errors.push(e.message));
  await page.goto(publicOrigin+'/');await signIn(page,coachEmail);
  await page.getByRole('button',{name:'Préparer une séance Taïso',exact:true}).click();
  await page.locator('#taiso-configure').check();
  await page.locator('#taiso-org-series').fill('3');
  await page.locator('#taiso-org-recoverySeconds').fill('30');
  await page.locator('#taiso-org-repWindowSeconds').fill('30');
  await page.getByRole('button',{name:'Proposer une séance'}).click();
  await wait(page.locator('#taiso-candidate-result'),'Proposition à valider · 60 min');
  const privateTitle='Séance privée CI '+engine;
  await page.locator('#taiso-draft-title').fill(privateTitle);
  await page.getByRole('button',{name:'Enregistrer le brouillon',exact:true}).click();
  await wait(page.locator('#taiso-save-status'),'Révision 1');
  assert.equal(await page.getByRole('heading',{name:'Retour terrain après réalisation'}).count(),0);
  await page.locator('#taiso-review-confirm').check();
  await page.getByRole('button',{name:'Valider la séance',exact:true}).click();
  const terrain=page.getByRole('heading',{name:'Retour terrain après réalisation',exact:true}).locator('..');
  await terrain.waitFor({state:'visible',timeout:20000});
  const reference=await terrain.getByLabel('Exercice réellement effectué').locator('option').nth(1).getAttribute('value');
  await terrain.getByLabel('Exercice réellement effectué').selectOption(reference);
  for(const [label,value] of [['Public Taïso','training'],['Niveau du groupe','intermediate'],['Qualité d’exécution','acceptable'],['Difficulté','adapted'],['Exercice globalement adapté à ce public ?','partial'],['Sécurité','adaptation-needed'],['Correction suggérée','safety']])await terrain.getByLabel(label,{exact:true}).selectOption(value);
  for(const [label,value] of [['Nombre de pratiquants','20'],['Réussites observées (facultatif)','16'],['Séries effectivement réalisées','3'],['Répétitions par série (si applicable)','8']])await terrain.getByLabel(label,{exact:true}).fill(value);
  await terrain.getByRole('button',{name:'Vérifier le retour'}).click();
  const send=terrain.getByRole('button',{name:'Transmettre à JSB Admin'});
  assert.ok(await send.isDisabled());
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM jsb_terrain.reports WHERE owner_id=$1',[coach])).rows[0].n,0);
  await terrain.getByRole('checkbox').check();
  const request=page.waitForRequest(r=>r.url().endsWith('/api/terrain/submit')&&r.method()==='POST');
  await send.click();
  const payload=(await request).postDataJSON();assert.equal(payload.expectedAccount,coach);
  assert.deepEqual(Object.keys(payload.report).sort(),['contract','confirmed','submissionId','discipline','version','reference','group','level','participants','successful','sets','effortSeconds','repetitions','quality','difficulty','suitability','safety','suggestion'].sort());
  assert.equal(payload.report.suitability,'partial');
  assert.equal(JSON.stringify(payload).includes(privateTitle),false);
  await wait(terrain.getByRole('status'),'Retour transmis et confirmé');
  const stored=(await pool.query('SELECT reference,participants,successful,suitability FROM jsb_terrain.reports WHERE owner_id=$1',[coach])).rows;
  assert.deepEqual(stored,[{reference,participants:20,successful:16,suitability:'partial'}]);
  await dashboard.goto(adminOrigin+'/');await signIn(dashboard,adminEmail,codeForStep(secret,Math.floor(Date.now()/30000)));
  await nav(dashboard,'terrain');
  await dashboard.getByRole('button',{name:'Ouvrir le dossier pédagogique'}).waitFor({state:'visible',timeout:20000});
  assert.equal((await dashboard.locator('#workspace').innerText()).includes(privateTitle),false);
  await dashboard.getByRole('button',{name:'Ouvrir le dossier pédagogique'}).click();
  await dashboard.getByRole('heading',{name:'Corrections pédagogiques'}).waitFor({state:'visible',timeout:20000});
  assert.match(await dashboard.locator('#workspace').innerText(),/16\/20 réussites observées/);
  await dashboard.getByRole('heading',{name:'Adaptation globale au public',exact:true}).waitFor({state:'visible',timeout:20000});
  assert.match(await dashboard.locator('#workspace').innerText(),/1\/1 retours évalués · Oui : 0 · Partiellement : 1 · Non : 0 · Non évalué : 0/);
  assert.equal(await dashboard.evaluate(async()=> (await fetch('/api/private/taiso/drafts/list',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status),404);
  assert.equal(await page.evaluate(async()=> (await fetch('/api/admin/terrain/review',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status),404);
  await dashboard.getByLabel('Champ à corriger').selectOption('safety');
  const correction='Consigne fictive révisée pour la recette';
  await dashboard.getByLabel('Valeur proposée',{exact:true}).fill(correction);
  await dashboard.getByLabel('Justification de la correction').fill('Observation fictive et revue de recette');
  await dashboard.getByText('Je confirme cette proposition ; elle ne publie aucune fiche.',{exact:true}).click();
  await dashboard.getByRole('button',{name:'Enregistrer la proposition'}).click();
  await wait(dashboard.getByRole('status'),'Proposition enregistrée');
  await dashboard.getByLabel('Motif de décision').fill('Révision fictive uniquement');
  dashboard.once('dialog',d=>d.accept());
  await dashboard.getByRole('button',{name:'Approuver pour révision'}).click();
  await wait(dashboard.getByRole('status'),'Décision enregistrée');
  const proposals=await pool.query("SELECT p.id::text AS id FROM jsb_terrain.correction_proposals p JOIN jsb_terrain.correction_decisions d ON d.proposal_id=p.id WHERE p.catalogue_version=$1 AND d.decision='approve-for-review'",[version]);
  assert.equal(proposals.rowCount,1);
  async function simulate(){
   await dashboard.getByRole('button',{name:'Actualiser les corrections approuvées'}).click();
   await dashboard.getByLabel('Inclure cette correction dans la simulation').check();
   await dashboard.getByLabel('Nom de la version candidate').fill(targetVersion);
   const response=dashboard.waitForResponse(r=>r.url().endsWith('/api/admin/terrain/corrections/preview')&&r.request().method()==='POST');
   await dashboard.getByRole('button',{name:'Simuler sans publier'}).click();
   const result=await (await response).json();assert.equal(result.ok,true);
   await wait(dashboard.getByRole('status'),'Contrôle structurel réussi');
   return result.preview;
  }
  const first=await simulate();assert.equal(first.publicationAuthorized,false);assert.equal(first.count,rows.length);
  // Real authenticated HTTP request from the Coach browser, with an isolated
  // synthetic interruption. Retain the existing successful publication path
  // later in this CI-only fixture, not as a real clearance procedure.
  async function interrupt(){
   const report={...payload.report,submissionId:randomUUID(),safety:'interrupted'};
   const result=await page.evaluate(async body=>{
    const r=await fetch('/api/terrain/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    return {status:r.status,data:await r.json()};
   },{expectedAccount:coach,report});
   assert.equal(result.status,200);assert.equal(result.data.receipt.submissionId,report.submissionId);
  }
  await interrupt();
  await dashboard.getByRole('button',{name:'Actualiser les alertes',exact:true}).click();
  const holdCard=dashboard.getByRole('button',{name:'Préparer la réévaluation',exact:true}).locator('..');
  await holdCard.waitFor({state:'visible',timeout:20000});
  await holdCard.getByLabel('Justification du maintien',{exact:true}).fill('Maintien fictif CI');
  await holdCard.getByLabel('Je confirme le maintien du blocage.',{exact:true}).check();
  dashboard.once('dialog',d=>d.accept());
  await holdCard.getByRole('button',{name:'Enregistrer le maintien',exact:true}).click();
  await wait(holdCard.getByRole('status'),'Maintien enregistré');
  await holdCard.getByRole('button',{name:'Préparer la réévaluation',exact:true}).click();
  const blocked=await simulate();
  assert.equal(blocked.safetyHold,true);assert.equal(blocked.publicationAuthorized,false);assert.equal(blocked.hash,first.hash);
  assert.equal(await dashboard.getByRole('button',{name:'Publier la version corrigée'}).count(),0);
  const review=dashboard.getByRole('heading',{name:'Dossier de réévaluation de sécurité',exact:true}).locator('..');
  await review.waitFor({state:'visible',timeout:20000});
  const saveReview=review.getByRole('button',{name:'Enregistrer la réévaluation',exact:true});
  assert.ok(await saveReview.isDisabled());
  for(const g of ['Gym douce','Training'])await review.getByLabel('Public évalué : '+g,{exact:true}).check();
  for(const label of ['Analyse des risques','Mesures correctives','Incertitudes restantes'])await review.getByLabel(label,{exact:true}).fill('Fixture '+label);
  for(const label of ['Exécution','Dosage','Progressivité','Accessibilité','Critères d’arrêt']){
   await review.getByLabel(label+' — état',{exact:true}).selectOption('reviewed');
   await review.getByLabel(label+' — justification',{exact:true}).fill('Fixture '+label);
  }
  await review.getByRole('button',{name:'Ajouter une référence scientifique',exact:true}).click();
  const evidence=review.getByRole('button',{name:'Retirer cette référence',exact:true});
  assert.equal(await evidence.count(),2);
  for(const [index,group] of ['Gym douce','Training'].entries()){
   const row=evidence.nth(index).locator('..');
   for(const [label,value] of [['Identifiant de source','ACSM-RT-2026'],['Passage ou localisation','Fixture'],['Résultat examiné','Fixture finding'],['Limites de la preuve','Fixture limits']])await row.getByLabel(label,{exact:true}).fill(value);
   for(const [label,value] of [['Public de la preuve',group],['Relation avec l’exercice','direct'],['Lecture effectuée','full-text']])await row.getByLabel(label,{exact:true}).selectOption(value);
  }
  assert.ok(await saveReview.isDisabled());
  await review.getByLabel('Je confirme cette réévaluation, sans autorisation de levée ni publication.',{exact:true}).check();
  assert.ok(await saveReview.isEnabled());
  const savedResponse=dashboard.waitForResponse(r=>r.url().endsWith('/api/admin/terrain/safety/reassess')&&r.request().method()==='POST');
  await saveReview.click();
  const saved=await (await savedResponse).json();assert.equal(saved.ok,true);
  assert.equal(saved.reassessment.candidateHash,first.hash);assert.equal(saved.reassessment.clearanceAuthorized,false);
  assert.equal(saved.reassessment.scientificValidation,false);
  await wait(review.getByRole('status'),'Réévaluation enregistrée. Blocage maintenu.');
  assert.ok(await saveReview.isDisabled());
  await holdCard.getByRole('button',{name:'Historique des réévaluations',exact:true}).click();
  await holdCard.getByText('Dossier lié à la révision actuelle',{exact:true}).waitFor({state:'visible',timeout:20000});
  await interrupt();
  await holdCard.getByRole('button',{name:'Historique des réévaluations',exact:true}).click();
  await holdCard.getByText('Dossier historique / obsolète',{exact:true}).waitFor({state:'visible',timeout:20000});
  await dashboard.getByText('Nouvelle révision de l’alerte : dossier précédent invalidé. Sélectionnez de nouveau l’alerte.',{exact:true}).waitFor({state:'visible',timeout:20000});
  assert.equal(await dashboard.getByRole('heading',{name:'Dossier de réévaluation de sécurité',exact:true}).count(),0);
  assert.equal((await pool.query("SELECT revision FROM jsb_terrain.safety_holds WHERE catalogue_version=$1 AND reference=$2",[version,reference])).rows[0].revision,2);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM jsb_terrain.safety_reassessments WHERE catalogue_version=$1",[version])).rows[0].n,1);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=$1",[targetVersion])).rows[0].n,0);
  assert.equal(await dashboard.getByRole('button',{name:'Publier la version corrigée'}).count(),0);
  // Explicit CI fixture cleanup only. No application clearance route exists.
  await pool.query("DELETE FROM jsb_terrain.safety_reassessments WHERE catalogue_version=$1",[version]);
  await pool.query("DELETE FROM jsb_terrain.safety_reviews WHERE catalogue_version=$1",[version]);
  await pool.query("DELETE FROM jsb_terrain.safety_holds WHERE catalogue_version=$1",[version]);
  await pool.query("DELETE FROM jsb_terrain.reports WHERE owner_id=$1 AND catalogue_version=$2 AND safety='interrupted'",[coach,version]);
  assert.equal(await dashboard.getByRole('button',{name:'Publier la version corrigée'}).count(),0);
  assert.equal((await pool.query("SELECT version FROM jsb_catalogue.current_release WHERE discipline='taiso'")).rows[0].version,version);
  // Only the synthetic CI operator scope enables the route, and only the
  // exact candidate obtained from the simulation is allowed.
  runtime=createAuthRuntime({...options,terrainPublicationScope:{baseVersion:version,expectedGeneration:'1',targetVersion,proposalIds:[proposals.rows[0].id],hash:first.hash}});
  await dashboard.reload();await wait(dashboard.locator('#status'),'Session vérifiée : Administrateur');await nav(dashboard,'terrain');
  const second=await simulate();assert.equal(second.hash,first.hash);assert.equal(second.publicationAuthorized,true);
  const publish=dashboard.getByRole('button',{name:'Publier la version corrigée'});
  assert.ok(await publish.isDisabled());
  await dashboard.getByLabel('Saisir exactement la version candidate pour confirmer').fill(targetVersion);
  await dashboard.getByText('Je confirme avoir examiné les corrections, leurs limites et leurs implications de sécurité.',{exact:true}).click();
  await dashboard.getByText('Je confirme l’activation de cette version officielle pour les utilisateurs.',{exact:true}).click();
  assert.ok(await publish.isEnabled());
  dashboard.once('dialog',d=>d.accept());await publish.click();
  await wait(dashboard.getByRole('status'),'Publication confirmée : '+targetVersion);
  const current=(await pool.query("SELECT version,generation::text AS generation FROM jsb_catalogue.current_release WHERE discipline='taiso'")).rows[0];
  assert.deepEqual(current,{version:targetVersion,generation:'2'});
  const versions=await pool.query("SELECT version,pedagogical_details->>'safety' AS safety FROM jsb_catalogue.exercises WHERE discipline='taiso' AND reference=$1 ORDER BY version",[reference]);
  assert.deepEqual(versions.rows,[{version,safety:'Fixture safety'},{version:targetVersion,safety:correction}]);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM jsb_terrain.correction_release_items WHERE version=$1",[targetVersion])).rows[0].n,1);
  assert.equal((await pool.query('SELECT title FROM jsb_private.taiso_drafts WHERE owner_id=$1',[coach])).rows[0].title,privateTitle);
  assert.deepEqual(errors,[]);
  await context.close();
 }finally{
  try{if(browser)await browser.close();for(const server of servers){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
   if(safe){
    await pool.query("DELETE FROM jsb_terrain.safety_reassessments WHERE catalogue_version=$1",[version]);
    await pool.query("DELETE FROM jsb_terrain.safety_reviews WHERE catalogue_version=$1",[version]);
    await pool.query("DELETE FROM jsb_terrain.safety_holds WHERE catalogue_version=$1",[version]);
    await pool.query("DELETE FROM jsb_terrain.correction_release_items WHERE version=$1",[targetVersion]);
    await pool.query("DELETE FROM jsb_terrain.correction_decisions WHERE proposal_id IN (SELECT id FROM jsb_terrain.correction_proposals WHERE catalogue_version=$1)",[version]);
    await pool.query("DELETE FROM jsb_terrain.correction_proposals WHERE catalogue_version=$1",[version]);
    await pool.query('DELETE FROM jsb_auth.accounts WHERE id=ANY($1::text[])',[[coach,admin]]);
    await pool.query("DELETE FROM jsb_catalogue.current_release WHERE discipline='taiso' AND version=ANY($1::text[])",[[version,targetVersion]]);
    await pool.query("DELETE FROM jsb_catalogue.publications WHERE discipline='taiso' AND version=ANY($1::text[])",[[version,targetVersion]]);
    await pool.query("DELETE FROM jsb_catalogue.exercises WHERE discipline='taiso' AND version=ANY($1::text[])",[[version,targetVersion]]);
    await pool.query("DELETE FROM jsb_catalogue.releases WHERE discipline='taiso' AND version=ANY($1::text[])",[[version,targetVersion]]);
    await pool.query('DELETE FROM jsb_auth.quota_events');
   }
  }finally{await pool.end();rmSync(dir,{recursive:true,force:true});}
 }
});
