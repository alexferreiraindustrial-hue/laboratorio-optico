// Versão para o PC da loja (Windows): um navegador só, com uma aba por fornecedor.
import {existsSync} from 'node:fs';
import {appendFile,mkdir,stat,rename} from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import {chromium} from 'playwright';
import {providers} from './config.mjs';
import {runWorker} from './vps-worker.mjs';
import {statusPage} from './pc-status.mjs';
import {createLookupLock,startGrowLocalBridge} from './grow-documents-local.mjs';

const dataDir=path.resolve(process.argv[2]??path.join(process.env.LOCALAPPDATA??'.','LabGoldRobo','data'));
const logFile=path.join(dataDir,'robo.log');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
await mkdir(dataDir,{recursive:true});
if((await stat(logFile).catch(()=>null))?.size>2_000_000)await rename(logFile,`${logFile}.1`).catch(()=>{});
// Só mensagens técnicas fixas: nunca credenciais nem conteúdo das páginas.
console.log=message=>{appendFile(logFile,`${new Date().toISOString()} ${message}\n`).catch(()=>{});};

// Impede duas cópias usando o mesmo perfil.
const lock=net.createServer();
await new Promise(resolve=>{lock.once('error',()=>process.exit(3));lock.listen(Number(process.env.LABGOLD_LOCK_PORT??61787),'127.0.0.1',resolve);});

const active=Object.values(providers).filter(provider=>existsSync(path.join(dataDir,provider.id,'worker-token')));
if(!active.length){console.log('SEM_CHAVE: execute o instalador.');process.exit(4);}

async function launch(){
 const options={headless:false,chromiumSandbox:true,viewport:null,locale:'pt-BR',timezoneId:'America/Sao_Paulo',acceptDownloads:false,
  // Mantém o login depois de desligar o PC. O cookie fica só no perfil deste robô.
  args:['--restore-last-session','--hide-crash-restore-bubble']};
 let failure;
 for(const channel of ['chrome','msedge']){
  try{return await chromium.launchPersistentContext(path.join(dataDir,'perfil'),{...options,channel});}catch(error){failure=error;}
 }
 throw failure;
}

async function session(){
 const context=await launch();
 const closed=new Promise(resolve=>context.once('close',resolve));
 let alive=true;closed.then(()=>{alive=false;});
 console.log('NAVEGADOR_ABERTO');
 await sleep(3000);
 const states=new Map(active.map(provider=>[provider.id,{name:provider.name,phase:'starting',last_lookup:null}]));
 const tabs=new Map();
 const origin=page=>{try{return new URL(page.url()).origin;}catch{return '';}};
 // Aproveita as abas restauradas e fecha as repetidas.
 const board=await context.newPage();
 for(const page of context.pages()){
  if(page===board)continue;
  const owner=active.find(provider=>!tabs.has(provider.id)&&origin(page)===new URL(provider.url).origin);
  if(owner)tabs.set(owner.id,page);else await page.close().catch(()=>{});
 }
 // A ZEISS responde 500 em /orders quando não há sessão; nesse caso mostra o login.
 async function openHome(page,provider){
  const go=url=>page.goto(url,{waitUntil:'domcontentloaded',timeout:45000}).catch(()=>null);
  if(provider.id!=='zeiss'){await go(provider.url);return;}
  const response=await go(new URL('/orders',provider.url).href);
  if(!response||response.status()>=400)await go(provider.url);
 }
 async function tabFor(provider){
  let page=tabs.get(provider.id);
  if(!page||page.isClosed()){page=await context.newPage();tabs.set(provider.id,page);await openHome(page,provider);}
  return page;
 }
 let shown='';
 async function refresh(){
  if(board.isClosed())return;
  const html=statusPage([...states.values()]);
  if(html!==shown){shown=html;await board.setContent(html).catch(()=>{});}
 }
 await refresh();
 for(const provider of active)await tabFor(provider);
 await board.bringToFront().catch(()=>{});
 const timer=setInterval(()=>{refresh().catch(()=>{});},3000);
 const growStore=process.env.LABGOLD_GROW_DOCUMENTS_STORE_ID;
 let growBridge;
 const acquireGrowLookup=createLookupLock();
 if(growStore&&active.some(provider=>provider.id==='essilor-grown')){
  try{growBridge=await startGrowLocalBridge({context,storeId:growStore,acquireLookup:acquireGrowLookup}); console.log('DOCUMENTOS_GROW_LOCAL_ATIVO');}
  catch{console.log('DOCUMENTOS_GROW_LOCAL_INDISPONIVEL');}
 }
 const workers=active.map(provider=>runWorker({context,provider,dataDir:path.join(dataDir,provider.id),currentPage:()=>tabFor(provider),
  acquireLookup:growBridge&&provider.id==='essilor-grown'?acquireGrowLookup:undefined,
  update:patch=>Object.assign(states.get(provider.id),patch)}).catch(()=>{if(alive)console.log(`FALHA_${provider.id}`);}));
 await closed;clearInterval(timer);growBridge?.close();await Promise.race([Promise.all(workers),sleep(15000)]);
}

for(;;){
 try{await session();console.log('NAVEGADOR_FECHADO: reabre em instantes.');}
 catch(error){console.log(`FALHA_AO_ABRIR ${String(error?.name??'')}`);}
 await sleep(15000);
}
