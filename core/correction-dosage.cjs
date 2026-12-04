'use strict';
const {TAISO_MODES}=require('./catalogue-workbook-contract.cjs');
const keys=['dosageMode','effortSeconds','repetitions'];
const exact=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const number=(v,max)=>typeof v==='string'&&/^[1-9][0-9]*$/.test(v)&&Number(v)<=max;
function validateDosageBundle(v){
 if(!exact(v)||!TAISO_MODES.includes(v.dosageMode))return null;
 const {dosageMode,effortSeconds,repetitions}=v;
 const duration=number(effortSeconds,7200),reps=number(repetitions,10000);
 if(!(dosageMode==='Répétitions'&&effortSeconds===null&&reps||dosageMode==='Durée'&&duration&&repetitions===null||dosageMode==='Durée et répétitions'&&duration&&reps))return null;
 return {dosageMode,effortSeconds,repetitions};
}
const dosageFromDetails=d=>validateDosageBundle({dosageMode:d?.dosageMode??null,effortSeconds:d?.effortSeconds??null,repetitions:d?.repetitions??null});
function applyDosageBundle(details,bundle){
 const checked=validateDosageBundle(bundle);
 if(!checked)throw TypeError('Dosage structuré invalide');
 for(const k of keys){if(checked[k]===null)delete details[k];else details[k]=checked[k];}
}
module.exports=Object.freeze({validateDosageBundle,dosageFromDetails,applyDosageBundle});
