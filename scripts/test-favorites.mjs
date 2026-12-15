import assert from 'node:assert/strict';
import {FavoriteManager} from '../cloud/favorites.mjs';
import {handleAdmin,handleGuest} from '../cloud/routes.mjs';
import app from '../cloud/password.mjs';
const id='a'.repeat(24);
const photo={fileId:id,fileType:'image',filePath:'/salvo-soccer/events/cup/save.jpg',name:'save.jpg',tags:['cup','batch-123']};
const add=(ch,data)=>({...photo,fileId:ch.repeat(24),tags:[],...data});
const video=add('b',{fileType:'non-image',name:'game.mov'});
const native=add('c',{tags:['salvo-favorite']});
const hidden=add('d',{tags:['salvo-upload-link-record','salvo-favorite']});
const unrelated=add('e',{filePath:'/other/image.jpg',tags:['salvo-favorite']});
const files=[photo,video,native,hidden,unrelated];
const env={IMAGEKIT_PRIVATE_KEY:'fake',IMAGEKIT_PUBLIC_KEY:'fake',PARENT_GATEWAY_SECRET:'a'.repeat(32)};
const manager=new FavoriteManager({},env);
env.FAVORITES={idFromName:x=>x,get:()=>({fetch:(url,init)=>manager.fetch(new Request(url,init))})};
let unexpected=[],writes=0;
globalThis.fetch=async(url,opt)=>{
  const {pathname,searchParams}=new URL(url);
  const body=opt.body&&JSON.parse(opt.body);
  if(['/v1/files/addTags','/v1/files/removeTags'].includes(pathname)){
    writes++;assert.deepEqual(body.tags,['salvo-favorite']);
    const file=files.find(f=>f.fileId===body.fileIds[0]);
    file.tags=pathname.endsWith('addTags')?[...file.tags,...body.tags]:file.tags.filter(t=>!body.tags.includes(t));
    return Response.json({successfullyUpdatedFileIds:body.fileIds});
  }
  if(body?.extensions||pathname.includes('extension')||pathname==='/v1/files')unexpected.push(pathname);
  const file=files.find(f=>pathname==='/v1/files/'+f.fileId+'/details');
  assert.ok(file);
  if(opt.method==='PATCH'){file.tags=body.tags;return Response.json(file)}
  return Response.json(file);
};
const origin='https://salvo.example';
function req(input,path='/api/favorite',site=origin){
  return new Request(origin+path,{method:'POST',headers:{Origin:site,'Content-Type':'application/json','X-Salvo-Request':'upload'},body:JSON.stringify(input)});
}
const change=async(file,favorite=true)=>(await handleAdmin(req({id:file.fileId,favorite}),env)).json();
assert.equal((await app.fetch(req({id,favorite:true}),env)).status,401);
assert.equal((await handleGuest(req({id,favorite:true}),env)).status,404);
assert.equal((await handleAdmin(req({id,favorite:true},'/api/favorite','https://example.org'),env)).status,403);
assert.equal((await handleAdmin(req({id:'invalid',favorite:true}),env)).status,400);
assert.ok((await change(hidden)).error);
assert.ok((await change(unrelated)).error);
assert.equal((await change(video)).state,'saved');
const [first,second]=await Promise.all([change(photo),change(photo)]);
assert.equal(first.state,'saved');assert.equal(second.state,'saved');
assert.equal(writes,2);
assert.deepEqual(photo.tags,['cup','batch-123','salvo-favorite']);
photo.tags.push('goalkeeper save');
const status=await (await handleAdmin(req({id,action:'status'}),env)).json();
assert.deepEqual(status.added,[]);
assert.equal(status.state,'saved');
await handleAdmin(req({id,tags:['cup','batch-123'],description:'Goal',originalTags:['cup','batch-123']},'/api/asset/update'),env);
assert.deepEqual(photo.tags,['cup','batch-123','salvo-favorite','goalkeeper save']);
await change(photo,false);assert.deepEqual(photo.tags,['cup','batch-123','goalkeeper save']);
await change(photo);await change(native);
assert.equal(writes,4);
assert.equal(app.scheduled,undefined);
assert.deepEqual(unexpected,[]);
console.log('Passed: shared favorites, protected edits, concurrent clicks, photos and videos, no automatic tagging or background scan.');
