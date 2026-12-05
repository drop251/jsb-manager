'use strict';
// A documented reassessment candidate, never a clearance or publication token.
// All conclusions are reviewer assertions; a bibliographic identifier cannot
// independently prove applicability, safety or scientific validity.
const {authorize}=require('./platform-permissions.cjs');
const {describeEvidence}=require('./science-source-registry.cjs');
const {prepareCorrectionCandidate}=require('./correction-candidate.cjs');
const fail=(status,code)=>({ok:false,status,code});
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const version=v=>typeof v==='string'&&/^[A-Za-z0-9_.-]{1,80}$/.test(v);
const reference=v=>typeof v==='string'&&/^JSB-TAISO-[A-Z0-9][A-Z0-9_-]{0,59}$/.test(v);
const text=(v,max=1000)=>typeof v==='string'&&v===v.trim()&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const groups=['Gym douce','Training'];
const domains=['execution','dosage','progression','accessibility','stopCriteria'];
const safetyFields=new Set(['executionDescription','safety','dosage','easier','harder','accessibility','restrictions','successCriteria']);
function prepareSafetyReassessment(actor,{hold,selection,review}={}){
 if(!authorize(actor,'catalogue','import'))return fail(403,'forbidden');
 if(!exact(hold,['version','reference','revision'])||!version(hold.version)||!reference(hold.reference)||!Number.isSafeInteger(hold.revision)||hold.revision<1||hold.revision>2147483647||
 !exact(review,['holdRevision','candidateHash','audiences','risk','mitigation','technical','evidence','uncertainty','confirmed'])||
 review.confirmed!==true||!Number.isSafeInteger(review.holdRevision)||typeof review.candidateHash!=='string'||!/^[a-f0-9]{64}$/.test(review.candidateHash)||
 !text(review.risk)||!text(review.mitigation)||!text(review.uncertainty)||!Array.isArray(review.audiences)||!Array.isArray(review.evidence)||review.evidence.length<1||review.evidence.length>12||
 !exact(review.technical,domains))return fail(400,'invalid-review');
 if(hold.revision!==review.holdRevision)return fail(409,'stale-hold');
 const checked=prepareCorrectionCandidate(actor,selection);
 if(!checked.ok)return checked;
 if(checked.preview.hash!==review.candidateHash)return fail(409,'stale-candidate');
 const exercise=checked.canonical.exercises.find(e=>e.reference===hold.reference);
 if(!exercise||!checked.preview.changes.some(c=>c.reference===hold.reference&&safetyFields.has(c.field)))return fail(409,'no-targeted-safety-correction');
 const expected=exercise.details.subgroup==='Gym douce, Training'?groups:groups.includes(exercise.details.subgroup)?[exercise.details.subgroup]:[];
 if(!expected.length||review.audiences.length!==expected.length||new Set(review.audiences).size!==expected.length||expected.some(g=>!review.audiences.includes(g)))return fail(409,'audience-coverage-missing');
 const technical={};
 for(const key of domains){
  const value=review.technical[key];
  if(!exact(value,['state','rationale'])||!['reviewed','unresolved'].includes(value.state)||!text(value.rationale))return fail(400,'invalid-technical-review');
  technical[key]={state:value.state,rationale:value.rationale};
 }
 const evidence=[],seen=new Set();
 for(const entry of review.evidence){
  if(!exact(entry,['sourceId','audience','locator','finding','limitations','relation','reading'])||!text(entry.sourceId,80)||!expected.includes(entry.audience)||!text(entry.locator,250)||!text(entry.finding)||!text(entry.limitations)||!['direct','indirect','contradictory','not-applicable'].includes(entry.relation)||!['full-text','summary-only'].includes(entry.reading))return fail(400,'invalid-evidence');
  const source=describeEvidence(actor,entry.sourceId);
  if(!source.ok)return fail(400,'unknown-source');
  const key=JSON.stringify([entry.sourceId,entry.audience,entry.locator]);
  if(seen.has(key))return fail(400,'duplicate-evidence');seen.add(key);
  evidence.push({...entry,url:source.source.url,assessment:'reviewer-assertion-not-independently-verified'});
 }
 const unresolved=domains.filter(k=>technical[k].state==='unresolved');
 const unsupported=expected.filter(g=>!evidence.some(e=>e.audience===g&&e.relation==='direct'&&e.reading==='full-text'));
 const contradictory=evidence.some(e=>e.relation==='contradictory');
 const blockers=[...unresolved.map(domain=>'technical:'+domain),...unsupported.map(group=>'evidence:'+group),...(contradictory?['contradictory-evidence']:[])];
 return {ok:true,status:200,reassessment:{schema:'JSB-SAFETY-REASSESSMENT-1',hold:{...hold},baseVersion:checked.preview.baseVersion,targetVersion:checked.preview.targetVersion,candidateHash:checked.preview.hash,reference:hold.reference,audiences:[...expected],risk:review.risk,mitigation:review.mitigation,technical,evidence,uncertainty:review.uncertainty,blockers,state:blockers.length?'hold-review-incomplete':'ready-for-independent-review',scientificValidation:false,clearanceAuthorized:false,publishable:false}};
}
module.exports=Object.freeze({prepareSafetyReassessment});
