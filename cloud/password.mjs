import {staffLogin,activeStaff} from './staff.mjs';
export {StaffDirectory} from './staff.mjs';
import {scanFavorites} from './favorites.mjs';
export {FavoriteManager} from './favorites.mjs';
import {SignJWT,jwtVerify} from 'jose';
import {handleAdmin} from './routes.mjs';
import logo from '../dist/cloud/logo.mjs';
const encode=value=>new TextEncoder().encode(value);
const sessionName='__Host-salvo';
const headers={'Cache-Control':'no-store','Referrer-Policy':'same-origin','X-Frame-Options':'DENY',
 'Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
 'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
function login(message='',status=200,album=false) {
 const nonce=crypto.randomUUID();
 const page=`<!doctype html><html lang="en"><head><title>Staff sign-in · Salvo Soccer</title>
 <meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="${logo}">
 <style>
 *{box-sizing:border-box}body{font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;color:#16384f;background:#f3f6f8;margin:0}
 header{display:flex;align-items:center;gap:14px;background:#173e59;color:white;padding:14px clamp(18px,4vw,64px)}header img{height:48px;background:white;padding:4px;border-radius:4px}header b{display:block;font-size:17px;letter-spacing:.5px}header span{font-size:13px;color:#dce9ef}
 main{width:min(440px,92%);margin:clamp(28px,10vh,116px) auto;padding:clamp(22px,5vw,36px);border:1px solid #d3dfe6;border-radius:14px;background:white;box-shadow:0 6px 26px #173e5908}
 h1{margin:0;font-size:27px;letter-spacing:-.5px}p{color:#526b7b;font-size:15px;margin:8px 0 24px}
 button,input{display:block;width:100%;font:inherit;padding:12px 14px;border-radius:7px}
 input{border:1px solid #91a9b9;margin:6px 0 18px;color:#16384f}
 label{font-size:14px;font-weight:650}button{cursor:pointer;background:#b64610;color:white;border:none;font-weight:bold;margin:8px 0 22px}
 button:hover{background:#923707}a{color:#174563;font-size:14px}a:focus-visible,input:focus-visible,button:focus-visible{outline:3px solid #e88446;outline-offset:3px}
 footer{padding-top:18px;border-top:1px solid #d9e2e7;text-align:center}p[role=alert]{color:#a8311c;font-weight:600}
 </style></head><body><header><img src="${logo}" alt=""><div><b>SALVO SOCCER</b><span>Media library</span></div></header>
 <main><h1>Staff sign-in</h1><p>Use your Salvo library email and password to browse, upload and favorite media.</p>
 <form action="/login" method="post"><input type="hidden" name="next" value="${album?'/imagekit':'/library.html'}">
 <input type="hidden" id="destination" name="destination"><script nonce="${nonce}">document.getElementById('destination').value=location.hash;</script>
 <label for="email">Email address</label><input id="email" type="email" name="email" autocomplete="username" required maxlength="254">
 <label for="password">Password</label><input id="password" type="password" name="password" autocomplete="current-password" required maxlength="160">
 ${message?'<p role="alert">'+message+'</p>':''}<button>Sign in</button></form>
 <footer><p>Need access? Ask your Salvo administrator for a staff login.</p><a href="https://anecdotal-media.github.io/salvo-soccer-upload/native.html">Open native ImageKit tools</a></footer></main></body></html>`;
 return new Response(page,{status,headers:{...headers,'Content-Security-Policy':headers['Content-Security-Policy']+"; script-src 'nonce-"+nonce+"'",'Content-Type':'text/html; charset=utf-8'}});
}
function redirect(path,token=''){
 return new Response(null,{status:303,headers:{...headers,Location:path,'Set-Cookie':
   sessionName+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(token?28800:0)}});
}
export default {async scheduled(event,env){await scanFavorites(env)},async fetch(request,env){
 const {origin,pathname}=new URL(request.url);
 if(pathname==='/logout' || pathname==='/cdn-cgi/access/logout')return redirect('/login');
 const ready=env.ADMIN_EMAIL && /^[a-f0-9]{64}$/.test(env.ADMIN_PASSWORD_HASH) && env.SESSION_SECRET?.length>=32 && env.LOGIN_RATE;
 const key=encode(env.SESSION_SECRET);
 if(pathname==='/login' && request.method==='POST'){
  if(request.headers.get('Origin')!==origin||!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')||
     !Number(request.headers.get('Content-Length'))||Number(request.headers.get('Content-Length'))>2048)return new Response('Invalid request',{status:403,headers});
  if(!ready)return login('Administrator setup is still in progress.',503);
  if(!(await env.LOGIN_RATE.limit({key:request.headers.get('CF-Connecting-IP')||'local'})).success)
    return login('Too many attempts. Please try again in one minute.',429);
  const data=await request.formData(),album=data.get('next')==='/imagekit';
  const fragment=String(data.get('destination')||'');
  const email=String(data.get('email')).trim().toLowerCase();
  // Only the generated 192-bit random credential can be provisioned. No human-chosen passwords.
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',encode(data.get('password'))));
  const diff=hash.reduce((value,byte,i)=>value|(byte^parseInt(env.ADMIN_PASSWORD_HASH.slice(i*2,i*2+2),16)),0);
  const admin=diff===0&&email===env.ADMIN_EMAIL.toLowerCase();
  const version=admin?null:await staffLogin(env,email,data.get('password'));
  if(!admin&&!version)return login('Check your email address and password.',401,album);
  const token=await new SignJWT(admin?{role:'admin'}:{role:'staff',version}).setProtectedHeader({alg:'HS256'}).setAudience(origin).setSubject(email)
    .setIssuedAt().setExpirationTime('8h').sign(key);
  const dest=/^#(?:favorites|staff|links|folder=\/salvo-soccer\/[\w/-]+)$/.test(fragment)?fragment:'';
  return redirect(album&&admin?'/imagekit':'/library.html'+dest,token);
 }
 const token=request.headers.get('Cookie')?.split(/;\s*/).find(item=>item.startsWith(sessionName+'='))?.slice(sessionName.length+1);
 if(ready&&token){
  const session=await jwtVerify(token,key,{algorithms:['HS256'],audience:origin,
   requiredClaims:['exp','iat'],maxTokenAge:'8h'}).catch(()=>null);
  if(session){
   const {role,version,sub}=session.payload;
   const admin=(!role||role==='admin')&&sub===env.ADMIN_EMAIL.toLowerCase();
   if(admin||role==='staff'&&await activeStaff(env,sub,version)){
     if(pathname==='/login')return redirect('/library.html',token);
     return handleAdmin(request,env,admin?'admin':'staff');
   }
  }
 }
 if(pathname.startsWith('/api/')||request.method!=='GET')return Response.json({error:'Sign in again to continue.'},{status:401,headers});
 return login('',200,pathname==='/imagekit');
}};

export {Submission} from './submissions.mjs';
