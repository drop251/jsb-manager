import {mountAttendance} from './attendance-ui.mjs';
// Local reader. Only Présences may sync after server-confirmed owner authentication.
import {createAuthClient} from '../shared/auth-client.mjs';
import {hasVault,openVault,vaultPatch} from './offline-vault.mjs';
import {newDraftRequest} from './taiso-offline-create.mjs';
const file=document.querySelector('#offline-file'),status=document.querySelector('#offline-status'),content=document.querySelector('#offline-content');
let run=0,baseCopy=null,working=null,operations=[],vault=null,saving=false;
const password=document.querySelector('#vault-password'),unlock=document.querySelector('#vault-open'),lock=document.querySelector('#vault-lock'),remove=document.querySelector('#vault-remove'),vaultStatus=document.querySelector('#vault-status');
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
function validChoice(e,mode){
 return e&&str(e.reference,80)&&str(e.name,250)&&str(e.dosage,1800)&&str(e.safety,1800)&&e.prescription?.mode===mode&&(mode==='Durée'?int(e.prescription.effortSeconds,1,7200):int(e.prescription.repetitions,1,10000))&&['description','successCriteria','easier','harder','equipment','accessibility'].every(k=>e[k]===undefined||typeof e[k]==='string'&&e[k].length<=1800);
}
function validChoices(list,mode){return list===undefined||(Array.isArray(list)&&list.length<=3&&list.every(e=>validChoice(e,mode))&&new Set(list.map(e=>e.reference)).size===list.length);}
function check(v){
 const fresh=v?.schema==='JSB-TAISO-OFFLINE-NEW-1';
 if(fresh){try{newDraftRequest(v,[]);}catch{return false;}}
 if(!v||(!fresh&&(v.schema!=='JSB-TAISO-OFFLINE-1'||typeof v.draftId!=='string'||!/^[a-f0-9]{32}$/.test(v.draftId)))||typeof v.generation!=='string'||!/^[1-9][0-9]{0,18}$/.test(v.generation)||!int(v.baseEditCount,0,60)||!str(v.title,120)||!str(v.version,80)||(!fresh&&!int(v.revision,1,2147483647))||!int(v.minutes,45,90)||![45,60,75,90].includes(v.minutes)||!str(v.format,40)||!['Répétitions','Durée'].includes(v.mode)||!['Brouillon non validé','Validation déclarée à l’export','Catalogue ancien à revérifier','Brouillon local non enregistré'].includes(v.status)||!Array.isArray(v.missing)||v.missing.length>20||v.missing.some(x=>!str(x,160))||!Array.isArray(v.phases)||v.phases.length!==5)return false;
 const seen=new Set();
 return v.phases.every(p=>p&&(p.addLimit===undefined||int(p.addLimit,0,p.minutes))&&validChoices(p.alternatives,v.mode)&&str(p.name,100)&&int(p.minutes,1,90)&&int(p.unallocatedMinutes,0,p.minutes)&&Array.isArray(p.exercises)&&p.exercises.length<=90&&p.exercises.every(e=>{
  if(!e||!str(e.reference,80)||seen.has(e.reference)||!str(e.name,250)||!str(e.dosage,1800)||!str(e.safety,1800)||!int(e.allocationMinutes,1,p.minutes)||!e.prescription||e.prescription.mode!==v.mode||!(v.mode==='Durée'?int(e.prescription.effortSeconds,1,7200):int(e.prescription.repetitions,1,10000)))return false;
  if(['description','successCriteria','easier','harder','equipment','accessibility'].some(k=>e[k]!==undefined&&!str(e[k],1800)))return false;
  seen.add(e.reference);return true;
 })&&p.exercises.reduce((n,e)=>n+e.allocationMinutes,0)+p.unallocatedMinutes===p.minutes&&Array.isArray(p.blocks)&&p.blocks.length<=8&&p.blocks.every(b=>b&&(b.addLimit===undefined||int(b.addLimit,0,p.minutes))&&validChoices(b.alternatives,v.mode)&&str(b.name,40)&&Array.isArray(b.references)&&b.references.length<=90&&new Set(b.references).size===b.references.length&&b.references.every(r=>p.exercises.some(e=>e.reference===r))&&int(b.budgetSeconds,0,p.minutes*60)&&(b.plannedSeconds===null||int(b.plannedSeconds,0,10000000))&&Array.isArray(b.issues)&&b.issues.length<=10&&b.issues.every(x=>str(x,100))))&&v.phases.reduce((n,p)=>n+p.minutes,0)===v.minutes;
}
function clear(){run++;vault?.close();vault=null;baseCopy=null;working=null;operations=[];saving=false;password.value='';file.value='';content.replaceChildren();status.textContent='Aucune fiche ouverte.';lock.hidden=remove.hidden=true;unlock.disabled=!hasVault();password.disabled=false;file.disabled=false;vaultStatus.textContent=hasVault()?'Coffre verrouillé.':'Aucune copie chiffrée sur cet appareil.';}
clear();
lock.addEventListener('click',()=>{if(!saving)clear();});
remove.addEventListener('click',async()=>{
 if(!vault||saving||!confirm('Effacer définitivement la copie locale et ses modifications ?'))return;
 const token=run;saving=true;try{await vault.remove();if(token===run)clear();}catch{if(token===run)vaultStatus.textContent='Effacement non confirmé.';}finally{if(token===run)saving=false;}
});
unlock.addEventListener('click',async()=>{
 if(saving||vault)return;
 const phrase=password.value;clear();const token=run;unlock.disabled=true;password.disabled=true;file.disabled=true;
 try{
  const opened=await openVault(phrase);
  if(token!==run){opened.close();return;}
  if(!check(opened.value.copy)){opened.close();throw Error('Copie invalide');}
  const next=structuredClone(opened.value.copy);
  for(const op of opened.value.edits)if(!applyEdit(next,op)){opened.close();throw Error('Modifications invalides');}
  vault=opened;baseCopy=structuredClone(opened.value.copy);working=next;operations=structuredClone(opened.value.edits);lock.hidden=remove.hidden=false;vaultStatus.textContent='Coffre déverrouillé. Les modifications réussies sont conservées sur cet appareil.';render(working);
 }catch{if(token===run){clear();vaultStatus.textContent='Phrase secrète incorrecte ou coffre indisponible.';}}
});
window.addEventListener('storage',event=>{if(event.key==='jsb-offline-vault-v1'){clear();vaultStatus.textContent='Le coffre a changé dans une autre fenêtre. Déverrouillez à nouveau.';}});
for(const type of ['gesturestart','gesturechange','gestureend'])document.addEventListener(type,event=>{if(event.cancelable)event.preventDefault();},{passive:false});
document.addEventListener('touchmove',event=>{if(event.touches.length>1&&event.cancelable)event.preventDefault();},{passive:false});
try{const preferences=JSON.parse(localStorage.getItem('jsb-affichage-v36')||'{}');if([100,115,130,160,200].includes(preferences.texte))document.documentElement.style.fontSize=preferences.texte+'%';}catch{}

