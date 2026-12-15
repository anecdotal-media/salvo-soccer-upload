const programs = new Set(['club','academy','rosemount','two-rivers','woodbury']);
const images = ['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif'];
const videos = ['video/mp4','video/quicktime','video/webm'];
function parentPayload(input,link){
 if(!input||typeof input!=='object')throw new Error('Choose a photo or video to upload.');
 if(!link||!validLinkFolder(link.folder))throw new Error('Open the upload link shared by your team.');
 const isImage=images.includes(input.type),isVideo=videos.includes(input.type);
 if(!isImage&&!isVideo)throw new Error('Choose a supported photo or video.');
 const limit=isImage?25000000:100000000;
 if(!Number.isSafeInteger(input.size)||input.size<1||input.size>limit)throw new Error(isImage?'Photos must be 25 MB or smaller.':'Videos must be 100 MB or smaller.');
 if(typeof input.fileName!=='string'||!input.fileName.trim()||input.fileName.length>240||/[\/\\\x00-\x1f]/.test(input.fileName))throw new Error('Choose a file with a valid name.');
 const fileName=input.fileName.replace(/[^\p{L}\p{N}._ -]/gu,'_');
 const team=typeof input.team==='string'?input.team.trim().slice(0,60).replace(/,/g,' '):'';
 return {fileName,folder:link.folder,tags:['salvo-soccer','parent-upload',link.name].join(','),useUniqueFileName:'true',overwriteFile:'false',checks:'"file.mime" IN '+JSON.stringify(isImage?images:videos)+' AND "file.size" <= '+limit};
}

const generalFolder='/salvo-soccer/general-uploads';
const batchPattern=/^batch-[a-f0-9]{32}$/;
const gameDateValid=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
function batchDetails(input,link){
  if(!input||typeof input!=='object'||input.permission!==true)
    throw Error('Please confirm you have permission to share these files.');
  function field(value,max,label,required=false){
    if(value===undefined&&!required)return '';
    if(typeof value!=='string'||value.length>max||/[\u0000-\u001f\u007f]/.test(value)||(required&&!value.trim()))
      throw Error('Please check '+label+'.');
    return value.trim().replace(/\s+/g,' ');
  }
  function tag(value,label){
    const text=field(value,80,label);
    if(/[@,]/.test(text)||/^(?:salvo-|batch-|parent-upload|upload-test)/i.test(text))
      throw Error('Please use a short '+label+' without email addresses, reserved tags or commas.');
    return text;
  }
  const name=field(input.name,100,'your name',true),email=field(input.email,254,'your email address',true);
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw Error('Please enter a valid email address.');
  const event=link.folder===generalFolder?tag(input.eventName,'event name'):link.name.replaceAll(',',' ').trim();
  if(!event)throw Error('Please enter the event name.');
  const date=input.date||link.gameDate||'';
  if(date&&!gameDateValid(date))throw Error('Please check the game date.');
  const team=tag(input.team,'team name'),opponent=tag(input.opponent,'opponent'),location=tag(input.location,'location');
  return {name,email,event,date,team,opponent,location,credit:field(input.credit,100,'the photographer credit'),
    caption:field(input.caption,300,'the caption'),permission:true,submittedAt:new Date().toISOString()};
}
function submissionStore(env,batch){
  return env.SUBMISSIONS.get(env.SUBMISSIONS.idFromName(batch));
}
async function authorizeBatch(body,link,available,env){
  const {files}=body;
  if(!Array.isArray(files)||!files.length||files.length>20)throw Error('Please choose up to 20 files and complete the form. Reload if needed.');
  if(files.length>available)throw Error('This upload link has room for '+available+' more files. Please select fewer files.');
  const details=batchDetails(body.details,link);
  const batch='batch-'+crypto.randomUUID().replaceAll('-','');
  const tags=[...new Set(['salvo-soccer','parent-upload',details.event,details.team,details.date,details.opponent,details.location,batch].filter(Boolean))];
  const people={};
  const fields=files.map((file,index)=>{
    const fields=parentPayload(file,link);
    const names=file.people??'';
    if(typeof names!=='string'||names.length>140||/[\u0000-\u001f\u007f]/.test(names))throw Error('Please check the player or coach names.');
    // Bind a per-file reference to the signed tags without copying names into ImageKit.
    const ref='item-'+(index+1);
    people[ref]=names.trim();
    fields.tags=[...tags,ref].join(',');
    return fields;
  });
  const stored=await submissionStore(env,batch).fetch('https://submission/',{
    method:'POST',body:JSON.stringify({...details,people,folder:link.folder})});
  if(!stored.ok)throw Error('Could not save upload details.');
  return json({uploads:await Promise.all(fields.map(async f=>(await signUpload(f,env)).json()))});
}
async function withSubmission(asset,env){
  const batch=asset.tags?.find(t=>batchPattern.test(t));
  if(!batch||!env.SUBMISSIONS)return asset;
  try{
    const response=await submissionStore(env,batch).fetch('https://submission/');
    if(!response.ok)throw Error();
    const record=await response.json();
    if(!record)return {...asset,submissionStatus:'Private details have expired.'};
    const ref=asset.tags.find(t=>/^item-\d+$/.test(t));
    return {...asset,submission:{...record,people:record.people[ref]||''}};
  }catch{return {...asset,submissionStatus:'Could not load private details. Reopen this file to retry.'}}
}

// Resolve each private batch once per page. Only the administrator's in-memory
// library gets a searchable name, never the contact or per-file fields.
async function attachUploaders(files,env){
  const groups=new Map();
  for(const file of files){
    const batch=file.tags?.find(t=>batchPattern.test(t));
    if(!batch)continue;
    if(!groups.has(batch))groups.set(batch,[]);
    groups.get(batch).push(file);
  }
  let incomplete=false;
  const batches=[...groups];
  for(let i=0;i<batches.length;i+=5){
    await Promise.all(batches.slice(i,i+5).map(async ([batch,items])=>{
      try{
        const r=await submissionStore(env,batch).fetch('https://submission/',{signal:AbortSignal.timeout(4000)});
        if(!r.ok)throw Error('Unavailable submission');
        const record=await r.json();
        if(!record)return;
        if(Date.parse(record.submittedAt)+90*86400000<=Date.now())return;
        if(typeof record.name!=='string'||!record.name.trim())return;
        for(const item of items)item.uploaderName=record.name.trim();
      }catch{incomplete=true}
    }));
  }
  return incomplete;
}
