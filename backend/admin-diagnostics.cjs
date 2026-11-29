'use strict';
const {execFile}=require('node:child_process');
const {isAbsolute}=require('node:path');
// Fixed, bounded local checks only: no user paths, environment values or external URLs.
function createAdminDiagnostics({pool,xlsxPython,now=Date.now,accountActionsEnabled=false,publicationConfigured=false,restorationConfigured=false}={}){
 if(typeof pool?.query!=='function'||typeof now!=='function'||(xlsxPython!==undefined&&!isAbsolute(xlsxPython)))throw TypeError('Configuration invalide');
 let running=null;
 async function check(){
  const db=await pool.query({text:'SELECT 1 AS ready',query_timeout:3000}).then(r=>r.rows[0]?.ready===1?'available':'unavailable',()=> 'unavailable');
  const audit=await pool.query({text:'SELECT id,action,occurred_at FROM jsb_auth.admin_account_actions WHERE false',query_timeout:3000}).then(()=> 'available',()=> 'unavailable');
  const excel=xlsxPython===undefined?'not-configured':await new Promise(resolve=>execFile(xlsxPython,['-I','-B','-c','import openpyxl, defusedxml'],{timeout:4000,maxBuffer:16384,killSignal:'SIGKILL',env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8'}},error=>resolve(error?'unavailable':'available')));
  return {at:now(),api:'available',database:db,audit,excel,accountActionsEnabled,publicationConfigured,restorationConfigured};
 }
 return function diagnose(){
  if(!running)running=check().finally(()=>{running=null;});
  return running;
 };
}
module.exports=Object.freeze({createAdminDiagnostics});
