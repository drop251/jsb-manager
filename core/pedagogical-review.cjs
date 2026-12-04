'use strict';
// A deterministic review triage engine, not a medical or scientific validator.
// Input must be server-loaded canonical exercise and its minimised terrain rows.
const {authorize}=require('./platform-permissions.cjs');
const {validateWorkbookRow,CONTRACT_VERSION}=require('./catalogue-workbook-contract.cjs');
const {findScienceSources}=require('./science-source-registry.cjs');
const TOPICS=Object.freeze({
 'Renforcement':['strength','dosage','progression'],
 'Gainage':['core','strength','execution','dosage'],
 'Mobilité complémentaire':['mobility','stretching'],
 'Mobilité articulaire (routine)':['mobility'],
 'Équilibre et coordination':['balance','functional'],
 'Cardio':['cardio','activity'],
 'Pliométrie (impact)':['plyometrics','power','injury-prevention']
});
const safeCount=n=>Number.isSafeInteger(n)&&n>=0;
const groupKeys=['gym-douce','training'],levelKeys=['beginner','intermediate','expert','mixed','unknown'];
function evaluateExercise(actor,exercise,observations){
 if(!authorize(actor,'catalogue','import'))return {ok:false,status:403};
 if(!exercise||exercise.discipline!=='taiso'||typeof exercise.version!=='string'||!/^[A-Za-z0-9_.-]{1,80}$/.test(exercise.version)||typeof exercise.reference!=='string'||!/^JSB-TAISO-[A-Z0-9][A-Z0-9_-]{0,59}$/.test(exercise.reference)||!Array.isArray(observations)||observations.length>2000)return {ok:false,status:400};
 // Refuse mixed or truncated input rather than silently dropping observations.
 if(observations.some(r=>!r||r.discipline!=='taiso'||r.version!==exercise.version||r.reference!==exercise.reference||!['interrupted','adaptation-needed','no-signal','not-assessed'].includes(r.safety)||!['none','dosage','easier-variant','harder-variant','instruction','equipment','accessibility','safety','other'].includes(r.suggestion)))return {ok:false,status:400};
 const details=exercise.details&&typeof exercise.details==='object'&&!Array.isArray(exercise.details)?exercise.details:{};
 const row={...details,discipline:'Taïso',reference:exercise.reference,name:exercise.name,family:exercise.family};
 const errors=validateWorkbookRow('taiso',row);
 if(details.contractVersion!==CONTRACT_VERSION)errors.push({field:'contractVersion',code:'missing-or-unknown'});
 const safetyFields=new Set(['safety','dosage','dosageMode','effortSeconds','repetitions','accessibility','restrictions','executionDescription']);
 const technical={state:errors.length?'correction-needed':'structure-conformant',errors,criticalFieldsMissing:errors.some(e=>safetyFields.has(e.field)),technicalValidation:false};
 const topics=Object.hasOwn(TOPICS,exercise.family)?TOPICS[exercise.family]:[];
 const researchTopics=[...new Set(['reporting','evidence-method',...topics])];
 const sourceIds=[...new Set(researchTopics.flatMap(topic=>findScienceSources(actor,topic).sources.map(s=>s.id)))];
 const evidence={state:'critical-appraisal-required',sourceIds,researchTopics,unmappedFamily:topics.length===0,exerciseValidation:false};
 const safety={interrupted:0,adaptationNeeded:0,noSignal:0,notAssessed:0};
 const groups=new Map(),suggestions=new Set();
 const suitabilityByPublic=new Map();
 for(const r of observations){
  safety[{'interrupted':'interrupted','adaptation-needed':'adaptationNeeded','no-signal':'noSignal','not-assessed':'notAssessed'}[r.safety]]++;
  if(r.suggestion!=='none')suggestions.add(r.suggestion);
  // Only the minimised Admin projection is used. Do not recover suppressed
  // groups or combine differing levels, actual dosage or catalogue versions.
  if(r.subgroup===null&&r.level===null&&r.participants===null)continue;
  if(!groupKeys.includes(r.subgroup)||!levelKeys.includes(r.level)||!safeCount(r.participants)||r.participants<5||r.participants>1000||!safeCount(r.sets)||r.sets<1||r.sets>100||!(r.successful===null||(safeCount(r.successful)&&r.successful<=r.participants))||![r.effortSeconds,r.repetitions].every(v=>v===null||(Number.isSafeInteger(v)&&v>0))||(r.effortSeconds===null&&r.repetitions===null)||!['good','acceptable','insufficient','not-assessed'].includes(r.quality)||!['easy','adapted','hard','not-assessed'].includes(r.difficulty))return {ok:false,status:400};
  const suitability=r.suitability===undefined?'not-assessed':r.suitability;
  if(!['yes','partial','no','not-assessed'].includes(suitability))return {ok:false,status:400};
  const publicKey=JSON.stringify([r.subgroup,r.level]);
  if(!suitabilityByPublic.has(publicKey))suitabilityByPublic.set(publicKey,{subgroup:r.subgroup,level:r.level,reports:0,assessedReports:0,yes:0,partial:0,no:0,notAssessed:0});
  const adaptation=suitabilityByPublic.get(publicKey);
  adaptation.reports++;
  adaptation[suitability==='not-assessed'?'notAssessed':suitability]++;
  if(suitability!=='not-assessed')adaptation.assessedReports++;
  const key=JSON.stringify([r.subgroup,r.level,r.sets,r.effortSeconds,r.repetitions]);
  if(!groups.has(key))groups.set(key,{subgroup:r.subgroup,level:r.level,sets:r.sets,effortSeconds:r.effortSeconds,repetitions:r.repetitions,reports:0,assessedReports:0,observedAttempts:0,observedSuccesses:0,insufficientQuality:0,hard:0,easy:0});
  const g=groups.get(key);g.reports++;
  if(r.successful!==null){g.assessedReports++;g.observedAttempts+=r.participants;g.observedSuccesses+=r.successful;}
  if(r.quality==='insufficient')g.insufficientQuality++;
  if(r.difficulty==='hard')g.hard++;
  if(r.difficulty==='easy')g.easy++;
 }
 // These are counts of exercise observations, never unique participants or
 // independent cohorts. No causal inference or automatic training advice.
 const terrain={state:observations.length?'observations-available':'no-observations',reports:observations.length,safety,groups:[...groups.values()],suitabilityByPublic:[...suitabilityByPublic.values()],suggestions:[...suggestions],causalEvidence:false};
 const priority=safety.interrupted>0||technical.criticalFieldsMissing?'urgent-review':errors.length||safety.adaptationNeeded>0||suggestions.size>0||terrain.suitabilityByPublic.some(g=>g.partial>0||g.no>0)||terrain.groups.some(g=>g.insufficientQuality>0||g.hard>0||g.easy>0)?'review-needed':'scientific-review-pending';
 return {ok:true,status:200,assessment:{schema:'JSB-PEDAGOGY-1',discipline:'taiso',version:exercise.version,reference:exercise.reference,priority,technical,evidence,terrain,requiresAdminDecision:true,publishable:false}};
}
module.exports=Object.freeze({evaluateExercise});
