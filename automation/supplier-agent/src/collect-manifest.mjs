import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {providerFor,profileFor,root,recordingGate} from './config.mjs';
import {authenticationFields} from './browser-guards.mjs';
import {extractApprovedOrder} from './essilor-extract.mjs';
import {parseManifest} from './manifest.mjs';
import {MIN_LOOKUP_INTERVAL_MS} from './worker-policy.mjs';

const args=process.argv.slice(2);
if(!args.includes('--supplier-permission-confirmed')){
 console.log('Execução não iniciada. Confirme com o fornecedor a permissão e os limites de consulta antes de usar --supplier-permission-confirmed.');
 process.exitCode=1;
}else{
 const index=args.indexOf('--manifest');const file=index>=0?args[index+1]:null;
 if(!file)throw new Error('Informe --manifest e o caminho da lista exportada pelo Lab Gold.');
 const manifest=parseManifest(JSON.parse((await readFile(path.resolve(file),'utf8')).replace(/^\uFEFF/,'')));
 const provider=providerFor(manifest.provider);
 const dir=path.join(root,'.local','batches',new Date().toISOString().replace(/[:.]/g,'-'));await mkdir(dir,{recursive:true});
 delete process.env.DEBUG;delete process.env.PWDEBUG;
 let context;
 const progress={total:manifest.orders.length,completed:0,failed:0,stopped_for_authentication:false,results:[]};
 try{
  context=await chromium.launchPersistentContext(profileFor(provider.id),{headless:false,viewport:null,locale:'pt-BR',timezoneId:'America/Sao_Paulo',acceptDownloads:false});
  const page=context.pages()[0]??await context.newPage();
  for(const item of manifest.orders){
   try{
    // Only the read-only URL actually demonstrated. No private endpoint, invoice download or order edit.
    const url=new URL('/consultarapida',provider.url);url.searchParams.set('id',item.query_ref);
    await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:45000});
    const auth=await authenticationFields(page);
    const gate=recordingGate({currentUrl:page.url(),provider,sensitiveInputVisible:auth.exposed>0,humanConfirmed:true});
    if(!gate.ok){progress.stopped_for_authentication=true;break;}
    await page.waitForSelector('[id^="collapse"].show',{state:'attached',timeout:15000});
    const collected=await extractApprovedOrder(page,{order:item.query_ref,account:manifest.supplier_account});
    const current=new URL(page.url());
    const report={provider:provider.name,requested_order:item.query_ref,collected_at:new Date().toISOString(),source:{origin:current.origin,path:current.pathname},financial_data_included:false,internal_order_status_changed:false,labgold_order_id:item.order_id,...collected};
    await writeFile(path.join(dir,`${item.order_id}.json`),JSON.stringify(report,null,2),'utf8');
    progress.completed++;progress.results.push({order_id:item.order_id,ok:true,outcome:'found',file:`${item.order_id}.json`});
   }catch{
    // Do not log raw exceptions: they can contain page text or request details.
    progress.failed++;progress.results.push({order_id:item.order_id,ok:false,outcome:'inconclusive',reason:'Consulta não confirmada. Confira acesso, conta e número. A ausência na Essilor não comprova que não foi pedido: pode estar em outro laboratório. Nenhuma OS foi alterada.'});
    // Pause the batch at the first unexpected response (including security challenges).
    break;
   }
   console.log(JSON.stringify({completed:progress.completed,failed:progress.failed,total:progress.total}));
   await new Promise(resolve=>setTimeout(resolve,MIN_LOOKUP_INTERVAL_MS));
  }
 }catch{
  console.log('Não foi possível iniciar ou continuar a sessão. Feche outro gravador/leitor antes de usar este perfil. Nenhuma credencial foi registrada.');
  process.exitCode=1;
 }finally{
  await writeFile(path.join(dir,'progress.json'),JSON.stringify(progress,null,2),'utf8');
  await context?.close();
 }
 console.log(JSON.stringify({completed:progress.completed,failed:progress.failed,total:progress.total,authenticationRequired:progress.stopped_for_authentication,output:dir}));
 if(progress.completed!==progress.total)process.exitCode=1;
}
