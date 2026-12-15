function albumTree(show){
  const $=selector=>document.querySelector(selector);
  const root='/salvo-soccer';
  const tree=$('#album-tree'),parent=$('#album-parent');
  const original=new Map([...tree.querySelectorAll('[data-folder]')].map(b=>[b.dataset.folder,b.textContent]));
  const labels=new Map([...original,[root,'Salvo Soccer'],[root+'/test-uploads','Programs']]);
  const expanded=new Set([root+'/events',root+'/test-uploads',root+'/coaches',root+'/branding',root+'/branding/logos']);
  const parentOf=path=>path.slice(0,path.lastIndexOf('/'));
  const title=path=>labels.get(path)||path.split('/').pop().replace(/[_-]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
  const trail=folder=>folder===root?title(root):folder.slice(root.length+1).split('/').map((_,i,parts)=>title(root+'/'+parts.slice(0,i+1).join('/'))).join(' › ');
  const buttons=new Map();
  function make(tag,text){
    const element=document.createElement(tag);
    if(text)element.textContent=text;
    return element;
  }
  function renderTree(paths,selected=''){
    const children=new Map();
    for(const path of paths){
      for(let item=path;item.startsWith(root+'/');item=parentOf(item)){
        const key=parentOf(item);
        if(!children.has(key))children.set(key,new Set());
        children.get(key).add(item);
      }
    }
    tree.replaceChildren();buttons.clear();
    parent?.replaceChildren(new Option('Top level · Salvo Soccer',root));
    function branch(folder,container,depth){
      for(const path of children.get(folder)||[]){
        const row=make('div'),name=make('button',title(path));
        name.dataset.folder=path;name.title=trail(path);
        if(path===selected)name.setAttribute('aria-current','page');
        row.className='album-row';buttons.set(path,name);
        if(parent&&depth<4)parent.add(new Option(trail(path),path));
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
  return {make,buttons,renderTree,original,labels,expanded,trail,title,parentOf,root};
}
