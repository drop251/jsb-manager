'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const data=require('../core/science-sources-v1.json');
const {findScienceSources,describeEvidence}=require('../core/science-source-registry.cjs');
const admin={id:'fixture',role:'admin',authenticated:true,status:'active'};
test('Science : identifiants uniques, provenance et limites obligatoires',()=>{
 assert.equal(data.schema,'JSB-SCIENCE-SOURCES-1');
 assert.equal(new Set(data.sources.map(s=>s.id)).size,data.sources.length);
 for(const s of data.sources){
  assert.match(s.url,/^https:\/\/(doi\.org|pubmed\.ncbi\.nlm\.nih\.gov|www\.who\.int|www\.bmj\.com)\//);
  if(s.pmid!==undefined)assert.match(s.pmid,/^[0-9]+$/);
  for(const key of ['author','population','finding','limitation','type'])assert.ok(typeof s[key]==='string'&&s[key].trim());
  assert.equal(s.assessment,'pending-critical-appraisal');
  assert.equal(s.exerciseValidation,false);
 }
});
test('Science : une recherche thématique ne valide aucun exercice',()=>{
 const r=findScienceSources(admin,'strength');
 assert.equal(r.assessment,'research-leads-only');assert.ok(r.sources.length>0);
 assert.ok(r.sources.every(s=>s.exerciseValidation===false));
 assert.deepEqual(findScienceSources(admin,'unknown-topic').sources,[]);
 assert.equal(describeEvidence(admin,'FALLS-2020').source.population.includes('60 ans'),true);
 assert.equal(describeEvidence(admin,'absent').status,404);
 for(const actor of [null,{...admin,role:'coach'},{...admin,role:'individual'},{...admin,status:'suspended'}]){
  assert.equal(findScienceSources(actor,'strength').status,403);
  assert.equal(describeEvidence(actor,'FALLS-2020').status,403);
 }
});
