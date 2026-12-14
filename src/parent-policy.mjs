const programs = new Set(['club','academy','rosemount','two-rivers','woodbury']);
const images = ['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif'];
const videos = ['video/mp4','video/quicktime','video/webm'];
function parentPayload(input){
 if(!input||typeof input!=='object')throw new Error('Choose a photo or video to upload.');
 const relative=input.destination||'club';
 if(typeof relative!=='string'||relative.length>180||relative.split('/').length>4||!relative.split('/').every(p=>/^[a-z0-9][a-z0-9_-]{0,59}$/i.test(p))||!programs.has(relative.split('/')[0]))throw new Error('This upload link is invalid. Ask your team for a new link.');
 const isImage=images.includes(input.type),isVideo=videos.includes(input.type);
 if(!isImage&&!isVideo)throw new Error('Choose a supported photo or video.');
 const limit=isImage?25000000:100000000;
 if(!Number.isSafeInteger(input.size)||input.size<1||input.size>limit)throw new Error(isImage?'Photos must be 25 MB or smaller.':'Videos must be 100 MB or smaller.');
 if(typeof input.fileName!=='string'||!input.fileName.trim()||input.fileName.length>240||/[\/\\\x00-\x1f]/.test(input.fileName))throw new Error('Choose a file with a valid name.');
 const fileName=input.fileName.replace(/[^\p{L}\p{N}._ -]/gu,'_');
 const team=typeof input.team==='string'?input.team.trim().slice(0,60).replace(/,/g,' '):'';
 return {fileName,folder:'/salvo-soccer/test-uploads/'+relative,tags:['salvo-soccer','upload-test',relative.split('/')[0],...(team?[team]:[])].join(','),useUniqueFileName:'true',overwriteFile:'false',checks:'"file.mime" IN '+JSON.stringify(isImage?images:videos)+' AND "file.size" <= '+limit};
}
