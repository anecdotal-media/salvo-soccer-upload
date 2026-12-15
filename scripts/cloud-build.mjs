import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=path=>readFile(resolve(root,path),'utf8');
const base='https://anecdotal-media.github.io/salvo-soccer-upload/';
const oldGateway='https://salvo-parent-uploads.fankymalloon.chatgpt.site';
const favicon='data:image/png;base64,'+(await readFile(resolve(root,'web/favicon.png'))).toString('base64');
const source=await read('web/upload.html');
const logo=source.match(/<img src="(data:image\/png;base64,[^"]+)"/)[1];
const normalize=html=>html.replaceAll('__LOGO__',logo).replaceAll('href="./favicon.png"','href="'+favicon+'"')
  .replaceAll('Owner sign-in with ChatGPT','Reconnect').replaceAll('Owner tools require ChatGPT sign-in.','Checking administrator access…')
  .replaceAll('Owner tools','Guest invitations').replaceAll('/cdn-cgi/access/logout','/logout').replaceAll('Owner signed in','Administrator')
  .replaceAll('Event upload links','Manage links').replaceAll('Copy upload link','Copy guest upload link')
  .replaceAll('Sign in with ChatGPT as the owner to manage albums and upload links. Keep the sign-in window open for live folder updates.','Administrator access required.')
  .replaceAll('This button uses owner sign-in with ChatGPT. With an ImageKit login, you can also close this window and choose + New → File Upload in the open folder.','Refresh the page to sign in again.')
  .replaceAll('Sign in with ChatGPT','Sign in again')
  .replaceAll('Finish owner sign-in in the other window, then return here.','Refresh to sign in again.');
const without=(html,role)=>html.replace(new RegExp('<!-- '+role+' -->[\\s\\S]*?<!-- /'+role+' -->|/\\* '+role+' \\*/[\\s\\S]*?/\\* /'+role+' \\*/','g'),'');
const tree=await read('web/album-tree.js'),native=await read('web/imagekit.html');
const session=`window.salvoConnection={isReady:()=>true,request:(path,options={})=>fetch(path,{
 ...options,cache:'no-store',redirect:'error',headers:options.method==='POST'?{'X-Salvo-Request':'upload','Content-Type':'application/json'}:{}
})};`;
const albumSource=await read("web/albums.js");
const albums=normalize(without(native,'staff').replace('/* ALBUM_SCRIPT */',()=>session+'\n'+tree+'\n'+albumSource)
  .replace('<a href="./library.html">Owner tools</a>','<a href="./library.html">Manage guest links</a><a href="/cdn-cgi/access/logout">Sign out</a>'));
const client=tree+'\n'+albumSource+'\n'+await read('web/library.js'),css=await read('web/library.css');
const library=normalize((await read('web/library.html')).replace('<!-- ALBUM_DIALOG -->',native.match(/<dialog id="album-dialog"[\s\S]*?<\/dialog>/)[0])
  .replace('>Event upload links</button>','>Event upload links</button><a class="session" href="/cdn-cgi/access/logout">Sign out</a>')
  .replace('/* LIBRARY_STYLES */',()=>css+'\n.header-actions{flex-wrap:wrap}.header-actions a.session{text-decoration:none}.header-actions #session{display:none}')
  .replace('// LIBRARY_SCRIPT',()=>client));
const template=(await read('src/server.mjs')).replace(" || request.headers.get('oai-authenticated-user-id')",'')
  .replace(/  if\(path==='\/api\/upload-links\/bootstrap'\)[\s\S]*?(?=  if\(path==='\/imagekit'\))/,'')
  .replace(/  if\(path==='\/github-pages-bridge'\)[\s\S]*?(?=  if\(path.startsWith\('\/api\/')/,'')
  .replace(/   if\(path==='\/api\/upload-auth'[\s\S]*?(?=   if\(path==='\/api\/album-upload')/,'')
  .replace('const pagesBridge = __BRIDGE_PAGE__;','');
const links=await read('src/upload-links.mjs'),policy=await read('src/parent-policy.mjs');
const result=template.replace('__UPLOAD_LINKS__',()=>links).replace('__PARENT_POLICY__',()=>policy)
  .replace('__UPLOAD_PAGE__','""').replace('__LIBRARY_PAGE__',()=>JSON.stringify(library))
  .replace('__ALBUM_PAGE__',()=>JSON.stringify(albums));
if(/chatgpt|oai-authenticated|__BRIDGE_PAGE__|\/github-pages-bridge|__LOGO__|api\/upload-auth/i.test(result))
  throw new Error('Invalid cloud bundle');
await mkdir(resolve(root,'dist/cloud'),{recursive:true});
await writeFile(resolve(root,'dist/cloud/app.mjs'),result+'\nexport {imagekit};');
await writeFile(resolve(root,'dist/cloud/logo.mjs'),'export default '+JSON.stringify(logo));

export async function buildPages({guest,admin,output='dist/pages',local=false}){
  if(!local && ![guest,admin].every(origin=>/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin)))
    throw new Error('Supply the two HTTPS workers.dev origins.');
  const dir=resolve(root,output);
  await mkdir(dir,{recursive:true});
  const staff=await read('web/staff-albums.js');
  const widget=without(native,'owner').replace('https://salvo-admin.salvo-soccer-upload.workers.dev/library.html',admin+'/library.html').replace('/* ALBUM_SCRIPT */',()=>tree+'\n'+staff)
     .replace('__LOGO__',()=>logo).replace('href="./library.html" title="Manage guest upload invitations with owner sign-in">Owner tools','href="'+admin+'/library.html" title="Open the Salvo staff library">Salvo dashboard');
  const upload=source.replaceAll(oldGateway,guest).replace('<head>','<head><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex">');
  const redirect=`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Staff library · Salvo Soccer</title><meta name="referrer" content="no-referrer"><link rel="icon" href="./favicon.png"><script>
  const dest=new URL('${admin}/library.html');
  if(location.hash==='#favorites'||location.hash.startsWith('#folder=/salvo-soccer/'))dest.hash=location.hash;
  location.replace(dest.href);
  </script></head><body><a href="${admin}/library.html">Open Salvo staff library</a></body></html>`;
  for(const [file,content] of Object.entries({'native.html':widget.replace('>Admin grid ↗','>Star in Salvo ↗'),'imagekit.html':redirect,'index.html':upload,'upload.html':upload,'library.html':redirect,'.nojekyll':''})){
    if(/chatgpt|oai-authenticated|private_|[?&]event=.+?\./i.test(content))throw new Error('Unexpected private content in '+file);
    await writeFile(resolve(dir,file),content);
  }
  await copyFile(resolve(root,'web/favicon.png'),resolve(dir,'favicon.png'));
}
if(process.env.SALVO_WORKERS_SUBDOMAIN){
 const zone=process.env.SALVO_WORKERS_SUBDOMAIN;
 await buildPages({guest:'https://salvo-uploads.'+zone+'.workers.dev',admin:'https://salvo-admin.'+zone+'.workers.dev'});
}
