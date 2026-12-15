// The staff page only navigates the signed-in ImageKit widget. Folder URLs
// identify a sidebar shortcut and never grant permissions or create invitations.
function albumControls(show){
  const $=selector=>document.querySelector(selector);
  const {buttons,renderTree,original,trail,title,parentOf,root}=albumTree(show);
  const copy=$('#staff-link'),status=$('#staff-status'),fallback=$('#staff-url');
  let selected='';
  renderTree(original.keys());
  function select(button){
    selected=button.dataset.folder||'';
    $('#album-bar').hidden=!selected;
    status.textContent='';
    fallback.hidden=true;
    if(!selected)return;
    $('#active-name').textContent=title(selected);
    $('#active-path').textContent=selected===root?'':trail(parentOf(selected));
    copy.setAttribute('aria-label','Copy staff folder link for '+trail(selected));
  }
  copy.onclick=async()=>{
    const folder=selected;
    if(!folder)return;
    const url=new URL(location.pathname,location.origin);
    url.hash='folder='+folder;
    try{
      await navigator.clipboard.writeText(url.href);
      if(selected===folder)status.textContent='Copied. Staff need ImageKit access.';
    }catch{
      if(selected!==folder)return;
      fallback.value=url.href;fallback.hidden=false;
      fallback.focus();fallback.select();
      status.textContent='Copy the selected link for staff with ImageKit access.';
    }
  };
  select.initial=path=>path===root?$('#all-folders'):buttons.get(path);
  return select;
}
