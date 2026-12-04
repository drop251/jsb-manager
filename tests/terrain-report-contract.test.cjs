'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {CONTRACT,validateTerrainReport}=require('../core/terrain-report-contract.cjs');
const actor={id:'fixture-coach',role:'coach',authenticated:true,status:'active'};
const fixture=()=>({contract:CONTRACT,confirmed:true,submissionId:'12345678-1234-4234-8234-123456789abc',discipline:'taiso',version:'test-v1',reference:'JSB-TAISO-FICTIF-01',group:'training',level:'intermediate',participants:20,successful:16,sets:3,effortSeconds:null,repetitions:8,quality:'acceptable',difficulty:'hard',suitability:'partial',safety:'adaptation-needed',suggestion:'easier-variant'});
test('returns only the explicitly confirmed structured exercise report',()=>{
 const input=fixture(),result=validateTerrainReport(actor,input);
 assert.equal(result.ok,true);assert.deepEqual(result.report,input);
 assert.notEqual(result.report,input);assert.equal(Object.isFrozen(result.report),true);
 assert.equal(JSON.stringify(result).includes(actor.id),false);
});
test('only an authenticated active coach may submit',()=>{
 for(const a of [null,{}, {...actor,role:'admin'},{...actor,role:'individual'},{...actor,status:'suspended'},{...actor,authenticated:false}])
  assert.deepEqual(validateTerrainReport(a,fixture()),{ok:false,status:403});
});
test('rejects private session and participant data, including nested values',()=>{
 for(const k of ['session','sessionId','sessionTitle','sessionDate','exercises','licencies','names','notes','coachId','club','location','email','__proto__']){
  const input={...fixture(),[k]:{secret:'must not leave the private area'}};
  assert.deepEqual(validateTerrainReport(actor,input),{ok:false,status:400,field:'shape'});
 }
 for(const k of ['reference','version','level','group','suggestion','quality','participants']){
  const input={...fixture(),[k]:{name:'Private name'}};
  assert.equal(validateTerrainReport(actor,input).ok,false);
 }
});
test('requires confirmation, exact keys and valid catalogue identity',()=>{
 for(const [k,v] of [['confirmed',false],['confirmed','true'],['contract','other'],['submissionId','session-id'],['discipline','judo'],['reference','12'],['version','recette-provisoire']])
  assert.deepEqual(validateTerrainReport(actor,{...fixture(),[k]:v}),{ok:false,status:400,field:k});
 const input=fixture();delete input.successful;
 assert.equal(validateTerrainReport(actor,input).field,'shape');
 assert.equal(validateTerrainReport(actor,[]).field,'shape');
});
test('checks denominators, actual dosage and unknown outcomes',()=>{
 for(const [k,v] of [['participants',0],['participants',2.5],['successful',21],['successful',-1],['sets',0],['effortSeconds',7201],['repetitions',0],['repetitions','8'],['quality','private free text']])
  assert.equal(validateTerrainReport(actor,{...fixture(),[k]:v}).field,k);
 assert.equal(validateTerrainReport(actor,{...fixture(),repetitions:null}).field,'dosage');
 for(const patch of [{effortSeconds:20,repetitions:null},{effortSeconds:20},{successful:null,quality:'not-assessed',difficulty:'not-assessed',safety:'not-assessed'}])
  assert.equal(validateTerrainReport(actor,{...fixture(),...patch}).ok,true);
});

test('suitability is independent and legacy reports are not assessed',()=>{
 for(const suitability of ['yes','partial','no','not-assessed']) assert.equal(validateTerrainReport(actor,{...fixture(),suitability}).report.suitability,suitability);
 const legacy=fixture();delete legacy.suitability;
 assert.equal(validateTerrainReport(actor,legacy).report.suitability,'not-assessed');
 assert.equal(validateTerrainReport(actor,{...fixture(),suitability:'invalid'}).field,'suitability');
});
