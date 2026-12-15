import {createRemoteJWKSet, jwtVerify} from 'jose';
import {handleAdmin} from './routes.mjs';

let keySet, issuer;
async function verify(request, env) {
  const token=request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || !env.ADMIN_EMAIL || !env.ACCESS_AUD ||
      !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_ISSUER)) return false;
  if (issuer!==env.ACCESS_ISSUER) {
    issuer=env.ACCESS_ISSUER;
    keySet=createRemoteJWKSet(new URL('/cdn-cgi/access/certs',issuer));
  }
  const {payload}=await jwtVerify(token,keySet,{
    algorithms:['RS256'],issuer,audience:env.ACCESS_AUD,requiredClaims:['exp','iat','email','sub']
  });
  return typeof payload.email==='string' && payload.email.toLowerCase()===env.ADMIN_EMAIL.trim().toLowerCase();
}

export default {
  async fetch(request,env) {
    if (!await verify(request,env).catch(()=>false)) {
      return new Response('Sign in with an approved administrator email to open Salvo Soccer.',{
        status:403,headers:{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'}
      });
    }
    return handleAdmin(request,env);
  }
};
