'use strict';
// A corrected catalogue candidate is a dry run, never a publication receipt.
const {createHash}=require('node:crypto');
const {authorize}=require('./platform-permissions.cjs');
const {analyzeCatalogueImport}=require('./catalogue-import.cjs');
const {CONTRACT_VERSION}=require('./catalogue-workbook-contract.cjs');
const {validateDosageBundle,dosageFromDetails,applyDosageBundle}=require('./correction-dosage.cjs');
const fields=new Set(['executionDescription','safety','dosage','successCriteria','easier','harder','accessibility','restrictions','objective']);
const versionPattern=/^[A-Za-z0-9_.-]{1,80}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const digestExercise=e=>createHash('sha256').update(JSON.stringify([e.discipline,e.version,e.reference,e.name,e.family,e.details])).digest('hex');
const fail=(status,code)=>({ok:false,status,code});
function prepareCorrectionCandidate(actor,{baseVersion,targetVersion,baseCount,exercises,proposals}={}){
 if(!authorize(actor,'catalogue','import'))return fail(403,'forbidden');
 if(typeof baseVersion!=='string'||!versionPattern.test(baseVersion)||typeof targetVersion!=='string'||!versionPattern.test(targetVersion)||baseVersion===targetVersion||/^recette[-_]/i.test(targetVersion)||!Number.isSafeInteger(baseCount)||baseCount<1||baseCount>2000||!Array.isArray(exercises)||exercises.length!==baseCount||!Array.isArray(proposals)||proposals.length<1||proposals.length>100)return fail(400,'invalid-scope');
 if(exercises.some(e=>!e||e.discipline!=='taiso'||e.version!==baseVersion||e.details?.contractVersion!==CONTRACT_VERSION))return fail(409,'invalid-base');
 const base=analyzeCatalogueImport(JSON.stringify({discipline:'taiso',version:baseVersion,exercises:exercises.map(({reference,name,family,details})=>({reference,name,family,details}))}),'taiso');
 if(!base.ok)return fail(409,'invalid-base');
 const originals=new Map(exercises.map(e=>[e.reference,e])),candidate=new Map(base.canonical.exercises.map(e=>[e.reference,{...e,details:{...e.details}}]));
 const seenIds=new Set(),seenFields=new Set(),changes=[];
 for(const p of proposals){
  if(!p||typeof p.id!=='string'||!uuid.test(p.id)||seenIds.has(p.id)||p.discipline!=='taiso'||p.version!==baseVersion||p.decision!=='approve-for-review'||!fields.has(p.field)||typeof p.afterValue!=='string'||!p.afterValue.trim()||p.afterValue===p.beforeValue)return fail(409,'invalid-proposal');
  seenIds.add(p.id);
  if(p.field==='dosage'&&(!validateDosageBundle(p.beforeDosage)||!validateDosageBundle(p.afterDosage)))return fail(409,'structured-dosage-reconciliation-required');
  if(p.field!=='dosage'&&(p.beforeDosage!=null||p.afterDosage!=null))return fail(409,'invalid-proposal');
  const original=originals.get(p.reference),next=candidate.get(p.reference),key=JSON.stringify([p.reference,p.field]);
  if(!original||!next||digestExercise(original)!==p.baseHash||(original.details[p.field]??null)!==p.beforeValue)return fail(409,'stale-proposal');
  if(seenFields.has(key))return fail(409,'conflicting-proposals');
  seenFields.add(key);
  next.details[p.field]=p.afterValue;
  const change={id:p.id,reference:p.reference,field:p.field,beforeValue:p.beforeValue,afterValue:p.afterValue};
  if(p.field==='dosage'){
   const before=dosageFromDetails(original.details),expected=validateDosageBundle(p.beforeDosage),after=validateDosageBundle(p.afterDosage);
   if(!before||JSON.stringify(before)!==JSON.stringify(expected))return fail(409,'stale-proposal');
   applyDosageBundle(next.details,after);
   change.beforeDosage=before;change.afterDosage=after;
  }
  changes.push(change);
 }
 const checked=analyzeCatalogueImport(JSON.stringify({discipline:'taiso',version:targetVersion,exercises:[...candidate.values()]}),'taiso');
 if(!checked.ok)return {...fail(409,'invalid-candidate'),errorCount:checked.errorCount,errors:checked.errors};
 if(checked.report.count!==baseCount)return fail(409,'count-changed');
 return {ok:true,status:200,preview:{schema:'JSB-CORRECTION-PREVIEW-1',baseVersion,targetVersion,count:baseCount,hash:checked.report.hash,changes,structuralValidation:true,scientificValidation:false,publishable:false},canonical:checked.canonical};
}
module.exports=Object.freeze({digestExercise,prepareCorrectionCandidate});
