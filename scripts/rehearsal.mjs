import {mockSubmissions} from './mock-submissions.mjs';
// Isolated loopback rehearsal. No vendor credentials or external writes.
import http from 'node:http';
import {randomBytes,createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {buildPages} from './cloud-build.mjs';
import {handleAdmin,handleGuest} from '../cloud/routes.mjs';
const host='http://127.0.0.1:',admin=host+(process.env.DEMO_ADMIN_PORT||4337),guest=host+(process.env.DEMO_GUEST_PORT||4338);
const id=()=>randomBytes(12).toString('hex');
const env={SUBMISSIONS:mockSubmissions(),PARENT_GATEWAY_SECRET:id()+id(),IMAGEKIT_PUBLIC_KEY:id(),IMAGEKIT_PRIVATE_KEY:id()+id(),
 UPLOAD_PAGE:guest+'/upload.html',UPLOAD_RATE:{limit:async()=>({success:true})}};
await buildPages({guest,admin,local:true,output:'dist/rehearsal'});
const files=new Map(),content=new Map(),used=new Set(),folders=new Set();
const addFolder=path=>{while(path.startsWith('/salvo-soccer/')){folders.add(path);path=path.slice(0,path.lastIndexOf('/'))}};
const tag='salvo-upload-link-record';
const staffPage=await readFile('dist/rehearsal/imagekit.html','utf8');
for(const [,folder] of staffPage.matchAll(/data-folder="(\/salvo-soccer[^"]+)"/g))addFolder(folder);
const expiry=new Date(Date.now()+90*86400000).toISOString();
for(const [name,path] of [['General uploads','general-uploads'],['Winter Kickoff','events/winter_kickoff_2027'],['Spring Cup','events/spring_cup_2027'],['Summer Showcase','events/summer_showcase_2027'],['Coaches Headshots','coaches/headshots']]){
 const fileId=id(),folder='/salvo-soccer/'+path;
 files.set(fileId,{fileId,tags:[tag],isPrivateFile:true,description:JSON.stringify({schema:1,folder,name,expiresAt:expiry,enabled:true,maxUploads:200,version:id()})});
}
function save(name,folder,mime,bytes,tags){
 const fileId=id(),url=admin+'/media/'+fileId;
 const item={fileId,name,filePath:folder+'/'+name,fileType:mime.startsWith('image/')?'image':'non-image',url,tags,size:bytes.length,createdAt:new Date().toISOString()};
 files.set(fileId,item);content.set(fileId,{mime,bytes});return item;
}
save('Salvo Soccer crest.png','/salvo-soccer/branding/logos/tall','image/png',await readFile('web/favicon.png'),['Branding','Logo']);
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input),params=url.searchParams;
 if(url.hostname==='upload.imagekit.io'){
  const fileId=id();
  files.set(fileId,{fileId,isPrivateFile:true,tags:[tag],description:options.body.get('description')});
  return Response.json({fileId});
 }
 if(url.hostname!=='api.imagekit.io')throw Error('No external HTTP services during rehearsal');
 if(url.pathname==='/v1/folder'){
   const {parentFolderPath,folderName}=JSON.parse(options.body);addFolder(parentFolderPath+'/'+folderName);return Response.json({});
 }
 if(url.pathname.endsWith('/details')){
  const asset=files.get(url.pathname.split('/')[3]);
  if(!asset)return Response.json({message:'File not found'},{status:404});
  if(options.body)Object.assign(asset,JSON.parse(options.body));
  return Response.json(asset);
 }
 const search=params.get('searchQuery')||'',folder=params.get('path');
 let list=[...files.values()].reverse();
 if(search.includes('type = "folder"'))list=[...folders].map(folderPath=>({type:'folder',folderPath}));
 else if(search.includes(tag))list=list.filter(item=>item.tags.includes(tag));
 else if(folder)list=list.filter(item=>item.filePath?.slice(0,item.filePath.lastIndexOf('/'))===folder);
 return Response.json(list.slice(Number(params.get('skip')),Number(params.get('skip'))+100));
};
const html=text=>new Response(text,{headers:{'Content-Type':'text/html; charset=utf-8'}});
const fileEndpoint='https://upload.imagekit.io/api/v2/files/upload';
async function route(req,origin){
 const p=new URL(req.url).pathname;
 if(p==='/favicon.png')return new Response(await readFile('web/favicon.png'),{headers:{'Content-Type':'image/png'}});
 if(p==='/receive'&&req.method==='POST'&&req.headers.get('origin')===origin){
   const form=await req.formData(),file=form.get('file'),token=form.get('token')||'';
   const [header,body,sig]=token.split('.');
   const invalid=()=>Response.json({message:'Choose a supported photo or video and try again.'},{status:400});
   if(used.has(token)||createHmac('sha256',env.IMAGEKIT_PRIVATE_KEY).update(header+'.'+body).digest('base64url')!==sig)return invalid();
   const claims=JSON.parse(Buffer.from(body,'base64url'));
   if(!file||claims.exp*1000<=Date.now()||!folders.has(claims.folder)||file.size>Number(claims.checks.match(/<= (\d+)/)?.[1])||
      !/^(image\/(jpeg|png|gif|webp|heic|heif)|video\/(mp4|quicktime|webm))$/.test(file.type))return invalid();
   used.add(token);
   const saved=save(claims.fileName,claims.folder,file.type,Buffer.from(await file.arrayBuffer()),claims.tags?.split(',')||[]);
   return Response.json({fileId:saved.fileId});
 }
 if(origin===guest){
  if(['/','/upload.html','/imagekit.html'].includes(p)){
   const text=await readFile('dist/rehearsal/'+(p==='/'?'index.html':p.slice(1)),'utf8');
   return html(text.replaceAll(fileEndpoint,'/receive').replace('Anyone with a file’s link can view it.','Files stay on this Mac during this session.'));
  }
  return handleGuest(req,env,guest);
 }
 if(p.startsWith('/media/')){
   const item=content.get(p.slice(7));if(!item)return new Response(null,{status:404});
   return new Response(item.bytes,{headers:{'Content-Type':item.mime,'Content-Security-Policy':"default-src 'none'; sandbox"}});
 }
 if(p==='/logout')return Response.redirect(admin+'/');
 const response=await handleAdmin(req,env);
 if(!response.headers.get('Content-Type')?.startsWith('text/html'))return response;
 let page=(await response.text()).replaceAll(fileEndpoint,'/receive')
   .replace('function delivery(url,tr){',"function delivery(url,tr){if(url?.startsWith(location.origin+'/media/'))return url;")
   .replaceAll('<a class="session" href="/logout">Sign out</a>','<span class="session">Local session</span>')
   .replaceAll('<a href="/logout">Sign out</a>','')
   .replace('Your entire ImageKit library, across every folder.','Photos and videos from all folders on this Mac.')
   .replaceAll('ImageKit library','Local library').replaceAll('Upload in ImageKit','Albums')
   .replace('</style>','#generate-ai,#native-details,#preview-actions,.ai-tags-section,.search-note,.native-link{display:none!important}</style>');
 if(p==='/imagekit')return Response.redirect(admin+'/library.html');
 return html(page);
}
for(const origin of [admin,guest]){
 http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');
  if(req.headers.host!==new URL(origin).host||!req.url.startsWith('/')||req.url.startsWith('//')||
    (req.method==='POST'&&req.headers.origin!==origin)){res.writeHead(403);return res.end()}
  try{
   const data=[];let size=0;
   for await(const chunk of req){if((size+=chunk.length)>100100000){res.writeHead(413);return res.end()} data.push(chunk)}
   const request=new Request(origin+req.url,{method:req.method,headers:req.headers,body:size?Buffer.concat(data):undefined});
   const response=await route(request,origin);
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500);res.end('Could not complete this request.')}
 }).listen(Number(new URL(origin).port),'127.0.0.1',()=>console.log('Local session at '+origin));
}
