import {readFile,writeFile} from 'node:fs/promises';
const read = file => readFile(new URL('../'+file,import.meta.url),'utf8');
const [template,upload,layout,css,client,bridge]=await Promise.all(['src/server.mjs','web/upload.html','web/library.html','web/library.css','web/library.js','src/bridge.html'].map(read));
const favicon = 'data:image/png;base64,' + (await readFile(new URL('../web/favicon.png',import.meta.url))).toString('base64');
const withFavicon = html => html.replaceAll('href="./favicon.png"', 'href="'+favicon+'"');
const parentPolicy = await read('src/parent-policy.mjs');
const logo=upload.match(/<img src="(data:image\/png;base64,[^"]+)"/)[1];
const library=layout.replace('__LOGO__',()=>logo).replace('/* LIBRARY_STYLES */',()=>css).replace('// LIBRARY_SCRIPT',()=>client);
await writeFile(new URL('../worker/index.js',import.meta.url),template.replace('__PARENT_POLICY__',()=>parentPolicy).replace('__UPLOAD_PAGE__',()=>JSON.stringify(withFavicon(upload))).replace('__LIBRARY_PAGE__',()=>JSON.stringify(withFavicon(library))).replace('__BRIDGE_PAGE__',()=>JSON.stringify(withFavicon(bridge))));
