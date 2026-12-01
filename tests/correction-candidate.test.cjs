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
