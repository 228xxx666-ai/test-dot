import {build} from 'esbuild';
import {mkdir,readFile,writeFile,copyFile,rm,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const out='dist';await rm(out,{force:true,recursive:true});await mkdir(out+'/assets',{recursive:true});
const result=await build({entryPoints:['src/main.js'],bundle:true,format:'esm',target:['es2020'],minify:true,entryNames:'assets/s4-[hash]',assetNames:'assets/[name]-[hash]',legalComments:'eof',outdir:out,metafile:true});
// esbuild's [hash] can depend on the input module path even if the emitted
// bytes are identical (e.g. a package-manager symlink on another computer).
// Keep existing public immutable asset names for their exact SHA-256;
// name any new bytes by content, never by checkout location.
const releasedNames=JSON.parse(await readFile(new URL('./asset-names.json',import.meta.url),'utf8'));
const files=[];
for(const name of Object.keys(result.metafile.outputs)){
 const raw=await readFile(name),digest=createHash('sha256').update(raw).digest('hex');
 const ext=name.split('.').pop(),dest=releasedNames[digest]??('s4-'+digest.slice(0,20)+'.'+ext);
 if(!/^[a-zA-Z0-9._-]+$/.test(dest))throw new Error('Unusable asset filename');
 const full=out+'/assets/'+dest;
 if(name!==full)await rename(name,full);
 files.push('/assets/'+dest);
}
const js=files.find(v=>v.endsWith('.js')),css=files.find(v=>v.endsWith('.css'));
let html=await readFile('index.html','utf8');
if(!html.includes('/src/main.js')||!js)throw new Error('Missing HTML entry point');
html=html.replace('/src/main.js',js);
if(css)html=html.replace('</head>','<link rel="stylesheet" href="'+css+'">\n</head>');
await writeFile(out+'/index.html',html);await copyFile('favicon.svg',out+'/favicon.svg');
await copyFile('node_modules/three/LICENSE',out+'/THREE-LICENSE.txt');
await writeFile(out+'/_headers','/\n  Cache-Control: no-cache, max-age=0, must-revalidate\n/index.html\n  Cache-Control: no-cache, max-age=0, must-revalidate\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n');
console.log(files.join(', '));
