/** Local preview only. Serve pre-built files by exact known URL; no directory listing. */
import http from 'node:http';
import path from 'node:path';
import {readdir,readFile} from 'node:fs/promises';
const root=new URL('../dist/',import.meta.url), files=new Map();
for(const prefix of ['','assets/']){
  for(const entry of await readdir(new URL(prefix,root),{withFileTypes:true})){
    if(!entry.isFile()||entry.name.startsWith('.')||entry.name==='_headers')continue;
    const rel=prefix+entry.name;files.set('/'+rel,new URL(rel,root));
  }
}
files.set('/',files.get('/index.html'));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
const server=http.createServer(async (req,res)=>{
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'});return res.end();}
 try{
  const pathname=new URL(req.url,'http://127.0.0.1:4182').pathname,file=files.get(pathname);
  if(!file){res.writeHead(404);return res.end('Not found');}
  const body=await readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file.pathname)]||'application/octet-stream','Content-Length':body.length,'X-Content-Type-Options':'nosniff'});
  res.end(req.method==='HEAD'?undefined:body);
 }catch{res.writeHead(400);res.end('Bad request');}
});
server.listen(4182,'127.0.0.1',()=>console.log('Порт Ветра: http://127.0.0.1:4182/  (Ctrl+C — остановить)'));
