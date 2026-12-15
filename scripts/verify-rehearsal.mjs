import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const admin='http://127.0.0.1:4337',guest='http://127.0.0.1:4338';
async function post(origin,path,input){
 const r=await fetch(origin+path,{method:'POST',headers:{Origin:origin,'X-Salvo-Request':origin===guest?'parent-upload':'upload','Content-Type':'application/json'},body:JSON.stringify(input)});
 assert.equal(r.status,200);return r.json();
}
const links=await(await fetch(admin+'/api/upload-links')).json();
const selected=links.find(item=>item.name==='Spring Cup');
const event=new URL(selected.url).searchParams.get('event');
assert.equal((await post(guest,'/api/link',{event})).name,selected.name);
const file=await readFile('web/favicon.png');
const auth=await post(guest,'/api/authorize',{event,fileName:'Spring Cup crest.png',type:'image/png',size:file.length,folder:'/salvo-soccer/events/other'});
assert.equal(auth.fields.folder,selected.folder);
const form=new FormData();
form.set('file',new Blob([file],{type:'image/png'}),'Spring Cup crest.png');
for(const [key,value] of Object.entries(auth.fields))form.set(key,value);
form.set('token',auth.token);
const upload=()=>fetch(guest+'/receive',{method:'POST',headers:{Origin:guest},body:form});
const saved=await upload();assert.equal(saved.status,200);
const {fileId}=await saved.json();
assert.equal((await upload()).status,400);
const files=await(await fetch(admin+'/api/library')).json();
const item=files.assets.find(file=>file.fileId===fileId);
assert.equal(item.filePath,selected.folder+'/Spring Cup crest.png');
assert.deepEqual(Buffer.from(await(await fetch(item.url)).arrayBuffer()),file);
assert.equal((await fetch(guest+'/api/library')).status,404);
console.log('Spring Cup invitation accepted. Crest delivered intact to the correct local album. Reused token and guest library access blocked.');
