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
const forwarded=[];
context.fetch=async(path,options)=>{forwarded.push([path,options.method]);return Response.json({})};
for(const [path,method] of [['/api/album-upload','GET'],['/api/album-upload','POST'],['/api/albums','GET'],['/api/albums','POST'],['/api/album-invitation','POST'],['/api/albums','DELETE'],['/api/album-invitation','GET']]){
  await listener({...event,data:{...event.data,path,method}});
}
assert.deepEqual(forwarded,[['/api/album-upload','POST'],['/api/albums','GET'],['/api/albums','POST'],['/api/album-invitation','POST']]);
const pages=await readFile(new URL('../dist/pages/upload.html',import.meta.url),'utf8');
assert.ok(!pages.includes('window.open('),'Parent uploads never open a login window');
assert.ok(!pages.includes('salvoConnection'),'Parent uploads do not use the staff session bridge');
assert.ok(!pages.includes('private_'),'Pages must not include private credentials');
assert.ok(pages.includes('https://upload.imagekit.io/api/v2/files/upload'));
console.log('Passed: staff bridge origin/opener restrictions and parent upload separation.');

const elements=new Map();
const element=selector=>{if(!elements.has(selector))elements.set(selector,{textContent:'',hidden:false,addEventListener(k,fn){this[k]=fn},append(){},remove(){},classList:{add(){}}});return elements.get(selector)};
let processor,metadata,requests=0,constructed=0;
const file={id:'selected-photo',name:'Mac Photo.png',type:'image/png',size:2168222};
class TestUppy{getFiles(){return [file]}async upload(){await processor([file.id]);return {failed:[],successful:[]}}constructor(){constructed++}use(){return this}addPreProcessor(fn){processor=fn}on(){}getFile(id){return id===file.id?file:null}setFileMeta(id,meta){metadata=meta}}
const moduleScript=pages.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^import .*;$/gm,'');
const pageContext={window:{location:{search:'?event=valid-shared-link'},addEventListener(){}},FormData:class{*[Symbol.iterator](){yield ['name','Test Parent']}},document:{querySelector:element,createElement:()=>({append(){}})},Uppy:TestUppy,Dashboard:class{},XHRUpload:class{},URL,URLSearchParams,Response,
 fetch:async(url,options)=>{requests++;assert.equal(options.credentials,'omit');if(url.endsWith('/api/link'))return Response.json({name:'Winter Kickoff'});assert.equal(url,'https://salvo-uploads.salvo-soccer-upload.workers.dev/api/authorize');const body=JSON.parse(options.body);assert.equal(body.event,'valid-shared-link');assert.equal(body.destination,undefined);assert.equal(body.files[0].fileName,file.name);assert.equal(body.details.name,'Test Parent');return Response.json({uploads:[{token:'signed-token',fields:{fileName:'server-name.png',folder:'/salvo-soccer/events/winter_kickoff',overwriteFile:'false'}}]})}};
await vm.runInNewContext('(async()=>{'+moduleScript+'})()',pageContext);
assert.equal(requests,1,'Validate the event before showing the uploader');
await element('#details').submit({preventDefault(){}});
assert.equal(requests,2);assert.equal(metadata.token,'signed-token');assert.equal(metadata.fileName,'server-name.png','Use the server-signed fields without replacing them');
pageContext.fetch=async()=>Response.json({error:'Please wait and try again.'},{status:429});
await element('#details').submit({preventDefault(){}});assert.match(element('#message').textContent,/Please wait and try again/);
console.log('Passed: anonymous upload authorization, server-bound metadata, and recoverable authorization errors.');

// The unlisted event link is required before files can be selected.
pageContext.window.location.search='';const beforeConstructed=constructed;
await vm.runInNewContext('(async()=>{'+moduleScript+'})()',pageContext);
assert.equal(constructed,beforeConstructed);assert.match(element('#loading').textContent,/upload link shared by your team/);
const home=await readFile(new URL('../dist/pages/index.html',import.meta.url),'utf8');
assert.equal(home,pages,'Both public entry routes open the uploader');
assert.ok(!home.includes('id="gallery"'));assert.ok(!home.includes('id="program"'));assert.ok(!home.includes("fetch('/api/files')"));
const staff=await readFile(new URL('../dist/pages/library.html',import.meta.url),'utf8');assert.match(staff,/salvo-admin\.salvo-soccer-upload\.workers\.dev\/library\.html/);
console.log('Passed: event link requirement, folder-free parent flow, upload-only landing page and separate staff library.');

