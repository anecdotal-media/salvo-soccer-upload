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
const items=await (await call('/api/library',member)).json();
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
globalThis.fetch=orig;
assert.equal((await call('/api/staff',admin,{action:'revoke',email})).status,200);
assert.equal((await call('/api/library',member)).status,401);
assert.equal((await login(email,account.password)).status,401);
await call('/api/staff',admin,{action:'create',email});
assert.equal((await call('/api/library',member)).status,401);
console.log('Passed: staff account lifecycle, access boundaries, protected tags, deep links and dashboard script.');
