'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {digestExercise,prepareCorrectionCandidate}=require('../core/correction-candidate.cjs');
const {CONTRACTS,OPTIONAL}=require('../core/catalogue-workbook-contract.cjs');
const admin={id:'fixture',role:'admin',authenticated:true,status:'active'};
const baseVersion='fixture-v1',targetVersion='fixture-v2';
const details={...Object.fromEntries(CONTRACTS.taiso.filter(([,k])=>!OPTIONAL.has(k)&&!['reference','name','family','discipline'].includes(k)).map(([,k])=>[k,'Fixture'])),contractVersion:'JSB-EXCEL-1',level:'Intermédiaire',subgroup:'Training',sheetType:'Exercice',dosageMode:'Répétitions',repetitions:'8'};
const exercises=[1,2].map(n=>({discipline:'taiso',version:baseVersion,reference:'JSB-TAISO-FICTIF-0'+n,name:'Fixture '+n,family:'Renforcement',details:{...details}}));
const proposal={id:randomUUID(),discipline:'taiso',version:baseVersion,reference:exercises[0].reference,baseHash:digestExercise(exercises[0]),field:'safety',beforeValue:details.safety,afterValue:'Synthetic review',decision:'approve-for-review'};
const input={baseVersion,targetVersion,baseCount:2,exercises,proposals:[proposal]};
test('candidate : conserve tout le catalogue et ne touche pas la source',()=>{
 const original=JSON.stringify(exercises),r=prepareCorrectionCandidate(admin,input);
 assert.equal(r.status,200);assert.equal(r.preview.count,2);assert.equal(r.preview.publishable,false);assert.equal(r.preview.scientificValidation,false);
 assert.equal(r.canonical.exercises[0].details.safety,proposal.afterValue);
 assert.deepEqual(r.canonical.exercises[1].details,details);
 assert.equal(JSON.stringify(exercises),original);
 assert.equal(r.preview.hash,prepareCorrectionCandidate(admin,input).preview.hash);
});
test('candidate : refus des conflits, dossiers anciens et corrections non approuvées',()=>{
 for(const patch of [{decision:'reject'},{baseHash:'0'.repeat(64)},{version:'old'},{beforeValue:'wrong'}])assert.equal(prepareCorrectionCandidate(admin,{...input,proposals:[{...proposal,...patch}]}).status,409);
 assert.equal(prepareCorrectionCandidate(admin,{...input,proposals:[proposal,{...proposal,id:randomUUID(),afterValue:'Conflict'}]}).code,'conflicting-proposals');
 assert.equal(prepareCorrectionCandidate(admin,{...input,proposals:[{...proposal,field:'dosage',beforeValue:details.dosage}]}).code,'structured-dosage-reconciliation-required');
 assert.equal(prepareCorrectionCandidate(admin,{...input,targetVersion:baseVersion}).status,400);
 assert.equal(prepareCorrectionCandidate(admin,{...input,baseCount:3}).status,400);
 assert.equal(prepareCorrectionCandidate(admin,{...input,exercises:[exercises[0],{...exercises[1],details:{...details,safety:''}}]}).code,'invalid-base');
 for(const role of ['coach','individual'])assert.equal(prepareCorrectionCandidate({...admin,role},input).status,403);
});

test('candidate : dosage complet atomique, modes et suppression des valeurs obsolètes',()=>{
 const beforeDosage={dosageMode:'Répétitions',effortSeconds:null,repetitions:'8'};
 const p={...proposal,field:'dosage',beforeValue:details.dosage,afterValue:'Synthetic duration',beforeDosage,afterDosage:{dosageMode:'Durée',effortSeconds:'20',repetitions:null}};
 const result=prepareCorrectionCandidate(admin,{...input,proposals:[p]});
 assert.equal(result.status,200);const changed=result.canonical.exercises[0].details;
 assert.equal(changed.dosage,p.afterValue);assert.equal(changed.dosageMode,'Durée');assert.equal(changed.effortSeconds,'20');assert.equal(Object.hasOwn(changed,'repetitions'),false);
 assert.deepEqual(result.preview.changes[0].beforeDosage,beforeDosage);assert.deepEqual(result.preview.changes[0].afterDosage,p.afterDosage);
 assert.deepEqual(result.canonical.exercises[1].details,details);
 assert.equal(exercises[0].details.repetitions,'8');
 const both=prepareCorrectionCandidate(admin,{...input,proposals:[{...p,afterDosage:{dosageMode:'Durée et répétitions',effortSeconds:'30',repetitions:'10'}}]});
 assert.equal(both.status,200);assert.equal(both.canonical.exercises[0].details.repetitions,'10');
 const reps=prepareCorrectionCandidate(admin,{...input,proposals:[{...p,afterDosage:{dosageMode:'Répétitions',effortSeconds:null,repetitions:'12'}}]});
 assert.equal(reps.status,200);assert.equal(reps.canonical.exercises[0].details.repetitions,'12');
 for(const afterDosage of [{...p.afterDosage,repetitions:'8'},{...p.afterDosage,effortSeconds:'0'},{...p.afterDosage,effortSeconds:'7201'},{...p.afterDosage,effortSeconds:20},{...p.afterDosage,unknown:'private'},{dosageMode:'Durée et répétitions',effortSeconds:'20',repetitions:null},{dosageMode:'Répétitions',effortSeconds:null,repetitions:'10001'}]){
  assert.equal(prepareCorrectionCandidate(admin,{...input,proposals:[{...p,afterDosage}]}).code,'structured-dosage-reconciliation-required');
 }
 assert.equal(prepareCorrectionCandidate(admin,{...input,proposals:[{...p,beforeDosage:{...beforeDosage,repetitions:'9'}}]}).code,'stale-proposal');
 assert.equal(prepareCorrectionCandidate(admin,{...input,proposals:[p,{...p,id:randomUUID()}]}).code,'conflicting-proposals');
 assert.equal(prepareCorrectionCandidate(admin,{...input,proposals:[{...proposal,afterDosage:p.afterDosage}]}).code,'invalid-proposal');
});
