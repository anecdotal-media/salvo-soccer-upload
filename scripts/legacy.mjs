import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
export async function legacyHashes(path) {
 if(!path)return '';
 const data=JSON.parse(await readFile(path,'utf8'));
 return data.filter(link=>link.enabled&&Date.parse(link.expiresAt)>Date.now()).map(link=>{
   const url=new URL(link.url),token=url.searchParams.get('event');
   if(url.origin!=='https://anecdotal-media.github.io'||!/^[-\w]+\.[-\w]+$/.test(token))throw Error('Invalid saved invitation');
   const claims=JSON.parse(Buffer.from(token.split('.')[0],'base64url'));
   if(claims.id!==link.id||claims.exp!==Math.floor(Date.parse(link.expiresAt)/1000))throw Error('Mismatched invitation');
   return createHash('sha256').update(token).digest('hex');
 }).join(',');
}
