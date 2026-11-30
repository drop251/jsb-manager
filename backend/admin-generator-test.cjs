'use strict';
// A fixed synthetic smoke test, no database, no private inputs, no publication.
// Do not use this as a pedagogical validation or full CI result.
const {CONTRACTS,CONTRACT_VERSION}=require('../core/catalogue-workbook-contract.cjs');
const {generateTaisoDraft}=require('../core/taiso-versioned-planner.cjs');
const {validateOrganization}=require('../core/taiso-organization.cjs');
const {authorize}=require('../core/platform-permissions.cjs');
function fixture(reference,overrides={}){
 const row=Object.fromEntries(CONTRACTS.taiso.map(([,key])=>[key,'Fixture '+key]));
 Object.assign(row,{reference,discipline:'Taïso',sheetType:'Exercice',dosageMode:'Durée et répétitions',repetitions:'8',effortSeconds:'30',tagsText:null,restrictions:null,equipment:'Poids du corps',format:'Solo',dosage:'2 × 8 répétitions ou 30 s, récupération 45 s',level:'Intermédiaire',subgroup:'Gym douce, Training'},overrides);
 const {reference:id,name,family,discipline,...details}=row;
 return {reference:id,name,family,details:{contractVersion:CONTRACT_VERSION,...Object.fromEntries(Object.entries(details).filter(([,v])=>v!==null))}};
}
function runAdminGeneratorTest({now=Date.now}={}){
 const criteria={groupe:'Training',niveau:'Intermédiaire',mode:'Répétitions',supervision:false,binome:false,sansMateriel:true,materiel:[],contraintes:[]};
 const items=[
  fixture('JSB-TAISO-TEST-MOB',{classification:'Mobilité articulaire (routine)',moment:'Échauffement',level:'Débutant'}),
  fixture('JSB-TAISO-TEST-CHAUD',{classification:'Cardio',moment:'Échauffement'}),
  ...Array.from({length:10},(_,i)=>fixture('JSB-TAISO-TEST-CORPS-'+i,{moment:'Corps de séance'})),
  fixture('JSB-TAISO-TEST-RESTRICT',{moment:'Corps de séance',restrictions:'Candidat à la recette'})
 ];
 const original=JSON.stringify(items),options={minutes:60,seed:42};
 const checks=[];
 const check=(id,fn)=>{let passed=false;try{passed=fn()===true;}catch{}checks.push({id,passed});};
 let plan,timed;
 try{plan=generateTaisoDraft(items,criteria,options);timed=generateTaisoDraft(items,{...criteria,mode:'Durée'},options);}catch{}
 const selected=()=>plan.phases.flatMap(p=>p.exercises);
 check('phase-budgets',()=>plan.phases.length===5&&plan.phases.reduce((n,p)=>n+p.minutes,0)===60&&plan.phases.every(p=>p.exercises.reduce((n,e)=>n+e.allocationMinutes,0)+p.unallocatedMinutes===p.minutes));
 check('unique-exercises',()=>selected().length>0&&new Set(selected().map(e=>e.reference)).size===selected().length);
 check('source-repetitions',()=>selected().length>0&&selected().every(e=>e.prescription.mode==='Répétitions'&&e.prescription.repetitions===8&&!Object.hasOwn(e.prescription,'effortSeconds')));
 check('source-duration',()=>{const exercises=timed.phases.flatMap(p=>p.exercises);return exercises.length>0&&exercises.every(e=>e.prescription.mode==='Durée'&&e.prescription.effortSeconds===30&&!Object.hasOwn(e.prescription,'repetitions'));});
 check('restricted-exclusion',()=>selected().length>0&&selected().every(e=>e.reference!=='JSB-TAISO-TEST-RESTRICT')&&plan.excludedCount>=1);
 check('determinism',()=>!!plan&&JSON.stringify(generateTaisoDraft(items,criteria,options))===JSON.stringify(plan)&&JSON.stringify(items)===original);
 check('empty-catalogue',()=>{const draft=generateTaisoDraft([],criteria,options);return draft.candidateCount===0&&draft.phases.every(p=>p.exercises.length===0&&p.unallocatedMinutes===p.minutes);});
 check('invalid-parameters',()=>generateTaisoDraft(items,criteria,{...options,minutes:61})===null&&validateOrganization('Tabata','Répétitions',{pairs:2})===false);
 check('coach-review',()=>plan.requiresCoachReview===true&&plan.missing.includes('Étirements')&&plan.missing.includes('Retour au calme'));
 check('role-isolation',()=>authorize({id:'synthetic-admin',role:'admin',authenticated:true,status:'active'},'generatorTest','run')===true&&authorize({id:'synthetic-coach',role:'coach',authenticated:true,status:'active'},'generatorTest','run')===false);
 return {scope:'synthetic-taiso-v1',at:now(),checks,passed:checks.every(c=>c.passed)};
}
module.exports=Object.freeze({runAdminGeneratorTest});
