import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {legacyHashes} from './legacy.mjs';
const read=async name=>(await readFile('.local-salvo/'+name,'utf8')).trim();
export async function setSecrets(target,values){
 if(!['admin','guest'].includes(target))throw Error('Unknown service');
 await new Promise((resolve,reject)=>{
  const child=spawn('./node_modules/.bin/wrangler',['secret','bulk','-c','wrangler.'+target+'.jsonc'],{
    env:{...process.env,WRANGLER_HIDE_BANNER:'true',WRANGLER_SEND_METRICS:'false'},stdio:['pipe','pipe','pipe']});
  child.stdout.resume();child.stderr.resume();
  child.on('error',reject);child.stdin.on('error',reject);
  child.on('close',code=>code===0?resolve():reject(Error('Cloudflare could not configure '+target)));
  child.stdin.end(JSON.stringify(values));
 });
}
if(process.argv[1]?.endsWith('/configure-cloud.mjs')){
 const secret=await read('signing'),key=await read('public'),email=await read('admin-email');
 if(secret.length<32||!key.startsWith('public_')||!email.includes('@'))throw Error('Review local settings');
 const hashes=await legacyHashes(process.env.LEGACY_LINKS);
 const common={PARENT_GATEWAY_SECRET:secret,IMAGEKIT_PUBLIC_KEY:key};
 await Promise.all([setSecrets('admin',{...common,ADMIN_EMAIL:email}),setSecrets('guest',{...common,...(hashes?{LEGACY_INVITE_HASHES:hashes}:{})})]);
 console.log('Cloudflare settings saved. No private ImageKit key was read by this command.');
}
