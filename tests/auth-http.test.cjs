'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {createAuthHttpHandler}=require('../backend/auth-http.cjs');
const tokenA='a'.repeat(43),tokenB='b'.repeat(43),adminToken='c'.repeat(43);
async function fixture(app,run,extras={}){
 const actors=new Map([[tokenA,{id:'coach-a',role:'coach',status:'active',authenticated:true}],[tokenB,{id:'individual-b',role:'individual',status:'active',authenticated:true}],[adminToken,{id:'admin-a',role:'admin',status:'active',authenticated:true}]]);
 const calls=[],revoked=[];let handler;
 const server=http.createServer((req,res)=>handler(req,res));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const host='127.0.0.1:'+server.address().port,origin='https://'+host;
 const accepted=(...args)=>{calls.push(args);return {ok:true,status:202}};
 handler=createAuthHttpHandler({app,origin,sourceId:()=> 'trusted-source',
  loginService:{login:async input=>{calls.push(['login',input]);if(input.password!=='valid')return {ok:false,status:401};return {ok:true,status:200,token:input.email==='admin@example.test'?adminToken:tokenB,expiresAt:60000};}},
  sessions:{resolveSession:async token=>actors.get(token),revoke:async token=>{revoked.push(token);actors.delete(token);}},
  registration:{register:(...args)=>accepted('register',...args)},verification:{verify:(...args)=>accepted('verify',...args)},resend:{resend:(...args)=>accepted('resend',...args)},
  passwordReset:{request:(...args)=>accepted('resetRequest',...args),confirm:(...args)=>accepted('resetConfirm',...args)},now:()=>1000,...extras});
 const request=(path,{method='GET',body,headers={}}={})=>new Promise((resolve,reject)=>{
  const data=body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body);
  const req=http.request({host:'127.0.0.1',port:server.address().port,path,method,headers:{Host:host,...(method==='POST'?{Origin:origin,'Content-Type':'application/json'}:{}),...(data!==undefined?{'Content-Length':Buffer.byteLength(data)}:{}),...headers}},res=>{
   let raw='';res.setEncoding('utf8');res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:JSON.parse(raw)}));
  });req.on('error',reject);req.end(data);
 });
 try{await run({request,calls,revoked,origin});}finally{await new Promise(resolve=>server.close(resolve));}
}
test('HTTP public : session, changement de compte et révocation locale sans fuite du jeton',async()=>fixture('public',async({request,calls,revoked})=>{
 const headers={Cookie:'__Host-jsb-public='+tokenA};
 const before=await request('/api/session',{headers});
 assert.deepEqual(before.body,{ok:true,account:{id:'coach-a',role:'coach'}});
 assert.match(before.headers['cache-control'],/no-store/);
 const failed=await request('/api/login',{method:'POST',headers,body:{email:'b@example.test',password:'bad'}});
 assert.equal(failed.status,401);assert.deepEqual(revoked,[]);
 const switched=await request('/api/login',{method:'POST',headers,body:{email:'b@example.test',password:'valid',sourceId:'forged',role:'admin',mfaCode:'ignored'}});
 assert.equal(switched.status,200);assert.deepEqual(switched.body,{ok:true,account:{id:'individual-b',role:'individual'}});
 assert.deepEqual(calls.at(-1),['login',{email:'b@example.test',password:'valid',sourceId:'trusted-source'}]);
 assert.deepEqual(revoked,[tokenA]);
 assert.match(switched.headers['set-cookie'][0],/^__Host-jsb-public=b{43}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=59$/);
 assert.equal((await request('/api/session',{headers})).status,401);
 const next={Cookie:'__Host-jsb-public='+tokenB};
 const logout=await request('/api/logout',{method:'POST',body:{},headers:next});
 assert.equal(logout.status,200);assert.match(logout.headers['set-cookie'][0],/Max-Age=0$/);
 assert.deepEqual(revoked,[tokenA,tokenB]);
}));
test('HTTP : isolation des origines, rôles, méthodes et cookies',async()=>{
 await fixture('public',async({request,calls,revoked})=>{
  assert.equal((await request('/api/session',{headers:{Cookie:'__Host-jsb-public='+adminToken}})).status,401);
  assert.equal((await request('/api/session',{headers:{Cookie:'__Host-jsb-admin='+tokenA}})).status,401);
  assert.equal((await request('/api/session',{headers:{Cookie:'__Host-jsb-public='+tokenA+'; __Host-jsb-public='+tokenB}})).status,401);
  for(const headers of [{Origin:'https://other.example'},{Origin:''},{'Sec-Fetch-Site':'same-site'},{Host:'evil.example'}]){
   const r=await request('/api/login',{method:'POST',headers,body:{}});assert.ok([403,421].includes(r.status));
  }
  assert.equal((await request('/api/login')).status,405);
  assert.equal((await request('/api/verify-email?token=secret',{method:'POST',body:{}})).status,404);
  assert.equal((await request('/api/login',{method:'POST',body:'{'})).status,400);
  assert.equal((await request('/api/login',{method:'POST',body:[],headers:{'Content-Type':'text/plain'}})).status,415);
  assert.equal((await request('/api/login',{method:'POST',body:{x:'x'.repeat(9000)}})).status,413);
  assert.deepEqual(calls,[]);assert.deepEqual(revoked,[]);
  const wrong=await request('/api/login',{method:'POST',body:{email:'admin@example.test',password:'valid'}});
  assert.equal(wrong.status,503);assert.equal(wrong.headers['set-cookie'],undefined);
 });
 await fixture('admin',async({request,calls})=>{
  assert.equal((await request('/api/session',{headers:{Cookie:'__Host-jsb-admin='+tokenA}})).status,401);
  assert.equal((await request('/api/register',{method:'POST',body:{}})).status,404);
  assert.equal((await request('/api/password-reset/request',{method:'POST',body:{}})).status,404);
  const r=await request('/api/login',{method:'POST',body:{email:'admin@example.test',password:'valid',mfaCode:'123456'}});
  assert.equal(r.status,200);assert.match(r.headers['set-cookie'][0],/^__Host-jsb-admin=/);assert.equal(calls[0][1].mfaCode,'123456');
 });
});
test('HTTP public : transmission minimale vers les services de compte',async()=>fixture('public',async({request,calls})=>{
 const inputs=[['/api/register',{email:'a@example.test',password:'valid',role:'coach',sourceId:'fake'}],['/api/verify-email',{token:tokenA}],['/api/resend-verification',{email:'a@example.test'}],['/api/password-reset/request',{email:'a@example.test'}],['/api/password-reset/confirm',{token:tokenA,password:'valid'}]];
 for(const [path,body] of inputs){const r=await request(path,{method:'POST',body});assert.equal(r.status,202);assert.deepEqual(r.body,{ok:true});assert.equal(r.headers['set-cookie'],undefined);}
 assert.deepEqual(calls,[['register',{email:'a@example.test',password:'valid',role:'coach'},'trusted-source'],['verify',tokenA,'trusted-source'],['resend','a@example.test','trusted-source'],['resetRequest','a@example.test','trusted-source'],['resetConfirm',{token:tokenA,password:'valid'},'trusted-source']]);
}));

