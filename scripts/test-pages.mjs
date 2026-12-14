import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import app from '../worker/index.js';
const base='https://salvo-soccer-upload-lab.fankymalloon.chatgpt.site';
assert.equal((await app.fetch(new Request(base+'/github-pages-bridge'),{})).status,401);
const response=await app.fetch(new Request(base+'/github-pages-bridge',{headers:{'oai-authenticated-user-id':'owner'}}),{});
assert.equal(response.status,200);
const html=await response.text();const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
let listener,calls=0;const messages=[];
const opener={postMessage:(body,origin)=>messages.push({body,origin})};
const context={window:{opener,addEventListener:(type,fn)=>listener=fn},document:{querySelector:()=>({textContent:''})},URL,location:{origin:base},fetch:async(path,options)=>{calls++;assert.equal(path,'/api/upload-auth');assert.equal(options.headers['X-Salvo-Request'],'upload');return Response.json({token:'sample-token'})}};
vm.runInNewContext(script,context);
const event={origin:'https://anecdotal-media.github.io',source:opener,data:{channel:'salvo-imagekit-v1',id:'sample-request',path:'/api/upload-auth',method:'POST'}};
await listener({...event,origin:'https://wrong.example'});assert.equal(calls,0);
await listener({...event,source:{}});assert.equal(calls,0);
await listener({...event,data:{...event.data,path:'/api/delete'}});assert.equal(calls,0);
await listener(event);assert.equal(calls,1);assert.equal(messages[0].origin,event.origin);assert.equal(messages[0].body.body.token,'sample-token');
const pages=await readFile(new URL('../docs/upload.html',import.meta.url),'utf8');
assert.ok(!pages.includes('window.open('),'Parent uploads never open a login window');
assert.ok(!pages.includes('salvoConnection'),'Parent uploads do not use the staff session bridge');
assert.ok(!pages.includes('private_'),'Pages must not include private credentials');
assert.ok(pages.includes('https://upload.imagekit.io/api/v2/files/upload'));
console.log('Passed: staff bridge origin/opener restrictions and parent upload separation.');

const elements=new Map();
const element=selector=>{if(!elements.has(selector))elements.set(selector,{textContent:'',hidden:false,addEventListener(){},remove(){},classList:{add(){}}});return elements.get(selector)};
let processor,metadata,requests=0;
const file={id:'selected-photo',name:'Mac Photo.png',type:'image/png',size:2168222};
class TestUppy{use(){return this}addPreProcessor(fn){processor=fn}on(){}getFile(id){return id===file.id?file:null}setFileMeta(id,meta){metadata=meta}}
const moduleScript=pages.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^import .*;$/gm,'');
const pageContext={window:{location:{search:'?folder=woodbury/u12-orange'},addEventListener(){}},document:{querySelector:element},Uppy:TestUppy,Dashboard:class{},XHRUpload:class{},URL,URLSearchParams,Response,
 fetch:async(url,options)=>{requests++;assert.equal(url,'https://salvo-parent-uploads.fankymalloon.chatgpt.site/api/authorize');assert.equal(options.credentials,'omit');const body=JSON.parse(options.body);assert.equal(body.destination,'woodbury/u12-orange');assert.equal(body.fileName,file.name);return Response.json({token:'signed-token',fields:{fileName:'server-name.png',folder:'/salvo-soccer/test-uploads/woodbury/u12-orange',overwriteFile:'false'}})}};
await vm.runInNewContext(moduleScript,pageContext);
assert.equal(requests,0,'Choosing files makes no authentication or sign-in request');
await processor([file.id]);
assert.equal(requests,1);assert.equal(metadata.token,'signed-token');assert.equal(metadata.fileName,'server-name.png','Use the server-signed fields without replacing them');
pageContext.fetch=async()=>Response.json({error:'Please wait and try again.'},{status:429});
await assert.rejects(()=>processor([file.id]),/Please wait and try again/);
console.log('Passed: anonymous upload authorization, server-bound metadata, and recoverable authorization errors.');

// Destination links resolve without asking contributors to navigate the library.
const contextSource=moduleScript.slice(moduleScript.indexOf('function uploadContext('),moduleScript.indexOf('\nlet context;'));
const routing=vm.createContext({URLSearchParams});vm.runInContext(contextSource,routing);
const folder=vm.runInContext("uploadContext('?folder=woodbury/u12-orange&label=U12%20Orange')",routing);
assert.equal(folder.folder,'/salvo-soccer/test-uploads/woodbury/u12-orange');assert.equal(folder.label,'U12 Orange');
for(const query of ['?folder=../private','?folder=woodbury//other','?folder=/woodbury','?folder=unknown','?folder=woodbury%2F..%2Fprivate','?folder='])assert.throws(()=>routing.uploadContext(query));
assert.equal(routing.uploadContext('').folder,'/salvo-soccer/test-uploads/club');
const home=await readFile(new URL('../docs/index.html',import.meta.url),'utf8');
assert.equal(home,pages,'Both public entry routes open the uploader');
assert.ok(!home.includes('id="gallery"'));assert.ok(!home.includes('id="program"'));assert.ok(!home.includes("fetch('/api/files')"));
const staff=await readFile(new URL('../docs/library.html',import.meta.url),'utf8');assert.ok(staff.includes('Search media'));
console.log('Passed: destination link parsing, invalid-path rejection, upload-only landing page, separate staff library.');
