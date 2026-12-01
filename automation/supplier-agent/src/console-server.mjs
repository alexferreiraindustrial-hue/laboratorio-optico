import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {WebSocketServer,createWebSocketStream} from 'ws';
import {CONSOLE_HOSTS,consoleRequestAllowed,consoleAsset} from './console-policy.mjs';
const require=createRequire(import.meta.url);
const novncRoot=path.resolve(path.dirname(require.resolve('@novnc/novnc')),'..');
const publicRoot=fileURLToPath(new URL('../vps/public/',import.meta.url));
const headers={
 'Cache-Control':'no-store',
 'X-Content-Type-Options':'nosniff',
 'X-Frame-Options':'DENY',
 'Referrer-Policy':'no-referrer',
 'Content-Security-Policy':`default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ${[...CONSOLE_HOSTS].map(host=>`ws://${host}`).join(' ')}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
};
export function startConsole(status,onViewerChange=()=>{}){
 let viewers=0;
 const server=http.createServer(async(req,res)=>{
  for(const [name,value]of Object.entries(headers))res.setHeader(name,value);
  const url=new URL(req.url??'/','http://127.0.0.1');
  if(req.method==='GET'&&url.pathname==='/health'&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)){
   res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(status()));return;
  }
  if(!['GET','HEAD'].includes(req.method??'')||!consoleRequestAllowed({host:req.headers.host,origin:req.headers.origin})){res.writeHead(403);res.end('Forbidden');return;}
  let file;
  if(url.pathname==='/')file=path.join(publicRoot,'index.html');
  else if(url.pathname==='/console.js')file=path.join(publicRoot,'console.js');
  else if(url.pathname==='/console.css')file=path.join(publicRoot,'console.css');
  else file=consoleAsset(novncRoot,url.pathname);
  if(!file){res.writeHead(404);res.end('Not found');return;}
  try{
   const data=await readFile(file);const type={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'}[path.extname(file)]??'text/plain; charset=utf-8';
   res.writeHead(200,{'Content-Type':type});res.end(req.method==='HEAD'?undefined:data);
  }catch{res.writeHead(404);res.end('Not found');}
 });
 const wss=new WebSocketServer({noServer:true,maxPayload:1024*1024,perMessageDeflate:false});
 server.on('upgrade',(req,socket,head)=>{
  if(req.url!=='/websockify'||!consoleRequestAllowed({host:req.headers.host,origin:req.headers.origin,upgrade:true})){socket.destroy();return;}
  wss.handleUpgrade(req,socket,head,ws=>{
   viewers++;onViewerChange(viewers);
   const upstream=net.connect({host:'127.0.0.1',port:5900});
   const stream=createWebSocketStream(ws);stream.pipe(upstream);upstream.pipe(stream);
   upstream.on('error',()=>ws.close(1011,'Desktop unavailable'));stream.on('error',()=>upstream.destroy());ws.on('close',()=>{upstream.destroy();viewers--;onViewerChange(viewers);});
  });
 });
 server.listen(6080,'0.0.0.0');
 return server;
}
