import {imagekit} from '../dist/cloud/app.mjs';

const star='salvo-favorite';
const eligible=file=>file.fileId && file.filePath?.startsWith('/salvo-soccer/') &&
  !file.filePath.startsWith('/salvo-soccer/_system/') && !file.tags?.includes('salvo-upload-link-record') &&
  (file.fileType==='image'||file.fileType==='video'||/\.(mp4|mov|webm|m4v|avi|mkv|ts|m3u8)$/i.test(file.name));
const post=body=>({method:'POST',body:JSON.stringify(body)});
const fail=(error,status)=>Response.json({error},{status});
const endpoint=id=>'/v1/files/'+id+'/details';
const club=env=>env.FAVORITES.get(env.FAVORITES.idFromName('salvo-soccer'));

export async function favoriteRequest(request,env,staff=false){
  if(request.method!=='POST')return fail('Use POST.',405);
  const body=await request.json().catch(()=>null);
  if(!/^[a-f0-9]{24}$/i.test(body?.id)||typeof body.id!=='string'||
    !(typeof body.favorite==='boolean'||body.action==='status'))return fail('Invalid favorite request.',400);
  return club(env).fetch('https://favorites/item',post({id:body.id,favorite:body.favorite,staff}));
}
// Serialize shared updates, including simultaneous clicks from two staff members.
export class FavoriteManager{
  constructor(state,env){
    this.api=(path,options)=>imagekit(env,path,options);
    this.tail=Promise.resolve();
  }
  fetch(request){
    const work=this.tail.then(async()=>{
      const {id,favorite,staff}=await request.json();
      return await this.item(id,favorite,staff);
    }).catch(()=>fail('Could not confirm the favorite. Refresh the library and try again.',502));
    this.tail=work.then(()=>{});
    return work;
  }
  async item(id,favorite,staff=false){
    const file=await this.api(endpoint(id));
    if(file.fileId!==id||!eligible(file)||(staff&&file.isPrivateFile))return fail('Choose a photo or video in a Salvo folder.',400);
    const tags=new Set(file.tags||[]);
    if(favorite!==undefined&&favorite!==tags.has(star)){
      const change=await this.api('/v1/files/'+(favorite?'addTags':'removeTags'),post({fileIds:[id],tags:[star]}));
      if(!change.successfullyUpdatedFileIds?.includes(id))return fail('ImageKit could not save this favorite.',502);
      if(favorite)tags.add(star);else tags.delete(star);
    }
    // Older open tabs still request status. This operation only reads the shared star.
    return Response.json({fileId:id,tags:[...tags],state:tags.has(star)?'saved':'removed',added:[]});
  }
}
