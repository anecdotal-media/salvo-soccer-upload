// The ImageKit frame does not report its current folder. All actions target
// the explicitly selected sidebar path, which stays visible above the frame.
function albumControls(show){
  const $=selector=>document.querySelector(selector);
  const root='/salvo-soccer';
  const tree=$('#album-tree'), parent=$('#album-parent'), dialog=$('#album-dialog');
  const session=window.salvoConnection;
  const original=new Map([...tree.querySelectorAll('[data-folder]')].map(b=>[b.dataset.folder,b.textContent]));
  const labels=new Map([...original,[root,'Salvo Soccer'],[root+'/test-uploads','Programs']]);
  const expanded=new Set([root+'/events',root+'/test-uploads',root+'/coaches',root+'/branding',root+'/branding/logos']);
  const parentOf=path=>path.slice(0,path.lastIndexOf('/'));
  const title=path=>labels.get(path)||path.split('/').pop().replace(/[_-]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
  const trail=folder=>folder===root?title(root):folder.slice(root.length+1).split('/').map((_,i,parts)=>title(root+'/'+parts.slice(0,i+1).join('/'))).join(' › ');
  const buttons=new Map();
  let selected='',target='',busy=false,revision=0;
  function make(tag,text){
    const element=document.createElement(tag);
    if(text)element.textContent=text;
    return element;
  }
  function renderTree(paths){
    const children=new Map();
    for(const path of paths){
      for(let item=path;item.startsWith(root+'/');item=parentOf(item)){
        const key=parentOf(item);
        if(!children.has(key))children.set(key,new Set());
        children.get(key).add(item);
      }
    }
    tree.replaceChildren();buttons.clear();
    parent.replaceChildren(new Option('Top level · Salvo Soccer',root));
    function branch(folder,container,depth){
      for(const path of children.get(folder)||[]){
        const row=make('div'),name=make('button',title(path));
        name.dataset.folder=path;name.title=trail(path);
        if(path===selected)name.setAttribute('aria-current','page');
        row.className='album-row';buttons.set(path,name);
        if(depth<4)parent.add(new Option(trail(path),path));
        if(children.has(path)){
          const toggle=make('button'),group=make('div');
          toggle.className='expand';group.className='branch';
          toggle.setAttribute('aria-label','Toggle '+title(path)+' subfolders');
          const update=()=>{
            group.hidden=!expanded.has(path);
            toggle.setAttribute('aria-expanded',String(!group.hidden));
          };
          toggle.addEventListener('click',()=>{
            if(group.hidden)expanded.add(path);else expanded.delete(path);
            update();
          });
          update();row.append(toggle,name);container.append(row,group);branch(path,group,depth+1);
        }else{row.append(name);container.append(row)}
      }
    }
    branch(root,tree,0);
    if(selected&&!buttons.has(selected))show($('#views [data-view="all"]'));
  }
  function select(button){
    selected=button.dataset.folder||'';
    $('#album-bar').hidden=!selected||selected===root;
    if(selected&&selected!==root){
      $('#active-name').textContent=title(selected);
      $('#active-path').textContent=parentOf(selected)===root?'Salvo Soccer':trail(parentOf(selected));
      $('#subalbum').hidden=selected.slice(root.length+1).split('/').length>=5;
      $('#upload-files').setAttribute('aria-label','Upload files to '+trail(selected));
      $('#copy-link').setAttribute('aria-label','Copy upload link for '+trail(selected));
    }
  }
  function message(text){$('#action-message').textContent=text}
  function action(label,task){
    const button=$('#album-confirm');
    button.textContent=label;button.hidden=!label;
    button.onclick=task;
  }
  function setBusy(value){
    busy=value;
    for(const el of dialog.querySelectorAll('input,select,button:not(#dismiss)'))el.disabled=value;
  }
  function clearLink(){
    $('#invitation').value='';
    $('#link-result').hidden=true;
    $('#album-confirm').onclick=null;
  }
  $('#dismiss').onclick=()=>dialog.close();
  $('#invitation').addEventListener('click',e=>e.target.select());
  dialog.addEventListener('close',()=>{revision++;clearLink();setBusy(false)});
  async function request(path,body){
    const res=await session.request(path,body?{method:'POST',body:JSON.stringify(body)}:{});
    const data=await res.json();
    if(!res.ok)throw new Error(data.error||'Unable to complete this request.');
    return data;
  }
  async function run(task){
    if(busy)return;
    const current=revision;
    setBusy(true);
    try{
      if(!session.isReady()){
        message('Finish owner sign-in in the other window, then return here.');
        await session.connect();
        refreshPending=true;
      }
      if(current===revision){
        $('#owner-note').hidden=true;
        await task(()=>current===revision);
      }
    }catch(err){
      if(current===revision)message(err.message||'Please try again.');
    }finally{if(current===revision)setBusy(false);if(refreshPending)refreshAlbums()}
  }
  async function copy(url){
    try{
      await navigator.clipboard.writeText(url);
      if(dialog.open&&$('#invitation').value===url)message('Upload link copied for '+trail(target)+'.');
    }catch{
      if(!dialog.open||$('#invitation').value!==url)return;
      $('#invitation').disabled=false;$('#invitation').focus();$('#invitation').select();
      message('Use Copy to copy the selected link, or press ⌘C / Ctrl+C.');
    }
  }
  function invitation(create=false){
    run(async current=>{
      message('Checking the upload link…');
      const result=await request('/api/album-invitation',{folder:target,name:title(target),create});
      if(!current())return;
      if(result.state==='missing'){
        message('This album has no invitation. Anyone with a new link can upload photos or videos for 90 days, up to 200 files in this folder.');
        action('Create upload link',()=>invitation(true));return;
      }
      if(result.state!=='active'){
        message(result.state==='full'?'The folder has reached its file limit.':'The invitation is closed or expired. Renew it in Owner tools.');
        $('#manage-links').hidden=false;action('');return;
      }
      $('#invitation').value=result.url;$('#link-result').hidden=false;
      $('#link-expiry').textContent='Anyone with this link can upload until '+new Date(result.expiresAt).toLocaleDateString()+' or until the folder reaches its file limit.';
      action('Copy link',()=>copy(result.url));
      await copy(result.url);
    });
  }
  // Keep private folder names in memory and only read them in a signed-in session.
  // Background updates must never open a login window or interrupt an edit.
  const notice=$('#album-status');
  let reading=false,refreshPending=false,lastRead=0,treeVersion=0,lastTree='';
  let wasConnected=session.isReady();
  async function refreshAlbums(){
    if(document.hidden)return;
    if(!session.isReady()){
      if(wasConnected){
        wasConnected=false;
        treeVersion++;
        lastTree='';
        renderTree(original.keys());
        notice.textContent='Owner session ended. Showing standard albums.';
        notice.hidden=false;
      }
      return;
    }
    wasConnected=true;
    if(reading||busy||dialog.open){refreshPending=true;return}
    refreshPending=false;
    reading=true;
    lastRead=Date.now();
    const version=treeVersion;
    try{
      const paths=await request('/api/albums');
      if(!Array.isArray(paths)||!paths.every(path=>typeof path==='string'&&path.startsWith(root+'/')&&!path.startsWith(root+'/_system/')))
        throw new Error('Invalid folder list');
      if(version!==treeVersion||dialog.open||busy||!session.isReady()){refreshPending=true;return}
      notice.hidden=true;
      const key=JSON.stringify(paths);
      if(key===lastTree)return;
      const focus=document.activeElement;
      const focusedPath=focus?.dataset?.folder;
      renderTree(paths);
      lastTree=key;
      if(focusedPath&&buttons.has(focusedPath))buttons.get(focusedPath).focus({preventScroll:true});
    }catch{
      notice.textContent='Couldn’t refresh albums. Retrying automatically.';
      notice.hidden=false;
    }finally{reading=false}
  }
  function checkAlbums(){
    if(refreshPending||Date.now()-lastRead>3000)refreshAlbums();
  }
  dialog.addEventListener('close',()=>{if(refreshPending)refreshAlbums()});
  window.addEventListener('focus',checkAlbums);
  window.addEventListener('online',checkAlbums);
  document.addEventListener('visibilitychange',checkAlbums);
  $('#albums').addEventListener('toggle',()=>{if($('#albums').open)checkAlbums()});
  window.setInterval(refreshAlbums,30000);
  function createAlbum(){
    const name=$('#album-name').value.trim(),location=parent.value;
    if(!name){$('#album-name').focus();message('Enter an album name.');return}
    run(async current=>{
      message('Creating folder in ImageKit…');
      const {folder}=await request('/api/albums',{name,parent:location});
      if(!current())return;
      for(let path=location;path!==root;path=parentOf(path))expanded.add(path);
      treeVersion++;lastTree='';
      labels.set(folder,name);
      renderTree([...buttons.keys(),folder]);
      $('#albums').open=true;
      dialog.close();
      const button=buttons.get(folder);
      show(button);button.scrollIntoView({block:'nearest'});
    });
  }
  const picker=$('#file-picker'),queue=$('#file-queue');
  const ownerNote=$('#owner-note').textContent;
  let files=[],sending=false,changed=false;
  function uploadAction(){
    const count=files.filter(item=>!item.done).length;
    action(!count?'':(session.isReady()?'Upload ':'Sign in & upload ')+count+(count===1?' file':' files'),sendFiles);
  }
  picker.addEventListener('change',()=>{
    message('');$('#dismiss').textContent='Close';
    queue.replaceChildren();
    files=Array.from(picker.files,file=>{
      const row=make('li'),state=make('span',Math.max(1,Math.round(file.size/1000))+' KB');
      row.append(make('bdi',file.name),state);queue.append(row);
      return {file,state,done:false};
    });
    uploadAction();
  });
  dialog.addEventListener('cancel',event=>{if(sending)event.preventDefault()});
  dialog.addEventListener('close',()=>{
    picker.value='';queue.replaceChildren();files=[];
    if(changed&&buttons.has(target))show(buttons.get(target));
    changed=false;
  });
  function sendFiles(){
    return run(async current=>{
      message('');sending=true;
      $('#dismiss').disabled=true;
      try{
        const folder=target;
        for(const item of files){
          if(item.done||!current())continue;
          const {file,state}=item;
          state.className='';
          state.textContent='Preparing…';
          try{
            const auth=await request('/api/album-upload',{folder,fileName:file.name,size:file.size});
            if(!auth.token||auth.fields?.folder!==folder)throw new Error('Check the selected album and try again.');
            const body=new FormData();
            body.append('file',file);
            for(const [key,value] of Object.entries(auth.fields))body.append(key,value);
            body.append('token',auth.token);
            state.textContent='Uploading…';
            const response=await fetch('https://upload.imagekit.io/api/v2/files/upload',{
              method:'POST',body,credentials:'omit',signal:AbortSignal.timeout(300000)
            });
            const result=await response.json();
            if(!response.ok||!result.fileId)throw new Error(result.message||'ImageKit could not save this file.');
            item.done=true;changed=true;
            state.textContent='Uploaded';state.className='done';
          }catch(error){state.textContent=error.message||'Upload failed';state.className='failed'}
        }
        const done=files.filter(item=>item.done).length;
        message(done===files.length?'Uploaded to '+trail(folder)+'.':done+' of '+files.length+' uploaded. Retry the remaining files or choose different files.');
        uploadAction();
        if(done===files.length)$('#dismiss').textContent='Done';
      }finally{sending=false;$('#dismiss').disabled=false}
    });
  }
  function open(kind){
    target=selected;
    const uploading=kind==='upload';
    $('#dismiss').textContent='Close';
    $('#upload-fields').hidden=!uploading;
    $('#owner-note').textContent=uploading?'This button uses owner sign-in with ChatGPT. With an ImageKit login, you can also close this window and choose + New → File Upload in the open folder.':ownerNote;
    const creating=kind==='new'||kind==='sub';
    clearLink();message('');$('#manage-links').hidden=true;
    $('#album-fields').hidden=!creating;
    $('#album-name').value='';parent.value=kind==='sub'?selected:root;
    $('#album-title').textContent=uploading?'Upload files':creating?(kind==='sub'?'New subfolder':'New album'):'Upload link';
    $('#album-info').textContent=creating?'Creates an ImageKit folder. Upload invitations are optional.':
      (uploading?'Destination · ':'')+trail(target);
    $('#owner-note').hidden=session.isReady();
    if(uploading){
      action('');dialog.showModal();picker.focus();return;
    }
    action(creating?(session.isReady()?'Create folder':'Sign in & create folder'):session.isReady()?'Continue':'Sign in with ChatGPT',
      creating?createAlbum:()=>invitation());
    dialog.showModal();
    if(creating)$('#album-name').focus();
    else if(session.isReady())invitation();
  }
  $('#album-name').addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!busy){e.preventDefault();createAlbum()}
  });
  $('#new-album').onclick=()=>open('new');
  $('#subalbum').onclick=()=>open('sub');
  $('#upload-files').onclick=()=>open('upload');
  $('#copy-link').onclick=()=>open('link');
  renderTree(original.keys());
  refreshAlbums();
  return select;
}
