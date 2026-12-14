import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import app from '../worker/index.js';
import gateway from '../parent-gateway/index.js';
const env={IMAGEKIT_PRIVATE_KEY:'test-private',IMAGEKIT_PUBLIC_KEY:'test-public',PARENT_GATEWAY_SECRET:'test-gateway-secret'};
const origin='https://private.example',id='a'.repeat(24),linkTag='salvo-upload-link-record';
let record={fileId:id,isPrivateFile:true,tags:[linkTag],description:JSON.stringify({schema:1,name:'Winter Kickoff',folder:'/salvo-soccer/events/winter_kickoff',enabled:true,version:'first-version',expiresAt:new Date(Date.now()+86400000).toISOString(),maxUploads:2})},files=[];
const realFetch=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{const u=new URL(url);if(u.hostname==='upload.imagekit.io'){const form=options.body;assert.equal(form.get('isPrivateFile'),'true');assert.equal(form.get('tags'),linkTag);return Response.json({fileId:'b'.repeat(24)})}if(u.pathname==='/v1/folder')return Response.json({success:true});if(u.pathname.endsWith('/details')){if(!u.pathname.includes('/'+id+'/'))return Response.json({fileId:'b'.repeat(24),...(options.body?JSON.parse(options.body):{})});if(options.method==='PATCH')record={...record,...JSON.parse(options.body)};return Response.json(record)}if(u.searchParams.get('path'))return Response.json(files);return Response.json([record])};
const staffHeaders={'oai-authenticated-user-id':'owner',Origin:origin,'X-Salvo-Request':'upload','Content-Type':'application/json'};
async function links(){return (await(await app.fetch(new Request(origin+'/api/upload-links',{headers:staffHeaders}),env)).json())}
async function eventToken(){return new URL((await links())[0].url).searchParams.get('event')}
const input={fileName:'équipe.png',size:1200,type:'image/png',event:await eventToken(),destination:'../private',folder:'/elsewhere',extensions:[{name:'unwanted'}]};
const request=(body,secret=env.PARENT_GATEWAY_SECRET)=>new Request(origin+'/api/parent-authorize',{method:'POST',headers:{'Content-Type':'application/json','X-Salvo-Parent-Secret':secret},body:JSON.stringify(body)});
assert.equal((await app.fetch(request(input,''),env)).status,401);
const signed=await(await app.fetch(request(input),env)).json();const [h,p,s]=signed.token.split('.');const claims=JSON.parse(Buffer.from(p,'base64url'));
assert.equal(s,createHmac('sha256',env.IMAGEKIT_PRIVATE_KEY).update(h+'.'+p).digest('base64url'));
assert.equal(claims.fileName,'équipe.png');assert.equal(claims.folder,'/salvo-soccer/events/winter_kickoff');assert.equal(claims.overwriteFile,'false');assert.ok(claims.checks.includes('25000000'));assert.ok(!claims.extensions);assert.equal(claims.exp-claims.iat,300);
for(const bad of [{event:''},{event:input.event+'x'},{size:25000001},{size:0},{type:'text/html'},{fileName:'../photo.png'}])assert.equal((await app.fetch(request({...input,...bad}),env)).status,400);
files=[{},{}];assert.equal((await app.fetch(request(input),env)).status,400,'Persisted file count enforces the event upload limit');files=[];
const update=async action=>app.fetch(new Request(origin+'/api/upload-links/update',{method:'POST',headers:staffHeaders,body:JSON.stringify({id,action})}),env);
await update('revoke');assert.equal((await app.fetch(request(input),env)).status,400);
await update('renew');const renewed=await eventToken();assert.notEqual(renewed,input.event);assert.equal((await app.fetch(request(input),env)).status,400);input.event=renewed;
assert.equal((await app.fetch(request(input),env)).status,200);
const context=await(await app.fetch(request({operation:'context',event:renewed}),env)).json();assert.equal(context.name,'Winter Kickoff');assert.equal(context.folder,undefined);
const created=await app.fetch(new Request(origin+'/api/upload-links/update',{method:'POST',headers:staffHeaders,body:JSON.stringify({action:'create',name:'Coaches Headshots',folder:'/salvo-soccer/coaches/headshots'})}),env);assert.equal(created.status,200);
const listing=await(await app.fetch(new Request(origin+'/api/library',{headers:staffHeaders}),env)).json();assert.equal(listing.assets.length,0,'Internal private link records are hidden from the media library');
for(const path of ['/api/library','/api/asset?id='+id,'/api/files','/api/config','/api/upload-links','/api/upload-links/update'])assert.equal((await app.fetch(new Request(origin+path),env)).status,401);
const parentOrigin='https://anecdotal-media.github.io',gatewayEnv={SALVO_PRIVATE_ORIGIN:origin,SALVO_BACKEND_TOKEN:'backend-secret',PARENT_GATEWAY_SECRET:env.PARENT_GATEWAY_SECRET};
const authRequest=(extra={})=>new Request('https://parent.example/api/authorize',{method:'POST',headers:{Origin:parentOrigin,'Content-Type':'application/json','X-Salvo-Request':'parent-upload',...extra},body:JSON.stringify(input)});
assert.equal((await gateway.fetch(authRequest({Origin:'https://wrong.example'}),gatewayEnv)).status,403);
assert.equal((await gateway.fetch(new Request('https://parent.example/api/upload-links',{headers:{Origin:parentOrigin}}),gatewayEnv)).status,404);
const upstream=globalThis.fetch;let calls=0;
globalThis.fetch=async(url,options)=>{calls++;assert.equal(url,origin+'/api/parent-authorize');assert.equal(options.headers['OAI-Sites-Authorization'],'Bearer backend-secret');const old=globalThis.fetch;globalThis.fetch=upstream;try{return await app.fetch(new Request(url,options),env)}finally{globalThis.fetch=old}};
const result=await gateway.fetch(authRequest(),gatewayEnv);assert.equal(result.status,200);assert.equal(result.headers.get('Access-Control-Allow-Origin'),parentOrigin);assert.ok(!(await result.text()).includes('backend-secret'));
const contextResult=await gateway.fetch(new Request('https://parent.example/api/link',{method:'POST',headers:{Origin:parentOrigin,'Content-Type':'application/json','X-Salvo-Request':'parent-upload'},body:JSON.stringify({event:renewed})}),gatewayEnv);assert.equal((await contextResult.json()).name,'Winter Kickoff');
for(let i=0;i<58;i++)assert.equal((await gateway.fetch(authRequest(),gatewayEnv)).status,200);
assert.equal((await gateway.fetch(authRequest(),gatewayEnv)).status,429);assert.equal(calls,60);
globalThis.fetch=realFetch;
console.log('Passed: folder-bound event links, signed file limits, expiry/revocation/renewal, private registry, upload quota, staff API isolation, CORS and throttling.');