document.querySelector('#offline-clear').addEventListener('click',clear);
file.addEventListener('change',async()=>{
 if(vault||saving)return;
 const token=++run,selected=file.files?.[0];baseCopy=null;working=null;operations=[];content.replaceChildren();
 if(!selected){status.textContent='Aucune fiche ouverte.';return;}
 try{
  if(selected.size>524288)throw Error();
  const v=JSON.parse(await selected.text());if(token!==run)return;
  if(!check(v))throw Error();
  baseCopy=structuredClone(v);working=v;operations=[];render(v);
 }catch{if(token===run){content.replaceChildren();status.textContent='Fichier de séance non conforme.';}}
});

function applyEdit(v,op){
 const phase=v.phases.find(p=>p.name===op.phase);
 if(!phase)return false;
 if(op.action==='add'){
  const body=phase.name==='Corps de séance',block=body?phase.blocks.find(b=>b.name===op.block):null;
  if(body&&!block)return false;
  const group=block||phase,candidate=(group.alternatives||[]).find(e=>e.reference===op.reference);
  const existing=block?phase.exercises.filter(e=>block.references.includes(e.reference)):phase.exercises;
  if(!Number.isSafeInteger(group.addLimit)||existing.length>=group.addLimit||!validChoice(candidate,v.mode)||v.phases.some(p=>p.exercises.some(e=>e.reference===candidate.reference)))return false;
  const minutes=block?block.budgetSeconds/60:phase.minutes,n=existing.length+1;
  if(!Number.isSafeInteger(minutes)||minutes<n)return false;
  const allocations=Array.from({length:n},(_,i)=>Math.floor(minutes/n)+(i<minutes%n?1:0));
  const index=block?(existing.length?phase.exercises.findLastIndex(e=>block.references.includes(e.reference))+1:phase.blocks.slice(0,phase.blocks.indexOf(block)).reduce((s,b)=>s+b.references.length,0)):phase.exercises.length;
  existing.forEach((e,i)=>{e.allocationMinutes=allocations[i];});
  phase.exercises.splice(index,0,{...structuredClone(candidate),allocationMinutes:allocations[n-1]});
  if(block)block.references.push(candidate.reference);
  phase.unallocatedMinutes=phase.minutes-phase.exercises.reduce((s,e)=>s+e.allocationMinutes,0);
  return phase.unallocatedMinutes>=0;
 }
 const i=phase.exercises.findIndex(e=>e.reference===op.reference);if(i<0)return false;
 const exercise=phase.exercises[i],action=op.action;
 const block=phase.blocks.find(b=>b.references.includes(exercise.reference));
 if(phase.name==='Corps de séance'&&!block)return false;
 if(action==='replace'){
  const choices=block?block.alternatives:phase.alternatives;
  const candidate=(choices||[]).find(e=>e.reference===op.replacement);
  if(!validChoice(candidate,v.mode)||v.phases.some(p=>p.exercises.some(e=>e.reference===candidate.reference)))return false;
  phase.exercises[i]={...structuredClone(candidate),allocationMinutes:exercise.allocationMinutes};
  if(block)block.references[block.references.indexOf(exercise.reference)]=candidate.reference;
 }else if(action==='remove'){
  phase.exercises.splice(i,1);phase.unallocatedMinutes+=exercise.allocationMinutes;
  if(block)block.references.splice(block.references.indexOf(exercise.reference),1);
  if(!v.missing.includes(phase.name))v.missing.push(phase.name);
 }else if(action==='up'||action==='down'){
  const j=i+(action==='up'?-1:1);if(j<0||j>=phase.exercises.length||(block&&!block.references.includes(phase.exercises[j].reference)))return false;
  const other=phase.exercises[j].reference;
  [phase.exercises[i],phase.exercises[j]]=[phase.exercises[j],phase.exercises[i]];
  if(block){const a=block.references.indexOf(exercise.reference),b=block.references.indexOf(other);[block.references[a],block.references[b]]=[block.references[b],block.references[a]];}
 }else return false;
 return true;
}
async function edit(phase,exercise,action,replacement,block){
 if(!working||saving||working.baseEditCount+operations.length>=60)return;
 const next=structuredClone(working),op={action,phase:phase.name,reference:exercise.reference,...(action==='replace'?{replacement}:action==='add'&&block?{block}:{})};
 if(!applyEdit(next,op))return;
 await commitEdits(next,[...operations,op]);
}
async function undoEdit(){
 if(!baseCopy||!working||saving||!operations.length)return;
 const edits=operations.slice(0,-1),next=structuredClone(baseCopy);
 for(const op of edits)if(!applyEdit(next,op)){status.textContent='Annulation indisponible. Les modifications précédentes sont conservées.';return;}
 await commitEdits(next,edits);
}
async function commitEdits(next,edits){
 const token=run;
 if(vault){
  saving=true;for(const button of content.querySelectorAll('button'))button.disabled=true;
  try{await vault.save(edits);}catch{if(token===run){saving=false;render(working);vaultStatus.textContent='Modification non enregistrée. La version précédente est conservée.';}return;}
  finally{if(token===run)saving=false;}
  if(token!==run)return;
 }
 working=next;operations=edits;render(working);
}
function render(v){
  content.replaceChildren();
  const summary=el('section');summary.append(el('h2',v.title),el('p',v.minutes+' min · '+v.format+' · '+v.mode),el('p',(operations.length?'Brouillon modifié localement — non validé':v.status)+(v.schema==='JSB-TAISO-OFFLINE-NEW-1'?' · Nouvelle séance locale':' · Révision '+v.revision)+' · Catalogue '+v.version));
  if(v.missing.length)summary.append(el('p','Phases à revoir : '+v.missing.join(' ; ')));
  if(operations.length)summary.append(el('p','Organisation à recalculer en ligne. '+operations.length+' modification(s) locale(s).'));
  const save=el('button','Exporter les modifications locales');save.type='button';save.disabled=operations.length===0;
  save.addEventListener('click',()=>{
   if(!working||!operations.length)return;
   const patch=vaultPatch({copy:baseCopy,edits:operations});
   const url=URL.createObjectURL(new Blob([JSON.stringify(patch)],{type:'application/json'})),a=el('a');a.href=url;a.download=v.schema==='JSB-TAISO-OFFLINE-NEW-1'?'JSB-Taiso-nouvelle-seance.jsb-edits.json':'JSB-Taiso-r'+v.revision+'.jsb-edits.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
   status.textContent='Téléchargement des modifications lancé. Vérifiez le fichier ; importez-le dans Suivi et reprise lors du retour en ligne.';
  });
  const undo=el('button','Annuler la dernière modification locale');undo.type='button';undo.disabled=operations.length===0||saving;undo.addEventListener('click',()=>void undoEdit());
  summary.append(undo,save);content.append(summary);
  for(const p of v.phases){
   const section=el('section');section.append(el('h3',p.name+' · '+p.minutes+' min'));
   for(const b of p.blocks)section.append(el('p',b.name+' : '+(operations.length?'organisation à recalculer':b.plannedSeconds===null?'organisation à préciser':b.plannedSeconds+' s prévues / '+b.budgetSeconds+' s disponibles')+(b.issues.length?' — organisation à vérifier':'')));
   for(const group of (p.name==='Corps de séance'?p.blocks:[p])){
    const count=p.name==='Corps de séance'?group.references.length:p.exercises.length;
    const choices=(group.alternatives||[]).filter(a=>!v.phases.some(ph=>ph.exercises.some(e=>e.reference===a.reference)));
    if(!Number.isSafeInteger(group.addLimit)||count>=group.addLimit||!choices.length)continue;
    const select=el('select');select.setAttribute('aria-label','Ajout local à '+group.name);
    const initial=el('option','Choisir un exercice compatible');initial.value='';select.append(initial);
    for(const a of choices){const option=el('option',a.name);option.value=a.reference;select.append(option);}
    const add=el('button','Ajouter localement à '+group.name);add.type='button';add.disabled=true;select.disabled=v.baseEditCount+operations.length>=60;
    select.addEventListener('change',()=>{add.disabled=select.disabled||!select.value;});
    add.addEventListener('click',()=>{if(select.value)void edit(p,{reference:select.value},'add',undefined,p.name==='Corps de séance'?group.name:undefined);});
    section.append(select,add);
   }
   for(const e of p.exercises){
    const row=el('article');row.append(el('h3',e.name),el('p',e.prescription.mode==='Durée'?e.prescription.effortSeconds+' s d’effort':e.prescription.repetitions+' répétitions'),el('p','Dosage : '+e.dosage),el('p','Sécurité : '+e.safety),el('p','Budget indicatif : '+e.allocationMinutes+' min'));for(const [key,label] of [['description','Exécution'],['successCriteria','Critère de réussite'],['equipment','Matériel'],['easier','Variante plus facile'],['harder','Variante plus difficile'],['accessibility','Accessibilité']])if(e[key])row.append(el('p',label+' : '+e[key]));const block=p.blocks.find(b=>b.references.includes(e.reference)),order=block?block.references:p.exercises.map(x=>x.reference),i=order.indexOf(e.reference);
    const limit=v.baseEditCount+operations.length>=60;
    for(const [action,label,disabled] of [['up','Monter',i<=0],['down','Descendre',i<0||i>=order.length-1],['remove','Retirer',false]]){
     const button=el('button',label);button.type='button';button.disabled=limit||disabled;button.setAttribute('aria-label',label+' '+e.name);
     button.addEventListener('click',()=>edit(p,e,action));row.append(button);
    }
    const alternatives=(block?block.alternatives:p.alternatives)||[];
    const choices=alternatives.filter(a=>!v.phases.some(ph=>ph.exercises.some(e=>e.reference===a.reference)));
    if(choices.length){
     const label=el('label','Alternative compatible hors connexion'),select=el('select');select.setAttribute('aria-label','Remplacement local de '+e.name);
     const initial=el('option','Choisir une alternative');initial.value='';select.append(initial);
     for(const a of choices){const option=el('option',a.name);option.value=a.reference;select.append(option);}
     const replace=el('button','Remplacer localement');replace.type='button';replace.disabled=true;select.disabled=limit;
     select.addEventListener('change',()=>{replace.disabled=limit||!select.value;});
     replace.addEventListener('click',()=>{if(select.value)void edit(p,e,'replace',select.value);});label.append(select);row.append(label,replace);
    }
    section.append(row);
   }
   if(p.unallocatedMinutes)section.append(el('p',p.unallocatedMinutes+' min à organiser.'));
   content.append(section);
  }
  status.textContent=vault?'Séance chiffrée sur cet appareil. '+operations.length+' modification(s) conservée(s). Reprenez le coffre dans Taïso au retour en ligne.':operations.length?'Modifications en mémoire uniquement. Exportez-les avant de quitter.':'Fiche ouverte localement. Copie non authentifiée, aucune synchronisation.';

}
window.addEventListener('pagehide',clear);

const attendanceClient=location.protocol==='https:'&&navigator.locks?createAuthClient({origin:location.origin,fetchImpl:fetch.bind(window),locks:navigator.locks,allowedRoles:['coach','individual']}):null;
mountAttendance(document.querySelector('#attendance-offline'),{client:attendanceClient});
const readerTabs=[['reader-taiso','reader-taiso-panel'],['reader-presences','reader-presences-panel']];
for(const [id] of readerTabs)document.getElementById(id).addEventListener('click',()=>{
 for(const [button,panel] of readerTabs){
  document.getElementById(button).setAttribute('aria-pressed',String(button===id));
  document.getElementById(panel).hidden=button!==id;
 }
});
function updateReaderNetwork(){
 document.getElementById('offline-network').textContent=navigator.onLine?'Réseau signalé disponible · session à confirmer en ligne.':'Hors connexion · seules les copies locales préparées sont disponibles.';
}
window.addEventListener('online',updateReaderNetwork);
window.addEventListener('offline',updateReaderNetwork);
updateReaderNetwork();
