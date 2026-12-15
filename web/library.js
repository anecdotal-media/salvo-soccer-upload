const $ = selector => document.querySelector(selector);
const SYSTEM_TAGS = new Set(['salvo-soccer','salvo-favorite','upload-test','Hosted API test','parent-upload']);
const systemTag=t=>SYSTEM_TAGS.has(t)||/^(?:salvo-|batch-|item-|parent-upload$|upload-test$)/i.test(t);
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
let uploadLinks=[], activeFolder='';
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
let canDelete=false,administrator=false,albumsUI,firstOpen=true;
const startTarget=location.hash;
const staffUrl=()=>new URL('/library.html',location.origin);
function albumChosen(button,uploaded=false){
  resetFilters();setView('all',button.dataset.folder||'');
  if(uploaded)void loadLibrary();
  if(window.matchMedia('(max-width:680px)').matches)$('#library').scrollIntoView();
}
function initDashboard(){
  if(albumsUI)return;
  $('#folders-signin').hidden=true;
  if(administrator){
    $('#search').placeholder='Search by uploader, filename, tag or description…';
    $('#search').setAttribute('aria-label','Search media by uploader, filename, tag or description');
  }
  $('#role-label').textContent=administrator?'Media library · Administrator':'Media library · Staff';
  $('#staff-access').hidden=$('#manage-upload-links').hidden=$('#copy-link').hidden=!administrator;
  $('#scope-field').hidden=!administrator;
  $('.ai-tags-section .ai-title').hidden=!administrator;
  $('.ai-tags-section .small').hidden=!administrator;

  $('#albums').open=!window.matchMedia('(max-width:680px)').matches;
  albumsUI=albumControls(albumChosen,{
    session:{isReady:()=>signedIn,request:api},
    onPaths:()=>queueMicrotask(renderFolders),
    onInvitation:()=>loadUploadLinks().catch(()=>error('Reload to update guest invitations.'))
  });
  const {labels,root}=albumsUI;
  labels.set(generalFolder,'General uploads');
  labels.set(root+'/coaches/headshots','Coaches Headshots');
  labels.set(root+'/test-uploads/club','Club uploads');
  for(const [key,name] of Object.entries(PROGRAMS))if(key!=='club')labels.set(root+'/test-uploads/'+key,name);
  $('#album-tree').onclick=e=>{
    const button=e.target.closest('[data-folder]');
    if(button)albumChosen(button);
  };
  $('#manage-links').href='#links';
  $('#manage-links').onclick=e=>{e.preventDefault();$('#album-dialog').close();$('#manage-upload-links').click()};
  $('#global-upload').onclick=()=>{
    const target=albumsUI.buttons.get(generalFolder);
    if(!target){error('Open an album to upload files.');return}
    albumChosen(target);$('#upload-files').click();
  };
  $('#staff-link').onclick=async()=>{
    const url=staffUrl();url.hash='folder='+activeFolder;
    try{await navigator.clipboard.writeText(url.href);toast('Staff folder link copied. Recipients need a Salvo login.')}
    catch{window.prompt('Copy this staff folder link',url.href)}
  };
  $('#album-dialog').addEventListener('close',()=>renderFolders());
  const main=$('#library');
  const dropping=e=>e.dataTransfer?.types?.includes('Files');
  main.addEventListener('dragover',e=>{if(dropping(e)){e.preventDefault();main.classList.toggle('dropping',!!activeFolder)}});
  main.addEventListener('dragleave',e=>{if(!main.contains(e.relatedTarget))main.classList.remove('dropping')});
  main.addEventListener('drop',e=>{
    if(!dropping(e))return;
    e.preventDefault();main.classList.remove('dropping');
    if(!activeFolder){toast('Choose an album before dropping files.');return}
    $('#upload-files').click();
    $('#file-picker').files=e.dataTransfer.files;
    $('#file-picker').dispatchEvent(new Event('change'));
  });
}
function folderPaths(){
  const paths=new Set([...albumsUI.buttons.keys(),...uploadLinks.map(x=>x.folder)]);
  for(const file of assets){
    const path=file.filePath?.slice(0,file.filePath.lastIndexOf('/'));
    if(/^\/salvo-soccer(\/[a-z0-9][a-z0-9_-]{0,59}){1,5}$/i.test(path))paths.add(path);
  }
  return paths;
}
function renderFolders(){
  if(!signedIn||!albumsUI||$('#album-dialog').open)return;
  const {labels,buttons,expanded,parentOf,root,title,trail,renderTree}=albumsUI;
  for(const link of uploadLinks)if(link.folder!==generalFolder)labels.set(link.folder,link.name);
  const paths=folderPaths();
  if(activeFolder&&!paths.has(activeFolder)){setView('all');return}
  for(let path=activeFolder;path&&path!==root;path=parentOf(path))expanded.add(path);
  renderTree([...paths].sort((a,b)=>Number(b===generalFolder)-Number(a===generalFolder)||a.localeCompare(b)),activeFolder);
  const counts=new Map();
  for(const file of assets){
    const folder=file.filePath?.slice(0,file.filePath.lastIndexOf('/'));
    counts.set(folder,(counts.get(folder)||0)+1);
  }
  for(const [path,button] of buttons){
    button.replaceChildren(node('span','folder-name',title(path)),node('span','folder-count',String(counts.get(path)||0)));
    button.title=trail(path);
  }
  $('#global-upload').hidden=!!activeFolder||!buttons.has(generalFolder);
  $('#global-upload').title='Upload to General uploads';
  albumsUI(buttons.get(activeFolder)||$('#views [data-view="all"]'));
  if(!activeFolder)return;
  $('h1').textContent=title(activeFolder);
  $('#view-description').textContent=(parentOf(activeFolder)===root?'Salvo Soccer':trail(parentOf(activeFolder)))+'  /  '+title(activeFolder);
  const panel=$('#folder-actions');panel.replaceChildren();
  const link=eventFolders(uploadLinks,assets).find(x=>x.folder===activeFolder);
  if(administrator&&link&&accepting(link)&&link.count<link.maxUploads){
    const open=node('a','text-button','Open upload page ↗');
    open.href=link.url;open.target='_blank';open.rel='noreferrer';panel.append(open);
  }
}
// Use only tags that the signed-in user can already see. Never query a third party while typing.
const tagKey=text=>text.trim().normalize('NFC').toLowerCase();
function manualTags(text){
  const result=new Map();
  for(const part of text.split(',')){
    const tag=part.trim(),key=tagKey(tag);
    if(key&&!result.has(key))result.set(key,tag);
  }
  return [...result.values()];
}
function buildTagCatalog(files){
  const tags=new Map();
  for(const file of files)for(const raw of file.tags||[]){
    const label=raw.trim(),key=tagKey(label);
    if(!key||systemTag(label)||label.includes(','))continue;
    if(!tags.has(key))tags.set(key,{label,key,count:0});
    tags.get(key).count++;
  }
  return [...tags.values()].sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));
}
function tagMatches(catalog,text,cursor){
  const start=text.slice(0,cursor).lastIndexOf(',')+1;
  const comma=text.indexOf(',',cursor),end=comma<0?text.length:comma;
  const query=tagKey(text.slice(start,end));
  const other=new Set(manualTags(text.slice(0,start)+text.slice(end)).map(tagKey));
  const hits=catalog.filter(t=>t.key.includes(query)&&!other.has(t.key));
  const matches=[...hits.filter(t=>t.key.startsWith(query)),...hits.filter(t=>!t.key.startsWith(query))];
  return {start,end,options:matches.slice(0,6).map(t=>t.label)};
}
function insertTag(text,{start,end},label){
  const left=text.slice(0,start)+(start?' ':'')+label;
  const tail=text.slice(end);
  return {value:left+(tail||', '),cursor:left.length+(tail?0:2)};
}
let tagCatalog=[],tagMatch,tagIndex=-1;
const tagInput=$('#asset-tags'),tagList=$('#tag-options');
function hideTagOptions(){
  tagIndex=-1;
  tagList.hidden=true;
  tagInput.setAttribute('aria-expanded','false');
  tagInput.removeAttribute('aria-activedescendant');
}
function chooseTag(index){
  const next=insertTag(tagInput.value,tagMatch,tagMatch.options[index]);
  tagInput.value=next.value;
  tagInput.focus({preventScroll:true});
  tagInput.setSelectionRange(next.cursor,next.cursor);
  hideTagOptions();
}
function showTagOptions(){
  hideTagOptions();
  if(tagInput.disabled||tagInput.selectionStart!==tagInput.selectionEnd)return;
  tagMatch=tagMatches(tagCatalog,tagInput.value,tagInput.selectionStart);
  const {options}=tagMatch;
  if(!options.length)return;
  tagList.replaceChildren();
  options.forEach((label,i)=>{
    const option=node('div','tag-option',label);
    option.id='tag-option-'+i;
    option.setAttribute('role','option');
    option.setAttribute('aria-selected','false');
    option.addEventListener('mousedown',e=>e.preventDefault());
    option.addEventListener('click',()=>chooseTag(i));
    tagList.append(option);
  });
  tagList.hidden=false;
  tagInput.setAttribute('aria-expanded','true');
}
for(const name of ['input','click','focus'])tagInput.addEventListener(name,showTagOptions);
tagInput.addEventListener('blur',hideTagOptions);
tagInput.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  const key=event.key;
  if(key==='ArrowDown'||key==='ArrowUp'){
    if(tagList.hidden)showTagOptions();
    if(tagList.hidden)return;
    event.preventDefault();
    const n=tagList.children.length;
    tagIndex=key==='ArrowDown'?(tagIndex+1)%n:tagIndex<=0?n-1:tagIndex-1;
    [...tagList.children].forEach((item,i)=>item.setAttribute('aria-selected',String(i===tagIndex)));
    const current=tagList.children[tagIndex];
    tagInput.setAttribute('aria-activedescendant',current.id);
    current.scrollIntoView({block:'nearest'});
  }else if(key==='Escape'&&!tagList.hidden){
    event.preventDefault();event.stopPropagation();hideTagOptions();
  }else if(key==='Enter'||(key==='Tab'&&tagIndex>=0&&!event.shiftKey)){
    event.preventDefault();
    if(tagIndex>=0)chooseTag(tagIndex);
    else if(tagInput.selectionStart===tagInput.value.length&&tagInput.value.trim()&&!tagInput.value.trimEnd().endsWith(',')){
      tagInput.value=tagInput.value.trimEnd()+', ';
      hideTagOptions();
    }
  }else if(['ArrowLeft','ArrowRight','Home','End'].includes(key))hideTagOptions();
});
function updateTagFilter(){
  tagCatalog=buildTagCatalog(assets);
  const box=$('#tag-filter'),current=box.value;
  const tags=new Set(assets.flatMap(a=>[...(a.tags||[]),...(a.AITags||[]).map(t=>t.name)]).filter(t=>t&&!systemTag(t)));
  box.replaceChildren(new Option('All tags',''));
  for(const t of [...tags].sort((a,b)=>a.localeCompare(b)))box.add(new Option(t,t));
  if(tags.has(current))box.value=current;
}
function navigateToHash(value){
  const folder=new URLSearchParams(value.slice(1)).get('folder');
  if(folder&&folderPaths().has(folder)){
    resetFilters();setView('all',folder);
  }else if(value==='#favorites')setView('favorites');
  else if(value==='#staff'&&administrator)$('#staff-access').click();
  else if(value==='#links'&&administrator)$('#manage-upload-links').click();
  else if(folder)error('This folder is unavailable. Choose an album from the sidebar.');
}
window.addEventListener('hashchange',()=>{if(signedIn)navigateToHash(location.hash)});
function detailStar(asset){
  const star=$('#detail-star');
  star.hidden=!canStar(asset);
  star.textContent=starred(asset)?'★ Favorited':'☆ Favorite';
  star.setAttribute('aria-pressed',String(starred(asset)));
  star.disabled=starWrites.has(asset.fileId);
}
$('#detail-star').onclick=async()=>{
  if(!activeAsset)return;
  $('#detail-star').disabled=true;
  await changeFavorite(activeAsset.fileId,!starred(activeAsset));
  if(activeAsset)detailStar(activeAsset);
};
function filterState(){return {tag:$('#tag-filter').value,q:$('#search').value,scope:$('#scope').value,program:$('#filter-program').value,type:$('#filter-type').value,days:$('#filter-date').value,sort:$('#sort').value,view:activeView,folder:activeFolder}}
function findAssets(list,state,now=Date.now()){
  const terms=state.q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return list.filter(asset=>{
    if(state.folder&&asset.filePath?.slice(0,asset.filePath.lastIndexOf('/'))!==state.folder)return false;
    if(state.view==='photos'&&typeOf(asset)!=='image'||state.view==='videos'&&typeOf(asset)!=='video')return false;
    if(state.tag&&![...(asset.tags||[]),...(asset.AITags||[]).map(t=>t.name)].includes(state.tag))return false;
    const corpus=[asset.name,asset.uploaderName,asset.description,asset.filePath,...(asset.tags||[]),...(asset.AITags||[]).map(t=>t.name),...Object.values(asset.customMetadata||{}).map(v=>JSON.stringify(v))].join(' ').toLocaleLowerCase();
    if(!terms.every(term=>corpus.includes(term)))return false;
    if(state.scope==='salvo'&&!asset.filePath?.startsWith('/salvo-soccer/'))return false;
    if(state.program&&programOf(asset)!==state.program)return false;
    if(state.type&&typeOf(asset)!==state.type)return false;
    const days=state.view==='recent'?Math.min(Number(state.days)||7,7):Number(state.days);
    if(days&&(!asset.createdAt||Date.parse(asset.createdAt)<now-days*86400000))return false;
    if(state.view==='favorites'&&!asset.tags?.includes('salvo-favorite'))return false;
    const meaningful=(asset.tags||[]).filter(t=>!systemTag(t)&&!Object.hasOwn(PROGRAMS,t));
    if(state.view==='untagged'&&(meaningful.length||(asset.AITags||[]).length))return false;
    return true;
  }).sort((a,b)=>state.sort==='name'?a.name.localeCompare(b.name):state.sort==='oldest'?Date.parse(a.createdAt||0)-Date.parse(b.createdAt||0):Date.parse(b.createdAt||0)-Date.parse(a.createdAt||0));
}
let editorTags=[];
const starWrites=new Set();
const starred=a=>a.tags?.includes('salvo-favorite')||false;
const canStar=a=>a.filePath?.startsWith('/salvo-soccer/')&&!a.filePath.startsWith('/salvo-soccer/_system/')&&typeOf(a)!=='other';
function showStar(asset,card){
  if(!canStar(asset))return;
  const saved=starred(asset),waiting=starWrites.has(asset.fileId);
  const star=node('button','favorite',waiting?'…':saved?'★':'☆');
  const label=saved?'Remove from shared favorites':'Add to shared favorites';
  star.title=label;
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
  if(activeAsset?.fileId===id&&$('#asset-dialog').open){
    const input=$('#asset-tags');
    if(input.value===input.defaultValue)input.value=input.defaultValue=data.tags.filter(t=>!systemTag(t)).join(', ');
  }
  replaceAsset({fileId:id,tags:data.tags});
}
async function changeFavorite(id,favorite){
  if(starWrites.has(id))return;
  starWrites.add(id);render();error('');
  let result;
  try{
    result=await starRequest({id,favorite});
    if(!favorite&&activeView==='favorites')selected.delete(id);
    applyStar(result);
    if(activeAsset?.fileId===id)$('#detail-status').textContent=favorite?'Added to shared favorites.':'Removed from shared favorites.';
    toast(favorite?'Added to shared favorites.':'Removed from shared favorites. Original kept.');
  }catch(err){error(err.message);if(activeAsset?.fileId===id)$('#detail-status').textContent=err.message}
  finally{starWrites.delete(id);render()}
}
function render(){
  const filters=filterState(),filtered=findAssets(assets,filters);
  // A filtered-out selection must never be deleted from a different view.
  if(selected.size){
    const visible=new Set(filtered.map(a=>a.fileId));
    for(const id of selected)if(!visible.has(id))selected.delete(id);
  }
  const terms=filters.q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const grid=$('#assets');grid.replaceChildren();
  $('#all-count').textContent=signedIn?String(assets.length):'—';
  $('#result-count').textContent=loading?'Loading library across all folders…':signedIn?filtered.length+' of '+assets.length+' assets'+(selected.size?' · '+selected.size+' selected':''):'Owner tools require ChatGPT sign-in.';
  $('#empty').hidden=filtered.length>0||loading;
  if(signedIn&&!filtered.length){
    const emptyFolder=activeFolder&&!assets.some(a=>a.filePath?.slice(0,a.filePath.lastIndexOf('/'))===activeFolder);
    const noStars=activeView==='favorites'&&!assets.some(starred);
    const title=noStars?'No shared favorites yet':emptyFolder?'No uploads yet':assets.length?'No matching assets.':'Your library is ready for its first upload.';
    const hint=noStars?'Open All assets and star a Salvo photo or video.':emptyFolder?'Choose Upload files or drop files here. Open a subfolder to see its contents.':assets.length?'Try another search or clear the filters.':'Select an album to upload your first files.';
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
    const footer=node('div','asset-footer');footer.append(node('span',null,albumsUI?.buttons.has(asset.filePath?.slice(0,asset.filePath.lastIndexOf('/')))?albumsUI.title(asset.filePath.slice(0,asset.filePath.lastIndexOf('/'))):PROGRAMS[programOf(asset)]||'ImageKit library'),node('time',null,dateText(asset.createdAt)));body.append(footer);
    if(administrator&&asset.uploaderName&&terms.some(t=>asset.uploaderName.toLocaleLowerCase().includes(t))){
      body.append(node('p','asset-meta uploader-match','Uploaded by '+asset.uploaderName));
    }
    const tags=node('div','asset-tags');
    for(const tag of (asset.tags||[]).filter(t=>!systemTag(t)).slice(0,2)){
      const chip=node('button','tag',PROGRAMS[tag]||tag);chip.title='Filter by '+tag;
      chip.onclick=()=>{$('#tag-filter').value=tag;render()};tags.append(chip);
    }if(asset.AITags?.length)tags.append(node('span','tag ai',asset.AITags.length+' AI labels'));body.append(tags);card.append(body);grid.append(card);
  }
  renderSelection();
}
function deletable(file){
  return canDelete && file.filePath?.startsWith('/salvo-soccer/') &&
    !file.filePath.startsWith('/salvo-soccer/_system/') && !file.tags?.includes('salvo-upload-link-record');
}
const deleteDialog=$('#delete-dialog');
let deleting=false;
function reviewDeletion(files,fromDetail){
  if(!files.length||!files.every(deletable)||deleting||deleteDialog.open)return;
  const review=files.map(({fileId:id,filePath,name})=>({id,filePath,name}));
  $('#delete-title').textContent=review.length===1?'Delete this file?':'Delete '+review.length+' files?';
  $('#delete-progress').textContent='';
  $('#delete-list').replaceChildren(...review.map(file=>{
    const row=node('li');
    row.append(node('strong',null,file.name),node('span',null,file.filePath.slice(0,file.filePath.lastIndexOf('/'))));
    return row;
  }));
  $('#confirm-delete').onclick=()=>deleteReviewed(review,fromDetail);
  deleteDialog.showModal();
}
$('#delete-selected').onclick=()=>reviewDeletion(assets.filter(a=>selected.has(a.fileId)),false);
$('#delete-asset').onclick=()=>{if(activeAsset)reviewDeletion([activeAsset],true)};
$('#cancel-delete').onclick=()=>deleteDialog.close();
deleteDialog.addEventListener('cancel',event=>{if(deleting)event.preventDefault()});
deleteDialog.addEventListener('close',()=>{$('#confirm-delete').onclick=null});
async function deleteReviewed(review,fromDetail){
  if(deleting||!deleteDialog.open)return;
  deleting=true;
  $('#confirm-delete').disabled=$('#cancel-delete').disabled=true;
  error('');
  const removed=new Set();
  let failure='';
  try{
    for(const {id,filePath} of review){
      $('#delete-progress').textContent='Deleting '+(removed.size+1)+' of '+review.length+'…';
      const response=await api('/api/asset/delete',{method:'POST',body:JSON.stringify({id,filePath,confirm:true})});
      const data=await response.json();
      if(!response.ok||data.deleted!==id)throw Error(data.error||'ImageKit did not confirm deletion.');
      removed.add(id);
    }
  }catch(err){
    failure='Confirmed '+removed.size+' of '+review.length+' deletions. '+err.message+' Refresh to check the remaining files.';
  }finally{
    deleting=false;
    $('#confirm-delete').disabled=$('#cancel-delete').disabled=false;
    deleteDialog.close();
  }
  if(removed.size){
    if(fromDetail)$('#close-detail').click();
    for(const id of removed)selected.delete(id);
    assets=assets.filter(a=>!removed.has(a.fileId));
    updateTagFilter();renderFolders();render();
    toast(removed.size===1?'1 file deleted.':removed.size+' files deleted.');
  }
  if(failure){
    if(fromDetail)$('#detail-status').textContent=failure;
    else error(failure);
  }
}
function renderSelection(){
  $('#delete-selected').hidden=!canDelete||!selected.size||assets.some(a=>selected.has(a.fileId)&&!deletable(a));
  $('#delete-selected').disabled=loading;
  $('#bulk').hidden=!selected.size;$('#selected-count').textContent=selected.size+' selected';if(!loading&&signedIn)$('#result-count').textContent=findAssets(assets,filterState()).length+' of '+assets.length+' assets'+(selected.size?' · '+selected.size+' selected':'')}
