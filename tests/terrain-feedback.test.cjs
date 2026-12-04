'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {validateTerrainReport}=require('../core/terrain-report-contract.cjs');
const actor={id:'fixture',role:'coach',authenticated:true,status:'active'};
const fields={group:'training',level:'mixed',participants:'20',successful:'16',sets:'3',effortSeconds:'',repetitions:'8',quality:'acceptable',difficulty:'adapted',suitability:'partial',safety:'no-signal',suggestion:'none'};
const base={version:'fixture-v1',reference:'JSB-TAISO-FICTIF-01',submissionId:randomUUID(),fields};
test('Coach : payload minimal compatible avec le validateur serveur',async()=>{
 const {buildTerrainReport}=await import('../apps/public/terrain-feedback.mjs');
 const report=buildTerrainReport({...base,sessionId:'private-id',title:'private-title',fields:{...fields,notes:'private note',licencies:['private name']}});
 assert.equal(validateTerrainReport(actor,report).ok,true);
 assert.equal(report.participants,20);assert.equal(report.successful,16);assert.equal(report.effortSeconds,null);
 assert.equal(report.repetitions,8);assert.equal(report.suitability,'partial');
 for(const key of ['sessionId','title','notes','licencies','fields'])assert.equal(Object.hasOwn(report,key),false);
 assert.equal(JSON.stringify(report).includes('private'),false);
});
test('Coach : données observées et inconnues non confondues',async()=>{
 const {buildTerrainReport}=await import('../apps/public/terrain-feedback.mjs');
 const report=buildTerrainReport({...base,fields:{...fields,successful:'',repetitions:'',effortSeconds:'20',quality:'not-assessed',difficulty:'not-assessed',suitability:'not-assessed',safety:'not-assessed'}});
 assert.equal(report.successful,null);assert.equal(report.repetitions,null);assert.equal(report.effortSeconds,20);
 assert.equal(validateTerrainReport(actor,report).ok,true);
 for(const patch of [{participants:''},{successful:'21'},{sets:'0'},{repetitions:'3.5'},{repetitions:'',effortSeconds:''},{suitability:''},{suitability:'invalid'},{safety:''},{quality:'private free text'}])
  assert.throws(()=>buildTerrainReport({...base,fields:{...fields,...patch}}));
});
