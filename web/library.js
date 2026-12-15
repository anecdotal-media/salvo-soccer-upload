const $ = selector => document.querySelector(selector);
const SYSTEM_TAGS = new Set(['salvo-soccer','salvo-favorite','upload-test','Hosted API test','parent-upload']);
const systemTag=t=>SYSTEM_TAGS.has(t)||/^(?:batch-[0-9a-f]{32}|item-\d+)$/.test(t);
const generalFolder='/salvo-soccer/general-uploads';
const PROGRAMS = {club:'Club / general',academy:'Salvo SC Academy',rosemount:'Rosemount','two-rivers':'Two Rivers',woodbury:'Woodbury'};
let assets=[], activeView='all', selected=new Set(), activeAsset=null, loading=false, signedIn=false, detailRevision=0;
const storage = {
  read(key,fallback){try{return JSON.parse(localStorage.getItem('salvo-dam:'+key))??fallback}catch{return fallback}},
  write(key,value){try{localStorage.setItem('salvo-dam:'+key,JSON.stringify(value))}catch{toast('Browser storage is unavailable; this view cannot be saved.')}}
};
const storedViews=storage.read('views',[]);
let savedViews=Array.isArray(storedViews)?storedViews.filter(v=>v&&typeof v.name==='string'&&v.filters):[];
const api=(path,options={})=>window.SALVO_PAGES?window.salvoConnection.request(path,options):fetch(path,{...options,headers:{...options.headers,...(options.method==='POST'?{'X-Salvo-Request':'upload','Content-Type':'application/json'}:{})}});
const ready=()=>!window.SALVO_PAGES||window.salvoConnection.isReady();
const typeOf=a=>a.fileType==='image'?'image':(a.fileType==='video'||/\.(mp4|mov|webm|m4v|avi|mkv|ts|m3u8)$/i.test(a.name)?'video':'other');
const programOf=a=>a.filePath?.match(/\/salvo-soccer\/test-uploads\/([^/]+)\//)?.[1]||(a.tags||[]).find(t=>PROGRAMS[t])||'';
function folderLabel(asset){const folder=asset.filePath?.substring(0,asset.filePath.lastIndexOf('/'))||'/';const prefix='/salvo-soccer/test-uploads';if(folder===prefix)return 'Salvo Soccer';if(folder.startsWith(prefix+'/'))return ['Salvo Soccer',...folder.slice(prefix.length+1).split('/').map(part=>PROGRAMS[part]||part)].join(' › ');return folder}
const dateText=value=>value?new Date(value).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):'Date unavailable';
const sizeText=value=>Number(value)>=1000000?(value/1000000).toFixed(1)+' MB':Math.max(1,Math.round((Number(value)||0)/1000))+' KB';
function node(tag,className,text){const element=document.createElement(tag);if(className)element.className=className;if(text!==undefined)element.textContent=text;return element}
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').hidden=true,4500)}
function error(message){$('#error').textContent=message;$('#error').hidden=!message}
function delivery(url,tr){try{const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.hostname!=='ik.imagekit.io'||!parsed.pathname.startsWith('/anecdotal/'))return '';if(tr)parsed.searchParams.set('tr',tr);return parsed.href}catch{return ''}}
let uploadLinks=[], activeFolder='', foldersError='';
const accepting=link=>link.enabled&&Date.parse(link.expiresAt)>Date.now();
function eventFolders(links,files){
  // A destination can have several invitations. Prefer the newest active one.
  const byPath=new Map();
  for(const link of links){
    const previous=byPath.get(link.folder);
    if(!previous||(!accepting(previous)&&accepting(link)))byPath.set(link.folder,link);
  }
  const counts=new Map();
  for(const file of files){
    if(!file.filePath)continue;
    const path=file.filePath.slice(0,file.filePath.lastIndexOf('/'));
    counts.set(path,(counts.get(path)||0)+1);
  }
  return [...byPath.values()].map(link=>({...link,count:counts.get(link.folder)||0}))
    .sort((a,b)=>a.name.localeCompare(b.name));
}
function linkButtons(link,status){
  const copy=node('button','primary','Copy upload link');
  copy.type='button';
  copy.addEventListener('click',async()=>{
    try{
      await navigator.clipboard.writeText(link.url);
      copy.textContent='Copied';
      setTimeout(()=>copy.textContent='Copy upload link',2000);
    }catch{status('Clipboard access was blocked. Open the upload page to copy its address.')}
  });
  const open=node('a','secondary','Open upload page ↗');
  open.href=link.url;open.target='_blank';open.rel='noreferrer';
  return [copy,open];
}
function renderFolders(){
  if(!signedIn)return;
  const nav=$('#event-folders'),actions=$('#folder-actions');
  nav.replaceChildren();actions.replaceChildren();actions.hidden=true;
  const folders=eventFolders(uploadLinks,assets);
  for(const folder of folders){
    const button=node('button');
    button.type='button';button.dataset.folder=folder.folder;button.title=folder.folder;
    button.append(node('span','folder-name',folder.name),node('span','folder-count',String(folder.count)));
    button.addEventListener('click',()=>{
      resetFilters();
      setView('all',folder.folder);
      if(window.matchMedia('(max-width:680px)').matches)$('#library').scrollIntoView();
    });
    nav.append(button);
    if(folder.folder!==activeFolder)continue;
    button.setAttribute('aria-current','page');
    $('h1').textContent=folder.name;
    $('#view-description').textContent=folder.folder===generalFolder?'Parents enter an event name. Every upload stays in this folder.':folder.folder;
    actions.hidden=false;
    if(accepting(folder)&&folder.count<folder.maxUploads)actions.append(...linkButtons(folder,error));
    else{
      const manage=node('button','secondary',accepting(folder)?'File limit reached · Manage links':'Uploads closed · Manage links');
      manage.addEventListener('click',()=>$('#manage-upload-links').click());
      actions.append(manage);
    }
  }
  if(foldersError)nav.prepend(node('p','small muted',foldersError));
  else if(!folders.length){
    const create=node('button',null,'Create an upload link');
    create.addEventListener('click',()=>$('#manage-upload-links').click());
    nav.append(create);
  }
}
function filterState(){return {q:$('#search').value,scope:$('#scope').value,program:$('#filter-program').value,type:$('#filter-type').value,days:$('#filter-date').value,sort:$('#sort').value,view:activeView,folder:activeFolder}}
function findAssets(list,state,now=Date.now()){
  const terms=state.q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return list.filter(asset=>{
    if(state.folder&&asset.filePath?.slice(0,asset.filePath.lastIndexOf('/'))!==state.folder)return false;
    const corpus=[asset.name,asset.description,asset.filePath,...(asset.tags||[]),...(asset.AITags||[]).map(t=>t.name),...Object.values(asset.customMetadata||{}).map(v=>JSON.stringify(v))].join(' ').toLocaleLowerCase();
    if(!terms.every(term=>corpus.includes(term)))return false;
    if(state.scope==='salvo'&&!asset.filePath?.startsWith('/salvo-soccer/'))return false;
    if(state.program&&programOf(asset)!==state.program)return false;
    if(state.type&&typeOf(asset)!==state.type)return false;
    const days=state.view==='recent'?Math.min(Number(state.days)||7,7):Number(state.days);
    if(days&&(!asset.createdAt||Date.parse(asset.createdAt)<now-days*86400000))return false;
    if(state.view==='favorites'&&!asset.tags?.includes('salvo-favorite'))return false;
    const meaningful=(asset.tags||[]).filter(t=>!['salvo-soccer','salvo-favorite','upload-test','Hosted API test','parent-upload',...Object.keys(PROGRAMS)].includes(t));
    if(state.view==='untagged'&&(meaningful.length||(asset.AITags||[]).length))return false;
    return true;
  }).sort((a,b)=>state.sort==='name'?a.name.localeCompare(b.name):state.sort==='oldest'?Date.parse(a.createdAt||0)-Date.parse(b.createdAt||0):Date.parse(b.createdAt||0)-Date.parse(a.createdAt||0));
}
let editorTags=[];
const starWrites=new Set(),starChecks=new Map(),taskResults=new Map();
const starred=a=>a.tags?.includes('salvo-favorite')||false;
const canStar=a=>a.filePath?.startsWith('/salvo-soccer/')&&!a.filePath.startsWith('/salvo-soccer/_system/')&&typeOf(a)!=='other';
const taskLabel=data=>({
  video:'Video saved',pending:'AI tagging…',queued:'AI queued',removed:'Removed from shared favorites',
  complete:data.added.length?'AI · '+data.added.join(' · '):'AI finished · no new tags',
  setup:'AI setup unavailable',failed:'AI tagging failed',limit:'Monthly AI limit reached',
  unconfirmed:'AI result unconfirmed'
})[data.state];
function showStar(asset,card){
  if(!canStar(asset))return;
  const saved=starred(asset),waiting=starWrites.has(asset.fileId);
  const star=node('button','favorite',waiting?'…':saved?'★':'☆');
  const label=saved?'Remove from shared favorites':'Add to shared favorites';
  star.title=label+(!saved&&typeOf(asset)==='image'?' and check for AI tags':'');
  star.setAttribute('aria-label',label+' · '+asset.name);
  star.setAttribute('aria-pressed',String(saved));
  star.disabled=waiting||loading;
  star.addEventListener('click',()=>changeFavorite(asset.fileId,!saved));
  card.append(star);
}
async function starRequest(body){
  const response=await api('/api/favorite',{method:'POST',body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Refresh the library and try again.');
  return data;
}
function applyStar(data){
  const id=data.fileId;
  taskResults.set(id,data);
  if(activeAsset?.fileId===id&&$('#asset-dialog').open){
    const input=$('#asset-tags');
    if(input.value===input.defaultValue)input.value=input.defaultValue=data.tags.filter(t=>!systemTag(t)).join(', ');
    $('#scene-result').textContent=data.state==='removed'?'':taskLabel(data);
  }
  replaceAsset({fileId:id,tags:data.tags});
}
async function changeFavorite(id,favorite){
  if(starWrites.has(id))return;
  starChecks.delete(id);starWrites.add(id);render();error('');
  let result;
  try{
    result=await starRequest({id,favorite});
    if(!favorite&&activeView==='favorites')selected.delete(id);
    applyStar(result);
    toast(!favorite?'Removed from shared favorites. Original kept.':result.state==='video'?'Video added to shared favorites.':'Added to shared favorites. '+taskLabel(result));
  }catch(err){error(err.message)}
  finally{starWrites.delete(id);render()}
  if(result?.state==='pending')watchTask(id);
}
async function watchTask(id,immediate=false){
  if(starWrites.has(id)||starChecks.has(id))return;
  const ticket=Symbol();starChecks.set(id,ticket);
  try{
    for(const delay of [immediate?0:1600,3000,5500,12000]){
      if(delay)await new Promise(r=>setTimeout(r,delay));
      if(starChecks.get(id)!==ticket)return;
      const result=await starRequest({id,action:'status'});
      if(starChecks.get(id)!==ticket)return;
      applyStar(result);
      if(result.state!=='pending'){
        if(!immediate&&result.state==='complete')toast(taskLabel(result));
        return;
      }
    }
  }catch{toast('Refresh to check for new tags.')}
  finally{if(starChecks.get(id)===ticket)starChecks.delete(id)}
}
function render(){
  const filtered=findAssets(assets,filterState());const grid=$('#assets');grid.replaceChildren();
  $('#all-count').textContent=signedIn?String(assets.length):'—';
  $('#result-count').textContent=loading?'Loading library across all folders…':signedIn?filtered.length+' of '+assets.length+' assets'+(selected.size?' · '+selected.size+' selected':''):'Owner tools require ChatGPT sign-in.';
  $('#empty').hidden=filtered.length>0||loading;
  if(signedIn&&!filtered.length){
    const folder=eventFolders(uploadLinks,assets).find(item=>item.folder===activeFolder);
    const emptyFolder=folder&&folder.count===0;
    const noStars=activeView==='favorites'&&!assets.some(starred);
    const title=noStars?'No shared favorites yet':emptyFolder?'No uploads yet':assets.length?'No matching assets.':'Your library is ready for its first upload.';
    const hint=noStars?'Open All assets and select the star on a Salvo photo or video.':emptyFolder?(accepting(folder)?'Share the upload link for '+folder.name+' to collect photos and videos here.':'Open Event upload links to renew this folder’s link.'):assets.length?'Try a different search or clear the filters.':'Choose Event upload links to start collecting photos and videos.';
    $('#empty').replaceChildren(node('h2',null,title),node('p',null,hint));
  }
  for(const asset of filtered){
    const card=node('article','asset-card'+(selected.has(asset.fileId)?' selected':''));
    const checkLabel=node('label','asset-check');const checkbox=node('input');checkbox.type='checkbox';checkbox.checked=selected.has(asset.fileId);checkbox.setAttribute('aria-label','Select '+asset.name);checkbox.addEventListener('change',()=>{checkbox.checked?selected.add(asset.fileId):selected.delete(asset.fileId);card.classList.toggle('selected',checkbox.checked);renderSelection()});checkLabel.append(checkbox);card.append(checkLabel);
    showStar(asset,card);
    const thumb=node('button','asset-thumb');thumb.setAttribute('aria-label','View '+asset.name);
    const src=!asset.isPrivateFile&&typeOf(asset)==='image'?delivery(asset.url,'w-650,h-450,c-at_max,f-auto,q-75'):!asset.isPrivateFile&&typeOf(asset)==='video'?delivery(asset.thumbnail):'';
    if(src){const img=node('img');img.src=src;img.alt=asset.name;img.loading='lazy';img.addEventListener('error',()=>{img.remove();thumb.append(node('span','doc-icon',typeOf(asset)==='video'?'▶ VIDEO':'IMAGE'))},{once:true});thumb.append(img)}else thumb.append(node('span','doc-icon',asset.isPrivateFile?'Private asset':typeOf(asset)==='video'?'▶ VIDEO':typeOf(asset)==='image'?'IMAGE':asset.name.split('.').pop().toUpperCase()));
    thumb.addEventListener('click',()=>openAsset(asset));card.append(thumb);
    const body=node('div','asset-body'),name=node('button','asset-name',asset.name);name.addEventListener('click',()=>openAsset(asset));body.append(name,node('p','asset-meta',sizeText(asset.size)+(asset.width?' · '+asset.width+' × '+asset.height:'')));
    const footer=node('div','asset-footer');footer.append(node('span',null,PROGRAMS[programOf(asset)]||'ImageKit library'),node('time',null,dateText(asset.createdAt)));body.append(footer);
    const tags=node('div','asset-tags');
    const task=taskResults.get(asset.fileId);
    if(starred(asset)&&typeOf(asset)==='image'&&task&&task.state!=='removed')tags.append(node('span','tag scene',taskLabel(task)));
    for(const tag of (asset.tags||[]).filter(t=>!systemTag(t)&&!(starred(asset)&&task?.added.includes(t))).slice(0,2))tags.append(node('span','tag',PROGRAMS[tag]||tag));if(asset.AITags?.length)tags.append(node('span','tag ai',asset.AITags.length+' AI labels'));body.append(tags);card.append(body);grid.append(card);
  }
  renderSelection();
}
function renderSelection(){$('#bulk').hidden=!selected.size;$('#selected-count').textContent=selected.size+' selected';if(!loading&&signedIn)$('#result-count').textContent=findAssets(assets,filterState()).length+' of '+assets.length+' assets'+(selected.size?' · '+selected.size+' selected':'')}
async function loadLibrary(){
  if(loading)return;loading=true;$('#refresh').disabled=true;error('');render();
  try{let collected=[],offset=0;do{const response=await api('/api/library?offset='+offset);const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not load the library.');if(!Array.isArray(data.assets))throw new Error('The library returned an unexpected response.');collected.push(...data.assets);offset=data.nextOffset;}while(offset!==null);assets=collected;selected=new Set([...selected].filter(id=>assets.some(a=>a.fileId===id)));signedIn=true;$('#session').textContent='● Owner signed in';
    $('#manage-upload-links').hidden=false;$('#refresh').hidden=false;
    $('#empty').replaceChildren();
    taskResults.clear();
    for(const a of assets.filter(a=>starred(a)&&canStar(a)&&typeOf(a)==='image').slice(0,8))watchTask(a.fileId,true);
    try{await loadUploadLinks()}catch{
      foldersError='Could not load folders. Choose Refresh to try again.';
      uploadLinks=[];setView('all');
    }
  }
  catch(err){error(err.message);if(!signedIn)$('#empty').hidden=false;}
  finally{loading=false;$('#refresh').disabled=false;render()}
}
let authenticating=false;
async function signIn(){
  if(authenticating)return;authenticating=true;$('#session').disabled=true;$('#session').textContent='Signing in…';error('');
  try{if(window.SALVO_PAGES&&!ready())await window.salvoConnection.connect();const response=await api('/api/config');const config=await response.json();if(!response.ok||!config.configured)throw new Error('ImageKit is not configured on the server.');await loadLibrary();if(!signedIn)$('#session').textContent='Retry library';}
  catch(err){error(err.message);$('#session').textContent='Owner sign-in with ChatGPT';}
  finally{authenticating=false;$('#session').disabled=false;}
}
async function authorizedAction(callback){if(!ready()){await signIn();if(!ready()||!signedIn)return;}return callback()}
$('#folders-signin').addEventListener('click',signIn);$('#session').addEventListener('click',signIn);$('#empty-signin').addEventListener('click',signIn);$('#refresh').addEventListener('click',()=>signedIn&&ready()?loadLibrary():signIn());
$('#search-form').addEventListener('submit',e=>{e.preventDefault();render()});$('#search').addEventListener('input',render);
for(const selector of ['#scope','#filter-program','#filter-type','#filter-date','#sort'])$(selector).addEventListener('change',render);
function resetFilters(){$('#search').value='';$('#scope').value='all';$('#filter-program').value='';$('#filter-type').value='';$('#filter-date').value='';$('#sort').value='newest'}
$('#clear-filters').addEventListener('click',()=>{resetFilters();setView(activeView,activeFolder)});
function setView(view,folder=''){
  if(folder!==activeFolder||view!==activeView)selected.clear();
  activeFolder=folder;activeView=view;
  for(const button of $('#views').querySelectorAll('button')){!activeFolder&&button.dataset.view===view?button.setAttribute('aria-current','page'):button.removeAttribute('aria-current')}const headings={all:['All assets','Your entire ImageKit library, across every folder.'],recent:['Recent uploads','Everything uploaded in the last seven days, across folders.'],favorites:['Shared favorites','Team picks from every Salvo folder. Starred photos get automatic scene tags. Videos stay in the collection without AI.'],untagged:['Needs tags','Assets without descriptive tags or AI labels.']};$('h1').textContent=headings[view][0];$('#view-description').textContent=headings[view][1];renderFolders();render()}
$('#views').addEventListener('click',event=>{const button=event.target.closest('button[data-view]');if(button){resetFilters();setView(button.dataset.view)}});
$('#grid-view').addEventListener('click',()=>setLayout(false));$('#list-view').addEventListener('click',()=>setLayout(true));
function setLayout(list){$('#assets').classList.toggle('list',list);$('#list-view').setAttribute('aria-pressed',String(list));$('#grid-view').setAttribute('aria-pressed',String(!list));storage.write('layout',list?'list':'grid')}
$('#ai-toggle').addEventListener('click',()=>{const panel=$('#ai-panel');panel.hidden=!panel.hidden;$('#ai-toggle').setAttribute('aria-expanded',String(!panel.hidden))});
$('#clear-selection').addEventListener('click',()=>{selected.clear();render()});
$('#copy-selected').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(assets.filter(a=>selected.has(a.fileId)&&!a.isPrivateFile).map(a=>delivery(a.url)).filter(Boolean).join('\n'));toast('Public delivery links copied.')}catch{error('Clipboard access was blocked. Open an asset to copy its link.')}});
$('#export-selected').addEventListener('click',()=>{const csv=values=>values.map(v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(',');const text=[csv(['Name','Folder','Type','Upload date','Tags','AI labels','URL']),...assets.filter(a=>selected.has(a.fileId)).map(a=>csv([a.name,a.filePath,typeOf(a),a.createdAt,(a.tags||[]).join('; '),(a.AITags||[]).map(t=>t.name).join('; '),a.isPrivateFile?'Private asset':a.url]))].join('\r\n');const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8;'}));const link=node('a');link.href=url;link.download='salvo-media-selection.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
function renderSaved(){const container=$('#saved-views');container.replaceChildren();for(const view of savedViews){const row=node('div','saved-row'),button=node('button','saved-view',view.name),remove=node('button','remove-view','×');remove.setAttribute('aria-label','Remove saved view '+view.name);button.addEventListener('click',()=>{const s=view.filters;$('#search').value=s.q;$('#scope').value=s.scope;$('#filter-program').value=s.program;$('#filter-type').value=s.type;$('#filter-date').value=s.days;$('#sort').value=s.sort;if(s.folder&&!uploadLinks.some(link=>link.folder===s.folder)){error('Sign in and refresh the library to open this saved folder.');return}setView(s.view||'all',s.folder)});remove.addEventListener('click',()=>{savedViews=savedViews.filter(v=>v.id!==view.id);storage.write('views',savedViews);renderSaved()});row.append(button,remove);container.append(row)}if(!savedViews.length)container.append(node('p','muted small','Save a search and its filters for next time.'))}
$('#save-view').addEventListener('click',()=>{$('#save-dialog').showModal();$('#view-name').focus()});$('#cancel-save').addEventListener('click',()=>$('#save-dialog').close());$('#save-view-form').addEventListener('submit',event=>{event.preventDefault();const name=$('#view-name').value.trim();if(!name)return;savedViews.push({id:crypto.randomUUID(),name,filters:filterState()});storage.write('views',savedViews);renderSaved();$('#save-dialog').close();$('#view-name').value='';toast('View saved on this browser.')});
function showSubmission(asset){
  const panel=$('#submission'),facts=$('#submission-facts'),s=asset.submission;
  panel.hidden=!(s||asset.submissionStatus);
  panel.open=false;
  facts.replaceChildren();
  if(asset.submissionStatus)facts.append(node('dd',null,asset.submissionStatus));
  if(!s)return;
  for(const [label,value] of [['Uploaded by',s.name],['Email',s.email],['Shared',dateText(s.submittedAt)],
    ['Permission',s.permission?'Confirmed by uploader':'Unconfirmed'],['Event',s.event],['Game date',s.date],
    ['Team',s.team],['Opponent',s.opponent],['Location',s.location],['Photo credit',s.credit],
    ['Caption',s.caption],['In this file',s.people]]){
    if(value)facts.append(node('dt',null,label),node('dd',null,value));
  }
}
function populateDetail(asset){
  showSubmission(asset);editorTags=asset.tags||[];
  activeAsset=asset;$('#asset-title').textContent=asset.name;$('#asset-summary').textContent=sizeText(asset.size)+(asset.width?' · '+asset.width+' × '+asset.height:'')+' · '+typeOf(asset);$('#description').value=asset.description||'';$('#scene-result').textContent=starred(asset)&&typeOf(asset)==='image'&&taskResults.has(asset.fileId)?taskLabel(taskResults.get(asset.fileId)):'';$('#asset-tags').value=$('#asset-tags').defaultValue=(asset.tags||[]).filter(tag=>!systemTag(tag)).join(', ');$('#detail-status').textContent='';$('#ai-state').textContent='';
  const facts=$('#asset-facts');facts.replaceChildren();for(const [label,value]of [['Uploaded',dateText(asset.createdAt)],['Program',PROGRAMS[programOf(asset)]||'Not assigned'],['Folder',folderLabel(asset)],['Delivery',asset.isPrivateFile?'Private asset':'Public link']])facts.append(node('dt',null,label),node('dd',null,value));
  const url=asset.isPrivateFile?'':delivery(asset.url);$('#open-original').hidden=!url;$('#open-original').href=url;$('#copy-original').disabled=!url;$('#native-details').href='https://imagekit.io/dashboard/search?q='+encodeURIComponent(asset.name)+'&sort=DESC_CREATED';
  const preview=$('#preview-media');preview.replaceChildren();$('#preview-actions').replaceChildren();
  if(url&&(typeOf(asset)==='image'||typeOf(asset)==='video')){const media=node(typeOf(asset)==='video'?'video':'img');if(media.tagName==='VIDEO'){media.controls=true;media.preload='metadata';media.src=url}else{media.alt=asset.name;media.src=delivery(url,'w-1200,h-1000,c-at_max,f-auto,q-85')}preview.append(media);if(typeOf(asset)==='image'){for(const [label,tr]of [['Fit','w-1200,h-1000,c-at_max,f-auto,q-85'],['Square crop','w-800,h-800,fo-auto,f-auto,q-85'],['Grayscale','w-1200,h-1000,c-at_max,e-grayscale,f-auto,q-85']]){const button=node('button',null,label);button.setAttribute('aria-pressed',String(label==='Fit'));button.addEventListener('click',()=>{media.src=delivery(url,tr);for(const b of $('#preview-actions').children)b.setAttribute('aria-pressed','false');button.setAttribute('aria-pressed','true')});$('#preview-actions').append(button)}}}else preview.append(node('p','muted',asset.isPrivateFile?'Open this private asset in ImageKit to preview it.':'Open the original file to view this asset.'));
  renderAILabels(asset);$('#generate-ai').disabled=typeOf(asset)!=='image';
}
function renderAILabels(asset){const container=$('#ai-tags');container.replaceChildren();for(const tag of asset.AITags||[])container.append(node('span',null,tag.name+(tag.confidence?' · '+Math.round(tag.confidence)+'%':'')));if(!asset.AITags?.length)container.append(node('p','small muted','No AI labels yet. Generate labels to make visual content searchable.'))}
function lockDetail(locked){for(const selector of ['#description','#asset-tags','#save-metadata'])$(selector).disabled=locked;$('#generate-ai').disabled=locked||!activeAsset||typeOf(activeAsset)!=='image';}
async function openAsset(asset){
 const revision=++detailRevision;populateDetail(asset);lockDetail(true);$('#asset-dialog').showModal();$('#asset-dialog').scrollTop=0;
 try{const response=await api('/api/asset?id='+encodeURIComponent(asset.fileId));const data=await response.json();if(!response.ok)throw new Error(data.error);if(activeAsset?.fileId===asset.fileId&&revision===detailRevision){const {submission,submissionStatus,...file}=data;replaceAsset(file);populateDetail(data);if(starred(data)&&typeOf(data)==='image')watchTask(asset.fileId,true)}}
 catch(err){if(activeAsset?.fileId===asset.fileId&&revision===detailRevision)$('#detail-status').textContent=err.message||'Could not load current details.'}
 finally{if(activeAsset?.fileId===asset.fileId&&revision===detailRevision)lockDetail(false)}
}
function replaceAsset(updated){const index=assets.findIndex(a=>a.fileId===updated.fileId);if(index>=0)assets[index]={...assets[index],...updated};if(activeAsset?.fileId===updated.fileId)activeAsset={...activeAsset,...updated};render()}
$('#close-detail').addEventListener('click',()=>{$('#asset-dialog').close();const video=$('#preview-media video');if(video)video.pause();activeAsset=null;detailRevision++});$('#asset-dialog').addEventListener('cancel',()=>{const video=$('#preview-media video');if(video)video.pause();activeAsset=null;detailRevision++});
$('#copy-original').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(delivery(activeAsset.url));$('#detail-status').textContent='Delivery URL copied.'}catch{$('#detail-status').textContent='Clipboard access was blocked. Use Open original to copy the link.'}});
$('#metadata-form').addEventListener('submit',event=>{
 event.preventDefault();if(!activeAsset)return;
 const id=activeAsset.fileId,description=$('#description').value.trim(),tags=[...(activeAsset.tags||[]).filter(tag=>systemTag(tag)),...$('#asset-tags').value.split(',').map(t=>t.trim()).filter(Boolean)],button=$('#save-metadata');
 button.disabled=true;
 void authorizedAction(async()=>{
  if(activeAsset?.fileId!==id||!$('#asset-dialog').open)return;
  $('#detail-status').textContent='Saving…';
  try{const response=await api('/api/asset/update',{method:'POST',body:JSON.stringify({id,tags,description,originalTags:editorTags})});const updated=await response.json();if(!response.ok)throw new Error(updated.error||'Could not save metadata.');replaceAsset(updated);if(activeAsset?.fileId===id){editorTags=updated.tags||[];$('#asset-tags').value=$('#asset-tags').defaultValue=editorTags.filter(t=>!systemTag(t)).join(', ');$('#detail-status').textContent='Metadata saved to ImageKit.'}}
  catch(err){if(activeAsset?.fileId===id)$('#detail-status').textContent=err.message}
 }).finally(()=>{if(activeAsset?.fileId===id)button.disabled=false});
});
function aiRunStatus(asset,previous){
 const status=asset.extensionStatus||{},name='aws-auto-tagging';
 if(status.failed?.includes?.(name)||status[name]==='failed')return 'failed';
 if(status.success?.includes?.(name)||status[name]==='success')return 'complete';
 if(status.pending?.includes?.(name)||status[name]==='pending')return 'pending';
 return JSON.stringify(asset.AITags||[])!==previous&&asset.AITags?.length?'complete':'pending';
}
$('#generate-ai').addEventListener('click',()=>{
 if(!activeAsset)return;const id=activeAsset.fileId,previous=JSON.stringify(activeAsset.AITags||[]),button=$('#generate-ai');button.disabled=true;
 void authorizedAction(async()=>{
  if(activeAsset?.fileId!==id||!$('#asset-dialog').open)return;
  $('#ai-state').textContent='Requesting ImageKit AI labels…';
  try{
   const response=await api('/api/asset/ai-tags',{method:'POST',body:JSON.stringify({id})});let updated=await response.json();if(!response.ok)throw new Error(updated.error||'AI tagging could not start.');replaceAsset(updated);
   for(let attempt=0;attempt<6&&aiRunStatus(updated,previous)==='pending';attempt++){
    await new Promise(resolve=>setTimeout(resolve,2000));const poll=await api('/api/asset?id='+encodeURIComponent(id));if(!poll.ok)break;updated=await poll.json();replaceAsset(updated);
   }
   if(activeAsset?.fileId===id){renderAILabels(updated);const status=aiRunStatus(updated,previous);$('#ai-state').textContent=status==='complete'?'AI labels saved. You can search for these words in the library.':status==='failed'?'ImageKit could not finish AI tagging. Existing labels are unchanged.':'Tagging was requested. Existing labels are shown; refresh or reopen this asset to check completion.';}
  }catch(err){if(activeAsset?.fileId===id)$('#ai-state').textContent=err.message}
 }).finally(()=>{if(activeAsset?.fileId===id)button.disabled=false});
});

