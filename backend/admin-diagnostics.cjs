'use strict';
const {execFile}=require('node:child_process');
const {isAbsolute}=require('node:path');
const {CONTRACT_VERSION,CONTRACTS,validateWorkbookRow}=require('../core/catalogue-workbook-contract.cjs');
function auditStoredTaiso(rows){
 const counts={state:'checked',checked:rows.length,conforming:0,nonconforming:0,invalidReference:0,invalidDosage:0,missingSafety:0,missingContractMarker:0};
 for(const row of rows){
  const d=row.pedagogical_details;
  const details=d&&typeof d==='object'&&!Array.isArray(d)?d:{};
  const record=Object.fromEntries(CONTRACTS.taiso.map(([,key])=>[key,details[key]]));
  Object.assign(record,{reference:row.reference,name:row.name,family:row.family,discipline:'Taïso'});
  const errors=validateWorkbookRow('taiso',record);
  const marker=details.contractVersion===CONTRACT_VERSION;
  if(!marker)counts.missingContractMarker++;
  if(!errors.length&&marker)counts.conforming++;else counts.nonconforming++;
  if(errors.some(e=>e.field==='reference'))counts.invalidReference++;
  if(errors.some(e=>['dosage','dosageMode','effortSeconds','repetitions'].includes(e.field)))counts.invalidDosage++;
  if(errors.some(e=>e.field==='safety'))counts.missingSafety++;
 }
 return counts;
}
// Fixed, bounded local checks only: no user paths, environment values or external URLs.
function createAdminDiagnostics({pool,xlsxPython,now=Date.now,accountActionsEnabled=false,publicationConfigured=false,restorationConfigured=false}={}){
 if(typeof pool?.query!=='function'||typeof now!=='function'||(xlsxPython!==undefined&&!isAbsolute(xlsxPython)))throw TypeError('Configuration invalide');
 let running=null;
 async function check(){
  const db=await pool.query({text:'SELECT 1 AS ready',query_timeout:3000}).then(r=>r.rows[0]?.ready===1?'available':'unavailable',()=> 'unavailable');
  const audit=await pool.query({text:'SELECT id,action,occurred_at FROM jsb_auth.admin_account_actions WHERE false',query_timeout:3000}).then(()=> 'available',()=> 'unavailable');
  // Only aggregated metadata for the active Taïso release; no exercise or user data leaves PostgreSQL.
  const catalogue=await pool.query({text:`SELECT c.version,c.generation::text AS generation,
    count(e.reference)::integer AS count,
    (count(e.reference)-count(DISTINCT lower(btrim(e.reference))))::integer AS "duplicateReferences",
    count(*) FILTER(WHERE e.reference IS NOT NULL AND (btrim(e.reference)='' OR btrim(coalesce(e.name,''))='' OR btrim(coalesce(e.family,''))=''))::integer AS "missingBasics",
    count(*) FILTER(WHERE e.reference IS NOT NULL AND (e.pedagogical_details IS NULL OR e.pedagogical_details='{}'::jsonb))::integer AS "missingDetails"
    FROM jsb_catalogue.current_release c LEFT JOIN jsb_catalogue.exercises e
    ON e.discipline=c.discipline AND e.version=c.version WHERE c.discipline='taiso'
    GROUP BY c.version,c.generation`,query_timeout:3000}).then(r=>r.rows.length===0?{state:'unpublished'}:{state:'published',...r.rows[0]},()=>({state:'unavailable'}));
  // Reuse the workbook contract on stored canonical fields, not on reconstructed Excel bytes.
  // Read a bounded snapshot of the same version AND generation as the aggregate above.
  if(catalogue.state==='published'){
   catalogue.contract=await pool.query({text:`SELECT e.reference,e.name,e.family,e.pedagogical_details
    FROM jsb_catalogue.current_release c LEFT JOIN jsb_catalogue.exercises e
    ON e.discipline=c.discipline AND e.version=c.version
    WHERE c.discipline='taiso' AND c.version=$1 AND c.generation::text=$2
    ORDER BY e.reference LIMIT 2001`,values:[catalogue.version,catalogue.generation],query_timeout:3000}).then(r=>{
     if(!r.rows.length)return {state:'changed'};
     const rows=r.rows.filter(e=>e.reference!==null);
     if(rows.length>2000||catalogue.count>2000)return {state:'limit'};
     if(rows.length!==catalogue.count)return {state:'changed'};
     return auditStoredTaiso(rows);
    },()=>({state:'unavailable'}));
  }
  const excel=xlsxPython===undefined?'not-configured':await new Promise(resolve=>execFile(xlsxPython,['-I','-B','-c','import openpyxl, defusedxml'],{timeout:4000,maxBuffer:16384,killSignal:'SIGKILL',env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8'}},error=>resolve(error?'unavailable':'available')));
  return {at:now(),api:'available',database:db,audit,excel,catalogue,accountActionsEnabled,publicationConfigured,restorationConfigured};
 }
 return function diagnose(){
  if(!running)running=check().finally(()=>{running=null;});
  return running;
 };
}
module.exports=Object.freeze({createAdminDiagnostics,auditStoredTaiso});
