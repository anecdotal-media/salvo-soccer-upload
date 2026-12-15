import {buildPages} from './cloud-build.mjs';
const subdomain=process.env.SALVO_WORKERS_SUBDOMAIN||'salvo-soccer-upload';
const guest='https://salvo-uploads.'+subdomain+'.workers.dev',admin='https://salvo-admin.'+subdomain+'.workers.dev';
await buildPages({guest,admin,output:process.argv.includes('--publish')?'docs':'dist/pages'});
