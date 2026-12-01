import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright';
import { providerFor, profileFor, recordingGate, root } from './config.mjs';
import {authenticationFields,activeSupplierPage} from './browser-guards.mjs';
import { readZeissOrder } from './zeiss-reader.mjs';

// No tracing, HAR, screenshots, credential values or storage-state exports.
delete process.env.DEBUG;
delete process.env.PWDEBUG;
const mode=process.argv[2]??'login';
if(!['login','record'].includes(mode))throw new Error('Use login ou record.');
const provider=providerFor(process.argv[3]??'essilor-grown');
await mkdir(profileFor(provider.id),{recursive:true});
const context=await chromium.launchPersistentContext(profileFor(provider.id),{
  headless:false,viewport:null,locale:'pt-BR',timezoneId:'America/Sao_Paulo',acceptDownloads:false,
  channel:existsSync(chromium.executablePath())?undefined:'chrome',
});
let page=context.pages()[0]??await context.newPage();
const terminal=createInterface({input:process.stdin,output:process.stdout,terminal:false});
context.on('close',()=>terminal.close());
console.log(`BROWSER_OPEN: ${provider.name}. Login e 2FA são manuais, apenas no navegador.`);
console.log('RECORDING_OFF: autenticação não está sendo gravada.');
try{await page.goto(provider.url,{waitUntil:'domcontentloaded',timeout:45000});}
catch{console.log('Carregamento não terminou no prazo. Navegador mantido aberto.');}
console.log('Comandos: STATUS, OBSERVE, RECORD ou SAIR. Nunca digite credenciais neste terminal.');
if (provider.id === 'zeiss') console.log('Em Pedidos, use CONSULTAR <OS> para ler o resumo de uma OS.');
for await(const input of terminal){
  const command=input.trim().toUpperCase();
  if(command==='SAIR'){await context.close();break;}
  const lookup = /^CONSULTAR\s+(\S+)$/i.exec(input.trim());
  if (provider.id === 'zeiss' && lookup) {
    try {
      page = await activeSupplierPage(context, provider);
      if (!page) throw new Error('Navegador fechado.');
      const result = await readZeissOrder(page, lookup[1]);
      const reports = path.join(root, '.local', 'reports');
      await mkdir(reports, { recursive: true });
      const filename = path.join(reports, `zeiss-${result.query_ref}-${Date.now()}.json`);
      await writeFile(filename, JSON.stringify({ ...result, collected_at: new Date().toISOString() }, null, 2), { flag: 'wx', mode: 0o600 });
      console.log(`Pedido ZEISS ${result.supplier_id}. Arquivo técnico salvo em ${filename}`);
    } catch {
      console.log('Consulta inconclusiva. Confira a sessão e a referência na tela Pedidos.');
    }
    continue;
  }
  if(!['STATUS','OBSERVE','RECORD'].includes(command)){console.log('Use STATUS, OBSERVE, RECORD ou SAIR.');continue;}
  page=await activeSupplierPage(context,provider);
  if(!page){console.log('Nenhuma página aberta.');continue;}
  const fields=await authenticationFields(page);
  const url=new URL(page.url());
  if(command==='STATUS'){
    console.log(JSON.stringify({origin:url.origin,path:url.pathname,authenticationCandidates:fields.candidates,exposedAuthenticationFields:fields.exposed}));
    continue;
  }
  const gate=recordingGate({currentUrl:page.url(),provider,sensitiveInputVisible:fields.exposed>0,humanConfirmed:true});
  if(!gate.ok){console.log(`RECORDING_BLOCKED: ${gate.reason}. Nenhum valor de autenticação foi lido.`);continue;}
  if(command==='RECORD' && provider.automationPermission==='pending'){
    console.log('RECORDING_BLOCKED: a autorização para automatizar este fornecedor está pendente.');
    continue;
  }
  if(command==='OBSERVE'){
    const controls=await page.locator('input:not([type="password"]):not([type="hidden"]):not([type="email"]),select,button').evaluateAll(elements=>elements.filter(e=>{
      const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden';
    }).slice(0,35).map(e=>({tag:e.tagName.toLowerCase(),type:e.getAttribute('type'),id:e.id||null,name:e.getAttribute('name'),label:e.getAttribute('aria-label'),placeholder:e.getAttribute('placeholder'),text:e.tagName==='BUTTON'?e.innerText.slice(0,100):null})));
    console.log(JSON.stringify({controls}));continue;
  }
  console.log('INSPECTOR_READY: mesma sessão autenticada; clique em Record no Inspector para demonstrar a consulta.');
  console.log('Se aparecer autenticação, interrompa Record antes de inserir credenciais.');
  await page.pause();
}
if(context.pages().length)await context.close().catch(()=>{});
