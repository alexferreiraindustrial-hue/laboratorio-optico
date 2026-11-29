/** Validate a user-exported manifest before launching a supplier browser. */
export function parseManifest(input){
 if(!input||input.version!==2||input.provider!=='essilor-grown'||typeof input.supplier_account!=='string'||!input.supplier_account.trim()||input.supplier_account.length>2000||!Array.isArray(input.orders)||input.orders.length<1||input.orders.length>500)throw new Error('Lista de consultas inválida. Exporte uma lista atualizada, com identificação da OS.');
 const seen=new Set();
 const orders=input.orders.map(item=>{
  if(!item||typeof item.order_id!=='string'||!(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(item.order_id))||typeof item.query_ref!=='string'||!/^\d{1,20}$/.test(item.query_ref)||!['essilor','essilor_provisorio'].includes(item.routing)||seen.has(item.order_id))throw new Error('Pedido incompatível com a consulta Essilor ou duplicado. Confira a lista.');
  if(typeof item.order_number!=='string'||!item.order_number.trim()||item.order_number.length>80||/^OS-\d{4}-\d+$/i.test(item.order_number.trim())||!['supplier_ref','os_number'].includes(item.reference_source))throw new Error('Serviço sem OS: não pesquisar no fornecedor.');
  if(item.reference_source==='os_number'&&item.order_number.trim().replace(/\.$/,'')!==item.query_ref)throw new Error('Referência diferente da OS confirmada.');
  seen.add(item.order_id);return {order_id:item.order_id,query_ref:item.query_ref,routing:item.routing,order_number:item.order_number.trim(),reference_source:item.reference_source};
 });
 // The numeric-only query format is the one demonstrated and validated.
 return {version:2,provider:'essilor-grown',supplier_account:input.supplier_account.trim(),orders};
}
