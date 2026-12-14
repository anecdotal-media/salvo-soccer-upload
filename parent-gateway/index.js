const allowedOrigin='https://anecdotal-media.github.io';
const attempts=new Map();
function response(data,status=200,origin){return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(origin===allowedOrigin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})}})}
export default {async fetch(request,env){
 const url=new URL(request.url),origin=request.headers.get('Origin');
 if(url.pathname==='/health'&&request.method==='GET')return response({ready:Boolean(env.SALVO_PRIVATE_ORIGIN&&env.SALVO_BACKEND_TOKEN&&env.PARENT_GATEWAY_SECRET)});
 const context=url.pathname==='/api/link';
 if(!context&&url.pathname!=='/api/authorize')return response({error:'Not found'},404,origin);
 if(origin!==allowedOrigin)return response({error:'Open the Salvo Soccer upload link shared by your team.'},403);
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':allowedOrigin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-Salvo-Request','Access-Control-Max-Age':'600','Vary':'Origin'}});
 if(request.method!==(context?'GET':'POST'))return response({error:'Method not allowed'},405,origin);
 if(!context&&(request.headers.get('X-Salvo-Request')!=='parent-upload'||!request.headers.get('Content-Type')?.startsWith('application/json')))return response({error:'Invalid upload request.'},400,origin);
 if(!env.SALVO_PRIVATE_ORIGIN||!env.SALVO_BACKEND_TOKEN||!env.PARENT_GATEWAY_SECRET)return response({error:'Uploads are unavailable right now. Please try again later.'},503,origin);
 const now=Date.now(),ip=request.headers.get('CF-Connecting-IP')||'unknown';
 for(const [key,item]of attempts)if(item.until<now)attempts.delete(key);
 const previous=attempts.get(ip),count=previous?.until>now?previous.count:0;
 if(count>=60||attempts.size>10000)return response({error:'Too many upload attempts. Please wait a few minutes and try again.'},429,origin);
 attempts.set(ip,{count:count+1,until:previous?.until>now?previous.until:now+600000});
 let body;try{if(context)body={event:url.searchParams.get('event'),operation:'context'};else{const text=await request.text();if(text.length>4096)return response({error:'This upload request is too large.'},413,origin);body={...JSON.parse(text),operation:'upload'};}}catch{return response({error:'Invalid upload request.'},400,origin)}
 if(typeof body.event!=='string'||body.event.length>2000)return response({error:'Open the upload link shared by your team.'},400,origin);
 try{
  const upstream=await fetch(env.SALVO_PRIVATE_ORIGIN+'/api/parent-authorize',{method:'POST',headers:{'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+env.SALVO_BACKEND_TOKEN,'X-Salvo-Parent-Secret':env.PARENT_GATEWAY_SECRET},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
  const data=await upstream.json();
  if(upstream.status===400)return response({error:data.error||'Check the upload link and try again.'},400,origin);
  if(!upstream.ok||(!context&&(typeof data.token!=='string'||!data.fields))||(context&&typeof data.name!=='string'))return response({error:'Could not start the upload. Please try again.'},502,origin);
  return response(context?{name:data.name,expiresAt:data.expiresAt,maxUploads:data.maxUploads}:{token:data.token,fields:data.fields},200,origin);
 }catch{return response({error:'Could not reach the upload service. Please try again.'},502,origin)}
}};
