'use strict';
// Separate HTTPS origins, same-origin API, no CORS. Deploy behind a trusted
// TLS terminator which enforces host and request size/time limits. The source
// address resolver must be configured for that proxy; never trust client headers.
const {createHash}=require('node:crypto');
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const MAX_BODY=8192;
class HttpError extends Error{constructor(status){super('Requête refusée');this.status=status;}}
function createAuthHttpHandler({app,origin,loginService,sessions,sourceId,registration,verification,resend,passwordReset,catalogue,catalogueImport,cataloguePublish,catalogueHistory,catalogueRestore,taisoCandidates,taisoDraft,privateTaisoDrafts,privateAttendance,terrainSubmit,terrainReview,terrainDossier,terrainCorrection,terrainPublication,terrainSafety,legal,adminOverview,adminAccounts,adminAccountAction,adminJournal,adminStatistics,adminGeneratorTest,adminDiagnostics,now=Date.now}={}){
 if(!['public','admin'].includes(app)||typeof origin!=='string'||typeof sourceId!=='function'||typeof now!=='function'||typeof loginService?.login!=='function'||!['resolveSession','revoke'].every(k=>typeof sessions?.[k]==='function'))throw TypeError('Configuration HTTP requise');
 const u=new URL(origin);
 if(u.protocol!=='https:'||u.origin!==origin||u.username||u.password)throw TypeError('Origine HTTPS exacte requise');
 if(app==='public'&&[registration?.register,verification?.verify,resend?.resend,passwordReset?.request,passwordReset?.confirm].some(fn=>typeof fn!=='function'))throw TypeError('Services publics requis');
 const cookieName=app==='public'?'__Host-jsb-public':'__Host-jsb-admin';
 const roles=new Set(app==='public'?['coach','individual']:['admin']);
 const paths=new Map([['/api/session','GET'],['/api/login','POST'],['/api/logout','POST']]);
 if(app==='public')for(const p of ['/api/register','/api/verify-email','/api/resend-verification','/api/password-reset/request','/api/password-reset/confirm'])paths.set(p,'POST');
 const cataloguePaths=new Map([['/api/catalogue/judo','judo'],['/api/catalogue/taiso','taiso']]);
 const catalogueSearchPaths=new Map([['/api/catalogue/judo/search','judo'],['/api/catalogue/taiso/search','taiso']]);
 const catalogueDetailPaths=new Map([['/api/catalogue/judo/detail','judo'],['/api/catalogue/taiso/detail','taiso']]);
 if(catalogue!==undefined){if(typeof catalogue?.read!=='function'||typeof catalogue?.search!=='function'||typeof catalogue?.detail!=='function')throw TypeError('Service catalogue invalide');for(const path of cataloguePaths.keys())paths.set(path,'GET');for(const path of catalogueSearchPaths.keys())paths.set(path,'POST');for(const path of catalogueDetailPaths.keys())paths.set(path,'POST');}
 const importPath='/api/admin/catalogue/analyze';
 if(catalogueImport!==undefined){
  if(app!=='admin'||typeof catalogueImport!=='function')throw TypeError('Analyse de catalogue réservée à l’administration');
  paths.set(importPath,'POST');
 }
 const publishPath='/api/admin/catalogue/publish';
 if(cataloguePublish!==undefined){
  if(app!=='admin'||typeof cataloguePublish!=='function')throw TypeError('Publication administrative uniquement');
  paths.set(publishPath,'POST');
 }
 const historyPath='/api/admin/catalogue/history',restorePath='/api/admin/catalogue/restore';
 if(catalogueHistory!==undefined){
  if(app!=='admin'||typeof catalogueHistory!=='function')throw TypeError('Historique administratif uniquement');
  paths.set(historyPath,'POST');
 }
 if(catalogueRestore!==undefined){
  if(app!=='admin'||typeof catalogueRestore!=='function')throw TypeError('Restauration administrative uniquement');
  paths.set(restorePath,'POST');
 }
 const candidatesPath='/api/generator/taiso/candidates';
 if(taisoCandidates!==undefined){
  if(app!=='public'||typeof taisoCandidates!=='function')throw TypeError('Service de préparation public invalide');
  paths.set(candidatesPath,'POST');
 }
 const draftPath='/api/generator/taiso/draft';
 if(taisoDraft!==undefined){
  if(app!=='public'||typeof taisoDraft!=='function')throw TypeError('Service de proposition public invalide');
  paths.set(draftPath,'POST');
 }
 const privateDraftPaths=new Map();
 if(privateTaisoDrafts!==undefined){
  if(app!=='public'||typeof privateTaisoDrafts!=='function')throw TypeError('Service privé Taïso invalide');
  for(const action of ['list','read','save','delete','validate','pdf']){
   const path='/api/private/taiso/drafts/'+action;privateDraftPaths.set(path,action);paths.set(path,'POST');
  }
 }
 const attendancePaths=new Map();
 if(privateAttendance!==undefined){
  if(app!=='public'||typeof privateAttendance!=='function')throw TypeError('Service Présences privé invalide');
  for(const action of ['read','save']){const path='/api/private/attendance/'+action;attendancePaths.set(path,action);paths.set(path,'POST');}
 }
 const terrainSubmitPath='/api/terrain/submit',terrainReviewPath='/api/admin/terrain/review',terrainDossierPath='/api/admin/terrain/dossier';
 if(terrainSubmit!==undefined){
  if(app!=='public'||typeof terrainSubmit!=='function')throw TypeError('Transmission terrain publique invalide');
  paths.set(terrainSubmitPath,'POST');
 }
 if(terrainReview!==undefined){
  if(app!=='admin'||typeof terrainReview!=='function')throw TypeError('Revue terrain administrative uniquement');
  paths.set(terrainReviewPath,'POST');
 }
 if(terrainDossier!==undefined){
  if(app!=='admin'||typeof terrainDossier!=='function')throw TypeError('Dossier pédagogique administratif uniquement');
  paths.set(terrainDossierPath,'POST');
 }
 const correctionPaths=new Map();
 if(terrainCorrection!==undefined){
  if(app!=='admin'||typeof terrainCorrection!=='function')throw TypeError('Corrections pédagogiques administratives uniquement');
  for(const action of ['propose','decide','history','approved','preview']){
   const path='/api/admin/terrain/corrections/'+action;correctionPaths.set(path,action);paths.set(path,'POST');
  }
 }
 if(terrainPublication!==undefined){
  if(app!=='admin'||typeof terrainPublication!=='function'||typeof terrainCorrection!=='function')throw TypeError('Publication corrigée administrative uniquement');
  const path='/api/admin/terrain/corrections/publish';correctionPaths.set(path,'publish');paths.set(path,'POST');
 }
 const safetyPaths=new Map();
 if(terrainSafety!==undefined){
  if(app!=='admin'||typeof terrainSafety!=='function'||typeof terrainReview!=='function')throw TypeError('Revue sécurité administrative uniquement');
  for(const action of ['list','maintain',...(terrainCorrection?['reassess','history']:[])]){const path='/api/admin/terrain/safety/'+action;safetyPaths.set(path,action);paths.set(path,'POST');}
 }
 const legalPaths=new Map();
 if(legal!==undefined){
  if(typeof legal.documents!=='function'||typeof legal.execute!=='function')throw TypeError('Service juridique invalide');
  paths.set('/api/legal/documents','GET');
  for(const action of app==='public'?['record','rights-submit','rights-mine','personal-export']:['draft','history','publish','rights-queue','rights-update']){
   const path=(app==='admin'?'/api/admin/legal/':'/api/legal/')+action;legalPaths.set(path,action);paths.set(path,'POST');
  }
 }
 const overviewPath='/api/admin/overview';
 if(adminOverview!==undefined){if(app!=='admin'||typeof adminOverview!=='function')throw TypeError('Vue administrative uniquement');paths.set(overviewPath,'GET');}
 const accountsPath='/api/admin/accounts/list';
 if(adminAccounts!==undefined){if(app!=='admin'||typeof adminAccounts!=='function')throw TypeError('Comptes administratifs uniquement');paths.set(accountsPath,'POST');}
 const accountActionPath='/api/admin/accounts/action';
 if(adminAccountAction!==undefined){if(app!=='admin'||typeof adminAccountAction!=='function')throw TypeError('Action administrative uniquement');paths.set(accountActionPath,'POST');}
 const journalPath='/api/admin/journal/accounts';
 if(adminJournal!==undefined){if(app!=='admin'||typeof adminJournal!=='function')throw TypeError('Journal administratif uniquement');paths.set(journalPath,'POST');}
 const statisticsPath='/api/admin/statistics';
 if(adminStatistics!==undefined){if(app!=='admin'||typeof adminStatistics!=='function')throw TypeError('Statistiques administratives uniquement');paths.set(statisticsPath,'POST');}
 const testPath='/api/admin/tests/generator';
 if(adminGeneratorTest!==undefined){if(app!=='admin'||typeof adminGeneratorTest!=='function')throw TypeError('Recette administrative uniquement');paths.set(testPath,'POST');}
 const diagnosticsPath='/api/admin/diagnostics';
 if(adminDiagnostics!==undefined){if(app!=='admin'||typeof adminDiagnostics!=='function')throw TypeError('Diagnostic administratif uniquement');paths.set(diagnosticsPath,'POST');}
 const cookie=(value,age)=>cookieName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
 function readToken(req){
  const values=(req.headers.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookieName+'='));
  if(values.length!==1)return null;
  const value=values[0].slice(cookieName.length+1);
  return TOKEN.test(value)?value:null;
 }
 async function actorFor(token){
  if(!token)return null;
  const a=await sessions.resolveSession(token);
  return a&&a.authenticated===true&&a.status==='active'&&typeof a.id==='string'&&a.id&&roles.has(a.role)?a:null;
 }
 async function json(req,maxBody=MAX_BODY){
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']||''))throw new HttpError(415);
  const length=req.headers['content-length'];
  if(length!==undefined&&(!/^\d+$/.test(length)||Number(length)>maxBody))throw new HttpError(413);
  let n=0;const chunks=[];
  // Do not destroy the request on overflow before a response can be sent.
  for await(const chunk of req.iterator({destroyOnReturn:false})){
   n+=chunk.length;if(n>maxBody)throw new HttpError(413);chunks.push(chunk);
  }
  let value;
  try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch(_){throw new HttpError(400);}
  if(!value||typeof value!=='object'||Array.isArray(value))throw new HttpError(400);
  return value;
 }
 function send(res,status,data,extra={}){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Pragma':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",...extra});
  res.end(JSON.stringify(data));
 }
 const permitted=new Set([200,202,400,401,403,409,429,503]);
 function serviceResult(res,result){
  if(!result||!permitted.has(result.status)||typeof result.ok!=='boolean'||result.ok!==(result.status===200||result.status===202))throw Error('Résultat service invalide');
  send(res,result.status,{ok:result.ok});
 }
 return async function authHttp(req,res){
  try{
   if(req.headers.host!==u.host)return send(res,421,{ok:false});
   // Exact path only: never accept query-string tokens or path normalization.
   const method=paths.get(req.url);
   if(!method)return send(res,404,{ok:false});
   if(req.method!==method)return send(res,405,{ok:false},{Allow:method});
   const site=req.headers['sec-fetch-site'];
   if((site&&site!=='same-origin')||(req.headers.origin&&req.headers.origin!==origin))return send(res,403,{ok:false});
   if(method==='POST'&&req.headers.origin!==origin)return send(res,403,{ok:false});
   const oldToken=readToken(req);
   if(safetyPaths.has(req.url)){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    if(actor.role!=='admin')return send(res,403,{ok:false});
    const action=safetyPaths.get(req.url);
    const body=await json(req,action==='reassess'?64000:MAX_BODY);
    if(Object.keys(body).length!==2||!Object.hasOwn(body,'expectedAccount')||!Object.hasOwn(body,'input'))return send(res,400,{ok:false});
    if(body.expectedAccount!==actor.id)return send(res,409,{ok:false});
    const source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const result=await terrainSafety(actor,action,body.input,source,createHash('sha256').update(oldToken,'utf8').digest('hex'));
    if(result?.status!==200||result.ok!==true)return serviceResult(res,result);
    const confirmed=await actorFor(oldToken);
    if(!confirmed||confirmed.id!==actor.id||confirmed.role!=='admin')return send(res,401,{ok:false});
    const key={list:'safety',maintain:'review',reassess:'reassessment',history:'history'}[action];
    return send(res,200,{ok:true,[key]:result[key]});
   }
   if(correctionPaths.has(req.url)){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    if(actor.role!=='admin')return send(res,403,{ok:false});
    const action=correctionPaths.get(req.url);
    const body=await json(req,action==='propose'?32000:MAX_BODY);
    const expected=action==='history'?['expectedAccount','version','reference','offset']:['expectedAccount','input'];
    if(Object.keys(body).length!==expected.length||expected.some(k=>!Object.hasOwn(body,k)))return send(res,400,{ok:false});
    if(body.expectedAccount!==actor.id)return send(res,409,{ok:false});
    const source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const hash=createHash('sha256').update(oldToken,'utf8').digest('hex');
    const result=action==='publish'?await terrainPublication(actor,body.input,source,hash):await terrainCorrection(actor,action,action==='history'?{version:body.version,reference:body.reference,offset:body.offset}:body.input,source,hash);
    if(result?.status!==200||result.ok!==true)return serviceResult(res,result);
    const confirmed=await actorFor(oldToken);
    if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
    const key={history:'history',propose:'proposal',decide:'decision',approved:'approved',preview:'preview',publish:'publication'}[action];
    return send(res,200,{ok:true,[key]:result[key]});
   }
   if(req.url===terrainSubmitPath||req.url===terrainReviewPath||req.url===terrainDossierPath){
    const submit=req.url===terrainSubmitPath,dossier=req.url===terrainDossierPath;
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    if(actor.role!==(submit?'coach':'admin'))return send(res,403,{ok:false});
    const body=await json(req);
    const expected=submit?['expectedAccount','report']:dossier?['expectedAccount','version','reference']:['expectedAccount','offset'];
    if(Object.keys(body).length!==expected.length||expected.some(k=>!Object.hasOwn(body,k)))return send(res,400,{ok:false});
    if(body.expectedAccount!==actor.id)return send(res,409,{ok:false});
    const source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const hash=createHash('sha256').update(oldToken,'utf8').digest('hex');
    const result=await (submit?terrainSubmit:dossier?terrainDossier:terrainReview)(actor,submit?body.report:dossier?{version:body.version,reference:body.reference}:{offset:body.offset},source,hash);
    if(result?.status!==200||result.ok!==true)return serviceResult(res,result);
    const confirmed=await actorFor(oldToken);
    if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
    return send(res,200,submit?{ok:true,receipt:result.receipt}:dossier?{ok:true,dossier:result.dossier}:{ok:true,review:result.review});
   }
   if(req.url===diagnosticsPath){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const body=await json(req),source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const result=await adminDiagnostics(actor,body,source);
    const confirmed=await actorFor(oldToken);
    if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
    if(result.status!==200)return serviceResult(res,result);
    return send(res,200,{ok:true,diagnostics:result.diagnostics});
   }
   if(req.url===testPath){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const body=await json(req),source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const result=await adminGeneratorTest(actor,body,source);
    const confirmed=await actorFor(oldToken);
    if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
    if(result.status!==200)return serviceResult(res,result);
    return send(res,200,{ok:true,report:result.report});
   }
   if(req.url===statisticsPath){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const body=await json(req),source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const result=await adminStatistics(actor,body,source);
    const confirmed=await actorFor(oldToken);
    if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
    if(result.status!==200)return serviceResult(res,result);
    return send(res,200,{ok:true,statistics:result.statistics});
   }
   if(req.url===journalPath){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const body=await json(req),source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const result=await adminJournal(actor,body,source);
    const confirmed=await actorFor(oldToken);
    if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
    if(result.status!==200)return serviceResult(res,result);
    return send(res,200,{ok:true,journal:result.journal});
   }
   if(req.url===accountActionPath){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const body=await json(req),source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const result=await adminAccountAction(actor,body,source,createHash('sha256').update(oldToken,'utf8').digest('hex'));
    if(result.status!==200)return serviceResult(res,result);
    return send(res,200,{ok:true,action:result.action});
   }
   if(req.url===accountsPath){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const body=await json(req),source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const result=await adminAccounts(actor,body,source);
    const confirmed=await actorFor(oldToken);
    if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
    if(result.status!==200)return serviceResult(res,result);
    return send(res,200,{ok:true,accounts:result.accounts});
   }
   if(req.url===overviewPath){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const result=await adminOverview(actor,source);
    const confirmed=await actorFor(oldToken);
    if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
    if(result.status!==200)return serviceResult(res,result);
    return send(res,200,{ok:true,overview:result.overview});
   }
   if(req.url==='/api/session'){
    const actor=await actorFor(oldToken);
    return actor?send(res,200,{ok:true,account:{id:actor.id,role:actor.role},...((actor.role==='coach'&&terrainSubmit)||(actor.role==='admin'&&terrainReview)?{terrainReports:true}:{}),...(actor.role==='admin'&&terrainCorrection?{terrainCorrections:true}:{}),...(actor.role==='admin'&&terrainPublication?{terrainPublication:true}:{}),...(actor.role==='admin'&&terrainSafety?{terrainSafety:true}:{})}):send(res,401,{ok:false});
   }
   if(legal&&req.url==='/api/legal/documents'){
    const actor=await actorFor(oldToken);
    const result=await legal.documents(actor);
    if(actor){const confirmed=await actorFor(oldToken);if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});}
    if(result.status!==200)return serviceResult(res,result);
    return send(res,200,{ok:true,documents:result.documents});
   }
   if(legalPaths.has(req.url)){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const action=legalPaths.get(req.url),body=await json(req,action==='draft'?280000:MAX_BODY),source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const result=await legal.execute(actor,createHash('sha256').update(oldToken,'utf8').digest('hex'),action,body,source);
    if(result.status!==200)return serviceResult(res,result);
    if(action==='history'||action.startsWith('rights-')||action==='personal-export'){const confirmed=await actorFor(oldToken);if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});}
    const {status,...payload}=result;return send(res,200,payload);
   }
   if(cataloguePaths.has(req.url)){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const result=await catalogue.read(actor,cataloguePaths.get(req.url));
    if(result?.status!==200||result.ok!==true)return serviceResult(res,result);
    return send(res,200,{ok:true,catalogue:result.catalogue});
   }
   if(attendancePaths.has(req.url)){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    if(actor.role!=='coach')return send(res,403,{ok:false});
    const body=await json(req,260000),source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const result=await privateAttendance(actor,attendancePaths.get(req.url),body,source,createHash('sha256').update(oldToken,'utf8').digest('hex'));
    if(result.status===200||(result.status===409&&result.register)){
     const confirmed=await actorFor(oldToken);
     if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
     return send(res,result.status,{ok:result.ok,register:result.register});
    }
    return serviceResult(res,result);
   }
   if(privateDraftPaths.has(req.url)){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const body=await json(req);
    const source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const action=privateDraftPaths.get(req.url);
    const result=await privateTaisoDrafts(actor,action,body,source,createHash('sha256').update(oldToken,'utf8').digest('hex'));
    if(result.status!==200)return serviceResult(res,result);
    if(action==='list'||action==='read'||action==='pdf'){
     const confirmed=await actorFor(oldToken);
     if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
    }
    const {status,...payload}=result;
    return send(res,200,payload);
   }
   if(req.url===candidatesPath||req.url===draftPath){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const body=await json(req);
    const source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const result=await (req.url===draftPath?taisoDraft:taisoCandidates)(actor,body,source);
    const confirmed=await actorFor(oldToken);
    if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
    if(result.status!==200)return serviceResult(res,result);
    return send(res,200,req.url===draftPath?{ok:true,draft:result.draft}:{ok:true,selection:result.selection});
   }
   if(req.url===historyPath||req.url===restorePath){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const body=await json(req);
    const source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const sessionHash=createHash('sha256').update(oldToken,'utf8').digest('hex');
    const result=await (req.url===historyPath?catalogueHistory:catalogueRestore)(actor,body,source,sessionHash);
    if(req.url===historyPath){
     const confirmed=await actorFor(oldToken);
     if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
    }
    if(result.status!==200)return serviceResult(res,result);
    return send(res,200,req.url===historyPath?{ok:true,history:result.history}:{ok:true,restoration:result.restoration});
   }
   if(req.url===importPath||req.url===publishPath){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const source=await sourceId(req);
    if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
    const body=await json(req,8*1024*1024);
    const sessionHash=createHash('sha256').update(oldToken,'utf8').digest('hex');
    const result=await (req.url===publishPath?cataloguePublish:catalogueImport)(actor,body,source,sessionHash);
    // Publication is already committed atomically if successful. Do not mask
    // an acknowledged commit by checking a subsequently expired session.
    if(req.url===publishPath){
     if(result.status!==200)return serviceResult(res,result);
     return send(res,200,{ok:true,publication:result.publication});
    }
    const confirmed=await actorFor(oldToken);
    if(!confirmed||confirmed.id!==actor.id||confirmed.role!==actor.role)return send(res,401,{ok:false});
    if(result.status!==200)return serviceResult(res,result);
    return send(res,200,{ok:true,analysis:result.analysis});
   }
   const body=await json(req);
   if(catalogueDetailPaths.has(req.url)){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const result=await catalogue.detail(actor,catalogueDetailPaths.get(req.url),{version:body.version,reference:body.reference});
    if(result?.status===404)return send(res,404,{ok:false});
    if(result?.status!==200||result.ok!==true)return serviceResult(res,result);
    return send(res,200,{ok:true,exercise:result.exercise});
   }
   if(catalogueSearchPaths.has(req.url)){
    const actor=await actorFor(oldToken);
    if(!actor)return send(res,401,{ok:false});
    const result=await catalogue.search(actor,catalogueSearchPaths.get(req.url),{version:body.version,query:body.query,family:body.family,offset:body.offset,category:body.category,level:body.level,filters:body.filters,sort:body.sort});
    if(result?.status!==200||result.ok!==true)return serviceResult(res,result);
    return send(res,200,{ok:true,results:result.results});
   }
   if(req.url==='/api/logout'){
    if(await actorFor(oldToken))await sessions.revoke(oldToken);
    return send(res,200,{ok:true},{'Set-Cookie':cookie('',0)});
   }
   const source=await sourceId(req);
   if(typeof source!=='string'||!source.trim()||source.length>256)throw Error('Source indisponible');
   if(req.url==='/api/login'){
    const result=await loginService.login({email:body.email,password:body.password,sourceId:source,...(app==='admin'?{mfaCode:body.mfaCode}:{})});
    if(result?.ok!==true)return serviceResult(res,result);
    if(result.status!==200||typeof result.token!=='string'||!TOKEN.test(result.token)||!Number.isSafeInteger(result.expiresAt))throw Error('Session invalide');
    try{
     const actor=await actorFor(result.token),age=Math.floor((result.expiresAt-now())/1000);
     if(!actor||!Number.isSafeInteger(age)||age<=0||age>30*86400)throw Error('Session invalide');
     if(oldToken&&oldToken!==result.token&&await actorFor(oldToken))await sessions.revoke(oldToken);
     return send(res,200,{ok:true,account:{id:actor.id,role:actor.role}},{'Set-Cookie':cookie(result.token,age)});
    }catch(e){try{await sessions.revoke(result.token);}catch(_){}throw e;}
   }
   switch(req.url){
    case '/api/register':return serviceResult(res,await registration.register({email:body.email,password:body.password,role:body.role},source));
    case '/api/verify-email':return serviceResult(res,await verification.verify(body.token,source));
    case '/api/resend-verification':return serviceResult(res,await resend.resend(body.email,source));
    case '/api/password-reset/request':return serviceResult(res,await passwordReset.request(body.email,source));
    case '/api/password-reset/confirm':return serviceResult(res,await passwordReset.confirm({token:body.token,password:body.password},source));
   }
  }catch(e){
   if(!res.headersSent)send(res,e instanceof HttpError?e.status:503,{ok:false},e instanceof HttpError&&e.status===413?{Connection:'close'}:{});
   else res.destroy();
  }
 };
}
module.exports=Object.freeze({createAuthHttpHandler});
