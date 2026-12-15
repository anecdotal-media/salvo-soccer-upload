// One-time local provisioning form. Values go to Wrangler via stdin, never process arguments.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes,createHash} from 'node:crypto';
import {setSecrets} from './configure-cloud.mjs';
const host='127.0.0.1:4347',origin='http://'+host;
const nonce=randomBytes(32).toString('hex'),issued=randomBytes(24).toString('base64url');
const email=(await readFile('.local-salvo/admin-email','utf8')).trim();
const publicKey=(await readFile('.local-salvo/public','utf8')).trim();
let busy=false,done=false;
const form=`<p>Use <a href="https://imagekit.io/dashboard/developer/api-keys" target="_blank" rel="noreferrer">ImageKit developer options ↗</a> to copy the private key paired with the public key ending in <b>${publicKey.slice(-7)}</b>.</p>
<form method="post" action="/finish" autocomplete="off"><input type="hidden" name="nonce" value="${nonce}"><label for="key">ImageKit private key</label><input id="key" required type="password" name="key" maxlength="180" autocomplete="off"><p>We’ll verify the key with ImageKit and save it as an encrypted secret on your two Salvo Cloudflare Workers. The key won’t be saved to a local file.</p><button>Connect ImageKit and set up sign-in</button></form>
<small>Stay on this page to save your new administrator password.</small>`;
function page(body){return `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Salvo Soccer · Administrator setup</title><link rel="icon" href="/favicon.png">
<style>*{box-sizing:border-box}body{margin:0;font:16px/1.55 -apple-system,BlinkMacSystemFont,Arial;color:#173e59;background:#f1f4f5}header{background:#173e59;color:white;padding:15px 5%;display:flex;align-items:center;gap:14px;font-weight:bold;letter-spacing:.6px}img{width:42px;background:white;border-radius:5px;padding:4px}main{margin:6vh auto;width:min(92%,530px);background:white;border:1px solid #cfdae1;border-radius:14px;padding:32px}input,button{display:block;width:100%;padding:14px;font:inherit;border:1px solid #98afbf;border-radius:7px;margin:8px 0 18px}button{background:#b94a13;color:white;border:0;font-weight:bold;cursor:pointer}label{font-weight:650}a{color:#174563}small{color:#546c7c}h1{font-size:26px;margin-top:0}strong{color:#982b18}</style>
<header><img src="/favicon.png" alt="">SALVO SOCCER</header><main>${body}</main></html>`}
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Type','text/html; charset=utf-8');
 res.setHeader('Content-Security-Policy',"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
 if(req.headers.host!==host){res.writeHead(403);return res.end()}
 if(req.url==='/favicon.png'){res.setHeader('Content-Type','image/png');return res.end(await readFile('web/favicon.png'))}
 if(done)return res.end(page('Setup complete. You can close this page.'));
 if(req.method==='GET'&&req.url==='/')return res.end(page('<h1>Connect ImageKit to Cloudflare</h1>'+form));
 function retry(message,status=403){
  res.statusCode=status;
  res.end(page('<h1>Connect ImageKit to Cloudflare</h1><strong>'+message+'</strong><p><a href="/">Open a fresh setup form</a></p>'));
 }
 if(req.url!=='/finish'||req.method!=='POST'||req.headers.origin!==origin||
   !req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')){
  return retry('This form is out of date or was opened from another site. Your key was not checked.');
 }
 if(busy)return retry('Setup is already in progress. Wait for the first window to finish.',409);
 let body='';for await(const chunk of req){body+=chunk;if(body.length>2048){res.writeHead(413);return res.end()}}
 const data=new URLSearchParams(body);
 if(data.get('nonce')!==nonce||busy||done)return retry('This setup form has expired. Please reopen it and try again.');
 busy=true;
 try{
  const key=data.get('key')?.trim();
  if(!/^private_[a-zA-Z0-9+/=_-]+$/.test(key))return res.end(page('<strong>Please paste the complete private key.</strong>'+form));
  const r=await fetch('https://api.imagekit.io/v1/files?type=file&limit=1',{headers:{Authorization:'Basic '+btoa(key+':')},redirect:'error',signal:AbortSignal.timeout(15000)});
  const list=await r.json();
  if(!r.ok||!Array.isArray(list)||!list.some(x=>x.url?.startsWith('https://ik.imagekit.io/anecdotal/')))
    return res.end(page('<strong>Check the private key for the anecdotal ImageKit account.</strong>'+form));
  const common={IMAGEKIT_PRIVATE_KEY:key};
  await Promise.all([setSecrets('guest',common),setSecrets('admin',{...common,
    ADMIN_PASSWORD_HASH:createHash('sha256').update(issued).digest('hex'),
    SESSION_SECRET:randomBytes(32).toString('hex')})]);
  done=true;
  console.log('ImageKit configured for both Workers.');
  res.end(page(`<h1>Save your administrator password</h1><p>Save this password in your password manager for <b>${email}</b>. It appears only once.</p><label for="pass">Salvo administrator password</label><input id="pass" readonly value="${issued}"><p><a href="https://salvo-admin.salvo-soccer-upload.workers.dev/library.html" target="_blank" rel="noreferrer">Open guest invitations ↗</a></p><small>You can close this tab after saving the password.</small>`));
  server.close();
  previous?.close();
 }catch{res.end(page('<strong>Setup could not finish. Please retry or tell me you saw this message.</strong>'+form))}
 finally{busy=false}
});
// Retire the earlier preview address without ever forwarding a form body.
const previous=process.env.SALVO_REDIRECT_PREVIEW==='1'?http.createServer((req,res)=>{
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Referrer-Policy','no-referrer');
 if(req.headers.host!=='127.0.0.1:4327'){res.writeHead(403);return res.end()}
 req.resume();
 res.writeHead(303,{Location:origin+'/'});
 res.end();
}):null;
server.listen(4347,'127.0.0.1',()=>{
 console.log('Setup ready at '+origin);
 previous?.listen(4327,'127.0.0.1');
});