const oldBookmark=await readFile(new URL('../dist/pages/imagekit.html',import.meta.url),'utf8');
assert.equal(oldBookmark,staff);
assert.match(oldBookmark,/location.replace/);
const widgetPage=await readFile(new URL('../dist/pages/native.html',import.meta.url),'utf8');
assert.doesNotMatch(staff+home+widgetPage,/chatgpt|oai-authenticated|private_/i);
assert.match(widgetPage,/Salvo dashboard/);
assert.match(widgetPage,/salvo-admin\.salvo-soccer-upload\.workers\.dev\/library\.html/);
assert.match(widgetPage,/New → File Upload/);
assert.match(widgetPage,/integrity="sha384-[A-Za-z0-9+/]{64}"/);
assert.doesNotMatch(widgetPage,/__LOGO__|private_|public_|\/api\/upload-links|upload\.html\?event=|PARENT_GATEWAY_SECRET/);
assert.match(widgetPage,/Copy staff folder link/);
assert.match(widgetPage,/New → New Folder/);
assert.doesNotMatch(widgetPage,/ChatGPT|salvoConnection|window\.open\(|chatgpt\.site|album-invitation|album-upload|Copy upload link|id="upload-files"/i);

assert.match(widgetPage,/All Salvo folders/);
assert.doesNotMatch(home,/imagekit\.html|IKMediaLibraryWidget/);
let settings,onReady,cleared,loaded,navigate;
const albumButtons=Array.from(widgetPage.matchAll(/<button data-(view|folder)="([^"]+)"/g),([,key,value])=>({
  dataset:{[key]:value},setAttribute(name,value){this[name]=value},removeAttribute(name){delete this[name]}
}));
const views={querySelector:()=>albumButtons[0],querySelectorAll:()=>albumButtons,addEventListener:(name,fn)=>{navigate=fn}};
const albums={};
const elementsById={'#views':views,'#albums':albums};
const status={hidden:false,querySelector:()=>({})};
const widgetContext={
  URLSearchParams,albumControls:()=>()=>{},
  location:{pathname:'/imagekit.html',search:'?event=example',hash:'#example'},
  history:{replaceState:(_,title,url)=>{cleared=url}},
  window:{matchMedia:()=>({matches:false,addEventListener(){}}),addEventListener:(name,fn)=>{if(name==='DOMContentLoaded')onReady=fn},
    IKMediaLibraryWidget:class{constructor(config){assert.equal(cleared,'/imagekit.html');settings=config}open(config){settings=config}}},
  document:{querySelector:selector=>selector==='#status'?status:elementsById[selector]||{addEventListener:(name,fn)=>{loaded=fn}}},
  setTimeout:()=>0,clearTimeout:()=>{}
};
vm.runInNewContext([...widgetPage.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1],widgetContext);
onReady();
assert.equal(settings.view,'inline');
assert.equal(settings.mlSettings.widgetImagekitId,'anecdotal');
const initial=settings.mlSettings.initialView.searchQuery;
assert.match(initial,/type = "file"/);
assert.match(initial,/jpg/);assert.match(initial,/mp4/);
assert.match(initial,/NOT IN .*salvo-upload-link-record/);
assert.doesNotMatch(initial,/path/i);
assert.equal(albums.open,true);
function choose(button){
  navigate({target:{closest:()=>button}});
  assert.equal(settings.mlSettings.widgetImagekitId,'anecdotal');
  assert.equal(button['aria-current'],'page');
  assert.equal(albumButtons.filter(b=>b['aria-current']).length,1);
}
assert.equal(albumButtons.filter(b=>b.dataset.folder).length,11);
assert.doesNotMatch(widgetPage,/sync-albums|↻ Sync|Use Sync/);
assert.match(widgetPage,/branding\/logos\/wide/);
assert.match(widgetPage,/branding\/logos\/tall/);
assert.match(widgetPage,/branding\/fonts/);
assert.equal((await app.fetch(new Request(base+'/imagekit'),{})).status,401);
const ownerHtml=await (await app.fetch(new Request(base+'/imagekit',{headers:{'oai-authenticated-user-id':'owner'}}),{})).text();
assert.match(ownerHtml,/cache:'no-store'/);
assert.match(ownerHtml,/refreshAlbums/);
assert.match(ownerHtml,/Copy upload link/);
assert.match(ownerHtml,/New subfolder/);
assert.match(ownerHtml,/New album/);
assert.doesNotMatch(ownerHtml,/id="staff-link"/);
assert.doesNotMatch(ownerHtml,/window.open\(|id="owner-view"|__ALBUM_PAGE__|__LOGO__|ALBUM_SCRIPT|sync-albums/);
assert.match(await (await app.fetch(new Request(base+'/library'),{})).text(),/native\.html/);
assert.equal(new Set(albumButtons.map(b=>b.dataset.folder||b.dataset.view)).size,albumButtons.length);
for(const button of albumButtons.slice(1)){
  choose(button);
  if(button.dataset.view==="favorites")assert.match(settings.mlSettings.initialView.searchQuery,/tags IN \["salvo-favorite"\]/);
  if(button.dataset.folder)assert.deepEqual(settings.mlSettings.initialView.folderPath,button.dataset.folder);
  else assert.match(settings.mlSettings.initialView.searchQuery,/salvo-upload-link-record/);
}
choose(albumButtons[0]);assert.equal(settings.mlSettings.initialView.searchQuery,initial);
assert.equal(settings.mlSettings.toolbar.showInsertButton,false);
loaded();assert.equal(status.hidden,true);
delete widgetContext.window.IKMediaLibraryWidget;
onReady();assert.equal(status.hidden,false,'Dashboard fallback is visible if the widget cannot load');
console.log('Passed: native ImageKit widget, account and event folder, standalone authentication and dashboard fallback.');

// Exercise live changes independently from the cross-origin ImageKit widget.
const treeScript=await readFile(new URL('../web/album-tree.js',import.meta.url),'utf8');
const albumSource=treeScript+await readFile(new URL('../web/albums.js',import.meta.url),'utf8');
const nodes=new Map();
class MockNode {
  constructor(){this.dataset={};this.children=[];this.listeners={}}
  addEventListener(type,fn){this.listeners[type]=fn}
  replaceChildren(...kids){this.children=kids}
  append(...kids){this.children.push(...kids)}
  add(kid){this.append(kid)}
  setAttribute(key,value){this[key]=value}
  querySelectorAll(){return albumButtons.filter(b=>b.dataset.folder?.startsWith('/salvo-soccer/'))}
  focus(){}
  showModal(){this.open=true}
  paths(){return [this.dataset.folder,...this.children.flatMap(c=>c.paths())].filter(Boolean)}
}
const getNode=id=>{if(!nodes.has(id))nodes.set(id,new MockNode());return nodes.get(id)};
let active=false,reads=0,poll,broken=false,folderPaths=['/salvo-soccer/branding/fonts'];
const albumWindow={
  salvoConnection:{isReady:()=>active,async request(path){
    assert.equal(path,'/api/albums');reads++;
    return Response.json(folderPaths,{status:broken?502:200});
  }},
  setInterval(fn,ms){assert.equal(ms,30000);poll=fn},addEventListener(){}
};
const albumDocument={querySelector:getNode,createElement:()=>new MockNode(),addEventListener(){}};
const albumContext=vm.createContext({window:albumWindow,document:albumDocument,Option:MockNode,FormData,AbortSignal});
const select=vm.runInContext(albumSource+'\nalbumControls(()=>{})',albumContext);
const list=()=>getNode('#album-tree').paths();
await poll();assert.equal(reads,0);assert.ok(list().includes('/salvo-soccer/branding/logos/wide'));
active=true;await poll();assert.equal(reads,1);assert.ok(!list().includes('/salvo-soccer/branding/logos/wide'));
const sameTree=getNode('#album-tree').children;
await poll();assert.equal(getNode('#album-tree').children,sameTree);
const newPath='/salvo-soccer/branding/guidelines';
folderPaths.push(newPath);
getNode('#album-dialog').open=true;await poll();assert.ok(!list().includes(newPath));
getNode('#album-dialog').open=false;await poll();assert.ok(list().includes(newPath));
folderPaths=[];broken=true;await poll();assert.ok(list().includes(newPath));assert.equal(getNode('#album-status').hidden,false);
broken=false;albumDocument.hidden=true;await poll();assert.ok(list().includes(newPath));
albumDocument.hidden=false;await poll();assert.equal(list().length,0);assert.equal(getNode('#album-status').hidden,true);
active=false;await poll();assert.ok(list().includes('/salvo-soccer/branding/fonts'));
console.log('Passed: live folder updates, closed sessions, quiet retries, editing, hidden tabs and stable navigation.');
active=true;
const dest='/salvo-soccer/branding/logos/wide';
select({dataset:{folder:dest}});
getNode('#upload-files').onclick();
assert.match(getNode('#album-info').textContent,/Branding › Logos › Wide/);
const picker=getNode('#file-picker');
picker.files=[new File(['svg'],'crest.svg'),new File(['png'],'logo.png')];
picker.listeners.change();
let attempts=0;
albumWindow.salvoConnection.request=async(path,{body})=>{
  assert.equal(path,'/api/album-upload');
  const {folder,fileName}=JSON.parse(body);
  assert.equal(folder,dest);
  return Response.json({fields:{folder,fileName},token:'sample'});
};
albumContext.fetch=async(url,{body})=>{
  assert.equal(url,'https://upload.imagekit.io/api/v2/files/upload');
  assert.equal(body.get('folder'),dest);
  assert.equal(body.get('token'),'sample');
  attempts++;
  assert.equal(body.get('file').name,attempts===1?'crest.svg':'logo.png');
  return attempts===2?Response.json({message:'Please retry'},{status:503}):Response.json({fileId:'saved'});
};
await getNode('#album-confirm').onclick();
assert.equal(attempts,2);
assert.match(getNode('#action-message').textContent,/1 of 2/);
await getNode('#album-confirm').onclick();
assert.equal(attempts,3);
assert.match(getNode('#action-message').textContent,/Uploaded to Branding › Logos › Wide/);
console.log('Passed: selected folder, multi-file upload and retry only failed files.');

const staffScript=Array.from(widgetPage.matchAll(/<script>([\s\S]*?)<\/script>/g))[0][1];
const staffNodes=new Map();
const staffNode=id=>{
  if(id==='#album-parent')return null;
  if(!staffNodes.has(id))staffNodes.set(id,new MockNode());
  return staffNodes.get(id);
};
let copied;
const location={origin:'https://anecdotal-media.github.io',pathname:'/salvo-soccer-upload/imagekit.html',search:'?event=discard'};
const pickStaff=vm.runInNewContext(staffScript+'\nalbumControls(()=>{})',{
  document:{querySelector:staffNode,createElement:()=>new MockNode()},
  navigator:{clipboard:{writeText:value=>{copied=value}}},location,URL
});
pickStaff(pickStaff.initial(dest));
await staffNode('#staff-link').onclick();
assert.equal(copied,location.origin+location.pathname+'#folder='+dest);
assert.equal(pickStaff.initial('/salvo-soccer/_system/upload-links'),undefined);
assert.equal(pickStaff.initial('/other'),undefined);
assert.equal(pickStaff.initial('/salvo-soccer/branding/logos').dataset.folder,'/salvo-soccer/branding/logos');
const entry=[...widgetPage.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
const linkContext={...widgetContext,albumControls:()=>pickStaff,location:new URL(copied),
 window:{...widgetContext.window,IKMediaLibraryWidget:class{constructor(config){settings=config}}}};
vm.runInNewContext(entry,linkContext);
onReady();
assert.equal(settings.mlSettings.initialView.folderPath,dest);
console.log('Passed: staff link opens the selected ImageKit folder, without guest tokens or owner sign-in.');
