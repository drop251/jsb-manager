// Browser authentication transport. No storage of credentials or tokens.
// Host this module on the same HTTPS origin as the app and its API.
export function createAuthClient({origin,fetchImpl,locks,allowedRoles}={}){
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.origin!==origin||typeof fetchImpl!=='function'||!Array.isArray(allowedRoles)||!allowedRoles.length||allowedRoles.some(r=>typeof r!=='string'||!r))throw TypeError('Configuration client invalide');
 const roles=new Set(allowedRoles);
 function account(value){
  if(!value||typeof value.id!=='string'||!value.id||!roles.has(value.role))throw Error('Identité serveur invalide');
  return Object.freeze({id:value.id,role:value.role});
 }
 async function request(path,body){
  // With mode same-origin, a no-referrer policy can serialize Origin as null
  // on POST (notably WebKit). Keep the strict server origin check; send only
  // the origin root as the referrer for same-origin mutations.
  const response=await fetchImpl(origin+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',mode:'same-origin',referrer:origin+'/',referrerPolicy:body===undefined?'no-referrer':'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(!response||!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')||''))throw Error('API indisponible');
  const data=await response.json();
  if(!data||typeof data.ok!=='boolean'||data.ok!==(response.status===200||response.status===202))throw Error('Réponse API invalide');
  return {status:response.status,data};
 }
 async function session(){
  const r=await request('/api/session');
  if(r.status===401)return Object.freeze({state:'signed-out'});
  if(r.status!==200)throw Error('Session indisponible');
  return Object.freeze({state:'signed-in',account:account(r.data.account),...(r.data.terrainReports===true?{terrainReports:true}:{}),...(r.data.terrainCorrections===true?{terrainCorrections:true}:{}),...(r.data.terrainPublication===true?{terrainPublication:true}:{}),...(r.data.terrainSafety===true?{terrainSafety:true}:{})});
 }
 // Web Locks serialize cooperating tabs on this origin. Unsupported browsers
 // must not silently bypass the lock. Server-side race protection is still required.
 async function exclusive(fn){
  if(!locks||typeof locks.request!=='function')throw Error('Navigateur non compatible avec le verrouillage de session');
  return locks.request('jsb-auth-transition-v1',{mode:'exclusive'},fn);
 }
 async function login({email,password,mfaCode}={}){
  return exclusive(async()=>{
   const r=await request('/api/login',{email,password,...(typeof mfaCode==='string'?{mfaCode}:{})});
   if(r.status===401||r.status===429)return Object.freeze({ok:false,status:r.status});
   if(r.status!==200)throw Error('Connexion indisponible');
   const expected=account(r.data.account),actual=await session();
   if(actual.state!=='signed-in'||actual.account.id!==expected.id||actual.account.role!==expected.role)throw Error('Session non confirmée');
   return Object.freeze({ok:true,account:actual.account});
  });
 }
 async function logout(){
  return exclusive(async()=>{
   const r=await request('/api/logout',{});
   if(r.status!==200)throw Error('Déconnexion indisponible');
   if((await session()).state!=='signed-out')throw Error('Déconnexion non confirmée');
   return Object.freeze({ok:true});
  });
 }
 // Only the public client exposes account lifecycle operations. The backend
 // remains authoritative and the admin origin has no matching routes.
 async function catalogue(discipline){
  if(!['judo','taiso'].includes(discipline))throw TypeError('Discipline invalide');
  const r=await request('/api/catalogue/'+discipline);
  if(r.status!==200)throw Error('Catalogue indisponible');
  const c=r.data.catalogue;
  if(!c||c.discipline!==discipline||!['published','unpublished'].includes(c.state)||!Number.isSafeInteger(c.count)||c.count<0||!Array.isArray(c.families)||c.families.some(f=>typeof f.family!=='string'||!Number.isSafeInteger(f.count)||f.count<1)||c.families.reduce((n,f)=>n+f.count,0)!==c.count)throw Error('Catalogue invalide');
  if(c.state==='unpublished'&&(c.version!==null||c.publishedAt!==null||c.count!==0))throw Error('Etat catalogue invalide');
  if(c.state==='published'&&(typeof c.version!=='string'||!Number.isSafeInteger(c.publishedAt)))throw Error('Version invalide');
  if(c.facets!==undefined&&(!Array.isArray(c.facets)||c.facets.some(f=>!f||!['subfamily','equipment','moment','format','sheetType','classification',...(discipline==='judo'?['opposition','pedagogicalRole']:['targetMuscles'])].includes(f.field)||typeof f.value!=='string'||!f.value.trim()||f.value.length>120||!Number.isSafeInteger(f.count)||f.count<1||f.count>c.count)))throw Error('Filtres du catalogue invalides');
  return c;
 }
 async function searchCatalogue(discipline,{version,query='',family='',offset=0,category='',level='',filters={},sort='name'}={}){
  if(!['judo','taiso'].includes(discipline))throw TypeError('Discipline invalide');
  const r=await request('/api/catalogue/'+discipline+'/search',{version,query,family,offset,...(category!==''?{category}:{}),...(level!==''?{level}:{}),...(Object.keys(filters).length?{filters}:{}),...(sort!=='name'?{sort}:{})});
  if(r.status===409)return {state:'version-changed'};
  if(r.status!==200)throw Error('Recherche indisponible');
  const v=r.data.results;
  if(!v||v.discipline!==discipline||v.version!==version||v.offset!==offset||!Number.isSafeInteger(v.total)||v.total<0||!Array.isArray(v.items)||v.items.length!==Math.min(30,Math.max(0,v.total-offset))||v.items.some(i=>!i||typeof i.reference!=='string'||typeof i.name!=='string'||typeof i.family!=='string'))throw Error('Résultats invalides');
  return {state:'ready',...v};
 }
 async function exerciseDetail(discipline,{version,reference}={}){
  if(!['judo','taiso'].includes(discipline))throw TypeError('Discipline invalide');
  const r=await request('/api/catalogue/'+discipline+'/detail',{version,reference});
  if(r.status===409)return {state:'version-changed'};
  if(r.status===404)return {state:'not-found'};
  if(r.status!==200)throw Error('Fiche indisponible');
  const e=r.data.exercise;
  if(!e||e.discipline!==discipline||e.version!==version||e.reference!==reference||typeof e.name!=='string'||typeof e.family!=='string'||!['complete','summary'].includes(e.state))throw Error('Fiche invalide');
  if(e.state==='summary'&&e.details!==null)throw Error('Fiche invalide');
  if(e.state==='complete'){
   const keys=['safety','dosage','successCriteria','level','subgroup','equipment','moment','easier','harder','accessibility','inspiration','format',...(discipline==='judo'?['competence','pedagogicalRole','prerequisites','opposition','organization','blockDuration']:['targetMuscles'])];
   const extra=['executionDescription','subfamily','classification','sheetType','objective','tagsText','contractVersion','dosageMode','effortSeconds','repetitions','restrictions',...(discipline==='judo'?['ageCategory','grade','repetitionsMax']:[])];
   if(!e.details||typeof e.details!=='object'||Array.isArray(e.details)||Object.keys(e.details).some(k=>!keys.includes(k)&&!extra.includes(k)&&k!=='tags')||keys.some(k=>!Object.hasOwn(e.details,k)||typeof e.details[k]!=='string'||!e.details[k].trim()||e.details[k].length>1800)||extra.some(k=>Object.hasOwn(e.details,k)&&(typeof e.details[k]!=='string'||!e.details[k].trim()||e.details[k].length>1800))||(Object.hasOwn(e.details,'tags')&&(!Array.isArray(e.details.tags)||e.details.tags.length>50||e.details.tags.some(v=>typeof v!=='string'||!v.trim()||v.length>120))))throw Error('Contenu pédagogique invalide');
  }
  return e;
 }
 async function legalDocuments(expectedAccount){
  async function load(){
   const r=await request('/api/legal/documents');
   if(r.status!==200||!Array.isArray(r.data.documents)||r.data.documents.length>2||r.data.documents.some(d=>!d||!['cgu','privacy'].includes(d.type)||!Number.isSafeInteger(d.version)||d.version<1||typeof d.hash!=='string'||!/^[a-f0-9]{64}$/.test(d.hash)||typeof d.body!=='string'||!Number.isSafeInteger(d.effectiveAt)))throw Error('Documents juridiques indisponibles');
   return r.data.documents;
  }
  if(!expectedAccount)return (await load()).map(d=>({...d,kind:null,recordedAt:null}));
  return exclusive(async()=>{
   const before=await session();if(before.state!=='signed-in'||before.account.id!==expectedAccount)throw Error('Compte modifié');
   const docs=await load(),after=await session();
   if(after.state!=='signed-in'||after.account.id!==expectedAccount||after.account.role!==before.account.role)throw Error('Compte modifié');
   return docs;
  });
 }
 async function legalAction(action,expectedAccount,body){
  const admin=roles.size===1&&roles.has('admin');
  if(!(admin?['draft','history','publish','rights-queue','rights-update']:['record','rights-submit','rights-mine','personal-export']).includes(action)||typeof expectedAccount!=='string')throw TypeError('Action juridique invalide');
  return exclusive(async()=>{
   const before=await session();if(before.state!=='signed-in'||before.account.id!==expectedAccount)return {state:'account-changed'};
   const r=await request((admin?'/api/admin/legal/':'/api/legal/')+action,{...body,expectedAccount});
   const after=await session();if(after.state!=='signed-in'||after.account.id!==expectedAccount||after.account.role!==before.account.role)return {state:'account-changed'};
   if(r.status===409)return {state:'version-changed'};
   if(r.status===429)return {state:'rate-limited'};
   if(r.status!==200)throw Error('Action juridique refusée');
   return {state:'ready',...r.data};
  });
 }
 async function terrainAction(expectedAccount,body){
  const admin=roles.size===1&&roles.has('admin'),role=admin?'admin':'coach';
  if(typeof expectedAccount!=='string'||!expectedAccount)throw TypeError('Compte attendu requis');
  return exclusive(async()=>{
   const before=await session();
   if(before.state!=='signed-in'||before.account.id!==expectedAccount||before.account.role!==role)return {state:'account-changed'};
   if(before.terrainReports!==true)return {state:'unavailable'};
   const dossier=admin&&body.action==='dossier';
   const r=await request(admin?(dossier?'/api/admin/terrain/dossier':'/api/admin/terrain/review'):'/api/terrain/submit',{expectedAccount,...(admin?(dossier?{version:body.version,reference:body.reference}:{offset:body.offset}):{report:body.report})});
   const after=await session();
   if(after.state!=='signed-in'||after.account.id!==expectedAccount||after.account.role!==role)return {state:'account-changed'};
   if(r.status===429)return {state:'rate-limited'};
   if(r.status===409)return {state:'conflict'};
   if(r.status===400)return {state:'invalid'};
   if([403,404].includes(r.status))return {state:'unavailable'};
   if(r.status!==200)throw Error('Retour non confirmé');
   if(dossier){
    const d=r.data.dossier,a=d?.assessment;
    if(!a||a.schema!=='JSB-PEDAGOGY-1'||a.discipline!=='taiso'||a.version!==body.version||a.reference!==body.reference||a.publishable!==false||a.requiresAdminDecision!==true||typeof d.name!=='string'||typeof d.family!=='string'||!Array.isArray(d.sources)||!Array.isArray(a.technical?.errors)||!Array.isArray(a.terrain?.groups)||!Array.isArray(a.terrain?.suggestions))throw Error('Dossier pédagogique invalide');
    return {state:'ready',dossier:d};
   }
   if(admin){
    const q=r.data.review;
    if(!q||q.offset!==body.offset||!Array.isArray(q.items)||q.items.length>30)throw Error('Revue invalide');
    return {state:'ready',review:q};
   }
   if(r.data.receipt?.submissionId!==body.report.submissionId||r.data.receipt.state!=='transmitted')throw Error('Accusé de réception invalide');
   return {state:'ready',receipt:r.data.receipt};
  });
 }
 async function terrainSafety(expectedAccount,action,input){
  if(roles.size!==1||!roles.has('admin')||!['list','maintain','reassess','history'].includes(action)||typeof expectedAccount!=='string'||!expectedAccount)throw TypeError('Revue sécurité administrative invalide');
  return exclusive(async()=>{
   const before=await session();
   if(before.state!=='signed-in'||before.account.id!==expectedAccount||before.account.role!=='admin')return {state:'account-changed'};
   if(before.terrainSafety!==true||(['reassess','history'].includes(action)&&before.terrainCorrections!==true))return {state:'unavailable'};
   const r=await request('/api/admin/terrain/safety/'+action,{expectedAccount,input});
   const after=await session();
   if(after.state!=='signed-in'||after.account.id!==expectedAccount||after.account.role!=='admin')return {state:'account-changed'};
   if(r.status===429)return {state:'rate-limited'};
   if(r.status===409)return {state:'conflict'};
   if(r.status===400)return {state:'invalid'};
   if([403,404].includes(r.status))return {state:'unavailable'};
   if(r.status!==200)throw Error('Revue de sécurité non confirmée');
   const key={list:'safety',maintain:'review',reassess:'reassessment',history:'history'}[action],v=r.data[key];
   if(!v||v.publishable!==false)throw Error('Réponse sécurité invalide');
   if(action==='list'){
    if(v.offset!==input.offset||typeof v.hasMore!=='boolean'||!Array.isArray(v.items)||v.items.length>30||v.items.some(i=>typeof i.name!=='string'||typeof i.version!=='string'||typeof i.reference!=='string'||!Number.isSafeInteger(i.revision)||i.revision<1||!['review-required','hold-maintained'].includes(i.state)||!(i.reason===null||typeof i.reason==='string')))throw Error('Registre sécurité invalide');
   }else if(action==='maintain'){
    if(v.version!==input.version||v.reference!==input.reference||v.revision!==input.revision||v.state!=='hold-maintained')throw Error('Décision sécurité incohérente');
   }else if(action==='reassess'){
    if(v.id!==input.id||v.schema!=='JSB-SAFETY-REASSESSMENT-1'||v.hold?.version!==input.version||v.reference!==input.reference||v.hold?.revision!==input.review.holdRevision||v.candidateHash!==input.review.candidateHash||v.generation!==input.selection.expectedGeneration||v.scientificValidation!==false||v.clearanceAuthorized!==false||!['hold-review-incomplete','ready-for-independent-review'].includes(v.state)||!Array.isArray(v.blockers))throw Error('Dossier de réévaluation incohérent');
   }else if(v.version!==input.version||v.reference!==input.reference||v.offset!==input.offset||typeof v.hasMore!=='boolean'||!Array.isArray(v.items)||v.items.length>10||!Number.isSafeInteger(v.holdRevision)||v.items.some(i=>typeof i.current!=='boolean'||i.dossier?.publishable!==false||i.dossier?.clearanceAuthorized!==false||i.dossier?.scientificValidation!==false))throw Error('Historique de réévaluation invalide');
   return {state:'ready',[key]:v};
  });
 }
 async function terrainCorrection(expectedAccount,action,input){
  if(roles.size!==1||!roles.has('admin')||!['propose','decide','history','approved','preview','publish'].includes(action)||typeof expectedAccount!=='string'||!expectedAccount)throw TypeError('Correction administrative invalide');
  return exclusive(async()=>{
   const before=await session();
   if(before.state!=='signed-in'||before.account.id!==expectedAccount||before.account.role!=='admin')return {state:'account-changed'};
   if(before.terrainCorrections!==true||(action==='publish'&&before.terrainPublication!==true))return {state:'unavailable'};
   const r=await request('/api/admin/terrain/corrections/'+action,action==='history'?{expectedAccount,version:input.version,reference:input.reference,offset:input.offset}:{expectedAccount,input});
   const after=await session();
   if(after.state!=='signed-in'||after.account.id!==expectedAccount||after.account.role!=='admin')return {state:'account-changed'};
   if(r.status===429)return {state:'rate-limited'};
   if(r.status===409)return {state:'conflict'};
   if(r.status===400)return {state:'invalid'};
   if([403,404].includes(r.status))return {state:'unavailable'};
   if(r.status!==200)throw Error('Correction non confirmée');
   const key={history:'history',propose:'proposal',decide:'decision',approved:'approved',preview:'preview',publish:'publication'}[action],value=r.data[key];
   if(!value||(action!=='publish'&&value.publishable!==false))throw Error('Réponse de correction invalide');
   if(action==='history'){
    if(value.version!==input.version||value.reference!==input.reference||value.offset!==input.offset||!Array.isArray(value.items)||value.items.length>30)throw Error('Historique invalide');
   }else if(action==='approved'){
    if(value.offset!==input.offset||!Array.isArray(value.items)||value.items.length>30||typeof value.hasMore!=='boolean'||!Number.isSafeInteger(value.count)||value.count<0||
       !(value.baseVersion===null&&value.generation===null&&value.count===0&&value.items.length===0||typeof value.baseVersion==='string'&&typeof value.generation==='string'&&/^[1-9][0-9]{0,18}$/.test(value.generation)))throw Error('Liste approuvée invalide');
   }else if(action==='preview'){
    if(value.schema!=='JSB-CORRECTION-PREVIEW-1'||value.baseVersion!==input.baseVersion||value.targetVersion!==input.targetVersion||value.generation!==input.expectedGeneration||!Number.isSafeInteger(value.count)||value.count<1||!/^[a-f0-9]{64}$/.test(value.hash)||value.structuralValidation!==true||value.scientificValidation!==false||typeof value.publicationAuthorized!=='boolean'||typeof value.safetyHold!=='boolean'||(value.safetyHold&&value.publicationAuthorized)||!Array.isArray(value.changes)||value.changes.length!==input.proposalIds.length||new Set(value.changes.map(c=>c.id)).size!==input.proposalIds.length||value.changes.some(c=>!input.proposalIds.includes(c.id)))throw Error('Simulation incohérente');
   }else if(action==='publish'){
    if(value.discipline!=='taiso'||value.version!==input.targetVersion||value.previousVersion!==input.baseVersion||value.hash!==input.expectedHash||value.generation!==(BigInt(input.expectedGeneration)+1n).toString()||value.correctionCount!==input.proposalIds.length||!Number.isSafeInteger(value.count)||value.count<1)throw Error('Publication non confirmée');
   }else if(value.id!==input.id||value.state!==(action==='propose'?'pending-review':input.decision))throw Error('Décision incohérente');
   return {state:'ready',[key]:value};
  });
 }
 const api={session,login,logout,catalogue,searchCatalogue,exerciseDetail,legalDocuments,legalAction,terrainAction,...(roles.size===1&&roles.has('admin')?{terrainCorrection,terrainSafety}:{})};
 if(roles.size===2&&roles.has('coach')&&roles.has('individual')){
  async function taisoCandidates({version,generation,criteria}={}){
   const r=await request('/api/generator/taiso/candidates',{version,generation,criteria});
   if(r.status===409)return {state:'version-changed'};
   if(r.status===429)return {state:'rate-limited'};
   if(r.status!==200)throw Error('Sélection indisponible');
   const v=r.data.selection;
   if(!v||v.discipline!=='taiso'||v.version!==version||v.generation!==generation||
     !Number.isSafeInteger(v.total)||v.total<0||!Number.isSafeInteger(v.excluded)||v.excluded<0||
     v.total+v.excluded>2000||!Array.isArray(v.items)||v.items.length!==Math.min(v.total,30)||
     v.items.some(i=>!i||['reference','name','family','dosage'].some(k=>typeof i[k]!=='string'||!i[k].trim())))throw Error('Sélection invalide');
   return {state:'ready',...v};
  }
  async function taisoDraft({version,generation,criteria,minutes,seed,objective='',format='Séries classiques',organization,edits=[],startEmpty=false}={}){
   const r=await request('/api/generator/taiso/draft',{version,generation,criteria,minutes,seed,objective,format,organization,edits,...(startEmpty!==false?{startEmpty}:{})});
   if(r.status===409)return {state:'version-changed'};
   if(r.status===429)return {state:'rate-limited'};
   if(r.status!==200)throw Error('Proposition indisponible');
   return checkedDraft(r.data.draft,{version,generation,criteria,minutes,seed,format,edits,startEmpty});
  }
  function checkedDraft(d,{version,generation,criteria,minutes,seed,format='Séries classiques',edits=[],startEmpty=false}={}){
   const integer=n=>Number.isSafeInteger(n)&&n>=0;
   if(!d||d.discipline!=='taiso'||d.version!==version||d.generation!==generation||d.minutes!==minutes||d.mode!==criteria.mode||d.seed!==seed||d.format!==format||(d.startEmpty??false)!==startEmpty||(d.editCount??0)!==edits.length||typeof d.organizationPending!=='boolean'||d.requiresCoachReview!==true||
    !integer(d.candidateCount)||!integer(d.excludedCount)||d.candidateCount+d.excludedCount>2000||
    !Array.isArray(d.missing)||d.missing.some(x=>typeof x!=='string')||!Array.isArray(d.phases)||d.phases.length!==5||
    d.phases.some(p=>!p||(p.canAdd!==undefined&&typeof p.canAdd!=='boolean')||(p.alternatives!==undefined&&(!Array.isArray(p.alternatives)||p.alternatives.length>12||p.alternatives.some(a=>!a||typeof a.reference!=='string'||typeof a.name!=='string')))||typeof p.name!=='string'||!integer(p.minutes)||!integer(p.unallocatedMinutes)||!Array.isArray(p.exercises)||!Array.isArray(p.blocks)||p.blocks.some(b=>!b||typeof b.name!=='string'||!integer(b.minutes)||!Array.isArray(b.references)||b.references.some(r=>typeof r!=='string'||!p.exercises.some(e=>e.reference===r))||(b.alternatives!==undefined&&(!Array.isArray(b.alternatives)||b.alternatives.length>12||b.alternatives.some(a=>!a||typeof a.reference!=='string'||typeof a.name!=='string')))||!b.organization||!['pending','incomplete','budgeted'].includes(b.organization.state)||b.organization.budgetSeconds!==b.minutes*60||!Array.isArray(b.organization.issues)||(b.organization.plannedSeconds===null?b.organization.remainingSeconds!==null:(!integer(b.organization.plannedSeconds)||b.organization.remainingSeconds!==b.organization.budgetSeconds-b.organization.plannedSeconds)))||
     p.exercises.some(e=>!e||['reference','name','family','dosage','safety'].some(k=>typeof e[k]!=='string'||!e[k].trim())||!integer(e.allocationMinutes)||e.allocationMinutes<1||e.prescription?.mode!==d.mode||
      (d.mode==='Durée'?(!integer(e.prescription.effortSeconds)||e.prescription.effortSeconds<1||e.prescription.effortSeconds>7200):(!integer(e.prescription.repetitions)||e.prescription.repetitions<1||e.prescription.repetitions>10000)))||
     p.exercises.reduce((n,e)=>n+e.allocationMinutes,0)+p.unallocatedMinutes!==p.minutes)||
    d.phases.reduce((n,p)=>n+p.minutes,0)!==minutes)throw Error('Proposition invalide');
   return {state:'ready',...d};
  }
  function draftMetadata(d){
   if(!d||typeof d.id!=='string'||!/^[a-f0-9]{32}$/.test(d.id)||!Number.isSafeInteger(d.revision)||d.revision<1||typeof d.title!=='string'||!d.title.trim()||d.title.length>120||typeof d.version!=='string'||typeof d.generation!=='string'||!Number.isSafeInteger(Number(d.createdAt))||!Number.isSafeInteger(Number(d.updatedAt)))throw Error('Brouillon invalide');
   return d;
  }
  async function privateTaisoDraft(action,expectedAccount,body={}){
   if(!['list','read','save','delete','validate','pdf'].includes(action)||typeof expectedAccount!=='string'||!expectedAccount)throw TypeError('Opération privée invalide');
   return exclusive(async()=>{
    const before=await session();
    if(before.state!=='signed-in'||before.account.id!==expectedAccount)return {state:'account-changed'};
    const r=await request('/api/private/taiso/drafts/'+action,{...body,expectedAccount});
    const after=await session();
    if(after.state!=='signed-in'||after.account.id!==expectedAccount||after.account.role!==before.account.role)return {state:'account-changed'};
    if(r.status===409)return {state:'conflict'};
    if(r.status===429)return {state:'rate-limited'};
    if(r.status!==200)throw Error('Brouillon indisponible');
    if(action==='list'){
     if(!Array.isArray(r.data.items)||r.data.items.length>30||!Number.isSafeInteger(r.data.total)||r.data.total<0||r.data.offset!==(body.offset??0))throw Error('Liste invalide');
     return {state:'ready',items:r.data.items.map(draftMetadata),total:r.data.total,offset:r.data.offset};
    }
    if(action==='read'){
     const d=draftMetadata(r.data.draft),q=d.settings;
     if(d.id!==body.id||typeof d.stale!=='boolean'||!q||!q.criteria||q.version!==d.version||q.generation!==d.generation)throw Error('Brouillon invalide');
     return {state:'ready',draft:{...d,snapshot:checkedDraft(d.snapshot,q)}};
    }
    if(action==='save'||action==='validate'){
     const saved=draftMetadata(r.data.saved);
     if(body.id&&(saved.id!==body.id||saved.revision!==body.revision+1))throw Error('Sauvegarde incohérente');
     return {state:'ready',saved};
    }
    if(action==='pdf'){
     if(r.data.revision!==body.revision||typeof r.data.pdf!=='string'||r.data.pdf.length>5600000||!r.data.pdf.startsWith('JVBERi0'))throw Error('PDF invalide');
     return {state:'ready',pdf:r.data.pdf};
    }
    if(r.data.deleted!==body.id)throw Error('Suppression incohérente');
    return {state:'ready',deleted:r.data.deleted};
   });
  }
  async function action(path,body,expected){
   return exclusive(async()=>{
    const r=await request(path,body);
    if(r.status===expected)return Object.freeze({ok:true,status:r.status});
    if([400,429].includes(r.status))return Object.freeze({ok:false,status:r.status});
    throw Error('Service indisponible');
   });
  }
  async function privateAttendance(action,expectedAccount,body={}){
   if(!['read','save'].includes(action)||typeof expectedAccount!=='string'||!expectedAccount)throw TypeError('Opération Présences invalide');
   return exclusive(async()=>{
    const before=await session();
    if(before.state!=='signed-in'||before.account.id!==expectedAccount||before.account.role!=='coach')return {state:'account-changed'};
    const r=await request('/api/private/attendance/'+action,{...body,expectedAccount});
    const after=await session();
    if(after.state!=='signed-in'||after.account.id!==expectedAccount||after.account.role!=='coach')return {state:'account-changed'};
    if(r.status===429)return {state:'rate-limited'};
    if(![200,409].includes(r.status)||!r.data.register||!Number.isSafeInteger(r.data.register.revision)||r.data.register.revision<0)throw Error('Registre indisponible');
    return {state:r.status===409?'conflict':'ready',register:r.data.register};
   });
  }
  Object.assign(api,{
   privateAttendance,taisoCandidates,taisoDraft,privateTaisoDraft,
   register:({email,password,role}={})=>{
    if(!roles.has(role))return Promise.resolve(Object.freeze({ok:false,status:400}));
    return action('/api/register',{email,password,role},202);
   },
   verifyEmail:token=>action('/api/verify-email',{token},200),
   resendVerification:email=>action('/api/resend-verification',{email},202),
   requestReset:email=>action('/api/password-reset/request',{email},202),
   confirmReset:({token,password}={})=>action('/api/password-reset/confirm',{token,password},200)
  });
 }
 return Object.freeze(api);
}
