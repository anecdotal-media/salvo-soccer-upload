const linkTag='salvo-upload-link-record';
const registryFolder='/salvo-soccer/_system/upload-links';
const linkLifetime=90*86400000;
const encode64=value=>btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
async function linkSignature(value,secret){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value))))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_')}
function equalSecret(a,b){return typeof a==='string'&&typeof b==='string'&&b.length>0&&a.length===b.length&&!Array.from(b).reduce((difference,char,index)=>difference|(char.charCodeAt(0)^a.charCodeAt(index)),0)}
function recordOf(asset){if(!asset.tags?.includes(linkTag))throw new Error('This upload link is invalid.');let record;try{record=JSON.parse(asset.description)}catch{throw new Error('This upload link is invalid.')};if(record.schema!==1||!validLinkFolder(record.folder)||typeof record.name!=='string'||!Number.isFinite(Date.parse(record.expiresAt))||!Number.isInteger(record.maxUploads)||record.maxUploads<1||record.maxUploads>1000)throw new Error('This upload link is invalid.');return {...record,id:asset.fileId}}
function validLinkFolder(folder){return typeof folder==='string'&&folder.startsWith('/salvo-soccer/')&&!folder.startsWith('/salvo-soccer/_system/')&&folder.length<=220&&folder.slice('/salvo-soccer/'.length).split('/').length<=5&&folder.slice('/salvo-soccer/'.length).split('/').every(p=>/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,59}$/.test(p))}
async function publicLink(record,env){const value=encode64({id:record.id,version:record.version,exp:Math.floor(Date.parse(record.expiresAt)/1000)});const token=value+'.'+await linkSignature(value,env.PARENT_GATEWAY_SECRET);return {id:record.id,name:record.name,gameDate:record.gameDate||'',folder:record.folder,enabled:record.enabled,expiresAt:record.expiresAt,maxUploads:record.maxUploads,url:(env.UPLOAD_PAGE||'https://anecdotal-media.github.io/salvo-soccer-upload/upload.html')+'?event='+encodeURIComponent(token)}}
async function listUploadLinks(env){
  const result=[];
  for(let skip=0; ;skip+=100){
    const query=new URLSearchParams({searchQuery:'"tags" IN ["'+linkTag+'"]',type:'file',limit:'100',sort:'DESC_CREATED',skip:String(skip)});
    const page=await imagekit(env,'/v1/files?'+query);
    result.push(...await Promise.all(page.map(recordOf).map(record=>publicLink(record,env))));
    if(page.length<100)return result;
  }
}
async function resolveUploadLink(token,env){
 if(typeof token!=='string'||token.length>2000||!/^[-\w]+\.[-\w]+$/.test(token))throw new Error('Open the upload link shared by your team.');
 const [value,signature]=token.split('.');if(!equalSecret(signature,await linkSignature(value,env.PARENT_GATEWAY_SECRET))){
   // Only exact invitations issued before migration. Revocation and expiry still apply below.
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
   const fingerprint=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
   if(!env.LEGACY_INVITE_HASHES?.split(',').includes(fingerprint))throw new Error('This upload link is invalid. Ask your team for a new link.');
 }
 let claims;try{claims=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))))}catch{throw new Error('This upload link is invalid.')}
 if(!idPattern.test(claims.id||'')||!Number.isFinite(claims.exp)||claims.exp*1000<=Date.now())throw new Error('This upload link has expired. Ask your team for a new link.');
 const record=recordOf(await imagekit(env,'/v1/files/'+claims.id+'/details'));
 if(!record.enabled||record.version!==claims.version)throw new Error('This upload link is closed. Ask your team for a new link.');
 if(Date.parse(record.expiresAt)<=Date.now())throw new Error('This upload link has expired. Ask your team for a new link.');
 return record;
}
async function linkUploadCount(record,env){let count=0;while(count<record.maxUploads){const query=new URLSearchParams({path:record.folder,type:'file',limit:'100',skip:String(count)});const files=await imagekit(env,'/v1/files?'+query);if(!Array.isArray(files))throw new Error('Could not check this upload link. Please try again.');count+=files.length;if(files.length<100)break;}return count}
async function changeUploadLink(body,env){
 if(body.action==='create'){
  const name=typeof body.name==='string'?body.name.trim():'';const folder=body.folder;const expiresAt=body.expiresAt||new Date(Date.now()+linkLifetime).toISOString();const maxUploads=body.maxUploads??200;
  if(!name||name.length>100||!validLinkFolder(folder)||!Number.isFinite(Date.parse(expiresAt))||Date.parse(expiresAt)<=Date.now()||Date.parse(expiresAt)>Date.now()+366*86400000||!Number.isInteger(maxUploads)||maxUploads<1||maxUploads>1000)throw new Error('Use a name, a Salvo folder, a future expiry within one year, and an upload limit between 1 and 1,000.');
  if(body.gameDate&&!gameDateValid(body.gameDate))throw Error('Choose a valid game date.');
  const parentFolderPath=folder.slice(0,folder.lastIndexOf('/')),folderName=folder.slice(folder.lastIndexOf('/')+1);
  try{await imagekit(env,'/v1/folder',{method:'POST',body:JSON.stringify({parentFolderPath,folderName})})}catch(error){if(!/already exist/i.test(error.message))throw error}
  const record={schema:1,name,gameDate:body.gameDate||'',folder,expiresAt,maxUploads,enabled:true,version:crypto.randomUUID(),createdAt:new Date().toISOString()};
  const form=new FormData();form.set('file',new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jN9sAAAAASUVORK5CYII='),c=>c.charCodeAt(0))],{type:'image/png'}),'record.png');
  for(const [key,value]of Object.entries({fileName:'upload-link-'+crypto.randomUUID()+'.png',folder:registryFolder,tags:linkTag,isPrivateFile:'true',useUniqueFileName:'true',description:JSON.stringify(record)}))form.set(key,value);
  const response=await fetch('https://upload.imagekit.io/api/v1/files/upload',{method:'POST',headers:{Authorization:'Basic '+btoa(env.IMAGEKIT_PRIVATE_KEY+':')},body:form,signal:AbortSignal.timeout(25000)});const asset=await response.json();if(!response.ok)throw new Error('Could not save this upload link. Please try again.');await imagekit(env,'/v1/files/'+asset.fileId+'/details',{method:'PATCH',body:JSON.stringify({description:JSON.stringify(record)})});return publicLink({...record,id:asset.fileId},env);
 }
 if(!idPattern.test(body.id||''))throw new Error('Choose an upload link.');
 const record=recordOf(await imagekit(env,'/v1/files/'+body.id+'/details'));delete record.id;
 if(body.action==='revoke'){record.enabled=false;record.version=crypto.randomUUID()}
 else if(body.action==='renew'){record.enabled=true;record.version=crypto.randomUUID();record.expiresAt=new Date(Date.now()+linkLifetime).toISOString()}
 else throw new Error('Choose a supported link action.');
 await imagekit(env,'/v1/files/'+body.id+'/details',{method:'PATCH',body:JSON.stringify({description:JSON.stringify(record)})});return publicLink({...record,id:body.id},env);
}

const albumRoot='/salvo-soccer';
async function listAlbums(env){
  const folders=new Set();
  for(let skip=0; ;skip+=100){
    const params=new URLSearchParams({searchQuery:'type = "folder" AND path: "/salvo-soccer/"',limit:'100',skip:String(skip)});
    const page=await imagekit(env,'/v1/files?'+params);
    if(!Array.isArray(page))throw new Error('Could not read ImageKit folders.');
    for(const item of page){
      const folder=item.folderPath?.replace(/\/$/,'');
      if(item.type==='folder'&&validLinkFolder(folder))folders.add(folder);
    }
    if(page.length<100)return [...folders].sort();
  }
}

async function createAlbum({parent,name},env){
  if(parent!==albumRoot&&!validLinkFolder(parent))throw new Error('Choose a Salvo parent folder.');
  if(typeof name!=='string'||!name.trim()||name.length>60||!/^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(name.trim()))
    throw new Error('Use a name starting with a letter or number, with spaces, underscores or hyphens.');
  const folderName=name.trim().toLowerCase().replace(/[ _-]+/g,'_');
  const folder=parent+'/'+folderName;
  if(!validLinkFolder(folder))throw new Error('Use a shorter name or a parent less than five levels deep.');
  await imagekit(env,'/v1/folder',{method:'POST',body:JSON.stringify({parentFolderPath:parent,folderName})});
  return {folder};
}

async function albumInvitation({folder,create,name},env){
  if(!validLinkFolder(folder))throw new Error('Select a Salvo album.');
  const links=(await listUploadLinks(env)).filter(link=>link.folder===folder);
  const active=links.find(link=>link.enabled&&Date.parse(link.expiresAt)>Date.now());
  if(active){
    if(await linkUploadCount(active,env)>=active.maxUploads)return {state:'full'};
    return {state:'active',url:active.url,expiresAt:active.expiresAt};
  }
  if(links.length)return {state:'closed'};
  if(create!==true)return {state:'missing'};
  if(!(await listAlbums(env)).includes(folder))throw new Error('Refresh albums and choose an existing folder.');
  if(await linkUploadCount({folder,maxUploads:200},env)>=200)return {state:'full'};
  const link=await changeUploadLink({action:'create',folder,name},env);
  return {state:'active',url:link.url,expiresAt:link.expiresAt};
}
