import {mkdir} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import path from 'node:path';
import {chromium} from 'playwright';
import {providerFor,profileFor,root} from './config.mjs';
const order=process.argv[2];
if(!/^\d{1,20}$/.test(order??''))throw new Error('Informe a ordem autorizada.');
delete process.env.DEBUG;delete process.env.PWDEBUG;
const provider=providerFor('essilor-grown');
const reportDir=path.join(root,'.local','reports');await mkdir(reportDir,{recursive:true});
const context=await chromium.launchPersistentContext(profileFor(provider.id),{headless:false,viewport:null,locale:'pt-BR',timezoneId:'America/Sao_Paulo',acceptDownloads:false});
const terminal=createInterface({input:process.stdin,output:process.stdout,terminal:false});context.on('close',()=>terminal.close());
const page=context.pages()[0]??await context.newPage();
try{await page.goto(`https://grownopticalpedidos.essilorluxottica.com/consultarapida?id=${order}`,{waitUntil:'domcontentloaded',timeout:45000});}catch{console.log('O carregamento requer conferência manual; nenhum dado foi coletado.');}
console.log('READER_READY: consulta autorizada. Comandos SCHEMA, READ, STATUS e SAIR. Sem gravação de autenticação.');
for await(const line of terminal){
 const command=line.trim().toUpperCase();
 if(command==='SAIR'){await context.close();break;}
 if(!['SCHEMA','READ','STATUS'].includes(command)){console.log('Use SCHEMA, READ, STATUS ou SAIR.');continue;}
 try{const handler=await import(`./essilor-reader.mjs?revision=${Date.now()}`);await handler.run({command,page,order,reportDir,provider});}
 catch{console.log('READ_FAILED: coleta não confirmada; nenhum erro bruto ou conteúdo de credenciais foi registrado.');}
}
