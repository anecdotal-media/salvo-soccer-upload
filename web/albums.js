// The ImageKit frame does not report its current folder. All actions target
// the explicitly selected sidebar path, which stays visible above the frame.
function albumControls(show){
  const $=selector=>document.querySelector(selector);
  const root='/salvo-soccer';
  const tree=$('#album-tree'), parent=$('#album-parent'), dialog=$('#album-dialog');
  const session=window.salvoConnection;
  const original=new Map([...tree.querySelectorAll('[data-folder]')].map(b=>[b.dataset.folder,b.textContent]));
  const labels=new Map([...original,[root,'Salvo Soccer'],[root+'/test-uploads','Programs']]);
  const expanded=new Set([root+'/events',root+'/test-uploads',root+'/coaches']);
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
      }
      if(current===revision){
        $('#owner-note').hidden=true;
        await task(()=>current===revision);
      }
    }catch(err){
      if(current===revision)message(err.message||'Please try again.');
    }finally{if(current===revision)setBusy(false)}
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
  function sync(){
    run(async current=>{
      message('Loading folders from ImageKit…');
      const paths=await request('/api/albums');
      if(!current())return;
      if(!paths.length)throw new Error('No Salvo folders were returned. Your current shortcuts are unchanged.');
      renderTree(paths);
      $('#albums').open=true;
      dialog.close();
    });
  }
  function createAlbum(){
    const name=$('#album-name').value.trim(),location=parent.value;
    if(!name){$('#album-name').focus();message('Enter an album name.');return}
    run(async current=>{
      message('Creating folder in ImageKit…');
      const {folder}=await request('/api/albums',{name,parent:location});
      if(!current())return;
      for(let path=location;path!==root;path=parentOf(path))expanded.add(path);
      labels.set(folder,name);
      renderTree([...buttons.keys(),folder]);
      $('#albums').open=true;
      dialog.close();
      const button=buttons.get(folder);
      show(button);button.scrollIntoView({block:'nearest'});
    });
  }
  function open(kind){
    target=selected;
    const creating=kind==='new'||kind==='sub';
    clearLink();message('');$('#manage-links').hidden=true;
    $('#album-fields').hidden=!creating;
    $('#album-name').value='';parent.value=kind==='sub'?selected:root;
    $('#album-title').textContent=creating?(kind==='sub'?'New subfolder':'New album'):kind==='sync'?'Sync albums':'Upload link';
    $('#album-info').textContent=creating?'Creates an ImageKit folder. Upload invitations are optional.':
      kind==='sync'?'Refresh the sidebar from your Salvo folders, including empty albums.':trail(target);
    $('#owner-note').hidden=session.isReady();
    action(creating?(session.isReady()?'Create folder':'Sign in & create folder'):session.isReady()?'Continue':'Sign in with ChatGPT',
      creating?createAlbum:kind==='sync'?sync:()=>invitation());
    dialog.showModal();
    if(creating)$('#album-name').focus();
    else if(session.isReady()){if(kind==='sync')sync();else invitation()}
  }
  $('#album-name').addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!busy){e.preventDefault();createAlbum()}
  });
  $('#new-album').onclick=()=>open('new');
  $('#subalbum').onclick=()=>open('sub');
  $('#sync-albums').onclick=()=>open('sync');
  $('#copy-link').onclick=()=>open('link');
  renderTree(original.keys());
  return select;
}
