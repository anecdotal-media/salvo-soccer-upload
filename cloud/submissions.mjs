// Only Worker bindings can reach this object. One opaque ID per batch.
// Remove the private record automatically, even if the upload was abandoned.
export class Submission {
  constructor(state){ this.storage=state.storage }
  async fetch(request){
    if(request.method==='POST'){
      const record=await request.json();
      if(await this.storage.get('record'))return new Response(null,{status:409});
      await this.storage.setAlarm(Date.now()+90*86400000);
      await this.storage.put('record',record);
      return new Response(null,{status:201});
    }
    if(request.method==='GET')return Response.json(await this.storage.get('record')??null);
    return new Response(null,{status:405});
  }
  async alarm(){await this.storage.deleteAll()}
}