test('HTTP Terrain : routes optionnelles, origine, rôle et compte attendu',async()=>{
 const submit='/api/terrain/submit',review='/api/admin/terrain/review';
 const coachHeaders={Cookie:'__Host-jsb-public='+tokenA},individualHeaders={Cookie:'__Host-jsb-public='+tokenB},adminHeaders={Cookie:'__Host-jsb-admin='+adminToken};
 const report={contract:'JSB-TERRAIN-1',confirmed:true},calls=[];
 const submitBody={expectedAccount:'coach-a',report};
 await fixture('public',async({request})=>{
  assert.equal((await request(submit,{method:'POST',headers:coachHeaders,body:submitBody})).status,404);
 });
 await fixture('public',async({request})=>{
  assert.equal((await request(review,{method:'POST',headers:coachHeaders,body:{}})).status,404);
  assert.equal((await request(submit,{method:'POST',body:submitBody})).status,401);
  assert.equal((await request(submit,{method:'POST',headers:individualHeaders,body:submitBody})).status,403);
  assert.equal((await request(submit,{method:'POST',headers:{...coachHeaders,Origin:'https://other.example'},body:submitBody})).status,403);
  assert.equal((await request(submit,{method:'POST',headers:coachHeaders,body:{...submitBody,expectedAccount:'coach-b'}})).status,409);
  assert.equal((await request(submit,{method:'POST',headers:coachHeaders,body:{...submitBody,session:{}}})).status,400);
  assert.equal(calls.length,0);
  const result=await request(submit,{method:'POST',headers:coachHeaders,body:submitBody});
  assert.equal(result.status,200);assert.deepEqual(result.body,{ok:true,receipt:{state:'transmitted'}});
  assert.equal(calls.length,1);assert.equal(calls[0][0].id,'coach-a');assert.deepEqual(calls[0][1],report);
  assert.equal(calls[0][2],'trusted-source');assert.match(calls[0][3],/^[a-f0-9]{64}$/);
 },{terrainSubmit:async(...args)=>{calls.push(args);return {ok:true,status:200,receipt:{state:'transmitted'},internal:'not-exposed'};}});
 await fixture('admin',async({request})=>{
  assert.equal((await request(submit,{method:'POST',headers:adminHeaders,body:submitBody})).status,404);
  assert.equal((await request(review,{method:'POST',headers:{Cookie:'__Host-jsb-admin='+tokenA},body:{expectedAccount:'admin-a',offset:0}})).status,401);
  assert.equal((await request(review,{method:'POST',headers:adminHeaders,body:{expectedAccount:'admin-a',offset:0,ownerId:'coach-a'}})).status,400);
  const result=await request(review,{method:'POST',headers:adminHeaders,body:{expectedAccount:'admin-a',offset:0}});
  assert.equal(result.status,200);assert.deepEqual(result.body,{ok:true,review:{items:[],offset:0}});
 },{terrainReview:async(actor,body)=>{assert.equal(actor.role,'admin');assert.deepEqual(body,{offset:0});return {ok:true,status:200,review:{items:[],offset:0},internal:'not-exposed'};}});
});

