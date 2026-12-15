import {mockSubmissions} from './mock-submissions.mjs';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {buildPages} from './cloud-build.mjs';
import admin from '../cloud/admin.mjs';
import guest from '../cloud/guest.mjs';
const site='https://anecdotal-media.github.io',owner='https://salvo-admin.test.workers.dev',gateway='https://salvo-uploads.test.workers.dev';
const adminEmail='admin@example.invalid',issuer='https://test.cloudflareaccess.com';
const env={SUBMISSIONS:mockSubmissions(),ADMIN_EMAIL:adminEmail,ACCESS_ISSUER:issuer,ACCESS_AUD:'salvo-tests',
  PARENT_GATEWAY_SECRET:'x'.repeat(64),IMAGEKIT_PRIVATE_KEY:'private_testing',IMAGEKIT_PUBLIC_KEY:'public_example',
  UPLOAD_RATE:{limit:async()=>({success:true})}};
const {publicKey,privateKey}=await generateKeyPair('RS256');
const key={...await exportJWK(publicKey),kid:'test',alg:'RS256',use:'sig'};
async function assertion(email=adminEmail,aud=env.ACCESS_AUD,expires='1h',iss=issuer){
 return new SignJWT({email}).setProtectedHeader({alg:'RS256',kid:'test'}).setSubject('123').setIssuer(iss)
   .setAudience(aud).setIssuedAt().setExpirationTime(expires).sign(privateKey);
}
const realFetch=globalThis.fetch,folder='/salvo-soccer/events/spring_cup_2027',id='a'.repeat(24);
let record={name:'Spring Cup',folder,version:'1',schema:1,enabled:true,maxUploads:2,expiresAt:new Date(Date.now()+86400000).toISOString()};
let files=[],requestCount=0;
const asset=()=>({fileId:id,tags:['salvo-upload-link-record'],description:JSON.stringify(record),isPrivateFile:true});
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input.url||input);
 if(url.href===issuer+'/cdn-cgi/access/certs')return Response.json({keys:[key]});
 assert.equal(url.hostname,'api.imagekit.io');
 assert.equal(options.headers.Authorization,'Basic '+btoa(env.IMAGEKIT_PRIVATE_KEY+':'));
 requestCount++;
 if(url.pathname.endsWith('/details')){
   if(options.method==='PATCH')record=JSON.parse(JSON.parse(options.body).description);
   return Response.json(asset());
 }
 if(url.searchParams.get('path'))return Response.json(files);
 if(url.searchParams.get('searchQuery')?.includes('type = "folder"'))return Response.json([{type:'folder',folderPath:folder}]);
 return Response.json([asset()]);
};
const valid=await assertion();
const manage=(path,token=valid,body,origin=owner)=>admin.fetch(new Request(owner+path,{
 headers:{'Cf-Access-Jwt-Assertion':token,'oai-authenticated-user-id':'pretend','Cf-Access-Authenticated-User-Email':adminEmail,
 Origin:origin,'Content-Type':'application/json','X-Salvo-Request':'upload'},
 ...(body?{method:'POST',body:JSON.stringify(body)}:{})}),env);
