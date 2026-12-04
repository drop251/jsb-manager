'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {evaluateExercise}=require('../core/pedagogical-review.cjs');
const {CONTRACTS,OPTIONAL}=require('../core/catalogue-workbook-contract.cjs');
const admin={id:'fixture',role:'admin',authenticated:true,status:'active'};
const details={...Object.fromEntries(CONTRACTS.taiso.filter(([,k])=>!OPTIONAL.has(k)).map(([,k])=>[k,'Fixture'])),contractVersion:'JSB-EXCEL-1',level:'Intermédiaire',subgroup:'Training',sheetType:'Exercice',dosageMode:'Répétitions',repetitions:'8'};
const exercise={discipline:'taiso',version:'fixture-v1',reference:'JSB-TAISO-FICTIF-01',name:'Synthetic fixture',family:'Renforcement',details};
const observation={discipline:'taiso',version:exercise.version,reference:exercise.reference,subgroup:'training',level:'intermediate',participants:20,successful:16,sets:3,effortSeconds:null,repetitions:8,quality:'acceptable',difficulty:'adapted',safety:'no-signal',suggestion:'none'};
test('structure conformante ne signifie pas validation pédagogique',()=>{
 const r=evaluateExercise(admin,exercise,[]);
 assert.equal(r.status,200);const a=r.assessment;
 assert.equal(a.technical.state,'structure-conformant');
 assert.equal(a.technical.technicalValidation,false);assert.equal(a.evidence.exerciseValidation,false);
 assert.equal(a.terrain.state,'no-observations');assert.equal(a.priority,'scientific-review-pending');
 assert.equal(a.publishable,false);assert.equal(a.requiresAdminDecision,true);
 assert.ok(a.evidence.sourceIds.includes('ACSM-RT-2026'));
});
test('les anomalies critiques et interruptions ne sont jamais compensées',()=>{
 const missing=evaluateExercise(admin,{...exercise,details:{...details,safety:''}},[]).assessment;
 assert.equal(missing.priority,'urgent-review');assert.equal(missing.technical.criticalFieldsMissing,true);
 const small={...observation,subgroup:null,level:null,participants:null,successful:null,sets:null,effortSeconds:null,repetitions:null,quality:null,difficulty:null,safety:'interrupted'};
 const a=evaluateExercise(admin,exercise,[observation,small]).assessment;
 assert.equal(a.priority,'urgent-review');assert.equal(a.terrain.safety.interrupted,1);
 assert.equal(a.terrain.groups.length,1);assert.equal(a.terrain.groups[0].observedAttempts,20);assert.equal(a.publishable,false);
});
test('séparer les dosages et niveaux ; inconnus distincts des échecs',()=>{
 const a=evaluateExercise(admin,exercise,[observation,{...observation,successful:null},{...observation,level:'beginner',successful:0},{...observation,repetitions:12,difficulty:'hard'}]).assessment;
 assert.equal(a.terrain.groups.length,3);assert.equal(a.terrain.groups[0].reports,2);
 assert.equal(a.terrain.groups[0].assessedReports,1);assert.equal(a.terrain.groups[0].observedAttempts,20);
 assert.equal(a.terrain.groups[1].observedSuccesses,0);assert.equal(a.priority,'review-needed');
 assert.equal(a.terrain.causalEvidence,false);
});
test('refuser les références et versions mélangées, données invalides et rôles non admin',()=>{
 for(const patch of [{version:'other'},{reference:'JSB-TAISO-AUTRE'},{successful:21},{participants:2},{safety:'unknown'}])assert.equal(evaluateExercise(admin,exercise,[{...observation,...patch}]).status,400);
 for(const actor of [null,{...admin,role:'coach'},{...admin,role:'individual'},{...admin,status:'suspended'}])assert.equal(evaluateExercise(actor,exercise,[]).status,403);
 assert.equal(evaluateExercise(admin,{...exercise,family:'Autre'},[]).assessment.evidence.unmappedFamily,true);
});

test('Sources ciblées par famille : gainage, cardio et pliométrie',()=>{
 for(const [family,sourceId] of [['Gainage','CORE-2023'],['Cardio','HIIT-2024'],['Pliométrie (impact)','PLYO-2019']]){
  const result=evaluateExercise(admin,{...exercise,family},[]);
  assert.equal(result.status,200);
  assert.ok(result.assessment.evidence.sourceIds.includes(sourceId));
  assert.equal(result.assessment.evidence.exerciseValidation,false);
  assert.equal(result.assessment.publishable,false);
  assert.equal(result.assessment.requiresAdminDecision,true);
 }
});

test('adaptation globale : quatre réponses, dénominateurs et confidentialité',()=>{
 const rows=[{...observation,suitability:'yes',difficulty:'hard'},{...observation,suitability:'partial',repetitions:12},{...observation,suitability:'no'},{...observation,suitability:'not-assessed'},observation,{...observation,subgroup:'gym-douce',level:'beginner',suitability:'yes'},{...observation,subgroup:null,level:null,participants:null,suitability:'no'}];
 const a=evaluateExercise(admin,exercise,rows).assessment;
 assert.equal(a.terrain.reports,7);
 assert.deepEqual(a.terrain.suitabilityByPublic,[
 {subgroup:'training',level:'intermediate',reports:5,assessedReports:3,yes:1,partial:1,no:1,notAssessed:2},
 {subgroup:'gym-douce',level:'beginner',reports:1,assessedReports:1,yes:1,partial:0,no:0,notAssessed:0}
 ]);
 assert.equal(a.priority,'review-needed');
 assert.equal(a.publishable,false);
 for(const suitability of ['partial','no'])assert.equal(evaluateExercise(admin,exercise,[{...observation,suitability}]).assessment.priority,'review-needed');
 assert.equal(evaluateExercise(admin,exercise,[observation]).assessment.terrain.suitabilityByPublic[0].yes,0);
 assert.equal(evaluateExercise(admin,exercise,[{...observation,suitability:'invalid'}]).status,400);
});
