// Only an explicitly confirmed exercise observation crosses the network.
// Session title, id, order, planning, participants' names and notes stay private.
const choices={
 group:[['gym-douce','Gym douce'],['training','Training']],
 level:[['beginner','Débutant'],['intermediate','Intermédiaire'],['expert','Expert'],['mixed','Mixte'],['unknown','Non évalué']],
 quality:[['good','Bonne'],['acceptable','Acceptable'],['insufficient','Insuffisante'],['not-assessed','Non évaluée']],
 difficulty:[['easy','Trop facile'],['adapted','Adaptée'],['hard','Trop difficile'],['not-assessed','Non évaluée']],
 suitability:[['yes','Oui'],['partial','Partiellement'],['no','Non'],['not-assessed','Non évalué']],
 safety:[['no-signal','Aucun signalement'],['adaptation-needed','Adaptation nécessaire'],['interrupted','Exercice interrompu'],['not-assessed','Non évaluée']],
 suggestion:[['none','Aucune'],['dosage','Dosage'],['easier-variant','Variante plus facile'],['harder-variant','Variante plus difficile'],['instruction','Consignes'],['equipment','Matériel'],['accessibility','Accessibilité'],['safety','Sécurité'],['other','Autre']]
};
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
export function buildTerrainReport({version,reference,submissionId,fields}){
 const num=(value,min,max,optional=false)=>{
  if(optional&&value==='')return null;
  if(typeof value!=='string'||!/^\d+$/.test(value))throw Error('Renseignez les valeurs numériques.');
  const n=Number(value);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Valeur numérique hors limites.');return n;
 };
 if(typeof version!=='string'||!/^[A-Za-z0-9_.-]{1,80}$/.test(version)||typeof reference!=='string'||!/^JSB-TAISO-[A-Z0-9][A-Z0-9_-]{0,59}$/.test(reference))throw Error('Référence non compatible.');
 const participants=num(fields.participants,1,1000),successful=num(fields.successful,0,participants,true);
 const effortSeconds=num(fields.effortSeconds,1,7200,true),repetitions=num(fields.repetitions,1,10000,true);
 if(effortSeconds===null&&repetitions===null)throw Error('Renseignez la durée ou les répétitions réellement effectuées.');
 for(const [key,options] of Object.entries(choices))if(!options.some(([value])=>value===fields[key]))throw Error('Renseignez chaque choix.');
 return {contract:'JSB-TERRAIN-1',confirmed:true,submissionId,discipline:'taiso',version,reference,group:fields.group,level:fields.level,participants,successful,sets:num(fields.sets,1,100),effortSeconds,repetitions,quality:fields.quality,difficulty:fields.difficulty,suitability:fields.suitability,safety:fields.safety,suggestion:fields.suggestion};
}
export function mountTerrainFeedback(root,{client,account,version,exercises,live}){
 if(account.role!=='coach'||!Array.isArray(exercises)||!exercises.length)return;
 const available=[...new Map(exercises.filter(e=>typeof e.reference==='string'&&/^JSB-TAISO-[A-Z0-9][A-Z0-9_-]{0,59}$/.test(e.reference)).map(e=>[e.reference,{reference:e.reference,name:e.name}])).values()];
 if(!available.length)return;
 const heading=node('h4','Retour terrain après réalisation');
 const intro=node('p','Facultatif. Choisissez un exercice réellement effectué. Seul le retour affiché est transmis à JSB Admin ; votre séance reste privée. Disponible en ligne uniquement.');
 const picker=node('select');picker.setAttribute('aria-label','Exercice réellement effectué');
 const placeholder=node('option','Choisir un exercice');placeholder.value='';picker.append(placeholder);
 for(const e of available){const option=node('option',e.name);option.value=e.reference;picker.append(option);}
 const form=node('fieldset');form.disabled=true;form.append(node('legend','Observation réelle'));
 const controls={};
 const add=(key,label,input)=>{const l=node('label',label);input.setAttribute('aria-label',label);l.append(input);form.append(l);controls[key]=input;};
 for(const [key,label] of [['group','Public Taïso'],['level','Niveau du groupe']]){
  const select=node('select');const p=node('option','Choisir');p.value='';select.append(p);for(const [v,t] of choices[key]){const o=node('option',t);o.value=v;select.append(o);}add(key,label,select);
 }
 for(const [key,label,min,max] of [['participants','Nombre de pratiquants',1,1000],['successful','Réussites observées (facultatif)',0,1000],['sets','Séries effectivement réalisées',1,100],['effortSeconds','Durée par série en secondes (si applicable)',1,7200],['repetitions','Répétitions par série (si applicable)',1,10000]]){
  const input=node('input');input.type='number';input.inputMode='numeric';input.min=String(min);input.max=String(max);input.step='1';add(key,label,input);
 }
 for(const [key,label] of [['quality','Qualité d’exécution'],['difficulty','Difficulté'],['suitability','Exercice globalement adapté à ce public ?'],['safety','Sécurité'],['suggestion','Correction suggérée']]){
  const select=node('select');const p=node('option','Choisir');p.value='';select.append(p);for(const [v,t] of choices[key]){const o=node('option',t);o.value=v;select.append(o);}add(key,label,select);
 }
 const preview=node('button','Vérifier le retour');preview.type='button';
 const detail=node('div');detail.hidden=true;
 const status=node('p');status.setAttribute('role','status');
 const check=node('input');check.type='checkbox';const label=node('label','Je confirme avoir observé cet exercice et souhaite transmettre uniquement ce retour.');label.prepend(check);
 const send=node('button','Transmettre à JSB Admin');send.type='button';send.disabled=true;
 const cancel=node('button','Modifier le retour');cancel.type='button';
 const summary=node('dl');
 let pending=null,attempted=false,sending=false;
 const reset=()=>{pending=null;attempted=false;check.checked=false;send.disabled=true;detail.hidden=true;summary.replaceChildren();picker.disabled=false;form.disabled=!picker.value;preview.disabled=!picker.value;};
 preview.disabled=true;
 picker.addEventListener('change',()=>{reset();status.textContent='';});
 preview.addEventListener('click',()=>{
  if(!live()||!picker.value||sending)return;
  try{
   pending=buildTerrainReport({version,reference:picker.value,submissionId:crypto.randomUUID(),fields:Object.fromEntries(Object.entries(controls).map(([k,e])=>[k,e.value]))});
   summary.replaceChildren();
   const exercise=available.find(e=>e.reference===pending.reference);
   for(const [k,v] of [['Exercice',exercise.name],['Référence',pending.reference],['Version',version],...Object.entries(controls).map(([k,input])=>[input.parentElement.childNodes[0].textContent,choices[k]?.find(([value])=>value===input.value)?.[1]??(input.value||'Non renseigné')])]){
    summary.append(node('dt',k),node('dd',v));
   }
   picker.disabled=form.disabled=preview.disabled=true;detail.hidden=false;status.textContent='Vérifiez les données avant transmission.';
  }catch(e){status.textContent=e.message;}
 });
 check.addEventListener('change',()=>{send.disabled=!check.checked||!pending||sending;});
 cancel.addEventListener('click',()=>{if(sending||attempted)return;reset();status.textContent='Retour non transmis.';});
 send.addEventListener('click',async()=>{
  if(!live()||!pending||!check.checked||sending||send.disabled)return;
  sending=true;attempted=true;send.disabled=check.disabled=cancel.disabled=true;
  const report=pending;
  try{
   const result=await client.terrainAction(account.id,{report});
   if(!live()||pending!==report)return;
   if(result.state==='ready'){reset();for(const e of Object.values(controls))e.value='';picker.value='';form.disabled=preview.disabled=true;status.textContent='Retour transmis et confirmé. Votre séance reste privée.';return;}
   status.textContent=result.state==='unavailable'?'Service non disponible.':result.state==='conflict'?'Retour ou version non accepté.':result.state==='invalid'?'Retour refusé.':'Transmission non confirmée. Réessayez sans modifier le retour.';
   if(['invalid','conflict','unavailable'].includes(result.state)){attempted=false;cancel.disabled=false;}
  }catch{if(live())status.textContent='Transmission non confirmée. Réessayez avec le même retour pour éviter un doublon.';}
  finally{sending=false;if(live()){check.disabled=false;send.disabled=!pending||!check.checked;cancel.disabled=attempted;}}
 });
 detail.append(node('h5','Aperçu des informations transmises'),summary,label,send,cancel);
 root.append(heading,intro,picker,form,preview,detail,status);
}