async function loadLibrary(){
  if(loading||deleting)return;loading=true;$('#refresh').disabled=true;error('');render();
  try{let collected=[],offset=0,incomplete=false;do{const response=await api('/api/library?offset='+offset);const data=await response.json();if(!response.ok)throw new Error(data.error||'Could not load the library.');if(!Array.isArray(data.assets))throw new Error('The library returned an unexpected response.');if(data.uploaderSearchIncomplete)incomplete=true;collected.push(...data.assets);offset=data.nextOffset;}while(offset!==null);assets=collected;selected=new Set([...selected].filter(id=>assets.some(a=>a.fileId===id)));signedIn=true;$('#session').textContent='● Owner signed in';
    initDashboard();updateTagFilter();$('#refresh').hidden=false;
    $('#empty').replaceChildren();
    const jobs=[albumsUI.refreshAlbums()];
    if(administrator)jobs.push(loadUploadLinks().catch(()=>error('Could not load guest links. Refresh to retry.')));
    await Promise.all(jobs);
    renderFolders();
    if(firstOpen){firstOpen=false;navigateToHash(startTarget)}
    if(incomplete)error('Some uploader names could not be loaded. Refresh to retry.');
  }
  catch(err){error(err.message);if(!signedIn)$('#empty').hidden=false;}
  finally{loading=false;$('#refresh').disabled=false;render()}
}
let authenticating=false;
async function signIn(){
  if(authenticating)return;authenticating=true;$('#session').disabled=true;$('#session').textContent='Signing in…';error('');
  try{if(window.SALVO_PAGES&&!ready())await window.salvoConnection.connect();const response=await api('/api/config');const config=await response.json();if(!response.ok||!config.configured)throw new Error('ImageKit is not configured on the server.');administrator=config.role==='admin';canDelete=administrator&&config.canDelete===true;await loadLibrary();if(!signedIn)$('#session').textContent='Retry library';}
  catch(err){error(err.message);$('#session').textContent='Owner sign-in with ChatGPT';}
  finally{authenticating=false;$('#session').disabled=false;}
}
async function authorizedAction(callback){if(!ready()){await signIn();if(!ready()||!signedIn)return;}return callback()}
$('#folders-signin').addEventListener('click',signIn);$('#session').addEventListener('click',signIn);$('#empty-signin').addEventListener('click',signIn);$('#refresh').addEventListener('click',()=>signedIn&&ready()?loadLibrary():signIn());
$('#search-form').addEventListener('submit',e=>{e.preventDefault();render()});$('#search').addEventListener('input',render);
for(const selector of ['#tag-filter','#scope','#filter-program','#filter-type','#filter-date','#sort'])$(selector).addEventListener('change',render);
function resetFilters(){$('#tag-filter').value='';$('#search').value='';$('#scope').value='all';$('#filter-program').value='';$('#filter-type').value='';$('#filter-date').value='';$('#sort').value='newest'}
$('#clear-filters').addEventListener('click',()=>{resetFilters();setView(activeView,activeFolder)});
function setView(view,folder=''){
  if(folder!==activeFolder||view!==activeView)selected.clear();
  activeFolder=folder;activeView=view;
  for(const button of $('#views').querySelectorAll('button')){!activeFolder&&button.dataset.view===view?button.setAttribute('aria-current','page'):button.removeAttribute('aria-current')}const headings={all:['All assets','Photos, videos and brand files across all folders.'],photos:['Photos','Images across every album.'],videos:['Videos','Video clips across every album.'],recent:['Recent uploads','Everything uploaded in the last seven days, across folders.'],favorites:['Shared favorites','Team picks from every Salvo folder. Photos and videos stay in their original albums.'],untagged:['Needs tags','Assets without descriptive tags or AI labels.']};$('h1').textContent=headings[view][0];$('#view-description').textContent=headings[view][1];renderFolders();render()}
