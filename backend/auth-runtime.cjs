'use strict';
const {createHmac,timingSafeEqual}=require('node:crypto');
const {createAuthStore}=require('./db/auth-store.cjs');
const {createQuotaStore}=require('./db/quota-store.cjs');
const {createRegistrationStore}=require('./db/registration-store.cjs');
const {createPasswordResetStore}=require('./db/password-reset-store.cjs');
const {createAdminMfaStore}=require('./db/admin-mfa-store.cjs');
const {createSessions}=require('./sessions.cjs');
const {createLoginLimiter}=require('./login-limiter.cjs');
const {createPublicLoginService,createAdminLoginService}=require('./login-service.cjs');
const {createRegistrationService}=require('./registration-service.cjs');
const {createEmailVerificationService}=require('./email-verification.cjs');
const {createVerificationResend}=require('./verification-resend.cjs');
const {createPasswordResetService}=require('./password-reset.cjs');
const {createDeliveryVault}=require('./delivery-vault.cjs');
const {createMfaVault}=require('./mfa-vault.cjs');
const {createAdminMfa}=require('./admin-mfa.cjs');
const {createAuthHttpHandler}=require('./auth-http.cjs');
const {createCatalogueReadService}=require('./catalogue-read.cjs');
const {analyzeCatalogueImport}=require('../core/catalogue-import.cjs');
const {authorize}=require('../core/platform-permissions.cjs');
const {createXlsxRecipeAnalyzer}=require('./xlsx-recipe-analyzer.cjs');
const {createPublicationFlow}=require('./catalogue-publication-flow.cjs');
const {createCatalogueHistory}=require('./db/catalogue-history.cjs');
const {createAdminOverview}=require('./db/admin-overview.cjs');
const {createAdminAccounts}=require('./db/admin-accounts.cjs');
const {createAdminAccountActions}=require('./db/admin-account-actions.cjs');
const {createAdminJournal}=require('./db/admin-journal.cjs');
const {createAdminStatistics}=require('./db/admin-statistics.cjs');
const {runAdminGeneratorTest}=require('./admin-generator-test.cjs');
const {createAdminDiagnostics}=require('./admin-diagnostics.cjs');
const {createGeneratorSource}=require('./catalogue-generator-source.cjs');
const {planFromCandidates}=require('../core/taiso-versioned-planner.cjs');
const {createTaisoDraftStore}=require('./db/taiso-draft-store.cjs');
const {createTerrainReportStore}=require('./db/terrain-report-store.cjs');
const {createAttendanceStore}=require('./db/attendance-store.cjs');
const {createLegalStore}=require('./db/legal-store.cjs');
const {createRightsStore}=require('./db/rights-store.cjs');
const {createPersonalExport}=require('./db/personal-export.cjs');
const {renderTaisoSavedPdf}=require('./taiso-saved-pdf.cjs');
// Composition only, no listener, no environment defaults, no demo keys.
// Origins and key loaders must come from trusted deployment configuration.
function createAuthRuntime({pool,publicOrigin,adminOrigin,sourceId,quotaSecret,deliveryKeys,mfaKeys,xlsxPython,enableCataloguePublication=false,taisoPublication,taisoRestoration,enableAdminAccountActions=false,enableTerrainReports=false,enableTerrainCorrections=false,terrainPublicationScope,legalApprovedHashes={},now=Date.now}={}){
 function origin(value){
  if(typeof value!=='string')throw TypeError('Origine requise');
  const u=new URL(value);if(u.protocol!=='https:'||u.origin!==value)throw TypeError('Origine HTTPS exacte requise');return u;
 }
 const pub=origin(publicOrigin),adm=origin(adminOrigin);
 if(pub.hostname===adm.hostname)throw TypeError('Hôtes public et admin distincts requis');
 if(!Buffer.isBuffer(quotaSecret)||quotaSecret.length<32||typeof sourceId!=='function'||typeof now!=='function')throw TypeError('Configuration serveur requise');
 if(!deliveryKeys||!mfaKeys||typeof deliveryKeys.loadKey!=='function'||typeof mfaKeys.loadKey!=='function')throw TypeError('Gestionnaires de clés requis');
 const quota=createQuotaStore(pool),auth=createAuthStore(pool);
 const sessions=createSessions({store:auth.store,loadAccount:auth.loadAccount,now});
 const limiter=(purpose,accountLimit,sourceLimit)=>createLoginLimiter({store:quota,secret:createHmac('sha256',quotaSecret).update('JSB/quota/v1/'+purpose).digest(),now,accountLimit,sourceLimit});
 // Separate key domains; check active keys at startup before any HTTP handler.
 const deliveryVault=createDeliveryVault(deliveryKeys),mfaVault=createMfaVault(mfaKeys);
 const registrationStore=createRegistrationStore({pool,encryptDelivery:deliveryVault.encryptDelivery});
 const resetStore=createPasswordResetStore({pool,encryptDelivery:deliveryVault.encryptDelivery});
 const mfaStore=createAdminMfaStore({pool,vault:mfaVault});
 const mfa=createAdminMfa({...mfaStore,now});
 const loginOptions={sessions,findAccountByEmail:auth.findAccountByEmail,verifyMfa:mfa.verifyMfa};
 const registration=createRegistrationService({limiter:limiter('registration',5,25),createPendingAccount:registrationStore.createPendingAccount,now});
 const verification=createEmailVerificationService({limiter:limiter('verification',5,40),consumeAndActivate:registrationStore.consumeAndActivate,now});
 const resend=createVerificationResend({limiter:limiter('resend',3,20),replacePendingVerification:registrationStore.replacePendingVerification,now});
 const passwordReset=createPasswordResetService({requestLimiter:limiter('reset-request',3,20),confirmLimiter:limiter('reset-confirm',5,40),...resetStore,now});
 const catalogue=createCatalogueReadService(pool);
 const generatorSource=createGeneratorSource(pool),candidateLimiter=limiter('taiso-candidates',30,60);
 async function taisoCandidates(actor,body,source){
  if(!authorize(actor,'generator','run',{ownerId:actor.id}))return {ok:false,status:403};
  if(!await candidateLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  const result=await generatorSource.taisoCandidates(actor,{version:body.version,generation:body.generation},body.criteria);
  if(!result.ok)return result;
  const selection={discipline:'taiso',version:result.version,generation:result.generation,total:result.candidates.length,excluded:result.excluded.length,
   items:result.candidates.slice(0,30).map(({canonical:e})=>({reference:e.reference,name:e.name,family:e.family,dosage:e.details.dosage}))};
  return {ok:true,status:200,selection};
 }
 const planLimiter=limiter('taiso-draft',20,40);
 async function taisoDraft(actor,body,source){
  if(!authorize(actor,'generator','run',{ownerId:actor.id}))return {ok:false,status:403};
  if(!await planLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  const result=await generatorSource.taisoCandidates(actor,{version:body.version,generation:body.generation},body.criteria);
  if(!result.ok)return result;
  const draft=planFromCandidates(result,body.criteria,{minutes:body.minutes,seed:body.seed,objective:body.objective,format:body.format,organization:body.organization,edits:body.edits,startEmpty:body.startEmpty});
  if(!draft)return {ok:false,status:400};
  // Recheck the active pointer after planning so a concurrent withdrawal
  // cannot silently return an already superseded catalogue.
  const current=await catalogue.read(actor,'taiso');
  if(!current.ok||current.catalogue.version!==result.version||current.catalogue.generation!==result.generation)return {ok:false,status:409};
  return {ok:true,status:200,draft:{discipline:'taiso',version:result.version,generation:result.generation,...draft}};
 }
 const drafts=createTaisoDraftStore(pool),draftLimiter=limiter('taiso-private-drafts',60,120);
 async function privateTaisoDrafts(actor,action,body,source,sessionHash){
  const permission=['save','validate'].includes(action)?'write':action==='delete'?'delete':'read';
  if(!authorize(actor,'privateSessions',permission,{ownerId:actor.id}))return {ok:false,status:403};
  if(body.expectedAccount!==actor.id)return {ok:false,status:409};
  if(!await draftLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  if(action==='pdf'){
   if(!['detaille','synthetique'].includes(body.mode)||!Number.isSafeInteger(body.revision))return {ok:false,status:400};
   const result=await drafts.execute(actor,sessionHash,'read',body);
   if(!result.ok)return result;
   if(result.draft.revision!==body.revision)return {ok:false,status:409};
   return {ok:true,status:200,pdf:await renderTaisoSavedPdf(result.draft,body.mode),revision:result.draft.revision};
  }
  let prepared;
  if(action==='save'){
   const settings=body.settings;
   if(!settings||typeof settings!=='object'||Array.isArray(settings)||Object.keys(settings).some(k=>!['version','generation','criteria','minutes','seed','objective','format','organization','edits','startEmpty'].includes(k)))return {ok:false,status:400};
   // Recompute the snapshot from the current server-side catalogue. Never
   // accept a client-edited exercise, prescription or owner as authoritative.
   const result=await taisoDraft(actor,settings,source);
   if(!result.ok)return result;
   prepared={settings,draft:result.draft};
  }
  return drafts.execute(actor,sessionHash,action,body,prepared);
 }
 const attendance=createAttendanceStore(pool),attendanceLimiter=limiter('private-attendance',100,180);
 async function privateAttendance(actor,action,body,source,sessionHash){
  if(!authorize(actor,'privateAttendance',action==='read'?'read':'write',{ownerId:actor.id}))return {ok:false,status:403};
  if(body.expectedAccount!==actor.id)return {ok:false,status:409};
  if(!await attendanceLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return attendance.execute(actor,sessionHash,action,body);
 }
 const legalStore=createLegalStore(pool,{approvedHashes:legalApprovedHashes}),legalLimiter=limiter('legal-actions',30,60);
 const rightsStore=createRightsStore(pool),rightsLimiter=limiter('privacy-rights',50,100);
 const personalExport=createPersonalExport(pool),exportLimiter=limiter('personal-export',3,10);
 const legal={documents:legalStore.documents,async execute(actor,sessionHash,action,body,source){
  if(action==='personal-export'){if(!await exportLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};return personalExport.execute(actor,sessionHash,body);}
  if(action.startsWith('rights-')){if(!await rightsLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};return rightsStore.execute(actor,sessionHash,action,body);}
  if(!await legalLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return legalStore.execute(actor,sessionHash,action,body);
 }};
 if(typeof enableTerrainReports!=='boolean'||typeof enableTerrainCorrections!=='boolean'||(enableTerrainCorrections&&!enableTerrainReports))throw TypeError('Configuration terrain invalide');
 if(terrainPublicationScope!==undefined&&(!enableTerrainReports||!enableTerrainCorrections||enableCataloguePublication||taisoPublication!==undefined||taisoRestoration!==undefined))throw TypeError('Autorisation de publication corrigée exclusive requise');
 const terrain=enableTerrainReports?createTerrainReportStore(pool,{publicationScope:terrainPublicationScope}):null;
 const terrainSubmitLimiter=limiter('terrain-submit',100,180),terrainReviewLimiter=limiter('terrain-review',30,60);
 async function terrainSubmit(actor,report,source,sessionHash){
  if(actor.role!=='coach')return {ok:false,status:403};
  if(!await terrainSubmitLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return terrain.submit(actor,sessionHash,report);
 }
 async function terrainReview(actor,body,source,sessionHash){
  if(actor.role!=='admin')return {ok:false,status:403};
  if(!await terrainReviewLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return terrain.review(actor,sessionHash,body);
 }
 async function terrainDossier(actor,body,source,sessionHash){
  if(actor.role!=='admin')return {ok:false,status:403};
  if(!await terrainReviewLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return terrain.dossier(actor,sessionHash,body);
 }
 const safetyLimiter=limiter('terrain-safety',15,30);
 async function terrainSafety(actor,action,input,source,sessionHash){
  if(actor.role!=='admin'||!enableTerrainReports)return {ok:false,status:403};
  if(!['list','maintain','reassess','history'].includes(action))return {ok:false,status:400};
  if(['reassess','history'].includes(action)&&!enableTerrainCorrections)return {ok:false,status:403};
  if(!await (['list','history'].includes(action)?terrainReviewLimiter:safetyLimiter).reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return terrain[{list:'listSafety',maintain:'reviewSafety',reassess:'saveSafetyReassessment',history:'safetyReassessmentHistory'}[action]](actor,sessionHash,input);
 }
 const correctionLimiter=limiter('terrain-correction',15,30);
 async function terrainCorrection(actor,action,body,source,sessionHash){
  if(actor.role!=='admin'||!enableTerrainCorrections)return {ok:false,status:403};
  if(!['propose','decide','history','approved','preview'].includes(action))return {ok:false,status:400};
  if(!await (['history','approved'].includes(action)?terrainReviewLimiter:correctionLimiter).reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return terrain[{propose:'proposeCorrection',decide:'decideCorrection',history:'correctionHistory',approved:'approvedCorrections',preview:'previewCorrections'}[action]](actor,sessionHash,body);
 }
 const terrainPublicationLimiter=limiter('terrain-publication',5,10);
 async function terrainPublication(actor,body,source,sessionHash){
  if(actor.role!=='admin'||terrainPublicationScope===undefined)return {ok:false,status:403};
  if(!await terrainPublicationLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return terrain.publishCorrections(actor,sessionHash,body);
 }
 const publicHandler=createAuthHttpHandler({app:'public',origin:publicOrigin,sourceId,sessions,loginService:createPublicLoginService({...loginOptions,limiter:limiter('public-login',10,50)}),registration,verification,resend,passwordReset,catalogue,taisoCandidates,taisoDraft,privateTaisoDrafts,privateAttendance,legal,...(terrain?{terrainSubmit}:{}),now});
 const importLimiter=limiter('catalogue-analysis',20,40);
 const xlsxAnalyzer=xlsxPython===undefined?null:createXlsxRecipeAnalyzer({pythonExecutable:xlsxPython});
 if(typeof enableCataloguePublication!=='boolean')throw TypeError('Configuration publication invalide');
 if(taisoPublication!==undefined&&(!taisoPublication||enableCataloguePublication||!xlsxAnalyzer||typeof taisoPublication.version!=='string'||!/^[A-Za-z0-9_.-]{1,80}$/.test(taisoPublication.version)||/^recette[-_]/i.test(taisoPublication.version)||typeof taisoPublication.hash!=='string'||!/^[a-f0-9]{64}$/.test(taisoPublication.hash)||Object.keys(taisoPublication).some(k=>!['version','hash'].includes(k))))throw TypeError('Autorisation Taïso invalide');
 if(taisoRestoration!==undefined&&(enableCataloguePublication||taisoPublication))throw TypeError('Autorisation de restauration exclusive requise');
 const scope=taisoPublication?Object.freeze({...taisoPublication}):null;
 const restoreScope=taisoRestoration?Object.freeze({...taisoRestoration}):null;
 const publication=(enableCataloguePublication||scope)?createPublicationFlow({pool,key:createHmac('sha256',quotaSecret).update('JSB/catalogue-publication/v1').digest(),now}):null;
 const canPrepare=body=>enableCataloguePublication||!!(scope&&body.discipline==='taiso'&&body.format==='xlsx-contract'&&body.version===scope.version);
 const canPublishReport=report=>enableCataloguePublication||!!(scope&&report.discipline==='taiso'&&report.version===scope.version&&report.hash===scope.hash);
 const publishLimiter=limiter('catalogue-publication',5,10);
 const history=createCatalogueHistory(pool,{restorationScope:taisoRestoration}),historyLimiter=limiter('catalogue-history',60,120),restoreLimiter=limiter('catalogue-restoration',5,10);
 async function catalogueHistory(actor,body,source){
  if(!authorize(actor,'catalogue','import'))return {ok:false,status:403};
  if(!await historyLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  const result=await history.list(actor,body.discipline,{offset:body.offset});
  if(result.ok){
   const h=result.history;
   h.restoreEnabled=enableCataloguePublication||!!(restoreScope&&body.discipline==='taiso'&&h.activeVersion===restoreScope.expectedVersion&&h.generation===restoreScope.expectedGeneration);
   if(restoreScope)h.restoreTarget=h.restoreEnabled?{version:restoreScope.version,hash:restoreScope.hash}:null;
  }
  return result;
 }
 async function catalogueRestore(actor,body,source,sessionHash){
  if((!enableCataloguePublication&&!restoreScope)||!authorize(actor,'catalogue','import'))return {ok:false,status:403};
  if(!await restoreLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return history.restore(actor,sessionHash,body);
 }
 async function analyzeCandidate(body,includeCanonical=false){
  if(body.format==='xlsx-recipe'||body.format==='xlsx-contract'){
   if(!['judo','taiso'].includes(body.discipline)||(body.format==='xlsx-recipe'&&body.discipline!=='taiso'))return {status:400};
   if(!xlsxAnalyzer)return {status:503};
   const result=await xlsxAnalyzer(body.base64,{discipline:body.discipline,version:body.version,includeCanonical});
   if(!result)return {status:503};
   const {canonical,...analysis}=result;
   return {status:200,analysis,canonical};
  }
  if(body.format!==undefined&&body.format!=='json')return {status:400};
  const result=analyzeCatalogueImport(body.text,body.discipline);
  return {status:200,analysis:result.ok?{valid:true,...result.report}:{valid:false,errorCount:result.errorCount,errors:result.errors},canonical:includeCanonical?result.canonical:undefined};
 }
 async function catalogueImport(actor,body,source,sessionHash){
  if(!authorize(actor,'catalogue','import'))return {ok:false,status:403};
  if(!await importLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  const permitted=canPrepare(body);
  const result=await analyzeCandidate(body,permitted);
  if(result.status!==200)return {ok:false,status:result.status};
  const analysis=result.analysis;
  if(publication&&permitted&&analysis.valid&&result.canonical&&canPublishReport(analysis)){
   const confirmation=await publication.prepare(actor,sessionHash,result.canonical);
   if(confirmation)analysis.confirmation=confirmation;
  }
  return {ok:true,status:200,analysis};
 }
 async function cataloguePublish(actor,body,source,sessionHash){
  if(!publication||!canPrepare(body)||!authorize(actor,'catalogue','import'))return {ok:false,status:403};
  if(!await publishLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  const receipt=publication.verify(actor,sessionHash,body.receipt);
  if(!receipt||!canPublishReport(receipt))return {ok:false,status:409};
  if(body.confirmed!==true||typeof body.confirmationVersion!=='string')return {ok:false,status:400};
  const result=await analyzeCandidate(body,true);
  if(result.status!==200)return {ok:false,status:result.status};
  if(!result.analysis.valid||!result.canonical)return {ok:false,status:400};
  if(!canPublishReport(result.analysis))return {ok:false,status:409};
  return publication.publish(actor,sessionHash,{receipt:body.receipt,canonical:result.canonical,confirmed:body.confirmed,confirmationVersion:body.confirmationVersion});
 }
 const overview=createAdminOverview(pool,{now}),overviewLimiter=limiter('admin-overview',60,120);
 async function adminOverview(actor,source){
  if(!authorize(actor,'aggregateStats','read'))return {ok:false,status:403};
  if(!await overviewLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return overview.read(actor);
 }
 if(typeof enableAdminAccountActions!=='boolean')throw TypeError('Configuration actions comptes invalide');
 const accounts=createAdminAccounts(pool,{actionsEnabled:enableAdminAccountActions}),accountsLimiter=limiter('admin-accounts-read',60,120);
 const accountActions=enableAdminAccountActions?createAdminAccountActions(pool):null,accountActionLimiter=limiter('admin-account-action',10,20);
 async function adminAccountAction(actor,body,source,sessionHash){
  if(!authorize(actor,'platformAccounts','read'))return {ok:false,status:403};
  if(!await accountActionLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return accountActions.execute(actor,sessionHash,body);
 }
 async function adminAccounts(actor,body,source){
  if(!authorize(actor,'platformAccounts','read'))return {ok:false,status:403};
  if(!await accountsLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return accounts.list(actor,body);
 }
 const journal=createAdminJournal(pool),journalLimiter=limiter('admin-journal-read',60,120);
 async function adminJournal(actor,body,source){
  if(!authorize(actor,'platformAccounts','read'))return {ok:false,status:403};
  if(!await journalLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return journal.list(actor,body);
 }
 const statistics=createAdminStatistics(pool,{now}),statisticsLimiter=limiter('admin-statistics-read',60,120);
 async function adminStatistics(actor,body,source){
  if(!authorize(actor,'aggregateStats','read'))return {ok:false,status:403};
  if(!await statisticsLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return statistics.read(actor,body);
 }
 const generatorTestLimiter=limiter('admin-generator-test',10,20);
 async function adminGeneratorTest(actor,body,source){
  if(!authorize(actor,'generatorTest','run'))return {ok:false,status:403};
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==1||body.discipline!=='taiso')return {ok:false,status:400};
  if(!await generatorTestLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return {ok:true,status:200,report:runAdminGeneratorTest({now})};
 }
 const diagnose=createAdminDiagnostics({pool,xlsxPython,now,accountActionsEnabled:enableAdminAccountActions,publicationConfigured:!!publication,restorationConfigured:!!(enableCataloguePublication||restoreScope)});
 const diagnosticsLimiter=limiter('admin-diagnostics',12,24);
 async function adminDiagnostics(actor,body,source){
  if(!authorize(actor,'aggregateStats','read'))return {ok:false,status:403};
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==0)return {ok:false,status:400};
  if(!await diagnosticsLimiter.reserve({accountKey:actor.id,sourceId:source}))return {ok:false,status:429};
  return {ok:true,status:200,diagnostics:await diagnose()};
 }
 const adminHandler=createAuthHttpHandler({app:'admin',origin:adminOrigin,sourceId,sessions,loginService:createAdminLoginService({...loginOptions,limiter:limiter('admin-login',5,20)}),catalogue,catalogueImport,catalogueHistory,legal,adminOverview,adminAccounts,adminJournal,adminStatistics,adminGeneratorTest,adminDiagnostics,...(terrain?{terrainReview,terrainDossier,terrainSafety}:{}),...(enableTerrainCorrections?{terrainCorrection}:{}),...(terrainPublicationScope!==undefined?{terrainPublication}:{}),...(accountActions?{adminAccountAction}:{}),...(publication?{cataloguePublish}:{}),...((enableCataloguePublication||restoreScope)?{catalogueRestore}:{}),now});
 async function checkReady(){
  const [delivery,mfa]=await Promise.all([deliveryKeys.loadKey(deliveryKeys.activeKeyId),mfaKeys.loadKey(mfaKeys.activeKeyId)]);
  if(!Buffer.isBuffer(delivery)||delivery.length!==32||!Buffer.isBuffer(mfa)||mfa.length!==32||timingSafeEqual(delivery,mfa)||[delivery,mfa].some(k=>quotaSecret.length===k.length&&timingSafeEqual(k,quotaSecret)))throw Error('Clés serveur absentes ou non distinctes');
  // Check required schema, not merely connectivity. No data is returned.
  await pool.query("SELECT a.id FROM jsb_auth.accounts a, jsb_auth.sessions s, jsb_auth.action_tokens t, jsb_auth.delivery_outbox o, jsb_auth.quota_events q, jsb_auth.mfa_factors f WHERE false");
  await pool.query('SELECT r.version,e.pedagogical_details FROM jsb_catalogue.releases r, jsb_catalogue.exercises e, jsb_catalogue.current_release c WHERE false');
  await pool.query('SELECT p.version,c.generation,r.generation FROM jsb_catalogue.publications p, jsb_catalogue.current_release c, jsb_catalogue.restorations r WHERE false');
  await pool.query('SELECT owner_id,revision,settings,snapshot,validated_at FROM jsb_private.taiso_drafts WHERE false');
  await pool.query('SELECT owner_id,revision,snapshot FROM jsb_private.attendance_registers WHERE false');
  await pool.query('SELECT p.version,d.hash,a.kind FROM jsb_legal.published p,jsb_legal.drafts d,jsb_legal.acceptances a WHERE false');
  await pool.query('SELECT id,kind,status,revision FROM jsb_legal.rights_requests WHERE false');
  // Export and closure already depend on the terrain schema even when the
  // optional collection and correction routes are disabled.
  await pool.query('SELECT owner_id,submission_id,created_at FROM jsb_terrain.reports WHERE false');
  await pool.query('SELECT owner_id,submission_id,erased_at FROM jsb_terrain.erased_submissions WHERE false');
  await pool.query('SELECT catalogue_version,reference,revision FROM jsb_terrain.safety_holds WHERE false');
  await pool.query('SELECT hold_revision,reason FROM jsb_terrain.safety_reviews WHERE false');
  await pool.query('SELECT hold_revision,generation,candidate_hash,dossier FROM jsb_terrain.safety_reassessments WHERE false');
  if(terrain)await pool.query('SELECT version,reference,safety,participants FROM jsb_terrain.admin_review WHERE false');
  if(enableTerrainCorrections){
   await pool.query('SELECT p.id,p.before_dosage,p.after_dosage,d.decision FROM jsb_terrain.correction_proposals p,jsb_terrain.correction_decisions d WHERE false');
   await pool.query('SELECT version,proposal_id FROM jsb_terrain.correction_release_items WHERE false');
  }
  if(accountActions)await pool.query('SELECT id,action,expected_version FROM jsb_auth.admin_account_actions WHERE false');
  return true;
 }
 return Object.freeze({publicHandler,adminHandler,checkReady});
}
module.exports=Object.freeze({createAuthRuntime});