test('HTTP dossier pédagogique : lecture administrative optionnelle et stricte',async()=>{
 const path='/api/admin/terrain/dossier',body={expectedAccount:'admin-a',version:'fixture-v1',reference:'JSB-TAISO-FICTIF-01'},headers={Cookie:'__Host-jsb-admin='+adminToken};
 await fixture('public',async({request})=>{
  assert.equal((await request(path,{method:'POST',headers:{Cookie:'__Host-jsb-public='+tokenA},body})).status,404);
 });
 await fixture('admin',async({request})=>{
  assert.equal((await request(path,{method:'POST',headers,body})).status,404);
 });
 let calls=0;
 await fixture('admin',async({request})=>{
  assert.equal((await request(path,{method:'POST',body})).status,401);
  assert.equal((await request(path,{method:'POST',headers,body:{...body,ownerId:'coach-a'}})).status,400);
  assert.equal((await request(path,{method:'POST',headers,body:{...body,expectedAccount:'another'}})).status,409);
  assert.equal((await request(path,{method:'POST',headers:{...headers,Origin:'https://other.example'},body})).status,403);
  assert.equal(calls,0);
  const result=await request(path,{method:'POST',headers,body});
  assert.equal(result.status,200);assert.deepEqual(result.body,{ok:true,dossier:{assessment:{publishable:false}}});assert.equal(calls,1);
 },{terrainDossier:async(actor,input)=>{calls++;assert.equal(actor.role,'admin');assert.deepEqual(input,{version:body.version,reference:body.reference});return {ok:true,status:200,dossier:{assessment:{publishable:false}},internal:'not-exposed'};}});
});

