'use strict';
// A field report is not a session export. Never persist the input object.
// Authentication, catalogue reference lookup and idempotent persistence are
// required at the server boundary; this module alone exposes no endpoint.
const CONTRACT='JSB-TERRAIN-1';
const keys=['contract','confirmed','submissionId','discipline','version','reference','group','level','participants','successful','sets','effortSeconds','repetitions','quality','difficulty','safety','suggestion'];
const allowed=(value,values)=>values.includes(value);
const bounded=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const pattern=(value,re)=>typeof value==='string'&&re.test(value);
const invalid=field=>({ok:false,status:400,field});
function validateTerrainReport(actor,input){
 if(!actor||actor.authenticated!==true||actor.status!=='active'||actor.role!=='coach')return {ok:false,status:403};
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.getPrototypeOf(input)!==Object.prototype||Reflect.ownKeys(input).length!==keys.length+(Object.hasOwn(input,'suitability')?1:0)||keys.some(k=>!Object.hasOwn(input,k)))return invalid('shape');
 const r=Object.fromEntries(keys.map(k=>[k,input[k]]));
 if(Object.hasOwn(input,'suitability')){
  if(!allowed(input.suitability,['yes','partial','no','not-assessed']))return invalid('suitability');
  r.suitability=input.suitability;
 }else r.suitability='not-assessed';
 if(r.contract!==CONTRACT)return invalid('contract');
 if(r.confirmed!==true)return invalid('confirmed');
 if(!pattern(r.submissionId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/))return invalid('submissionId');
 if(r.discipline!=='taiso')return invalid('discipline');
 if(!pattern(r.version,/^[A-Za-z0-9_.-]{1,80}$/)||r.version.toLowerCase().startsWith('recette-'))return invalid('version');
 if(!pattern(r.reference,/^JSB-TAISO-[A-Z0-9][A-Z0-9_-]{0,59}$/))return invalid('reference');
 if(!allowed(r.group,['gym-douce','training']))return invalid('group');
 if(!allowed(r.level,['beginner','intermediate','expert','mixed','unknown']))return invalid('level');
 if(!bounded(r.participants,1,1000))return invalid('participants');
 if(r.successful!==null&&!bounded(r.successful,0,r.participants))return invalid('successful');
 if(!bounded(r.sets,1,100))return invalid('sets');
 if(r.effortSeconds!==null&&!bounded(r.effortSeconds,1,7200))return invalid('effortSeconds');
 if(r.repetitions!==null&&!bounded(r.repetitions,1,10000))return invalid('repetitions');
 if(r.effortSeconds===null&&r.repetitions===null)return invalid('dosage');
 if(!allowed(r.quality,['good','acceptable','insufficient','not-assessed']))return invalid('quality');
 if(!allowed(r.difficulty,['easy','adapted','hard','not-assessed']))return invalid('difficulty');
 if(!allowed(r.safety,['no-signal','adaptation-needed','interrupted','not-assessed']))return invalid('safety');
 if(!allowed(r.suggestion,['none','dosage','easier-variant','harder-variant','instruction','equipment','accessibility','safety','other']))return invalid('suggestion');
 // No free text, session ID, personal identity, list of participants, dates,
 // precise location or private notes; neither the actor nor its ID is returned.
 return {ok:true,report:Object.freeze(r)};
}
module.exports=Object.freeze({CONTRACT,validateTerrainReport});
