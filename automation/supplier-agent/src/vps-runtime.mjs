import {chromium} from 'playwright';
import {mkdir,access} from 'node:fs/promises';
import {providerFor} from './config.mjs';
import {startConsole} from './console-server.mjs';
const provider=providerFor(process.env.LABGOLD_SUPPLIER_PROVIDER??'essilor-grown');
const state={browser_ready:false,worker_configured:false,phase:'starting',last_lookup:null,manual_viewer_open:false};
const consoleServer=startConsole(()=>({...state}),count=>{state.manual_viewer_open=count>0;});
let context;
async function stop(){await context?.close().catch(()=>{});consoleServer.close();process.exit(0);}
process.once('SIGTERM',stop);process.once('SIGINT',stop);
try{
 await mkdir('/data/profile',{recursive:true,mode:0o700});
 context=await chromium.launchPersistentContext('/data/profile',{headless:false,chromiumSandbox:true,viewport:{width:1280,height:800},locale:'pt-BR',timezoneId:'America/Sao_Paulo',acceptDownloads:false});
 context.on('close',()=>{state.browser_ready=false;state.phase='browser_closed';});
 state.browser_ready=true;state.phase='manual_login';
 const page=context.pages()[0]??await context.newPage();
 await page.goto(provider.url,{waitUntil:'domcontentloaded',timeout:45000}).catch(()=>{state.phase='navigation_unconfirmed';});
 console.log('PRIVATE_BROWSER_READY: sessão dedicada, sem gravação de credenciais.');
 try{
  await access('/data/worker-token');
  const {runWorker}=await import('./vps-worker.mjs');
  state.worker_configured=true;
  await runWorker({context,provider,update:patch=>Object.assign(state,patch),isManualOpen:()=>state.manual_viewer_open});
 }catch{
  state.phase='awaiting_pairing';
  console.log('AGENT_NOT_PAIRED: navegador manual disponível; nenhuma consulta automática iniciada.');
 }
}catch{
 state.phase='browser_unavailable';console.log('BROWSER_START_FAILED: conferir runtime e sandbox. Nenhuma credencial registrada.');
 process.exitCode=1;consoleServer.close();
}
