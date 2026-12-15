import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const zone=process.env.SALVO_WORKERS_SUBDOMAIN||'salvo-soccer-upload';
const guest='https://salvo-uploads.'+zone+'.workers.dev',admin='https://salvo-admin.'+zone+'.workers.dev';
const origin='https://anecdotal-media.github.io';
async function post(path,event,site=origin){
 return fetch(guest+path,{method:'POST',headers:{Origin:site,'Content-Type':'application/json','X-Salvo-Request':'parent-upload'},
 body:JSON.stringify({event,details:{name:'Club Demo',email:'demo@example.org',permission:true,team:'U12',eventName:'Salvo Kickoff'},files:[{fileName:'crest.png',size:512,type:'image/png'}],folder:'/salvo-soccer/not-this-folder'}),redirect:'manual'});
}
const check=await fetch(admin+'/api/upload-links',{redirect:'manual',headers:{'oai-authenticated-user-id':'invalid'}});
assert.ok([302,401,403].includes(check.status),'Administrator API must require login');
assert.equal((await post('/api/upload-links','')).status,404);
assert.equal((await post('/api/link','','https://example.org')).status,403);
console.log('Admin sign-in required. Guest routes and cross-origin checks passed.');
const missing=await post('/api/link','');
if(missing.status===503){console.log('Waiting for ImageKit configuration.');process.exit(2)}
assert.equal(missing.status,400);
const links=JSON.parse(await readFile(process.env.LEGACY_LINKS,'utf8'));
for(const {name,folder,url} of links){
 const token=new URL(url).searchParams.get('event');
 const r=await post('/api/link',token);
 assert.equal(r.status,200,'Could not open '+name+' ('+r.status+')');
 const data=await r.json();assert.equal(data.name,name);assert.equal(data.folder,undefined);
 assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
 const a=await post('/api/authorize',token);assert.equal(a.status,200);
 const {uploads:[signed]}=await a.json();assert.equal(signed.fields.folder,folder);
 assert.equal(JSON.parse(Buffer.from(signed.token.split('.')[1],'base64url')).folder,folder);
 assert.equal((await post('/api/link',token+'x')).status,400);
 console.log(name+' verified. Correct destination, modified invitation denied.');
}
