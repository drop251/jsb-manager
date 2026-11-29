'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {generateTaisoDraft}=require('../core/taiso-versioned-planner.cjs');
const {CONTRACTS,CONTRACT_VERSION}=require('../core/catalogue-workbook-contract.cjs');
const criteria={groupe:'Training',niveau:'Intermédiaire',mode:'Répétitions',supervision:false,binome:false,sansMateriel:true,materiel:[],contraintes:[]};
const settings={version:'fixture-v1',generation:'1',criteria,minutes:60,seed:42,format:'Circuit',startEmpty:true,organization:{stations:2,rounds:2,recoverySeconds:20,repWindowSeconds:30,roundRestSeconds:30}};
function fixture(i){
 const row=Object.fromEntries(CONTRACTS.taiso.map(([,key])=>[key,'Fixture '+key]));
 Object.assign(row,{reference:'JSB-TAISO-NEW-'+i,name:'Fixture '+i,family:'Renforcement',discipline:'Taïso',classification:'Renforcement',moment:'Corps de séance',sheetType:'Exercice',dosageMode:'Répétitions',repetitions:'8',effortSeconds:null,tagsText:null,restrictions:null,equipment:'Poids du corps',format:'Solo',dosage:'8 répétitions',level:'Intermédiaire',subgroup:'Training'});
 const {reference,name,family,discipline,...details}=row;
 return {reference,name,family,details:{contractVersion:CONTRACT_VERSION,...Object.fromEntries(Object.entries(details).filter(([,v])=>v!==null))}};
}
test('Nouvelle séance locale : trame vide versionnée et création sans id serveur',async()=>{
 const {createOfflineTemplate,newDraftRequest}=await import('../apps/public/taiso-offline-create.mjs');
 const items=[fixture(1),fixture(2),fixture(3),fixture(4)];
 const draft={discipline:'taiso',version:settings.version,generation:settings.generation,...generateTaisoDraft(items,criteria,settings)};
 const template=createOfflineTemplate(settings,draft,'Séance hors connexion');
 assert.equal(template.schema,'JSB-TAISO-OFFLINE-NEW-1');
 assert.equal(Object.hasOwn(template,'draftId'),false);
 assert.equal(Object.hasOwn(template,'revision'),false);
 assert.equal(template.phases.reduce((n,p)=>n+p.minutes,0),60);
 assert.ok(template.phases.every(p=>p.exercises.length===0));
 const block=template.phases[2].blocks[0];
 assert.equal(block.addLimit,2);
 assert.equal(block.alternatives.length,3);
 const edits=block.alternatives.slice(0,2).map(e=>({action:'add',phase:'Corps de séance',block:block.name,reference:e.reference}));
 const request=newDraftRequest(template,edits);
 assert.deepEqual(Object.keys(request).sort(),['settings','title']);
 assert.equal(request.settings.startEmpty,true);
 const replay=generateTaisoDraft(items,criteria,request.settings);
 assert.equal(replay.phases[2].exercises.length,2);
 assert.ok(replay.phases[2].exercises.every(e=>e.prescription.repetitions===8));
 assert.equal(replay.phases[2].unallocatedMinutes,0);
 assert.equal(generateTaisoDraft(items.slice(3),criteria,request.settings),null);
 assert.throws(()=>createOfflineTemplate({...settings,generation:'2'},draft,'Faux'));
 assert.throws(()=>newDraftRequest({...template,draftId:'a'.repeat(32)},edits));
 assert.throws(()=>newDraftRequest(template,[{...edits[0],dosage:'100'}]));
 assert.throws(()=>newDraftRequest(template,[{action:'add',phase:'Corps de séance',reference:edits[0].reference}]));
});
