import {mockSubmissions} from './mock-submissions.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import app,{StaffDirectory} from '../cloud/password.mjs';
const records=new Map();
const db={get:k=>records.get(k),put:(k,v)=>records.set(k,v),delete:k=>records.delete(k),list:()=>records,transaction:cb=>cb(db)};
const directory=new StaffDirectory({storage:db});
const adminEmail='admin@example.test',email='staff@example.test',adminPass='x'.repeat(32);
const site='https://salvo.workers.dev';
const env={ADMIN_EMAIL:adminEmail,ADMIN_PASSWORD_HASH:createHash('sha256').update(adminPass).digest('hex'),SESSION_SECRET:'x'.repeat(64),
 IMAGEKIT_PRIVATE_KEY:'test',IMAGEKIT_PUBLIC_KEY:'test',PARENT_GATEWAY_SECRET:'x'.repeat(32),LOGIN_RATE:{limit:async()=>({success:true})},
 STAFF:{idFromName:v=>v,get:()=>({fetch:(url,opts)=>directory.fetch(new Request(url,opts))})}};
const login=(email,password,destination='')=>{
 const body=new URLSearchParams({email,password,destination}).toString();
 return app.fetch(new Request(site+'/login',{method:'POST',headers:{Origin:site,'Content-Type':'application/x-www-form-urlencoded','Content-Length':String(body.length)},body}),env);
};
const cookie=response=>response.headers.get('Set-Cookie')?.split(';')[0]||'';
const call=(path,session,body)=>app.fetch(new Request(site+path,{headers:{Origin:site,Cookie:session,'X-Salvo-Request':'upload','Content-Type':'application/json'},
 ...(body?{method:'POST',body:JSON.stringify(body)}:{})}),env);
const admin=cookie(await login(adminEmail,adminPass));
assert.ok(admin);
assert.equal((await call('/api/staff','',{action:'create',email})).status,401);
const account=await (await call('/api/staff',admin,{action:'create',email})).json();
assert.equal(account.password.length,40);
assert.deepEqual(await (await call('/api/staff',admin)).json(),[email]);
assert.equal((await call('/api/staff',admin,{action:'create',email})).status,409);
assert.equal((await login(email,'bad')).status,401);
const grant=await login(email,account.password,'#folder=/salvo-soccer/branding/logos');
assert.equal(grant.headers.get('Location'),'/library.html#folder=/salvo-soccer/branding/logos');
const member=cookie(grant);
assert.ok(member);
assert.equal((await (await call('/api/config',member)).json()).role,'staff');
assert.equal((await (await call('/api/config',admin)).json()).role,'admin');
for(const [path,body] of [['/api/staff'],['/api/staff',{action:'create',email}],['/api/upload-links'],['/api/album-invitation',{}],['/api/upload-links/update',{}],['/api/asset/ai-tags',{}],['/imagekit']])
 assert.equal((await call(path,member,body)).status,403,path);
const home=await (await call('/library.html',member)).text();
assert.ok(!home.includes(account.password));assert.match(home,/Exact tag/);
const ids=Array.from(home.matchAll(/\sid="([^"]+)"/g),m=>m[1]);
assert.equal(new Set(ids).size,ids.length);
new Function(home.match(/<script type="module">([\s\S]*?)<\/script>/)[1]);
const files=['general-uploads','branding','_system/upload-links','other','private'].map((folder,i)=>({
 fileId:String(i+1).repeat(24),filePath:(i===3?'/':'/salvo-soccer/')+folder+'/p.jpg',isPrivateFile:i===4,
 tags:['General','parent-upload','batch-'+'a'.repeat(32)],customMetadata:{sensitive:true}}));
const orig=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
 const path=new URL(url).pathname;
 if(path==='/v1/files')return Response.json(files);
 const f=files.find(f=>path.includes(f.fileId));
 if(options.method==='PATCH')return Response.json({...f,...JSON.parse(options.body)});
 return Response.json(f);
};
const submissions=mockSubmissions();
const batch=files[0].tags[2];
let reads=0;
env.SUBMISSIONS={idFromName:key=>key,get(key){reads++;return submissions.get(key)}};
const record={name:'Ryan Example',email:'personal@example.test',caption:'Private note',people:{'item-1':'Private person'},submittedAt:new Date().toISOString()};
await submissions.get(batch).fetch('https://submission/',{method:'POST',body:JSON.stringify(record)});
const items=await (await call('/api/library',member)).json();
assert.equal(reads,0);
assert.doesNotMatch(JSON.stringify(items),/Ryan Example|personal@example|uploaderName/);
const list=async()=> (await call('/api/library',admin)).json();
const indexed=await list();
assert.equal(reads,1,'One lookup for all files from the same batch');
assert.equal(indexed.assets[0].uploaderName,'Ryan Example');
assert.equal(indexed.assets[1].uploaderName,'Ryan Example');
assert.doesNotMatch(JSON.stringify(indexed),/personal@example|Private note|Private person/);
const missing='batch-'+'b'.repeat(32);
files.push({...files[0],tags:[missing]});
assert.equal((await list()).assets.at(-1).uploaderName,undefined);
await submissions.get(missing).fetch('https://submission/',{method:'POST',body:JSON.stringify({...record,submittedAt:'2020-01-01'})});
assert.equal((await list()).assets.at(-1).uploaderName,undefined);
const get=env.SUBMISSIONS.get;
env.SUBMISSIONS.get=key=>{if(key===missing)throw Error('offline');return get(key)};
const degraded=await list();
assert.equal(degraded.uploaderSearchIncomplete,true);
assert.equal(degraded.assets[0].uploaderName,'Ryan Example');
assert.equal(degraded.assets.length,files.length);
env.SUBMISSIONS.get=get;files.pop();
console.log('Passed: administrator-only uploader names, batch reuse, expired and unavailable records, no contact details in search.');

