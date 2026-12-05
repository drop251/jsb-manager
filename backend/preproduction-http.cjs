'use strict';
const {readFile,lstat,realpath}=require('node:fs/promises');
const {resolve,join}=require('node:path');
const {createHash}=require('node:crypto');
// Serve only the files from the independently built authentication distribution.
// Access control for the entire preproduction host must be supplied by the
// deployment gateway. This module deliberately does not start a listener.
async function createPreproductionHandler({app,origin,directory,authHandler,authorizeAccess,otherOrigin}={}){
 if(!['public','admin'].includes(app)||typeof authHandler!=='function'||typeof authorizeAccess!=='function'||typeof directory!=='string')throw TypeError('Configuration de préproduction requise');
 const u=new URL(origin);
 if(u.protocol!=='https:'||u.origin!==origin)throw TypeError('Origine HTTPS exacte requise');
 let otherEntry=null;
 if(otherOrigin!==undefined){
  const other=new URL(otherOrigin);
  if(other.protocol!=='https:'||other.origin!==otherOrigin||other.hostname===u.hostname)throw TypeError('Origine HTTPS distincte requise');
  otherEntry=other.origin+(app==='admin'?'/public/auth.html':'/admin/auth.html');
 }
 const root=await realpath(resolve(directory));
 const manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
 const entry='/'+app+'/auth.html';
 const types=new Map([[entry,'text/html; charset=utf-8'],['/'+app+'/auth-page.mjs','text/javascript; charset=utf-8'],['/shared/auth-client.mjs','text/javascript; charset=utf-8'],['/shared/edge-swipe.js','text/javascript; charset=utf-8'],['/shared/legal-content.mjs','text/javascript; charset=utf-8'],['/shared/legal-ui.mjs','text/javascript; charset=utf-8']]);
 if(app==='public'){types.set('/public/offline.html','text/html; charset=utf-8');types.set('/public/offline.mjs','text/javascript; charset=utf-8');types.set('/public/offline-vault.mjs','text/javascript; charset=utf-8');for(const url of ['/public/taiso-offline-create.mjs','/public/attendance-vault.mjs','/public/attendance-ui.mjs','/public/terrain-feedback.mjs','/shared/attendance-sync.js'])types.set(url,'text/javascript; charset=utf-8');types.set('/public/offline-sw.js','text/javascript; charset=utf-8');}
 if(manifest.app!==app||manifest.purpose!=='preproduction-auth-only'||manifest.entrypoint!==entry||Object.keys(manifest.files||{}).length!==types.size)throw Error('Distribution incompatible');
 const assets=new Map();
 for(const [url,type] of types){
  const name=url.slice(1),filename=join(root,name);
  if(!(await lstat(filename)).isFile()||await realpath(filename)!==filename)throw Error('Fichier non autorisé');
  const bytes=await readFile(filename);
  if(createHash('sha256').update(bytes).digest('hex')!==manifest.files[name])throw Error('Intégrité de la distribution invalide');
  assets.set(url,{bytes,type});
 }
 // Fingerprint verified asset hashes, not credentials or deployment metadata.
 const release=createHash('sha256').update(JSON.stringify([app,...Object.entries(manifest.files).sort(([a],[b])=>a.localeCompare(b))])).digest('hex');
 const document=assets.get(entry),html=document.bytes.toString('utf8');
 if(!html.includes('</head>')||html.includes('name="jsb-release"'))throw Error('Document de version incompatible');
 document.bytes=Buffer.from(html.replace('</head>','<meta name="jsb-release" content="'+release+'"></head>'),'utf8');
 const headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"};
 function empty(res,status,extra={}){res.writeHead(status,{...headers,...extra});res.end();}
 return async function handle(req,res){
  try{
   if(req.headers.host!==u.host)return empty(res,421);
   if(await authorizeAccess(req)!==true){
    // Give document navigations a real error document rather than an empty
    // HTTP 403 (Chromium may otherwise commit an internal error page).
    // No application content, credentials, or cached private data is exposed.
    if(typeof req.url==='string'&&!req.url.startsWith('/api/')&&(req.method==='GET'||req.method==='HEAD')){
     const body=Buffer.from('Accès refusé.','utf8');
     res.writeHead(403,{...headers,'Content-Type':'text/plain; charset=utf-8','Content-Length':body.length});
     return res.end(req.method==='HEAD'?undefined:body);
    }
    return empty(res,403);
   }
   if(typeof req.url!=='string')return empty(res,400);
   if(req.url.startsWith('/api/'))return await authHandler(req,res);
   if(req.method!=='GET'&&req.method!=='HEAD')return empty(res,405,{Allow:'GET, HEAD'});
   if(req.url==='/switch-workspace'&&otherEntry)return empty(res,302,{Location:otherEntry});
   if(req.url==='/')return empty(res,302,{Location:entry});
   const asset=assets.get(req.url);
   if(!asset)return empty(res,404);
   res.writeHead(200,{...headers,'Content-Type':asset.type,'Content-Length':asset.bytes.length,...(req.url===entry?{'X-JSB-Release':release}:{}),...(app==='public'&&req.url==='/public/offline-sw.js'?{'Service-Worker-Allowed':'/'}:{})});
   res.end(req.method==='HEAD'?undefined:asset.bytes);
  }catch(_){if(!res.headersSent)empty(res,503);else res.destroy();}
 };
}
module.exports=Object.freeze({createPreproductionHandler});
