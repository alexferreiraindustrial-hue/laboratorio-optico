import {normalizeLabel,isFinancialField} from './data-policy.mjs';
export async function extractApprovedOrder(page,{order,account}){
 const result=await page.evaluate(({order,account})=>{
  const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
  const accountKey=s=>norm(s).replace(/[^a-z0-9]/g,'');
  const panels=[...document.querySelectorAll('[id^="collapse"].show')];
  const cards=panels.map(root=>{
   const identity={};
   const header=document.getElementById(root.id.replace(/^collapse/,''));
   for(const label of header?.querySelectorAll('p.SmallTxt')??[]){
    const key=norm(label.textContent);
    if(!['id do pedido','emissao','tipo','ordem de compra','cliente'].includes(key))continue;
    const value=label.nextElementSibling?.textContent?.replace(/\s+/g,' ').trim()??'';
    identity[key]=value;
   }
   return {root,identity};
  }).filter(({identity})=>/^\d+\.?$/.test(identity['ordem de compra']??'')&&(identity['ordem de compra']??'').replace(/\.$/,'')===order);
  if(cards.length!==1)throw new Error('Identidade da ordem ambígua ou ausente.');
  const {root,identity}=cards[0];
  if(accountKey(identity.cliente)!==accountKey(account))throw new Error('Conta diferente da autorizada.');
  if(root.id!==`collapse${identity['id do pedido']}`)throw new Error('ID interno divergente.');
  function read(id,scope=root,label=id){
   const nodes=[...scope.querySelectorAll('[id]')].filter(e=>e.id===id);
   if(nodes.length!==1)return {label,source_id:id,value:null,availability:nodes.length?'ambiguous':'not_observed'};
   const node=nodes[0];const value=('value'in node?node.value:node.textContent)?.trim()??'';
   return {label,source_id:id,value:value||null,availability:value?'available':'empty'};
  }
  function panel(title){const found=[...root.querySelectorAll('.card-body')].filter(e=>[...e.children].some(h=>h.tagName==='H1'&&norm(h.textContent)===norm(title)));return found.length===1?found[0]:null;}
  const logistics=[['PrevisaoEntrega','Previsão de Entrega'],['Romaneio','Romaneio'],['DataFaturamento','Data de Faturamento'],['DataSaida','Data de Expedição'],['Obs','Observação']].map(([id,label])=>read(id,root,label));
  const prescriptionPanel=panel('Detalhes da Receita');
  const eyes={};
  for(const [eye,css]of [['OD','.DivOlhoDireito'],['OE','.DivOlhoEsquerdo']]){
   const scope=prescriptionPanel?.querySelector(css);
   const spec=[['longeEsferico','Esférico de longe'],['longeCilindrico','Cilíndrico de longe'],['longeEixo','Eixo de longe'],['adicao','Adição'],['pertoEsferico','Esférico de perto'],['dnp','DNP'],['altura','Altura'],['Base','Base'],['descentracao','Desc.']];
   const fields=spec.map(([id,label])=>scope?read(id+eye,scope,label):{label,source_id:id+eye,value:null,availability:'not_observed'});
   const lens=scope?[...scope.querySelectorAll('p')].map(e=>e.textContent.trim()).find(t=>t.startsWith('Tipo da lente:')):null;
   eyes[eye]={lens_description: lens??null,fields};
  }
  const measurePanel=panel('Medidas da Armação');
  const frameMeasures=['mva','mha','dma','dp','ponte','dpa','diametro','armacao'].map(id=>measurePanel?read(id,measurePanel,id):{label:id,source_id:id,value:null,availability:'not_observed'});
  const framePanel=panel('Dados da Armação');
  const frameDetails=[['cor_armacao','Cor'],['grife','Grife'],['ref_serie','Referência/Série']].map(([id,label])=>framePanel?read(id,framePanel,label):{label,source_id:id,value:null,availability:'not_observed'});
  const products=[];
  for(const table of root.querySelectorAll('table')){
   const headers=[...table.querySelectorAll('thead th')].map(e=>e.textContent.replace(/\s+/g,' ').trim());
   const cols=['Código','Descrição','UN','Qtde.'].map(label=>({label,index:headers.indexOf(label)}));
   if(cols.some(c=>c.index<0))continue;
   for(const tr of table.querySelectorAll('tbody tr')){const cells=[...tr.children].filter(e=>['TH','TD'].includes(e.tagName));if(!cells.length)continue;const product={};for(const col of cols)product[col.label]=cells[col.index]?.textContent?.replace(/\s+/g,' ').trim()??'';if(Object.values(product).some(value=>/\b(?:total|subtotal|valor|pre[cç]o|desconto)\b|R\s*\$|\b(?:BRL|USD|EUR)\b/i.test(value)))continue;if(product['Código']&&product['Descrição'])products.push(product);}
  }
  const steps=[...root.querySelectorAll('li.BtnShowDetalhes')].map(li=>({source_id:li.id,label:li.querySelector('p.HeaderColor')?.textContent?.trim()??'',details:li.querySelector('.DetailsStep')?.textContent?.replace(/\s+/g,' ').trim()??null,ui_class:li.className,marked_visited:li.classList.contains('visited')}));
  const history=[]; for(const table of root.querySelectorAll('table')){const headers=[...table.querySelectorAll('thead th')].map(e=>e.textContent.trim());const allowed=['LOCAL','DESCRIÇÃO','DATA','HORA','OBSERVAÇÃO'];if(headers.length!==5||!allowed.every((h,i)=>headers[i]===h))continue;for(const tr of table.querySelectorAll('tbody tr')){const cells=[...tr.children].filter(e=>['TH','TD'].includes(e.tagName));if(cells.length!==5)continue;history.push(Object.fromEntries(allowed.map((h,i)=>[h,cells[i].textContent.replace(/\s+/g,' ').trim()])));}} return {history,identity,logistics,prescription:eyes,frame_measures:frameMeasures,frame_details:frameDetails,products,steps};
 },{order,account});
 const values=[...result.logistics,...Object.values(result.prescription).flatMap(e=>e.fields),...result.frame_measures,...result.frame_details];
 for(const field of values)if(isFinancialField(field.label,field.value??''))throw new Error('Conteúdo financeiro detectado: resultado não será exportado.');
 for(const row of result.history)for(const [label,value]of Object.entries(row))if(isFinancialField(label,value))throw new Error('Conteúdo financeiro detectado: resultado não será exportado.'); for(const product of result.products)for(const [label,value]of Object.entries(product))if(isFinancialField(label,value))throw new Error('Produto com conteúdo financeiro: resultado não será exportado.');
 if(normalizeLabel(result.identity['ordem de compra']).replace(/\.$/,'')!==order)throw new Error('Ordem não corresponde.');
 return result;
}
