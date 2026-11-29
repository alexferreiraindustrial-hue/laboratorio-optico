/** Output policy: technical labels must be explicitly approved after inspecting the portal. */
export function normalizeLabel(value) {
  return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
}
const financialLabel=/\b(preco|precos|valor|valores|custo|custos|desconto|descontos|subtotal|total|frete|comissao|saldo|pagamento|parcelas?|boleto|impostos?|liquido|bruto)\b/i;
const monetaryText=/(?:R\s*\$|US\s*\$|\b(?:BRL|USD|EUR)\b|[€£¥]|\b(?:reais|dolares)\b)/i;
export function isFinancialField(label,value=''){
  return financialLabel.test(normalizeLabel(label))||monetaryText.test(String(value));
}
export function safeFields(fields,approvedLabels){
  const approved=new Set([...approvedLabels].map(normalizeLabel));
  const result=[];
  for(const field of fields){
    if(!field||typeof field.label!=='string'||!approved.has(normalizeLabel(field.label)))continue;
    if(field.value!==null&&typeof field.value!=='string')throw new Error('Preserve o texto original do portal.');
    if(isFinancialField(field.label,field.value))continue;
    result.push({label:field.label,value:field.value});
  }
  return result;
}

/** Never fall back to a full-page screenshot when a safe technical panel is not identified. */
export async function captureApprovedPanel(panel,{approved=false,path,financialLocators=[]}={}){
  if(!approved||!path)throw new Error('O painel técnico precisa ser conferido antes de capturar.');
  if(await panel.count()!==1)throw new Error('O painel técnico deve ser único.');
  const text=await panel.innerText();
  if(financialLabel.test(normalizeLabel(text))||monetaryText.test(text)){
    throw new Error('O painel contém conteúdo financeiro; selecione outro recorte técnico.');
  }
  return panel.screenshot({path,mask:financialLocators,maskColor:'#000000'});
}