assert.equal(items.assets.length,2);
for(const f of items.assets)assert.equal(f.customMetadata,undefined);
for(const file of files.slice(2)){
 assert.equal((await call('/api/asset?id='+file.fileId,member)).status,404);
 assert.equal((await call('/api/asset/update',member,{id:file.fileId,tags:[],description:''})).status,404);
}
const item=await(await call('/api/asset?id='+files[0].fileId,member)).json();
assert.ok(!('customMetadata' in item || 'submission' in item));
const updated=await(await call('/api/asset/update',member,{id:files[0].fileId,tags:['cup','salvo-favorite','salvo-upload-link-record'],description:''})).json();
assert.deepEqual(updated.tags,['cup','parent-upload','batch-'+'a'.repeat(32)]);
const folder='/salvo-soccer/branding';
const api=globalThis.fetch;
globalThis.fetch=async(url,options)=>new URL(url).searchParams.get('searchQuery')?.includes('type = "folder"')
 ?Response.json([{type:'folder',folderPath:folder}]):api(url,options);
for(const [loginCookie,who] of [[admin,'admin'],[member,'staff']]){
 const upload=await (await call('/api/album-upload',loginCookie,{folder,fileName:'crest.png',size:100,account:'spoofed@example.test'})).json();
 assert.match(upload.fields.tags,/^batch-[a-f0-9]{32}$/);
 assert.doesNotMatch(JSON.stringify(upload),/example.test|spoofed/);
 files.push({...files[1],tags:[upload.fields.tags]});
 assert.equal((await list()).assets.at(-1).uploaderName,who);
 assert.equal((await (await call('/api/library',member)).json()).assets.at(-1).uploaderName,undefined);
 files.pop();
}
// Never issue a live deletion. Check both the session boundary and the upstream calls.
const deletion='/api/asset/delete';
const target=files[0];
const remove=file=>({id:file.fileId,filePath:file.filePath,confirm:true});
const payload=remove(target);
const writes=[];
globalThis.fetch=async(url,options)=>{
 const path=new URL(url).pathname;
 if(options.method==='DELETE'){
   writes.push(path);
   return new Response(null,{status:204});
 }
 return api(url,options);
};
assert.equal((await (await call('/api/config',member)).json()).canDelete,false);
assert.equal((await (await call('/api/config',admin)).json()).canDelete,true);
assert.equal((await call(deletion,'',payload)).status,401);
assert.equal((await call(deletion,member,payload)).status,403);
assert.equal((await call(deletion,admin)).status,405);
assert.equal((await call(deletion,admin,{...payload,id:'invalid'})).status,400);
assert.equal((await call(deletion,admin,{...payload,confirm:false})).status,400);
assert.equal((await call(deletion,admin,{...payload,filePath:'/salvo-soccer/moved.jpg'})).status,409);
for(const file of [files[2],files[3]])assert.equal((await call(deletion,admin,remove(file))).status,403);
files.push({...target,fileId:'f'.repeat(24),tags:['salvo-upload-link-record']});
assert.equal((await call(deletion,admin,remove(files.at(-1)))).status,403);
files.pop();
assert.equal((await app.fetch(new Request(site+deletion,{method:'POST',headers:{Origin:'https://example.org',Cookie:admin,'X-Salvo-Request':'upload','Content-Type':'application/json'},body:JSON.stringify(payload)}),env)).status,403);
assert.deepEqual(writes,[]);
assert.deepEqual(await (await call(deletion,admin,payload)).json(),{deleted:target.fileId});
assert.deepEqual(writes,['/v1/files/'+target.fileId]);
globalThis.fetch=async(url,options)=>options.method==='DELETE'?Response.json({message:'Denied'},{status:403}):api(url,options);
assert.equal((await call(deletion,admin,payload)).status,502);
console.log('Passed: administrator-only deletion, file scope, path checks, confirmation, ImageKit success and failure.');
globalThis.fetch=orig;
assert.equal((await call('/api/staff',admin,{action:'revoke',email})).status,200);
assert.equal((await call('/api/library',member)).status,401);
assert.equal((await login(email,account.password)).status,401);
await call('/api/staff',admin,{action:'create',email});
assert.equal((await call('/api/library',member)).status,401);
console.log('Passed: staff account lifecycle, access boundaries, protected tags, deep links and dashboard script.');