const ownerReq=(path,body,headers=staffHeaders)=>app.fetch(new Request(origin+path,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})}),env);
for(const route of ['/api/album-upload','/api/albums','/api/album-invitation']){
  assert.equal((await ownerReq(route,{},{})).status,401);
  assert.equal((await ownerReq(route,{},{...staffHeaders,Origin:'https://other.example'})).status,403);
  assert.equal((await gateway.fetch(new Request('https://parent.example'+route,{headers:{Origin:parentOrigin}}),gatewayEnv)).status,404);
}
const folder='/salvo-soccer/events/winter_kickoff';
globalThis.fetch=upstream;
const activeInvite=await(await ownerReq('/api/album-invitation',{folder})).json();
assert.equal(activeInvite.state,'active');
assert.equal(new URL(activeInvite.url).searchParams.get('event'),renewed);
files=[{},{}];
assert.deepEqual(await(await ownerReq('/api/album-invitation',{folder})).json(),{state:'full'});
files=[];
assert.deepEqual(await(await ownerReq('/api/album-invitation',{folder:folder+'_other'})).json(),{state:'missing'});
await update('revoke');
assert.deepEqual(await(await ownerReq('/api/album-invitation',{folder,create:true})).json(),{state:'closed'});
let createdFolders=[];
globalThis.fetch=async(url,options)=>{
  const u=new URL(url);
  if(u.pathname==='/v1/folder'){
    createdFolders.push(JSON.parse(options.body));return Response.json({});
  }
  if(u.searchParams.get('searchQuery')?.includes('type = "folder"')){
    assert.match(u.searchParams.get('searchQuery'),/path: "\/salvo-soccer\/"/);
    return Response.json(['/salvo-soccer/branding','/salvo-soccer/branding/logos','/salvo-soccer/branding/logos/tall','/salvo-soccer/_system/upload-links','/other'].map(folderPath=>({type:'folder',folderPath})));
  }
  return upstream(url,options);
};
const folders=await(await ownerReq('/api/albums')).json();
assert.deepEqual(folders,['/salvo-soccer/branding','/salvo-soccer/branding/logos','/salvo-soccer/branding/logos/tall']);
const logo={fileName:'Salvo crest.svg',size:1400,folder:folders[2],overwriteFile:'true',tags:'injected'};
const logoAuth=await (await ownerReq('/api/album-upload',logo)).json();
const [lh,lp,ls]=logoAuth.token.split('.');
assert.equal(ls,createHmac('sha256',env.IMAGEKIT_PRIVATE_KEY).update(lh+'.'+lp).digest('base64url'));
const logoClaims=JSON.parse(Buffer.from(lp,'base64url'));
assert.equal(logoClaims.folder,folders[2]);
assert.equal(logoClaims.fileName,logo.fileName);
assert.equal(logoClaims.overwriteFile,'false');
assert.equal(logoClaims.useUniqueFileName,'true');
assert.ok(!logoClaims.tags);
for(const bad of [{fileName:'../logo.png'},{size:0},{size:25000001},{folder:'/salvo-soccer/no_such_folder'},{folder:'/other'},{folder:'/salvo-soccer/_system/upload-links'}]){
  assert.equal((await ownerReq('/api/album-upload',{...logo,...bad})).status,400);
}
for(const parent of ['/other','/salvo-soccer/_system','/salvo-soccer/..','/salvo-soccer/a/b/c/d/e']){
  assert.equal((await ownerReq('/api/albums',{parent,name:'Tall'})).status,400);
}
assert.equal((await ownerReq('/api/albums',{parent:folders[1],name:'../Outside'})).status,400);
assert.equal(createdFolders.length,0);
const tall=await ownerReq('/api/albums',{parent:folders[1],name:'Tall Logo'});
assert.equal(tall.status,201);
assert.deepEqual(await tall.json(),{folder:folders[1]+'/tall_logo'});
assert.deepEqual(createdFolders,[{parentFolderPath:folders[1],folderName:'tall_logo'}]);
assert.equal((await ownerReq('/api/album-invitation',{folder:'/salvo-soccer/deleted',name:'Missing',create:true})).status,400);
assert.equal((await(await ownerReq('/api/album-invitation',{folder:folders[2],name:'Tall',create:true})).json()).state,'active');
globalThis.fetch=realFetch;
console.log('Passed: nested album creation, owner isolation, exact-folder copy, closed and full links, explicit invitation creation.');