test('HTTP corrections : activation indépendante, routes Admin, compte et origine',async()=>{
 const base='/api/admin/terrain/corrections/',headers={Cookie:'__Host-jsb-admin='+adminToken};
 const input={id:'fixture',confirmed:true},body={expectedAccount:'admin-a',input};
 await fixture('public',async({request})=>{
  assert.equal((await request(base+'propose',{method:'POST',headers:{Cookie:'__Host-jsb-public='+tokenA},body})).status,404);
 });
 await fixture('admin',async({request})=>{
  assert.equal((await request(base+'propose',{method:'POST',headers,body})).status,404);
  assert.equal((await request('/api/session',{headers})).body.terrainCorrections,undefined);
 });
 let calls=0;
 await fixture('admin',async({request})=>{
  assert.equal((await request('/api/session',{headers})).body.terrainCorrections,true);
  assert.equal((await request(base+'propose',{method:'POST',body})).status,401);
  assert.equal((await request(base+'propose',{method:'POST',headers:{...headers,Origin:'https://other.example'},body})).status,403);
  assert.equal((await request(base+'propose',{method:'POST',headers,body:{...body,expectedAccount:'another'}})).status,409);
  assert.equal((await request(base+'propose',{method:'POST',headers,body:{...body,sessionId:'private'}})).status,400);
  assert.equal((await request(base+'publish',{method:'POST',headers,body})).status,404);
  assert.equal(calls,0);
  const proposed=await request(base+'propose',{method:'POST',headers,body});
  assert.deepEqual(proposed.body,{ok:true,proposal:{id:'fixture',publishable:false}});
  const decided=await request(base+'decide',{method:'POST',headers,body});
  assert.deepEqual(decided.body,{ok:true,decision:{id:'fixture',publishable:false}});
  const history=await request(base+'history',{method:'POST',headers,body:{expectedAccount:'admin-a',version:'v1',reference:'JSB-TAISO-FICTIF-01',offset:0}});
  assert.deepEqual(history.body,{ok:true,history:{items:[],publishable:false}});
  const approved=await request(base+'approved',{method:'POST',headers,body:{expectedAccount:'admin-a',input:{offset:0}}});
  assert.deepEqual(approved.body,{ok:true,approved:{items:[],publishable:false}});
  const preview=await request(base+'preview',{method:'POST',headers,body});
  assert.deepEqual(preview.body,{ok:true,preview:{publishable:false}});
  assert.equal(calls,5);
 },{terrainCorrection:async(actor,action,payload)=>{
  calls++;assert.equal(actor.role,'admin');
  if(action==='history'){assert.deepEqual(payload,{version:'v1',reference:'JSB-TAISO-FICTIF-01',offset:0});return {ok:true,status:200,history:{items:[],publishable:false},internal:'not-exposed'};}
  if(action==='approved'){assert.deepEqual(payload,{offset:0});return {ok:true,status:200,approved:{items:[],publishable:false}};}
  if(action==='preview'){assert.deepEqual(payload,input);return {ok:true,status:200,preview:{publishable:false},canonical:'never exposed'};}
  assert.deepEqual(payload,input);
  return {ok:true,status:200,[action==='propose'?'proposal':'decision']:{id:'fixture',publishable:false},internal:'not-exposed'};
 }});
});

test('HTTP publication corrigée : autorisation distincte des corrections, Admin uniquement',async()=>{
 const path='/api/admin/terrain/corrections/publish',headers={Cookie:'__Host-jsb-admin='+adminToken};
 const input={baseVersion:'v1',expectedGeneration:'1',targetVersion:'v2',proposalIds:['fixture'],expectedHash:'f'.repeat(64),confirmed:true,confirmationVersion:'v2',reviewConfirmed:true};
 const body={expectedAccount:'admin-a',input},publication={discipline:'taiso',version:'v2',previousVersion:'v1',hash:input.expectedHash,count:2,generation:'2',correctionCount:1};
 let calls=0;
 const terrainCorrection=async()=>{throw Error('wrong handler');};
 await fixture('admin',async({request})=>{
  assert.equal((await request(path,{method:'POST',headers,body})).status,404);
  assert.equal((await request('/api/session',{headers})).body.terrainPublication,undefined);
 },{terrainCorrection});
 await fixture('public',async({request})=>{
  assert.equal((await request(path,{method:'POST',headers:{Cookie:'__Host-jsb-public='+tokenA},body})).status,404);
  assert.equal((await request('/api/session',{headers:{Cookie:'__Host-jsb-public='+tokenA}})).body.terrainPublication,undefined);
 });
 await fixture('admin',async({request})=>{
  assert.equal((await request('/api/session',{headers})).body.terrainPublication,true);
  assert.equal((await request(path,{method:'POST',body})).status,401);
  assert.equal((await request(path,{method:'POST',headers:{...headers,Origin:'https://other.example'},body})).status,403);
  assert.equal((await request(path,{method:'POST',headers,body:{...body,expectedAccount:'another'}})).status,409);
  assert.equal((await request(path,{method:'POST',headers,body:{...body,extra:'private'}})).status,400);
  assert.equal(calls,0);
  const result=await request(path,{method:'POST',headers,body});
  assert.equal(result.status,200);assert.deepEqual(result.body,{ok:true,publication});assert.equal(calls,1);
 },{terrainCorrection,terrainPublication:async(actor,received)=>{
  calls++;assert.equal(actor.role,'admin');assert.deepEqual(received,input);
  return {ok:true,status:200,publication,canonical:'not exposed'};
 }});
});

