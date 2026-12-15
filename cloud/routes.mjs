import {manageStaff} from './staff.mjs';
import {favoriteRequest} from './favorites.mjs';
import app from '../dist/cloud/app.mjs';

const pages='https://anecdotal-media.github.io';
const noStore={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const adminPaths=new Set(['/','/library','/library.html','/imagekit','/api/config','/api/albums',
  '/api/album-invitation','/api/album-upload','/api/upload-links','/api/upload-links/update',
  '/api/staff','/api/library','/api/favorite','/api/asset','/api/asset/update','/api/asset/ai-tags','/api/asset/delete']);
const staffPaths=new Set(['/','/library','/library.html','/api/config','/api/library','/api/asset','/api/asset/update',
  '/api/albums','/api/album-upload','/api/favorite']);
export async function handleAdmin(request,env,role='admin',account='') {
  const url=new URL(request.url);
  if(!adminPaths.has(url.pathname) || url.searchParams.has('event'))return new Response('Not found',{status:404});
  if(role==='staff'&&!staffPaths.has(url.pathname))return Response.json({error:'Administrator access required.'},{status:403,headers:noStore});
  if(!configured(env))return new Response('Salvo administrator setup is incomplete.',{status:503,headers:noStore});
  if(request.method==='POST' && (request.headers.get('origin')!==url.origin ||
     request.headers.get('X-Salvo-Request')!=='upload' || !request.headers.get('Content-Type')?.startsWith('application/json')))
    return new Response('Invalid request',{status:403});
  const response=url.pathname==='/api/staff'?await manageStaff(request,env):url.pathname==='/api/favorite'?await favoriteRequest(request,env,role==='staff'):await app.fetch(request,env,{verifiedAdmin:true,staff:role==='staff',account});
  const result=new Response(response.body,response);
  for(const [name,value] of Object.entries(noStore))result.headers.set(name,value);
  result.headers.set('X-Frame-Options','DENY');
  result.headers.set('X-Robots-Tag','noindex, nofollow');
  return result;
}
function configured(env){
  return !!(env.IMAGEKIT_PRIVATE_KEY && env.IMAGEKIT_PUBLIC_KEY && env.PARENT_GATEWAY_SECRET?.length>=32);
}
export async function handleGuest(request,env,origin=pages){
  const url=new URL(request.url), path=url.pathname;
  if(!['/api/link','/api/authorize'].includes(path))return new Response('Not found',{status:404});
  if(request.headers.get('Origin')!==origin)return new Response('Forbidden',{status:403});
  const headers={...noStore,'Access-Control-Allow-Origin':origin,Vary:'Origin'};
  const fail=(error,status)=>Response.json({error},{status,headers});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,
    'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-Salvo-Request','Access-Control-Max-Age':'600'}});
  if(request.method!=='POST')return fail('Method not allowed',405);
  if(request.headers.get('X-Salvo-Request')!=='parent-upload'||!request.headers.get('Content-Type')?.startsWith('application/json'))
    return fail('Open the link shared by your team.',400);
  if(!configured(env)||!env.UPLOAD_RATE)return fail('Uploads are temporarily unavailable.',503);
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  if(!(await env.UPLOAD_RATE.limit({key:ip})).success)return fail('Too many requests. Wait a minute and try again.',429);
  const length=Number(request.headers.get('Content-Length'));
  if(!length||length>16000)return fail('Invalid upload request size.',413);
  let input;
  try{input=await request.json()}catch{return fail('Invalid request.',400)}
  if(!input || typeof input.event!=='string'||input.event.length>2000)return fail('Open the event link your team shared.',400);
  try{
    const {event,files,details}=input;
    const upstream=await app.fetch(new Request('https://internal/api/parent-authorize',{
      method:'POST',headers:{'Content-Type':'application/json','X-Salvo-Parent-Secret':env.PARENT_GATEWAY_SECRET},
      body:JSON.stringify({event,files,details,operation:path==='/api/link'?'context':'batch'})
    }),env);
    const data=await upstream.json();
    if(!upstream.ok){
      if(upstream.status===400 && /^(Please |This upload link|Choose a |Photos must|Videos must|Open the upload link)/.test(data.error))
        return fail(data.error,400);
      return fail('Uploads are temporarily unavailable. Please try again.',503);
    }
    const {name,expiresAt,maxUploads,gameDate,general,uploads}=data;
    return Response.json(path==='/api/link'?{name,expiresAt,maxUploads,gameDate,general}:{uploads},{headers});
  }catch{return fail('Could not authorize the upload. Please retry.',502)}
}
