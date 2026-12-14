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