test('HTTP sécurité Terrain : consultation et maintien réservés à Admin, aucune levée',async()=>{
 const base='/api/admin/terrain/safety/',headers={Cookie:'__Host-jsb-admin='+adminToken};
 const input={version:'fixture-v1',reference:'JSB-TAISO-FICTIF-01',revision:1,reason:'Maintien de recette',confirmed:true};
 const body={expectedAccount:'admin-a',input},list={expectedAccount:'admin-a',input:{offset:0}};
 const safety={items:[],offset:0,hasMore:false,publishable:false};
 const review={version:input.version,reference:input.reference,revision:1,state:'hold-maintained',publishable:false};
 let calls=0;
 const terrainReview=async()=>({ok:true,status:200,review:{items:[],offset:0}});
 await fixture('admin',async({request})=>{
  assert.equal((await request(base+'list',{method:'POST',headers,body:list})).status,404);
  assert.equal((await request('/api/session',{headers})).body.terrainSafety,undefined);
 },{terrainReview});
 await fixture('public',async({request})=>{
  assert.equal((await request(base+'list',{method:'POST',headers:{Cookie:'__Host-jsb-public='+tokenA},body:list})).status,404);
  assert.equal((await request(base+'maintain',{method:'POST',headers:{Cookie:'__Host-jsb-public='+tokenA},body})).status,404);
 });
 await fixture('admin',async({request})=>{
  assert.equal((await request('/api/session',{headers})).body.terrainSafety,true);
  assert.equal((await request(base+'maintain',{method:'POST',body})).status,401);
  assert.equal((await request(base+'maintain',{method:'POST',headers:{...headers,Origin:'https://other.example'},body})).status,403);
  assert.equal((await request(base+'maintain',{method:'POST',headers,body:{...body,expectedAccount:'other'}})).status,409);
  assert.equal((await request(base+'maintain',{method:'POST',headers,body:{...body,extra:'private'}})).status,400);
  assert.equal((await request(base+'clear',{method:'POST',headers,body})).status,404);
  assert.equal(calls,0);
  assert.deepEqual((await request(base+'list',{method:'POST',headers,body:list})).body,{ok:true,safety});
  assert.deepEqual((await request(base+'maintain',{method:'POST',headers,body})).body,{ok:true,review});
  assert.equal(calls,2);
 },{terrainReview,terrainSafety:async(actor,action,received)=>{
  calls++;assert.equal(actor.role,'admin');
  if(action==='list'){assert.deepEqual(received,{offset:0});return {ok:true,status:200,safety,internal:'not exposed'};}
  assert.equal(action,'maintain');assert.deepEqual(received,input);return {ok:true,status:200,review,internal:'not exposed'};
 }});
});

test('HTTP réévaluations : activation distincte des corrections, Admin et aucune levée',async()=>{
 const base='/api/admin/terrain/safety/',headers={Cookie:'__Host-jsb-admin='+adminToken};
 const input={id:'fixture',version:'v1',reference:'JSB-TAISO-FICTIF-01'},body={expectedAccount:'admin-a',input};
 const terrainReview=async()=>({ok:true,status:200,review:{items:[],offset:0}});
 const terrainCorrection=async()=>{throw Error('wrong service');};
 let calls=0;
 const terrainSafety=async(actor,action,received)=>{
  calls++;assert.equal(actor.role,'admin');assert.deepEqual(received,input);
  assert.ok(['reassess','history'].includes(action));
  return {ok:true,status:200,[action==='reassess'?'reassessment':'history']:{publishable:false,clearanceAuthorized:false},internal:'not exposed'};
 };
 await fixture('admin',async({request})=>{
  for(const action of ['reassess','history','clear'])assert.equal((await request(base+action,{method:'POST',headers,body})).status,404);
 },{terrainReview,terrainSafety});
 await fixture('public',async({request})=>{
  for(const action of ['reassess','history','clear'])assert.equal((await request(base+action,{method:'POST',headers:{Cookie:'__Host-jsb-public='+tokenA},body})).status,404);
 });
 await fixture('admin',async({request})=>{
  assert.equal((await request(base+'reassess',{method:'POST',body})).status,401);
  assert.equal((await request(base+'reassess',{method:'POST',headers:{...headers,Origin:'https://other.example'},body})).status,403);
  assert.equal((await request(base+'reassess',{method:'POST',headers,body:{...body,expectedAccount:'other'}})).status,409);
  assert.equal((await request(base+'clear',{method:'POST',headers,body})).status,404);
  assert.equal(calls,0);
  assert.deepEqual((await request(base+'reassess',{method:'POST',headers,body})).body,{ok:true,reassessment:{publishable:false,clearanceAuthorized:false}});
  assert.deepEqual((await request(base+'history',{method:'POST',headers,body})).body,{ok:true,history:{publishable:false,clearanceAuthorized:false}});
  assert.equal(calls,2);
 },{terrainReview,terrainSafety,terrainCorrection});
});
