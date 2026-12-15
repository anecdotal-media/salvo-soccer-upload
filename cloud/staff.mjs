// Individual dashboard credentials. Passwords are generated at high entropy,
// shown only at creation, and never returned by the staff directory.
const directory=env=>env.STAFF.get(env.STAFF.idFromName('salvo'));
const error=(error,status)=>Response.json({error},{status});
const normalize=value=>String(value||'').trim().toLowerCase();
const digest=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(n=>n.toString(16).padStart(2,'0')).join('');
export class StaffDirectory {
  constructor(state){this.db=state.storage}
  async fetch(request){
    const {action,email,password,version}=await request.json();
    if(action==='list')return Response.json([...await this.db.list({prefix:'member:'})].map(([key])=>key.slice(7)));
    const key='member:'+email;
    if(action==='create'){
      const credential=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().slice(0,8);
      const record={version:crypto.randomUUID(),hash:await digest(credential)};
      const created=await this.db.transaction(async txn=>{
        if(await txn.get(key))return false;
        await txn.put(key,record);return true;
      });
      return created?Response.json({email,password:credential}):error('This person already has access.',409);
    }
    if(action==='revoke'){await this.db.delete(key);return Response.json({ok:true})}
    const member=await this.db.get(key);
    if(action==='login'){
      const hash=await digest(password);
      if(member&&hash===member.hash)return Response.json({version:member.version});
    }
    if(action==='session'&&member&&version===member.version)return Response.json({ok:true});
    return error('Access denied.',403);
  }
}
function perform(env,body){
  if(!env.STAFF)return Promise.resolve(error('Staff access is unavailable.',503));
  return directory(env).fetch('https://internal/staff',{method:'POST',body:JSON.stringify(body)});
}
export async function staffLogin(env,email,password){
  if(!env.STAFF||email===normalize(env.ADMIN_EMAIL)||!email||email.length>254||password?.length!==40)return null;
  const res=await perform(env,{action:'login',email,password});
  return res.ok?(await res.json()).version:null;
}
export async function activeStaff(env,email,version){
  return !!version&&(await perform(env,{action:'session',email,version})).ok;
}
export async function manageStaff(request,env){
  if(request.method==='GET')return perform(env,{action:'list'});
  if(request.method!=='POST')return error('Method not allowed.',405);
  const data=await request.json().catch(()=>null);
  const email=normalize(data?.email);
  if(!['create','revoke'].includes(data?.action)||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email===normalize(env.ADMIN_EMAIL))
    return error('Use a valid staff email other than the administrator’s.',400);
  return perform(env,{action:data.action,email});
}
