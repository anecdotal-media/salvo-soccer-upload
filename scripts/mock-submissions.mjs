import {Submission} from '../cloud/submissions.mjs';
export function mockSubmissions(){
 const store=new Map();
 return {idFromName:name=>name,get(id){
   if(!store.has(id)){
     const storage=new Map();
     storage.setAlarm=()=>{};
     storage.put=storage.set.bind(storage);
     store.set(id,new Submission({storage}));
   }
   return {fetch:(url,opts)=>store.get(id).fetch(new Request(url,opts))};
 }};
}
