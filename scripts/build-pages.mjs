import { readFile, mkdir, writeFile, copyFile } from 'node:fs/promises';
import './compile.mjs';
const {default:app}=await import('../worker/index.js');

const origin = 'https://salvo-soccer-upload-lab.fankymalloon.chatgpt.site';
let html = await (await app.fetch(new Request(origin+'/upload'), {})).text();
const client = `
window.SALVO_PAGES = true;
window.salvoConnection = (() => {
  const origin = ${JSON.stringify(origin)};
  let popup, ready = false;
  const pending = new Map();
  const channel = 'salvo-imagekit-v1';
  window.addEventListener('message', event => {
    if (event.origin !== origin || event.source !== popup || event.data?.channel !== channel) return;
    const data = event.data;
    if (data.ready) { ready = true; return; }
    const request = pending.get(data.id);
    if (!request) return;
    clearTimeout(request.timer); pending.delete(data.id);
    if (data.error) request.reject(new Error(data.error));
    else request.resolve(new Response(JSON.stringify(data.body), { status: data.status }));
  });
  return {
    isReady() { return Boolean(ready && popup && !popup.closed); },
    async connect() {
      ready = false;
      popup = window.open(origin + '/github-pages-bridge', 'salvo-imagekit-auth-'+Math.random().toString(36).slice(2), 'width=520,height=420');
      if (!popup) throw new Error('Allow the sign-in window, then choose “Owner sign-in with ChatGPT” again.');
      await new Promise((resolve, reject) => {
        const started = Date.now();
        const timer = setInterval(() => {
          if (ready) { clearInterval(timer); resolve(); }
          else if (popup.closed || Date.now() - started > 120000) {
            clearInterval(timer); reject(new Error('Complete sign-in in the opened window, then choose “Owner sign-in with ChatGPT” again.'));
          } else popup.postMessage({ channel, ping: true }, origin);
        }, 500);
      });
      popup.blur(); window.focus();
    },
    async request(path, options = {}) {
      if (!ready || !popup || popup.closed) throw new Error('Your library session ended. Sign in to the library again to continue.');
      const id = crypto.randomUUID();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(new Error('The library took too long to respond. Please try again.')); }, 30000);
        pending.set(id, { resolve, reject, timer });
        popup.postMessage({ channel, id, path, method: options.method || 'GET', body: options.body }, origin);
      });
    }
  };
})();
`;
// Parent uploads use the public, upload-only authorization endpoint.
html = html.replace(/href="data:image\/png;base64,[^"]+"/g, 'href="./favicon.png"');
html = html.replace('<head>', '<head><meta name="referrer" content="strict-origin-when-cross-origin">');
await mkdir(new URL('../docs/', import.meta.url), { recursive: true });
await copyFile(new URL('../web/favicon.png', import.meta.url), new URL('../docs/favicon.png', import.meta.url));
await writeFile(new URL('../docs/upload.html', import.meta.url), html);
await writeFile(new URL('../docs/index.html', import.meta.url), html);
let library=await(await app.fetch(new Request(origin+'/library'),{})).text();
library=library.replaceAll('href="/imagekit"', 'href="https://anecdotal-media.github.io/salvo-soccer-upload/imagekit.html"');
library=library.replace('<div class="header-actions">','<div class="header-actions"><a class="session" href="'+origin+'/imagekit">Album invitations · Owner sign-in with ChatGPT</a>');
library=library.replace(/href="data:image\/png;base64,[^"]+"/g, 'href="./favicon.png"');
library=library.replace('<script type=\"module\">','<script>'+client+'</script><script type=\"module\">');
await writeFile(new URL('../docs/library.html',import.meta.url),library);
const albumClient=(await Promise.all(['album-tree.js','staff-albums.js'].map(name=>
  readFile(new URL('../web/'+name,import.meta.url),'utf8')))).join('\n');
const nativeLibrary=(await readFile(new URL('../web/imagekit.html',import.meta.url),'utf8'))
  .replace(/<!-- owner -->[\s\S]*?<!-- \/owner -->|\/\* owner \*\/[\s\S]*?\/\* \/owner \*\//g,'')
  .replace('/* ALBUM_SCRIPT */',()=>albumClient);
const crest=html.match(/<img src="(data:image\/png;base64,[^"]+)"/)[1];
await writeFile(new URL('../docs/imagekit.html',import.meta.url),nativeLibrary.replace('__LOGO__',()=>crest));
await writeFile(new URL('../docs/.nojekyll', import.meta.url), '');
console.log('Built GitHub Pages frontend in docs/. No API credentials included.');