for (const token of ['',valid+'abc',await assertion('someone@example.org'),await assertion(adminEmail,'another-app'),
 await assertion(adminEmail,env.ACCESS_AUD,1),await assertion(adminEmail,env.ACCESS_AUD,'1h','https://other.cloudflareaccess.com')]){
 assert.equal((await manage('/api/upload-links',token)).status,403);
}
assert.equal(requestCount,0);
for(const page of ['/','/library.html','/imagekit']){
 const r=await manage(page);
 assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');
 const html=await r.text();assert.doesNotMatch(html,/chatgpt|private_testing|oai-authenticated|__LOGO__/i);
 assert.match(html,/Sign out/);
 if(page==='/imagekit')assert.match(html,/Copy guest upload link/);
}
for(const path of ['/github-pages-bridge','/api/parent-authorize','/api/upload-auth','/api/upload-links/bootstrap'])assert.equal((await manage(path)).status,404);
assert.equal((await manage('/api/upload-links/update',valid,{id,action:'revoke'},site)).status,403);
const [link]=await (await manage('/api/upload-links')).json();
const event=new URL(link.url).searchParams.get('event');
const request=(input,path='/api/authorize',origin=site,bindings=env)=>{
 const body=JSON.stringify(input);
 return guest.fetch(new Request(gateway+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',
 'X-Salvo-Request':'parent-upload','Content-Length':String(Buffer.byteLength(body))},body}),bindings);
};
const file={fileName:'crest.png',size:431,type:'image/png',people:'Coach A'};
const details={name:'Example Parent',email:'demo@example.org',permission:true,team:'U12',date:'2027-01-16',eventName:'Wrong event',caption:'Winning goal',credit:'Staff'};
const payload={event,files:[file,{...file,people:''}],details,folder:'/salvo-soccer/other',operation:'context'};
for(const path of ['/','/api/upload-links','/api/album-upload','/api/parent-authorize','/api/asset','/api/albums','/api/library','/imagekit'])assert.equal((await request(payload,path)).status,404);
assert.equal((await request(payload,'/api/link','https://other.example')).status,403);
assert.equal((await request(payload,'/api/link',site,{...env,UPLOAD_RATE:{limit:async()=>({success:false})}})).status,429);
const context=await request(payload,'/api/link');
assert.equal(context.headers.get('Access-Control-Allow-Origin'),site);
assert.deepEqual(await context.json(),{general:false,gameDate:'',name:'Spring Cup',maxUploads:2,expiresAt:record.expiresAt});
const {uploads}=await(await request(payload)).json();
const [signed,second]=uploads;
assert.ok(!JSON.stringify(uploads).includes('Example Parent'));
assert.match(signed.fields.tags,/Spring Cup,U12,2027-01-16/);
assert.ok(!signed.fields.tags.includes('Wrong event'));
assert.ok(!signed.fields.tags.includes('Coach A'));
assert.equal(second.fields.tags.replace('item-2','item-1'),signed.fields.tags);
assert.notEqual(second.token,signed.token);
for(const bad of [{name:''},{email:'bad'},{permission:false},{date:'2027-02-30'},{team:'salvo-upload-link-record'},{location:'city,tag'}]){
  assert.equal((await request({...payload,details:{...details,...bad}})).status,400);
}
assert.equal((await request({...payload,files:[file,file,file]})).status,400);
assert.equal((await request({event,...file})).status,400);
record.folder='/salvo-soccer/general-uploads';
assert.equal((await(await request({event},'/api/link')).json()).general,true);
assert.equal((await request({...payload,details:{...details,eventName:''}})).status,400);
const general=await(await request({...payload,details:{...details,eventName:'Fall Classic'}})).json();
assert.match(general.uploads[0].fields.tags,/Fall Classic/);
assert.equal(general.uploads[0].fields.folder,record.folder);
record.folder=folder;
assert.equal(signed.fields.folder,folder);
const [head,claims,signature]=signed.token.split('.');
assert.equal(createHmac('sha256',env.IMAGEKIT_PRIVATE_KEY).update(head+'.'+claims).digest('base64url'),signature);
assert.equal(JSON.parse(Buffer.from(claims,'base64url')).folder,folder);
const old=event.split('.')[0]+'.oldsignature';
env.LEGACY_INVITE_HASHES=createHash('sha256').update(old).digest('hex');
assert.equal((await request({...payload,event:old})).status,200);
assert.equal((await request({...payload,event:old+'x'})).status,400);
files=[{},{}];assert.equal((await request(payload)).status,400);files=[];
assert.equal((await manage('/api/upload-links/update',valid,{id,action:'revoke'})).status,200);
for(const code of [event,old])assert.equal((await request({...payload,event:code})).status,400);
const renewed=await(await manage('/api/upload-links/update',valid,{id,action:'renew'})).json();
assert.equal((await request({...payload,event:new URL(renewed.url).searchParams.get('event')})).status,200);
assert.equal((await request(payload)).status,400);
await buildPages({guest:gateway,admin:owner,output:'dist/test-pages'});
for(const path of ['upload','index','imagekit','library']){
 const page=await readFile('dist/test-pages/'+path+'.html','utf8');
 assert.ok(page.includes(['index','upload'].includes(path)?gateway:owner));
 assert.doesNotMatch(page,/chatgpt|private_testing|oai-authenticated|admin@example.invalid/i);
}
globalThis.fetch=realFetch;
console.log('Passed: Cloudflare admin JWT signature, issuer, email, expiry, audience and origin. Guest scope, old links, closure, renewal, limits, upload signature, and Pages isolation verified.');
const {default:password}=await import('../cloud/password.mjs');
const generated='test'.repeat(8);
const bindings={...env,ADMIN_PASSWORD_HASH:createHash('sha256').update(generated).digest('hex'),
 SESSION_SECRET:'z'.repeat(64),LOGIN_RATE:{limit:async()=>({success:true})}};
const access=(path,cookie='')=>password.fetch(new Request(owner+path,{headers:{cookie,'oai-authenticated-user-id':'untrusted','Cf-Access-Jwt-Assertion':valid}}),bindings);
const login=(email=adminEmail,pass=generated,origin=owner,extra={})=>{
 const body=new URLSearchParams({email,password:pass,next:'https://example.com/'}).toString();
 return password.fetch(new Request(owner+'/login',{method:'POST',headers:{Origin:origin,
 'Content-Length':String(body.length),'Content-Type':'application/x-www-form-urlencoded'},body}),{...bindings,...extra});
};
assert.equal((await access('/api/library')).status,401);
const loginPage=await access('/library.html');
assert.equal(loginPage.headers.get('Referrer-Policy'),'same-origin','Browser form posts must retain the local Origin');
assert.match(await loginPage.text(),/Administrator sign-in/);
assert.equal((await login(adminEmail,generated,'null')).status,403);
assert.equal((await login('stranger@example.com')).status,401);
assert.equal((await login(adminEmail,'wrong')).status,401);
assert.equal((await login(adminEmail,generated,site)).status,403);
assert.equal((await login(adminEmail,generated,owner,{LOGIN_RATE:{limit:async()=>({success:false})}})).status,429);
const grant=await login();assert.equal(grant.status,303);
assert.equal(grant.headers.get('Location'),'/library.html');
const cookie=grant.headers.get('Set-Cookie');
assert.match(cookie,/Secure; HttpOnly; SameSite=Lax; Max-Age=28800/);
assert.equal((await access('/api/config',cookie)).status,200);
assert.equal((await access('/api/config',cookie.split(';')[0]+'x')).status,401);
assert.match(await (await access('/library.html',cookie)).text(),/Manage links/);
assert.match((await access('/logout',cookie)).headers.get('Set-Cookie'),/Max-Age=0/);
console.log('Passed: administrator password, cookie, session, invalid credentials, rate limit, logout and redirect checks.');
