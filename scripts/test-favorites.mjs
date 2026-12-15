import assert from 'node:assert/strict';
import {FavoriteManager,scanFavorites} from '../cloud/favorites.mjs';
import {handleAdmin,handleGuest} from '../cloud/routes.mjs';
import app from '../cloud/password.mjs';
const store=new Map();
const storage={get:k=>structuredClone(store.get(k)),put:(k,v)=>{
  if(typeof k==='object')for(const [name,value] of Object.entries(k))store.set(name,structuredClone(value));
  else store.set(k,structuredClone(v));
}};
const id='a'.repeat(24);
const photo={fileId:id,fileType:'image',filePath:'/salvo-soccer/events/cup/save.jpg',name:'save.jpg',tags:['cup','batch-123']};
const add=(ch,data)=>({...photo,fileId:ch.repeat(24),tags:[],...data});
const video=add('b',{fileType:'non-image',name:'game.mov'});
const native=add('c',{tags:['salvo-favorite']});
const hidden=add('d',{tags:['salvo-upload-link-record','salvo-favorite']});
const unrelated=add('e',{filePath:'/other/image.jpg',tags:['salvo-favorite']});
const broken=add('f',{}),budget=add('1',{});
const files=[photo,video,native,hidden,unrelated,broken,budget];
const env={IMAGEKIT_PRIVATE_KEY:'fake',IMAGEKIT_PUBLIC_KEY:'fake',PARENT_GATEWAY_SECRET:'a'.repeat(32)};
const manager=new FavoriteManager({storage},env);
env.FAVORITES={idFromName:x=>x,get:()=>({fetch:(url,init)=>manager.fetch(new Request(url,init))})};
let saved=0,calls=[];
globalThis.fetch=async(url,opt)=>{
  const {pathname,searchParams}=new URL(url);
  const body=opt.body&&JSON.parse(opt.body);
  if(pathname==='/v1/saved-extensions'){
    saved++;
    assert.equal(body.config.name,'ai-tasks');
    assert.ok(body.config.tasks[0].vocabulary.join('').length<=500);
    return Response.json({id:'ext_test'});
  }
  if(pathname==='/v1/files'){
    assert.match(searchParams.get('searchQuery'),/salvo-favorite/);
    return Response.json(files.filter(f=>f.tags.includes('salvo-favorite')));
  }
  if(['/v1/files/addTags','/v1/files/removeTags'].includes(pathname)){
    assert.deepEqual(body.tags,['salvo-favorite']);
    const file=files.find(f=>f.fileId===body.fileIds[0]);
    file.tags=pathname.endsWith('addTags')?[...file.tags,...body.tags]:file.tags.filter(t=>!body.tags.includes(t));
    return Response.json({successfullyUpdatedFileIds:body.fileIds});
  }
  const file=files.find(f=>pathname==='/v1/files/'+f.fileId+'/details');
  assert.ok(file);
  if(opt.method==='PATCH'){
    if(body.tags){file.tags=body.tags;return Response.json(file)}
    assert.deepEqual(body,{extensions:[{name:'saved-extension',id:'ext_test'}]});
    assert.ok(file.tags.includes('salvo-favorite'));
    calls.push(file.fileId);
    if(file===broken)throw Error('offline');
    return Response.json({...file,extensionStatus:{pending:['ai-tasks']}});
  }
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
assert.equal((await change(video)).state,'video');
assert.equal(saved,0);
const [first,second]=await Promise.all([change(photo),change(photo)]);
assert.equal(first.state,'pending');assert.equal(second.state,'pending');
assert.deepEqual(calls,[id]);
assert.deepEqual(photo.tags,['cup','batch-123','salvo-favorite']);
photo.tags.push('goalkeeper save');
const status=await (await handleAdmin(req({id,action:'status'}),env)).json();
assert.deepEqual(status.added,['goalkeeper save']);
assert.equal(status.state,'complete');
await handleAdmin(req({id,tags:['cup','batch-123'],description:'Goal',originalTags:['cup','batch-123']},'/api/asset/update'),env);
assert.deepEqual(photo.tags,['cup','batch-123','salvo-favorite','goalkeeper save']);
await change(photo,false);assert.deepEqual(photo.tags,['cup','batch-123','goalkeeper save']);
await change(photo);assert.deepEqual(calls,[id]);
await scanFavorites(env);await scanFavorites(env);
assert.deepEqual(calls,[id,native.fileId]);assert.equal(saved,1);
assert.equal((await change(broken)).state,'unconfirmed');
await change(broken,false);await change(broken);await scanFavorites(env);
assert.deepEqual(calls,[id,native.fileId,broken.fileId]);
store.set('runs:'+new Date().toISOString().slice(0,7),150);
assert.equal((await change(budget)).state,'limit');
assert.ok(budget.tags.includes('salvo-favorite'));assert.equal(calls.length,3);
console.log('Passed: shared favorites, protected edits, concurrent clicks, scene tags, staff scan, videos, failures, budget and re-starring.');
