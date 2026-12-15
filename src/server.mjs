const albumPage = __ALBUM_PAGE__;
const page = __UPLOAD_PAGE__;
const libraryPage = __LIBRARY_PAGE__;
const pagesBridge = __BRIDGE_PAGE__;
__PARENT_POLICY__
__UPLOAD_LINKS__
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const staffAsset=file=>file?.filePath?.startsWith('/salvo-soccer/')&&!file.filePath.startsWith('/salvo-soccer/_system/')&&!file.isPrivateFile&&!file.tags?.includes(linkTag);
const staffShape=file=>{const item=shape(file);delete item.customMetadata;return item};
const idPattern=/^[a-f0-9]{24}$/i;
const shape=asset=>Object.fromEntries(['fileId','name','url','thumbnail','size','width','height','fileType','filePath','tags','AITags','description','createdAt','updatedAt','isPrivateFile','customMetadata','extensionStatus'].filter(key=>asset[key]!==undefined).map(key=>[key,asset[key]]));
async function imagekit(env,path,options={}){
 const response=await fetch('https://api.imagekit.io'+path,{...options,headers:{Authorization:'Basic '+btoa(env.IMAGEKIT_PRIVATE_KEY+':'),...(options.body?{'Content-Type':'application/json'}:{}),...options.headers},signal:AbortSignal.timeout(25000)});
 if(options.method==='DELETE'&&response.status===204)return null;
 let data;try{data=await response.json()}catch{throw new Error('ImageKit returned an unreadable response. Please retry.')}
 if(!response.ok){const message=response.status===401?'ImageKit rejected the API key. Check server configuration.':response.status===429?'ImageKit is busy. Please wait a moment and retry.':String(data.message||'ImageKit could not complete this request.').slice(0,300);throw new Error(message)}
 return data;
}
async function bodyOf(request){const text=await request.text();if(text.length>16000)throw new Error('This metadata request is too large.');try{return JSON.parse(text)}catch{throw new Error('Invalid request data.')}}
async function signUpload(fields,env){
   const encode=value=>btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
   const now=Math.floor(Date.now()/1000),header=encode({alg:'HS256',typ:'JWT',kid:env.IMAGEKIT_PUBLIC_KEY});
   const payload=encode({...fields,iat:now,exp:now+300,jti:crypto.randomUUID()});
   const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.IMAGEKIT_PRIVATE_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
   const signature=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(header+'.'+payload)));
   const encoded=btoa(String.fromCharCode(...signature)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
   return json({fields,token:header+'.'+payload+'.'+encoded});
}
async function authorizeAlbumFile({folder,fileName,size},env,account){
 if(!validLinkFolder(folder))throw new Error('Choose a Salvo album.');
 if(typeof fileName!=='string'||fileName.length>240||!fileName.trim()||/[\\/\x00-\x1f]/.test(fileName))
   throw new Error('Choose a file with a valid name.');
 const limit=/\.(mp4|mov|webm|m4v|avi)$/i.test(fileName)?100000000:25000000;
 if(!Number.isSafeInteger(size)||size<1||size>limit)throw new Error('Choose a nonempty file up to '+limit/1000000+' MB.');
 if(!(await listAlbums(env)).includes(folder))throw new Error('This folder is unavailable. Reopen the album or use + New in ImageKit.');
 // Direct dashboard uploads have a verified login but no parent form.
 // Keep the account in private storage and sign only an opaque reference.
 const attribution={};
 if(account&&env.SUBMISSIONS){
   const batch='batch-'+crypto.randomUUID().replaceAll('-','');
   const record={source:'dashboard',name:account.split('@')[0],email:account,
     submittedAt:new Date().toISOString(),folder,people:{}};
   const result=await submissionStore(env,batch).fetch('https://submission/',{method:'POST',body:JSON.stringify(record)});
   if(!result.ok)throw Error('Could not save upload details.');
   attribution.tags=batch;
 }
 return signUpload({...attribution,folder,fileName:fileName.replace(/[^\p{L}\p{N}._ -]/gu,'_'),useUniqueFileName:'true',
   overwriteFile:'false',checks:'"file.size" <= '+limit},env);
}
export default {
 async fetch(request,env,context){
  const authenticated=context?.verifiedAdmin===true || request.headers.get('oai-authenticated-user-id');
  const url=new URL(request.url),path=url.pathname;
  if(path==='/api/parent-authorize'){
   if(request.method!=='POST')return json({error:'Method not allowed'},405);
   if(!equalSecret(request.headers.get('X-Salvo-Parent-Secret'),env.PARENT_GATEWAY_SECRET))return json({error:'Upload authorization required.'},401);
   if(!env.IMAGEKIT_PRIVATE_KEY||!env.IMAGEKIT_PUBLIC_KEY)return json({error:'Uploads are unavailable.'},503);
   try{
    const body=await bodyOf(request),link=await resolveUploadLink(body.event,env);
    const available=link.maxUploads-await linkUploadCount(link,env);
    if(available<=0)throw Error('This upload link has reached its file limit. Please contact your team.');
    if(body.operation==='context')return json({name:link.name,expiresAt:link.expiresAt,maxUploads:link.maxUploads,
      general:link.folder===generalFolder,gameDate:link.gameDate||''});
    if(body.operation==='batch')return await authorizeBatch(body,link,available,env);
    if(env.SUBMISSIONS)throw Error('Please reload the upload form.');
    return signUpload(parentPayload(body,link),env);
   }catch(error){return json({error:error.message},400)}
  }
  if(path==='/api/upload-links/bootstrap'){
   if(request.method!=='POST'||!equalSecret(request.headers.get('X-Salvo-Parent-Secret'),env.PARENT_GATEWAY_SECRET))return json({error:'Not authorized.'},401);
   try{const body=await bodyOf(request);if(body.action==='list')return json(await listUploadLinks(env));if(body.action!=='create')return json({error:'Unsupported operation.'},400);return json(await changeUploadLink(body,env));}catch(error){return json({error:error.message},400)}
  }
  if(path==='/imagekit'){
   if(!authenticated)return json({error:'Sign in to access the library.'},401);
   if(!['GET','HEAD'].includes(request.method))return json({error:'Method not allowed'},405);
   return new Response(request.method==='HEAD'?null:albumPage,{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
    'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline' https://unpkg.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src https://eml.imagekit.io https://imagekit.io https://*.imagekit.io; connect-src 'self' https://upload.imagekit.io; base-uri 'none'; object-src 'none'; frame-ancestors 'none'"
   }});
  }
  if(path==='/github-pages-bridge'){
   if(request.method!=='GET')return new Response('Method not allowed',{status:405});
   if(!authenticated)return json({error:'Sign in to access the library.'},401);
   return new Response(pagesBridge,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"}});
  }
  if(path.startsWith('/api/')){
   if(!authenticated)return json({error:'Sign in to this private workspace to continue.'},401);
   const staff=context?.staff===true;
   const configured=Boolean(env.IMAGEKIT_PRIVATE_KEY&&env.IMAGEKIT_PUBLIC_KEY);
   if(path==='/api/config'&&request.method==='GET')return json({configured,aiTagging:!staff,visualSearch:false,canDelete:!staff&&context?.verifiedAdmin===true,role:staff?'staff':'admin'});
   if(!configured)return json({error:'ImageKit server credentials are missing.'},503);
   if(request.method==='POST'&&(request.headers.get('X-Salvo-Request')!=='upload'||request.headers.get('Origin')!==url.origin))return json({error:'Invalid request origin.'},403);
   if(path==='/api/upload-auth'&&request.method==='POST'){
    const token=crypto.randomUUID(),expire=Math.floor(Date.now()/1000)+300;
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.IMAGEKIT_PRIVATE_KEY),{name:'HMAC',hash:'SHA-1'},false,['sign']);
    const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(token+expire))),b=>b.toString(16).padStart(2,'0')).join('');
    return json({token,expire,signature,publicKey:env.IMAGEKIT_PUBLIC_KEY});
   }
   if(path==='/api/album-upload'&&request.method==='POST'){
    try{return await authorizeAlbumFile(await bodyOf(request),env,context?.account)}catch(error){return json({error:error.message},400)}
   }
   if(path==='/api/albums'&&request.method==='GET'){
    try{return json(await listAlbums(env))}catch(error){return json({error:error.message},502)}
   }
   if(path==='/api/albums'&&request.method==='POST'){
    try{return json(await createAlbum(await bodyOf(request),env),201)}catch(error){return json({error:error.message},400)}
   }
   if(path==='/api/album-invitation'&&request.method==='POST'){
    try{return json(await albumInvitation(await bodyOf(request),env))}catch(error){return json({error:error.message},400)}
   }
   if(path==='/api/upload-links'&&request.method==='GET'){try{return json(await listUploadLinks(env))}catch(error){return json({error:error.message},502)}}
   if(path==='/api/upload-links/update'&&request.method==='POST'){try{return json(await changeUploadLink(await bodyOf(request),env))}catch(error){return json({error:error.message},400)}}
   if(path==='/api/files'&&request.method==='GET'){
    try{const query=new URLSearchParams({searchQuery:'"tags" IN ["upload-test"]',type:'file',sort:'DESC_CREATED',limit:'12'});const data=await imagekit(env,'/v1/files?'+query);return json(data.filter(f=>f.filePath?.startsWith('/salvo-soccer/test-uploads/')).map(shape));}catch(error){return json({error:error.message},502)}
   }
   if(path==='/api/library'&&request.method==='GET'){
    const offset=Number(url.searchParams.get('offset')||0);if(!Number.isInteger(offset)||offset<0||offset>100000)return json({error:'Invalid library offset.'},400);
    try{
      // Bound the number of private lookups even with one upload per batch.
      const includeUploaders=!staff&&!!env.SUBMISSIONS;
      const limit=includeUploaders?40:100;
      const query=new URLSearchParams({searchQuery:'tags EXISTS OR tags NOT EXISTS',type:'file',sort:'DESC_CREATED',limit:String(limit),skip:String(offset)});
      const data=await imagekit(env,'/v1/files?'+query);
      if(!Array.isArray(data))throw new Error('ImageKit returned an unexpected library response.');
      const assets=data.filter(a=>a.fileId&&!a.tags?.includes(linkTag)&&(!staff||staffAsset(a))).map(staff?staffShape:shape);
      const incomplete=includeUploaders&&await attachUploaders(assets,env);
      return json({assets,nextOffset:data.length===limit?offset+limit:null,...(incomplete?{uploaderSearchIncomplete:true}:{})});
    }catch(error){return json({error:error.message},502)}
   }
   if(path==='/api/asset'&&request.method==='GET'){
    const id=url.searchParams.get('id')||'';if(!idPattern.test(id))return json({error:'Invalid asset ID.'},400);
    try{
      const asset=await imagekit(env,'/v1/files/'+id+'/details');
      if(staff)return staffAsset(asset)?json(staffShape(asset)):json({error:'File unavailable.'},404);
      return json(await withSubmission(shape(asset),env))
    }catch(error){return json({error:error.message},502)}
   }
   if(path==='/api/asset/delete'){
    if(staff||context?.verifiedAdmin!==true)return json({error:'Administrator access required.'},403);
    if(request.method!=='POST')return json({error:'Use POST.'},405);
    let body;try{body=await bodyOf(request)}catch(error){return json({error:error.message},400)}
    const {id,filePath,confirm}=body||{};
    if(typeof id!=='string'||!idPattern.test(id)||typeof filePath!=='string'||confirm!==true)
      return json({error:'Confirm the file to delete.'},400);
    const endpoint='/v1/files/'+id;
    try{
      const current=await imagekit(env,endpoint+'/details');
      if(current.fileId!==id||current.filePath!==filePath)
        return json({error:'File changed. Refresh the library before deleting.'},409);
      if(!filePath.startsWith('/salvo-soccer/')||filePath.startsWith('/salvo-soccer/_system/')||
         current.tags?.includes(linkTag)||current.type==='folder')
        return json({error:'Only Salvo library files can be deleted here.'},403);
      await imagekit(env,endpoint,{method:'DELETE'});
      return json({deleted:id});
    }catch(error){return json({error:error.message},502)}
   }
   if(['/api/asset/update','/api/asset/ai-tags'].includes(path)&&request.method==='POST'){
    let body;try{body=await bodyOf(request)}catch(error){return json({error:error.message},400)}
    if(!idPattern.test(body.id||''))return json({error:'Invalid asset ID.'},400);
    let update;
    if(path==='/api/asset/update'){
     if(!Array.isArray(body.tags)||body.tags.length>40||body.tags.some(t=>typeof t!=='string'||!t.trim()||t.length>100||t.includes(','))||typeof body.description!=='string'||body.description.length>2000)return json({error:'Use up to 40 comma-separated tags (100 characters each) and a description under 2,000 characters.'},400);
     try{
       const current=await imagekit(env,'/v1/files/'+body.id+'/details');
       if(staff&&!staffAsset(current))return json({error:'File unavailable.'},404);
       const internal=/^(salvo-|batch-|item-|parent-upload$|upload-test$)/i;
       const tags=new Set(body.tags.map(t=>t.trim()).filter(t=>!internal.test(t)));
       for(const t of current.tags||[])if(internal.test(t))tags.add(t);
       if(current.tags?.includes('salvo-favorite'))tags.add('salvo-favorite');
       // Preserve tags added by AI or staff since the editor opened.
       if(Array.isArray(body.originalTags))for(const t of current.tags||[])if(!body.originalTags.includes(t))tags.add(t);
       update={tags:[...tags],description:body.description.trim()};
     }catch(error){return json({error:error.message},502)}
    }else{
     try{const asset=await imagekit(env,'/v1/files/'+body.id+'/details');if(asset.fileType!=='image')return json({error:'AI labeling is available for images only.'},400)}catch(error){return json({error:error.message},502)}
     update={extensions:[{name:'aws-auto-tagging',maxTags:12,minConfidence:80}]};
    }
    try{return json((staff?staffShape:shape)(await imagekit(env,'/v1/files/'+body.id+'/details',{method:'PATCH',body:JSON.stringify(update)})))}catch(error){return json({error:error.message},502)}
   }
   return json({error:'Not found'},404);
  }
  if(!['/','/upload','/upload.html','/library','/library.html'].includes(path))return new Response('Not found',{status:404});
  if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
  const ownerPage=['/library','/library.html'].includes(path)||(path==='/'&&!url.searchParams.has('event'));
  return new Response(request.method==='HEAD'?null:ownerPage?libraryPage:page,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline' https://releases.transloadit.com; style-src 'self' 'unsafe-inline' https://releases.transloadit.com; img-src 'self' data: blob: https://ik.imagekit.io; media-src blob: https://ik.imagekit.io; connect-src 'self' https://upload.imagekit.io; font-src 'self' https://releases.transloadit.com; object-src 'none'; base-uri 'none'; form-action 'self'"}});
 }
};
