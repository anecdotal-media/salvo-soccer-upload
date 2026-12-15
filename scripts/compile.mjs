import {readFile,writeFile} from 'node:fs/promises';
const read = file => readFile(new URL('../'+file,import.meta.url),'utf8');
const [template,upload,layout,css,client,bridge]=await Promise.all(['src/server.mjs','web/upload.html','web/library.html','web/library.css','web/library.js','src/bridge.html'].map(read));
const favicon = 'data:image/png;base64,' + (await readFile(new URL('../web/favicon.png',import.meta.url))).toString('base64');
const withFavicon = html => html.replaceAll('href="./favicon.png"', 'href="'+favicon+'"');
const parentPolicy = await read('src/parent-policy.mjs');
const uploadLinks = await read('src/upload-links.mjs');
const logo=upload.match(/<img src="(data:image\/png;base64,[^"]+)"/)[1];
const albumClient=(await read('web/album-tree.js'))+(await read('web/albums.js'));
const ownerClient=`
window.salvoConnection={
  isReady:()=>true,
  request:(path,options={})=>fetch(path,{
    ...options,cache:'no-store',redirect:'error',
    headers:options.method==='POST'?{'X-Salvo-Request':'upload','Content-Type':'application/json'}:{}
  })
};
`;
const ownerAlbums=withFavicon(await read('web/imagekit.html'))
  .replace(/<!-- staff -->[\s\S]*?<!-- \/staff -->|\/\* staff \*\/[\s\S]*?\/\* \/staff \*\//g,'')
  .replace('/* ALBUM_SCRIPT */',()=>ownerClient+albumClient)
  .replace('__LOGO__',()=>logo);
const library=layout.replace('<!-- ALBUM_DIALOG -->',(await read('web/imagekit.html')).match(/<dialog id="album-dialog"[\s\S]*?<\/dialog>/)[0]).replaceAll('https://anecdotal-media.github.io/salvo-soccer-upload/imagekit.html','/imagekit').replace('__LOGO__',()=>logo).replace('/* LIBRARY_STYLES */',()=>css).replace('// LIBRARY_SCRIPT',()=>albumClient+'\n'+client);
await writeFile(new URL('../worker/index.js',import.meta.url),template.replace('__UPLOAD_LINKS__',()=>uploadLinks).replace('__PARENT_POLICY__',()=>parentPolicy).replace('__UPLOAD_PAGE__',()=>JSON.stringify(withFavicon(upload))).replace('__LIBRARY_PAGE__',()=>JSON.stringify(withFavicon(library))).replace('__ALBUM_PAGE__',()=>JSON.stringify(ownerAlbums)).replace('__BRIDGE_PAGE__',()=>JSON.stringify(withFavicon(bridge))));
