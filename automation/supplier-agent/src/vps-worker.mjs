import {scanDispatch} from './grown-dispatch.mjs';
import {readFile,writeFile,rename,unlink,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {providerFor,recordingGate} from './config.mjs';
import {activeSupplierPage,authenticationFields} from './browser-guards.mjs';
import {readZeissOrder} from './zeiss-reader.mjs';
import {extractApprovedOrder} from './essilor-extract.mjs';
import {MIN_LOOKUP_INTERVAL_MS,retryAfterSeconds,workerOrigin} from './worker-policy.mjs';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
/** Sem sessão, a ZEISS responde 500 em /orders. Abrir o login distingue isso de uma queda do portal. */
async function zeissSessionExpired(page,provider){
 await page.goto(provider.url,{waitUntil:'domcontentloaded',timeout:30000}).catch(()=>{});
 await sleep(3000);
 return new URL(page.url()).pathname.startsWith('/login');
}
export async function runWorker({context,provider=providerFor('essilor-grown'),update,isManualOpen=()=>false,dataDir='/data',currentPage=()=>activeSupplierPage(context,provider)}){
 const outbox=path.join(dataDir,'pending-result.json');const reports=path.join(dataDir,'reports');
 const token=(await readFile(path.join(dataDir,'worker-token'),'utf8')).trim();
 if(!/^[a-f0-9]{64}$/.test(token))throw new Error('Chave local inválida.');
 const origin=workerOrigin(process.env.LABGOLD_AGENT_ORIGIN??'https://lab.oticahub.com');
 if(provider.automationPermission!=='confirmed_by_account_owner')throw new Error('Permissão de automação não confirmada.');
 let nextScan=0;let stopped=false;context.once('close',()=>{stopped=true;});let backoff=30000;let lastLookupEnded=0;let wasPaused=true;
 async function control(payload){
  const response=await fetch(`${origin}/api/supplier-agent/control`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok){const error=new Error('Control rejected');error.status=response.status;throw error;}
  const body=await response.json();if(body.ok!==true)throw new Error('Control unavailable');return body;
 }
 async function heartbeat(phase,job){return control({action:'heartbeat',phase,...(job?{job_id:job.id,lease_id:job.lease_id}:{})});}
 async function flush(){
  let pending;try{pending=JSON.parse(await readFile(outbox,'utf8'));}catch(error){if(error.code==='ENOENT')return;throw error;}
  try{await control(pending);await unlink(outbox);}
  catch(error){
   if(error.status===400){await control({action:'result',job_id:pending.job_id,lease_id:pending.lease_id,outcome:'inconclusive',error_code:'unsafe_payload'});await rename(outbox,path.join(reports,`rejected-${Date.now()}.json`));return;}
   if(error.status===409){await heartbeat('needs_review');await rename(outbox,path.join(reports,`stale-${Date.now()}.json`));return;}
   throw error;
  }
 }
 await mkdir(reports,{recursive:true,mode:0o700});
 while(!stopped){
  try{
   await flush();
   if(isManualOpen()){update({phase:'manual_login'});await heartbeat('paused');await sleep(15000);continue;}
   const page=await currentPage();
   if(!page){update({phase:'browser_closed'});await heartbeat('needs_auth');await sleep(30000);continue;}
   const auth=await authenticationFields(page);
   const signedIn=recordingGate({currentUrl:page.url(),provider,sensitiveInputVisible:auth.exposed>0,humanConfirmed:true}).ok;
   if(!signedIn){wasPaused=true;update({phase:'needs_auth'});await heartbeat('needs_auth');await sleep(30000);continue;}
   const gap=MIN_LOOKUP_INTERVAL_MS-(Date.now()-lastLookupEnded);if(gap>0)await sleep(gap);
   // Avisa que há uma sessão aberta: no modo automático, é o que retoma o robô depois do login.
   if(wasPaused)await heartbeat('browser_open');
   const claimed=await control({action:'claim'});backoff=30000;wasPaused=Boolean(claimed.paused);
   if(provider.id==='essilor-grown'&&!claimed.job&&claimed.paused===false&&claimed.wait_seconds===30&&Date.now()>=nextScan){
    nextScan=Date.now()+2*3600000;
    try{
     const permit=await control({action:'dispatch',rows:[]});
     if(permit.enabled){
      update({phase:'working'});
      await scanDispatch(page,provider,control,isManualOpen);
     }
    }catch{console.log('DISPATCH_NOT_CONFIRMED');nextScan=Date.now()+1800000;}
    finally{lastLookupEnded=Date.now();}
   }
   if(!claimed.job){update({phase:claimed.paused?'paused':'waiting_jobs'});await sleep(Math.max(5000,Math.min(60000,(claimed.wait_seconds??30)*1000)));continue;}
   const job=claimed.job;update({phase:'working'});
   let rateLimited=null;let responseWatch;let zeissStage='navigation';
   const timer=setInterval(()=>{heartbeat('working',job).catch(()=>{});},20000);
   let result={action:'result',job_id:job.id,lease_id:job.lease_id,outcome:'inconclusive',error_code:'navigation_unconfirmed'};
   try{
    responseWatch=response=>{if(response.status()===429&&new URL(response.url()).origin===new URL(provider.url).origin)rateLimited=retryAfterSeconds(response.headers()['retry-after']);};
    page.on('response',responseWatch);
    const url=new URL(provider.id==='zeiss'?'/orders':'/consultarapida',provider.url);
    if(provider.id!=='zeiss')url.searchParams.set('id',job.query_ref);
    const navigation=await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:30000});
    if(rateLimited||navigation?.status()===429)result={...result,outcome:'rate_limited',error_code:'rate_limited',retry_after:rateLimited??retryAfterSeconds(navigation.headers()['retry-after'])};
    else{
     const fields=await authenticationFields(page);
     const gate=recordingGate({currentUrl:page.url(),provider,sensitiveInputVisible:fields.exposed>0,humanConfirmed:true});
     const expired=provider.id==='zeiss'&&navigation?.status()===500&&await zeissSessionExpired(page,provider);
     if(!gate.ok||expired||[401,403].includes(navigation?.status()))result={...result,outcome:'needs_auth',error_code:'needs_auth'};
     else if(!isManualOpen()&&provider.id==='zeiss'){
      const collected=await readZeissOrder(page,job.query_ref,job.account,()=>isManualOpen(),stage=>{zeissStage=stage;});
      if(rateLimited)result={...result,outcome:'rate_limited',error_code:'rate_limited',retry_after:rateLimited};
      else result={action:'result',job_id:job.id,lease_id:job.lease_id,outcome:'found',report:{...collected,collected_at:new Date().toISOString()}};
     }else if(!isManualOpen()){
      await page.waitForSelector('[id^="collapse"].show',{state:'attached',timeout:15000});
      if(isManualOpen())throw new Error('Manual control');
      const collected=await extractApprovedOrder(page,{order:job.query_ref,account:job.account});
      const current=new URL(page.url());
      const report={provider:provider.name,requested_order:job.query_ref,labgold_order_id:job.order_id,collected_at:new Date().toISOString(),source:{origin:current.origin,path:current.pathname},financial_data_included:false,internal_order_status_changed:false,...collected};
      result={action:'result',job_id:job.id,lease_id:job.lease_id,outcome:'found',report};
     }
    }
   }catch(error){if(provider.id==='zeiss')console.log(JSON.stringify({event:'zeiss_lookup_unconfirmed',stage:zeissStage,timeout:error.name==='TimeoutError',ambiguous:String(error.message).includes('strict mode violation')}));if(error.code==='account_mismatch')result={...result,outcome:'inconclusive',error_code:'account_mismatch'};if(rateLimited)result={...result,outcome:'rate_limited',error_code:'rate_limited',retry_after:rateLimited};}
   finally{clearInterval(timer);if(responseWatch)page.off('response',responseWatch);lastLookupEnded=Date.now();}
   // A durable single-item outbox prevents re-querying the supplier if the app is temporarily unavailable.
   await writeFile(`${outbox}.tmp`,JSON.stringify(result),{encoding:'utf8',mode:0o600});await rename(`${outbox}.tmp`,outbox);await flush();
   update({phase:result.outcome==='found'?'waiting_jobs':result.outcome==='inconclusive'?'needs_review':result.outcome,last_lookup:new Date().toISOString()});
   console.log(JSON.stringify({event:'lookup_finished',outcome:result.outcome}));
   await sleep(MIN_LOOKUP_INTERVAL_MS);
  }catch(error){update({phase:error.status===401?'awaiting_pairing':'connection_unavailable'});console.log('CONTROL_UNAVAILABLE: nenhuma nova consulta ao fornecedor iniciada.');await sleep(backoff);backoff=Math.min(300000,backoff*2);}
 }
}
