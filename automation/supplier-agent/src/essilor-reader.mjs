import {writeFile,readFile} from 'node:fs/promises';
import {extractApprovedOrder} from './essilor-extract.mjs?revision=4';
import path from 'node:path';
import {authenticationFields} from './browser-guards.mjs';
import {recordingGate} from './config.mjs';
export async function run({command,page,order,reportDir,provider}){
 const auth=await authenticationFields(page);const url=new URL(page.url());
 if(command==='STATUS'){console.log(JSON.stringify({path:url.pathname,order,sensitiveFields:auth.exposed}));return;}
 const gate=recordingGate({currentUrl:page.url(),provider,sensitiveInputVisible:auth.exposed>0,humanConfirmed:true});
 if(!gate.ok){console.log('AUTHENTICATION_REQUIRED: confirme o acesso manualmente; coleta suspensa.');return;}
 if(command==='READ'){
  const consent=JSON.parse((await readFile(path.join(reportDir,'..',`consent-${order}.json`),'utf8')).replace(/^\uFEFF/,''));
  if(!consent.approved_by_user||consent.order!==order||consent.financial!=='exclude')throw new Error('Autorização específica ausente.');
  let collected;
  try{collected=await extractApprovedOrder(page,{order,account:consent.account});}
  catch(error){
   const known=['Identidade da ordem ambígua ou ausente.','Conta diferente da autorizada.','ID interno divergente.','Conteúdo financeiro detectado: resultado não será exportado.','Produto com conteúdo financeiro: resultado não será exportado.','Ordem não corresponde.'];
   const diagnostic=known.find(message=>String(error.message).includes(message));
   console.log(JSON.stringify({readBlocked:true,diagnostic:diagnostic??'Falha de seletor ou execução, sem exibir conteúdo da página.'}));return;
  }
  const report={provider:provider.name,requested_order:order,collected_at:new Date().toISOString(),source:{origin:url.origin,path:url.pathname},financial_data_included:false,internal_order_status_changed:false,...collected};
  await writeFile(path.join(reportDir,`essilor-${order}.json`),JSON.stringify(report,null,2),'utf8');
  console.log(JSON.stringify({readSaved:true,identity:report.identity,logistics:report.logistics,steps:report.steps,products:report.products.length,prescriptionFields:Object.values(report.prescription).reduce((n,e)=>n+e.fields.length,0)}));return;
 }
 const schema=await page.evaluate(()=>{
  const financial=/pre[cç]o|\bvalor(?:es)?\b|\bcusto|\bdesconto|\bsubtotal|\btotal\b|\bfrete|\bcomiss|R\s*\$|\b(?:BRL|USD|EUR)\b/i;
  function rendered(e){if(!e)return false;for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)return false;}const r=e.getBoundingClientRect();return r.width>0&&r.height>0;}
  function text(e){const t=e?.textContent?.replace(/\s+/g,' ').trim()??'';return financial.test(t)?'[CONTEUDO FINANCEIRO OMITIDO]':t.slice(0,180);}
  return {
   tableStructure:[...document.querySelectorAll('[id^="collapse"].show table')].map(table=>({headers:[...table.querySelectorAll('thead th')].map(text),headerCells:[...table.querySelectorAll('thead tr')].map(tr=>[...tr.children].map(e=>({tag:e.tagName,text:text(e),colspan:e.colSpan}))),rows:[...table.querySelectorAll('tbody tr')].map(tr=>[...tr.children].filter(e=>e.tagName==='TD').map(td=>({colspan:td.colSpan,classes:td.className,tags:[...td.children].map(e=>e.tagName),currency:/R\s*\$|\b(?:BRL|USD|EUR)\b/i.test(td.textContent),financialLabel:/\b(?:total|subtotal|valor|pre[cç]o|desconto)\b/i.test(td.textContent),length:td.textContent.trim().length})))})),
   stepStructure:[...document.querySelectorAll('[id^="collapse"].show li.BtnShowDetalhes')].map(li=>({id:li.id,classes:li.className,attributes:[...li.attributes].filter(a=>a.name!=='onclick').map(a=>({name:a.name,value:a.value})),descendants:[...li.querySelectorAll('*')].filter(e=>!['svg','path','g','line','circle','polyline','rect'].includes(e.tagName)).map(e=>({tag:e.tagName,classes:typeof e.className==='string'?e.className:null,text:text(e),title:e.getAttribute('title'),'data-original-title':e.getAttribute('data-original-title')}))})),
   orderStructure:[...document.querySelectorAll('[id^="collapse"].show,[id].card-header')].filter(rendered).flatMap(root=>{
    const rows=[];
    function walk(e,depth){
     if(depth>7||rows.length>160||!rendered(e)||/valor|preco|desconto|total|pagamento/i.test(String(e.className)))return;
     const own=[...e.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join(' ').replace(/\s+/g,' ').trim();
     if(own||e.id)rows.push({tag:e.tagName,id:e.id||null,classes:typeof e.className==='string'?e.className:null,text:financial.test(own)?'[CONTEUDO FINANCEIRO OMITIDO]':own.slice(0,180),depth});
     for(const child of e.children){if(!['INPUT','TEXTAREA','SELECT','SCRIPT','STYLE','SVG','svg','TABLE'].includes(child.tagName))walk(child,depth+1);}
    }
    walk(root,0);return rows;
   }),
   elementIds:[...document.querySelectorAll('[id]')].filter(rendered).filter(e=>!/UsuarioPerfil|senha|password|token/i.test(e.id)).map(e=>({tag:e.tagName,id:e.id,classes:typeof e.className==='string'?e.className:null})).slice(0,140),
   summaries:[...document.querySelectorAll('span,p,b,strong,small,div')].filter(rendered).filter(e=>e.children.length===0&&!e.closest('table')).map(e=>({tag:e.tagName,id:e.id||null,classes:typeof e.className==='string'?e.className:null,text:text(e)})).filter(e=>/^(?:ordem|pedido|id\b|o\.?s\.?\b|setor|status|situa[cç][aã]o|fase|etapa|data|previs[aã]o|expedi[cç][aã]o|rastre|gOLDFINGER|produ[cç][aã]o|movimenta|hist[oó]rico)/i.test(e.text)).slice(0,70),
   headingContainers:[...document.querySelectorAll('h1,h2,h3')].filter(rendered).map(e=>({heading:text(e),parent:{tag:e.parentElement.tagName,id:e.parentElement.id,classes:e.parentElement.className},grandparent:{tag:e.parentElement.parentElement.tagName,id:e.parentElement.parentElement.id,classes:e.parentElement.parentElement.className}})),
   headings:[...document.querySelectorAll('h1,h2,h3,h4,h5,.nav-tabs a,[role=tab]')].filter(rendered).map(e=>({tag:e.tagName,id:e.id||null,text:text(e),target:e.getAttribute('href')?.startsWith('#')?e.getAttribute('href'):null})).slice(0,65),
   inputs:[...document.querySelectorAll('input:not([type=password]):not([type=hidden]):not([type=email]),textarea,select')].filter(rendered).filter(e=>!/UsuarioPerfil|senha|password|cancela|solicitante|valor|preco|custo/i.test(e.id+' '+e.name)).slice(0,75).map(e=>({tag:e.tagName,type:e.getAttribute('type'),id:e.id||null,name:e.getAttribute('name'),label:[...(e.labels??[])].map(text).join(' '),readonly:e.hasAttribute('readonly')})),
   labels:[...document.querySelectorAll('label,dt')].filter(rendered).map(e=>({tag:e.tagName,for:e.getAttribute('for'),text:text(e)})).slice(0,100),
   tables:[...document.querySelectorAll('table')].filter(rendered).map((e,i)=>({index:i,id:e.id||null,headers:[...e.querySelectorAll('thead th')].map(text),rows:e.querySelectorAll('tbody tr').length})).slice(0,20),
   buttons:[...document.querySelectorAll('button')].filter(rendered).map(e=>({id:e.id||null,text:text(e)})).slice(0,45),
  };
 });
 await writeFile(path.join(reportDir,`essilor-${order}-schema.json`),JSON.stringify(schema,null,2),'utf8');
 console.log(JSON.stringify({schemaSaved:true,order,headings:schema.headings.length,orderStructureNodes:schema.orderStructure.length}));
}
