// Pure offline creation contract. No authentication or storage is provided here.
// A local draft has no server ID or revision; the server must replay all edits
// against the exact published catalogue before creating an independent draft.
const SCHEMA='JSB-TAISO-OFFLINE-NEW-1';
const PHASES=['Mobilité','Échauffement','Corps de séance','Retour au calme','Étirements'];
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const settingsKeys=['version','generation','criteria','minutes','seed','objective','format','organization','startEmpty','edits'];
const validSettings=s=>s&&Object.keys(s).every(k=>settingsKeys.includes(k))&&s.startEmpty===true&&str(s.version,80)&&typeof s.generation==='string'&&/^[1-9][0-9]{0,18}$/.test(s.generation)&&[45,60,75,90].includes(s.minutes)&&int(s.seed,1,2147483646)&&str(s.format,40)&&s.criteria&&['Durée','Répétitions'].includes(s.criteria.mode)&&(s.edits===undefined||Array.isArray(s.edits)&&s.edits.length===0);
function choices(list,mode){
 const out=(list||[]).filter(x=>x.offline&&x.reference===x.offline.reference).slice(0,3).map(x=>structuredClone(x.offline));
 if(new Set(out.map(e=>e.reference)).size!==out.length||out.some(e=>!str(e.reference,80)||!str(e.name,250)||!str(e.dosage,1800)||!str(e.safety,1800)||e.prescription?.mode!==mode||!(mode==='Durée'?int(e.prescription.effortSeconds,1,7200):int(e.prescription.repetitions,1,10000))))throw Error('Alternatives hors connexion invalides.');
 return out;
}
export function createOfflineTemplate(settings,snapshot,title){
 if(!validSettings(settings)||!str(title,120)||!snapshot||snapshot.discipline!=='taiso'||snapshot.startEmpty!==true||snapshot.version!==settings.version||snapshot.generation!==settings.generation||snapshot.seed!==settings.seed||snapshot.minutes!==settings.minutes||snapshot.format!==settings.format||snapshot.mode!==settings.criteria.mode||snapshot.editCount!==0||!Array.isArray(snapshot.phases)||snapshot.phases.length!==5)throw Error('Trame versionnée invalide.');
 const phases=snapshot.phases.map((p,i)=>{
  if(p.name!==PHASES[i]||!int(p.minutes,1,90)||p.unallocatedMinutes!==p.minutes||!Array.isArray(p.exercises)||p.exercises.length!==0||!Array.isArray(p.blocks))throw Error('La trame doit être vide.');
  if(i!==2&&(!int(p.addLimit,1,p.minutes)||p.blocks.length))throw Error('Phase incompatible.');
  const blocks=p.blocks.map(b=>{
   if(!str(b.name,40)||!int(b.minutes,1,p.minutes)||!int(b.addLimit,1,b.minutes)||!Array.isArray(b.references)||b.references.length||b.organization?.budgetSeconds!==b.minutes*60||!Array.isArray(b.organization.issues))throw Error('Bloc incompatible.');
   return {name:b.name,references:[],addLimit:b.addLimit,alternatives:choices(b.alternatives,snapshot.mode),budgetSeconds:b.minutes*60,plannedSeconds:null,issues:structuredClone(b.organization.issues)};
  });
  if(i===2&&(!blocks.length||blocks.reduce((n,b)=>n+b.budgetSeconds,0)!==p.minutes*60||new Set(blocks.map(b=>b.name)).size!==blocks.length))throw Error('Budget des blocs invalide.');
  return {name:p.name,minutes:p.minutes,unallocatedMinutes:p.minutes,exercises:[],blocks,...(i!==2?{addLimit:p.addLimit,alternatives:choices(p.alternatives,snapshot.mode)}:{})};
 });
 if(phases.reduce((n,p)=>n+p.minutes,0)!==settings.minutes)throw Error('Durée incohérente.');
 return {schema:SCHEMA,title:title.trim(),settings:structuredClone(settings),version:settings.version,generation:settings.generation,baseEditCount:0,minutes:settings.minutes,format:settings.format,mode:settings.criteria.mode,status:'Brouillon local non enregistré',missing:PHASES.slice(),phases};
}
export function newDraftRequest(template,edits){
 if(!template||template.schema!==SCHEMA||Object.hasOwn(template,'draftId')||Object.hasOwn(template,'revision')||template.baseEditCount!==0||!str(template.title,120)||!validSettings(template.settings)||template.version!==template.settings.version||template.generation!==template.settings.generation||!Array.isArray(edits)||edits.length>60)throw Error('Brouillon local invalide.');
 for(const e of edits){
  const extra=e?.action==='replace'?['replacement']:e?.action==='add'&&e.phase==='Corps de séance'?['block']:[];
  if(!e||!['add','remove','up','down','replace'].includes(e.action)||!PHASES.includes(e.phase)||!str(e.reference,80)||Object.keys(e).length!==3+extra.length||Object.keys(e).some(k=>!['action','phase','reference',...extra].includes(k))||extra.some(k=>!str(e[k],k==='block'?40:80)))throw Error('Modification locale invalide.');
 }
 // Never forward the local exercise text, phase allocations or a forged ID.
 // Even valid-looking operations are only accepted after server replay.
 return {title:template.title.trim(),settings:{...structuredClone(template.settings),edits:structuredClone(edits)}};
}

// Transfer format for a new local draft. No server identifier or revision.
export function newDraftPatch(template,edits){
 return {schema:'JSB-TAISO-NEW-EDITS-1',...newDraftRequest(template,edits)};
}
export function parseNewDraftPatch(patch){
 if(!patch||patch.schema!=='JSB-TAISO-NEW-EDITS-1'||Object.keys(patch).length!==3||Object.keys(patch).some(k=>!['schema','title','settings'].includes(k))||!patch.settings||!Array.isArray(patch.settings.edits))throw Error('Fichier de création non conforme.');
 const {edits,...settings}=patch.settings;
 return newDraftRequest({schema:SCHEMA,title:patch.title,settings,version:settings.version,generation:settings.generation,baseEditCount:0},edits);
}