if(location.hash==='#favorites')setView('favorites');
if(!window.SALVO_PAGES){$('#session').textContent='Checking session…';void signIn();}
renderSaved();setLayout(storage.read('layout','grid')==='list');

function renderUploadLinks(){
 $('#general-link').hidden=uploadLinks.some(l=>l.folder===generalFolder);
 if(activeFolder&&!uploadLinks.some(link=>link.folder===activeFolder))setView('all');
 else{renderFolders();render()}
 const list=$('#upload-links-list');list.replaceChildren();
 for(const link of uploadLinks){
  const row=node('section','upload-link-row'),active=link.enabled&&Date.parse(link.expiresAt)>Date.now();
  row.append(node('h3',null,link.name),node('p','small muted',link.folder===generalFolder?'Parents supply the event name':link.folder+(link.gameDate?' · '+link.gameDate:'')),node('p',active?'small muted':'small closed',(active?'Accepting uploads':'Closed')+' · '+(active?'Expires ':'Expiry ')+dateText(link.expiresAt)+' · '+link.maxUploads+' files'));
  const actions=node('div','upload-link-actions');
  const browse=node('button','secondary','View folder');
  browse.type='button';
  browse.addEventListener('click',()=>{$('#links-dialog').close();resetFilters();setView('all',link.folder)});
  actions.append(browse);
  if(active)actions.append(...linkButtons(link,message=>$('#links-status').textContent=message));
  const change=node('button','secondary',active?'Close link':'Renew for 90 days');change.type='button';change.addEventListener('click',()=>{change.disabled=true;void authorizedAction(async()=>{try{const response=await api('/api/upload-links/update',{method:'POST',body:JSON.stringify({id:link.id,action:active?'revoke':'renew'})});const data=await response.json();if(!response.ok)throw new Error(data.error);uploadLinks=uploadLinks.map(item=>item.id===link.id?data:item);renderUploadLinks();$('#links-status').textContent=active?'Link closed. New uploads are blocked; transfers already authorized can finish for up to five minutes.':'A new link is ready to copy. Previous links remain closed.';}catch(err){$('#links-status').textContent=err.message;change.disabled=false}})});actions.append(change);row.append(actions);list.append(row);
 }
 if(!uploadLinks.length)list.append(node('p','muted','Create an upload link for your first event or collection.'));
}
async function loadUploadLinks(){const response=await api('/api/upload-links');const data=await response.json();if(!response.ok)throw new Error(data.error);if(!Array.isArray(data))throw new Error('Could not load folders.');foldersError='';uploadLinks=data;renderUploadLinks();$('#links-status').textContent='';}
$('#manage-upload-links').addEventListener('click',()=>{void authorizedAction(async()=>{if(!signedIn){await signIn();if(!signedIn)return}$('#links-dialog').showModal();$('#links-status').textContent='Loading upload links…';$('#link-expiry').value=new Date(Date.now()+90*86400000).toISOString().slice(0,10);try{await loadUploadLinks()}catch(err){$('#links-status').textContent=err.message}})});
$('#close-links').addEventListener('click',()=>$('#links-dialog').close());
$('#general-link').addEventListener('click',async()=>{
 const button=$('#general-link');
 button.disabled=true;
 try{
   const response=await api('/api/upload-links/update',{method:'POST',body:JSON.stringify({action:'create',name:'General uploads',folder:generalFolder})});
   const data=await response.json();
   if(!response.ok)throw Error(data.error);
   uploadLinks.unshift(data);renderUploadLinks();
   $('#links-status').textContent='General uploads is ready. Parents enter their own event name.';
 }catch(err){$('#links-status').textContent=err.message}finally{button.disabled=false}
});
$('#link-name').addEventListener('input',()=>{if(!$('#link-folder').dataset.edited)$('#link-folder').value='events/'+$('#link-name').value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)});
$('#link-folder').addEventListener('input',()=>{$('#link-folder').dataset.edited='true'});
$('#create-link-form').addEventListener('submit',event=>{event.preventDefault();const button=$('#create-link');button.disabled=true;void authorizedAction(async()=>{try{const response=await api('/api/upload-links/update',{method:'POST',body:JSON.stringify({action:'create',name:$('#link-name').value.trim(),gameDate:$('#game-date').value,folder:'/salvo-soccer/'+$('#link-folder').value.trim().replace(/^\/+/,''),expiresAt:new Date($('#link-expiry').value+'T23:59:59Z').toISOString(),maxUploads:Number($('#link-limit').value)})});const data=await response.json();if(!response.ok)throw new Error(data.error);uploadLinks.unshift(data);renderUploadLinks();$('#create-link-form').reset();delete $('#link-folder').dataset.edited;$('#link-expiry').value=new Date(Date.now()+90*86400000).toISOString().slice(0,10);$('#links-status').textContent='Upload link created. Copy it to share with your group.';}catch(err){$('#links-status').textContent=err.message}finally{button.disabled=false}})});