$('#views').addEventListener('click',event=>{const button=event.target.closest('button[data-view]');if(button){resetFilters();setView(button.dataset.view)}});
$('#grid-view').addEventListener('click',()=>setLayout(false));$('#list-view').addEventListener('click',()=>setLayout(true));
function setLayout(list){$('#assets').classList.toggle('list',list);$('#list-view').setAttribute('aria-pressed',String(list));$('#grid-view').setAttribute('aria-pressed',String(!list));storage.write('layout',list?'list':'grid')}
$('#ai-toggle').addEventListener('click',()=>{const panel=$('#ai-panel');panel.hidden=!panel.hidden;$('#ai-toggle').setAttribute('aria-expanded',String(!panel.hidden))});
$('#clear-selection').addEventListener('click',()=>{selected.clear();render()});
$('#copy-selected').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(assets.filter(a=>selected.has(a.fileId)&&!a.isPrivateFile).map(a=>delivery(a.url)).filter(Boolean).join('\n'));toast('Public delivery links copied.')}catch{error('Clipboard access was blocked. Open an asset to copy its link.')}});
$('#export-selected').addEventListener('click',()=>{const csv=values=>values.map(v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(',');const text=[csv(['Name','Folder','Type','Upload date','Tags','AI labels','URL']),...assets.filter(a=>selected.has(a.fileId)).map(a=>csv([a.name,a.filePath,typeOf(a),a.createdAt,(a.tags||[]).join('; '),(a.AITags||[]).map(t=>t.name).join('; '),a.isPrivateFile?'Private asset':a.url]))].join('\r\n');const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8;'}));const link=node('a');link.href=url;link.download='salvo-media-selection.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
function renderSaved(){const container=$('#saved-views');container.replaceChildren();for(const view of savedViews){const row=node('div','saved-row'),button=node('button','saved-view',view.name),remove=node('button','remove-view','×');remove.setAttribute('aria-label','Remove saved view '+view.name);button.addEventListener('click',()=>{const s=view.filters;$('#tag-filter').value=s.tag||'';$('#search').value=s.q;$('#scope').value=s.scope;$('#filter-program').value=s.program;$('#filter-type').value=s.type;$('#filter-date').value=s.days;$('#sort').value=s.sort;if(s.folder&&!albumsUI?.buttons.has(s.folder)){error('Sign in and refresh the library to open this saved folder.');return}setView(s.view||'all',s.folder)});remove.addEventListener('click',()=>{savedViews=savedViews.filter(v=>v.id!==view.id);storage.write('views',savedViews);renderSaved()});row.append(button,remove);container.append(row)}if(!savedViews.length)container.append(node('p','muted small','Save a search and its filters for next time.'))}
$('#save-view').addEventListener('click',()=>{$('#save-dialog').showModal();$('#view-name').focus()});$('#cancel-save').addEventListener('click',()=>$('#save-dialog').close());$('#save-view-form').addEventListener('submit',event=>{event.preventDefault();const name=$('#view-name').value.trim();if(!name)return;savedViews.push({id:crypto.randomUUID(),name,filters:filterState()});storage.write('views',savedViews);renderSaved();$('#save-dialog').close();$('#view-name').value='';toast('View saved on this browser.')});
function showSubmission(asset){
  const panel=$('#submission'),facts=$('#submission-facts'),s=asset.submission;
  panel.hidden=!(s||asset.submissionStatus);
  panel.open=false;
  facts.replaceChildren();
  if(asset.submissionStatus)facts.append(node('dd',null,asset.submissionStatus));
  if(!s)return;
  for(const [label,value] of [['Uploaded by',s.name],['Source',s.source==='dashboard'?'Staff dashboard':null],['Email',s.email],['Shared',dateText(s.submittedAt)],
    ['Permission',s.source==='dashboard'?null:s.permission?'Confirmed by uploader':'Unconfirmed'],['Event',s.event],['Game date',s.date],
    ['Team',s.team],['Opponent',s.opponent],['Location',s.location],['Photo credit',s.credit],
    ['Caption',s.caption],['In this file',s.people]]){
    if(value)facts.append(node('dt',null,label),node('dd',null,value));
  }
}
function populateDetail(asset){
  hideTagOptions();
  $('#delete-asset').hidden=!deletable(asset);
  showSubmission(asset);detailStar(asset);editorTags=asset.tags||[];
  activeAsset=asset;$('#asset-title').textContent=asset.name;$('#asset-summary').textContent=sizeText(asset.size)+(asset.width?' · '+asset.width+' × '+asset.height:'')+' · '+typeOf(asset);$('#description').value=asset.description||'';$('#asset-tags').value=$('#asset-tags').defaultValue=(asset.tags||[]).filter(tag=>!systemTag(tag)).join(', ');$('#detail-status').textContent='';$('#ai-state').textContent='';
  const facts=$('#asset-facts');facts.replaceChildren();for(const [label,value]of [['Uploaded',dateText(asset.createdAt)],['Program',PROGRAMS[programOf(asset)]||'Not assigned'],['Folder',folderLabel(asset)],['Delivery',asset.isPrivateFile?'Private asset':'Public link']])facts.append(node('dt',null,label),node('dd',null,value));
  const url=asset.isPrivateFile?'':delivery(asset.url);$('#download-original').hidden=!url;
  if(url){const download=new URL(url);download.searchParams.set('ik-attachment','true');$('#download-original').href=download.href}
  $('#open-original').hidden=!url;$('#open-original').href=url;$('#copy-original').disabled=!url;$('#native-details').href='https://imagekit.io/dashboard/search?q='+encodeURIComponent(asset.name)+'&sort=DESC_CREATED';
  const preview=$('#preview-media');preview.replaceChildren();$('#preview-actions').replaceChildren();
  if(url&&(typeOf(asset)==='image'||typeOf(asset)==='video')){const media=node(typeOf(asset)==='video'?'video':'img');if(media.tagName==='VIDEO'){media.controls=true;media.preload='metadata';media.src=url}else{media.alt=asset.name;media.src=delivery(url,'w-1200,h-1000,c-at_max,f-auto,q-85')}preview.append(media);if(typeOf(asset)==='image'){for(const [label,tr]of [['Fit','w-1200,h-1000,c-at_max,f-auto,q-85'],['Square crop','w-800,h-800,fo-auto,f-auto,q-85'],['Grayscale','w-1200,h-1000,c-at_max,e-grayscale,f-auto,q-85']]){const button=node('button',null,label);button.setAttribute('aria-pressed',String(label==='Fit'));button.addEventListener('click',()=>{media.src=delivery(url,tr);for(const b of $('#preview-actions').children)b.setAttribute('aria-pressed','false');button.setAttribute('aria-pressed','true')});$('#preview-actions').append(button)}}}else preview.append(node('p','muted',asset.isPrivateFile?'Open this private asset in ImageKit to preview it.':'Open the original file to view this asset.'));
  renderAILabels(asset);$('#generate-ai').disabled=typeOf(asset)!=='image';
}
function renderAILabels(asset){const container=$('#ai-tags');container.replaceChildren();for(const tag of asset.AITags||[])container.append(node('span',null,tag.name+(tag.confidence?' · '+Math.round(tag.confidence)+'%':'')));if(!asset.AITags?.length&&administrator)container.append(node('p','small muted','No additional labels yet.'))}
function lockDetail(locked){for(const selector of ['#description','#asset-tags','#save-metadata','#delete-asset'])$(selector).disabled=locked;$('#generate-ai').disabled=locked||!activeAsset||typeOf(activeAsset)!=='image';}
async function openAsset(asset){
 const revision=++detailRevision;populateDetail(asset);lockDetail(true);$('#asset-dialog').showModal();$('#asset-dialog').scrollTop=0;
 try{const response=await api('/api/asset?id='+encodeURIComponent(asset.fileId));const data=await response.json();if(!response.ok)throw new Error(data.error);if(activeAsset?.fileId===asset.fileId&&revision===detailRevision){const {submission,submissionStatus,...file}=data;replaceAsset(file);populateDetail(data)}}
 catch(err){if(activeAsset?.fileId===asset.fileId&&revision===detailRevision)$('#detail-status').textContent=err.message||'Could not load current details.'}
 finally{if(activeAsset?.fileId===asset.fileId&&revision===detailRevision)lockDetail(false)}
}
function replaceAsset(updated){const index=assets.findIndex(a=>a.fileId===updated.fileId);if(index>=0)assets[index]={...assets[index],...updated};if(activeAsset?.fileId===updated.fileId)activeAsset={...activeAsset,...updated};if(activeAsset)detailStar(activeAsset);updateTagFilter();render()}
$('#close-detail').addEventListener('click',()=>{$('#asset-dialog').close();const video=$('#preview-media video');if(video)video.pause();activeAsset=null;detailRevision++});$('#asset-dialog').addEventListener('cancel',()=>{const video=$('#preview-media video');if(video)video.pause();activeAsset=null;detailRevision++});
$('#copy-original').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(delivery(activeAsset.url));$('#detail-status').textContent='Delivery URL copied.'}catch{$('#detail-status').textContent='Clipboard access was blocked. Use Open original to copy the link.'}});
$('#metadata-form').addEventListener('submit',event=>{
 event.preventDefault();if(!activeAsset)return;
 const id=activeAsset.fileId,description=$('#description').value.trim(),tags=[...(activeAsset.tags||[]).filter(tag=>systemTag(tag)),...manualTags($('#asset-tags').value)],button=$('#save-metadata');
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


if(!window.SALVO_PAGES){$('#session').textContent='Checking session…';void signIn();}
renderSaved();setLayout(storage.read('layout','grid')==='list');

function renderUploadLinks(){
 $('#general-link').hidden=uploadLinks.some(l=>l.folder===generalFolder);
 renderFolders();render()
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
async function loadUploadLinks(){const response=await api('/api/upload-links');const data=await response.json();if(!response.ok)throw new Error(data.error);if(!Array.isArray(data))throw new Error('Could not load folders.');uploadLinks=data;renderUploadLinks();$('#links-status').textContent='';}
$('#manage-upload-links').addEventListener('click',()=>{void authorizedAction(async()=>{if(!signedIn){await signIn();if(!signedIn)return}$('#links-dialog').showModal();$('#links-status').textContent='Loading upload links…';$('#guest-link-expiry').value=new Date(Date.now()+90*86400000).toISOString().slice(0,10);try{await loadUploadLinks()}catch(err){$('#links-status').textContent=err.message}})});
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
$('#create-link-form').addEventListener('submit',event=>{event.preventDefault();const button=$('#create-link');button.disabled=true;void authorizedAction(async()=>{try{const response=await api('/api/upload-links/update',{method:'POST',body:JSON.stringify({action:'create',name:$('#link-name').value.trim(),gameDate:$('#game-date').value,folder:'/salvo-soccer/'+$('#link-folder').value.trim().replace(/^\/+/,''),expiresAt:new Date($('#guest-link-expiry').value+'T23:59:59Z').toISOString(),maxUploads:Number($('#link-limit').value)})});const data=await response.json();if(!response.ok)throw new Error(data.error);uploadLinks.unshift(data);renderUploadLinks();$('#create-link-form').reset();delete $('#link-folder').dataset.edited;$('#guest-link-expiry').value=new Date(Date.now()+90*86400000).toISOString().slice(0,10);$('#links-status').textContent='Upload link created. Copy it to share with your group.';}catch(err){$('#links-status').textContent=err.message}finally{button.disabled=false}})});

const staffDialog=$('#staff-dialog');
function accessMessage(message){$('#staff-message').textContent=message}
async function accounts(body){
  const res=await api('/api/staff',body?{method:'POST',body:JSON.stringify(body)}:{});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Could not reach the staff directory.');
  return data;
}
function clearPassword(){
  $('#staff-secret').value='';
  $('#staff-created').hidden=true;
  $('#credential-label').textContent='';
  $('#make-staff').disabled=false;
}
async function staffList(){
  const list=$('#staff-list'),people=await accounts();
  list.replaceChildren();
  if(!people.length)list.append(node('p','small muted','No additional staff accounts yet.'));
  for(const email of people){
    const row=node('div','staff-row'),remove=node('button','text-button','Remove access');
    remove.type='button';row.append(node('span',null,email),remove);list.append(row);
    remove.onclick=async()=>{
      if(!confirm('Remove dashboard access for '+email+'? Their current session will end.'))return;
      try{await accounts({action:'revoke',email});clearPassword();await staffList();accessMessage('Access removed.')}
      catch(err){accessMessage(err.message)}
    };
  }
}
$('#staff-access').onclick=async()=>{
  if(!administrator||staffDialog.open)return;
  accessMessage('');staffDialog.showModal();
  try{await staffList()}catch(err){accessMessage(err.message)}
};
$('#add-staff').onsubmit=async e=>{
  e.preventDefault();
  if(!administrator||$('#make-staff').disabled)return;
  $('#make-staff').disabled=true;
  try{
    const result=await accounts({action:'create',email:$('#staff-email').value});
    if(!staffDialog.open)return;
    $('#staff-created').hidden=false;
    $('#staff-secret').value=result.password;
    $('#credential-label').textContent='Save the password for '+result.email+' now. It is shown only once. Send it privately, separately from the sign-in link.';
    $('#staff-email').value='';
    accessMessage('Login created. No email was sent.');
    await staffList();
  }catch(err){accessMessage(err.message);$('#make-staff').disabled=false}
};
$('#copy-secret').onclick=async()=>{
  try{await navigator.clipboard.writeText($('#staff-secret').value);accessMessage('Password copied. Keep it private.')}
  catch{$('#staff-secret').type='text';$('#staff-secret').select();accessMessage('Copy the selected password.')}
};
$('#copy-login').onclick=async()=>{
  try{await navigator.clipboard.writeText(staffUrl().href);accessMessage('Sign-in link copied.')}
  catch{accessMessage(staffUrl().href)}
};
$('#close-staff').onclick=()=>staffDialog.close();
staffDialog.addEventListener('close',()=>{
  clearPassword();$('#staff-secret').type='password';$('#staff-email').value='';$('#staff-list').replaceChildren();accessMessage('');
});
