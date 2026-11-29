/** Validate a user-exported manifest before launching a supplier browser. */
export function parseManifest(input){
 if(!input||input.version!==1||input.provider!=='essilor-grown'||typeof input.supplier_account!=='string'||!input.supplier_account.trim()||input.supplier_account.length>2000||!Array.isArray(input.orders)||input.orders.length<1||input.orders.length>500)throw new Error('Lista de consultas inválida.');
 const seen=new Set();
 const orders=input.orders.map(item=>{
  if(!item||typeof item.order_id!=='string'||!(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(item.order_id))||typeof item.query_ref!=='string'||!/^\d{1,20}$/.test(item.query_ref)||!['essilor','essilor_provisorio'].includes(item.routing)||seen.has(item.order_id))throw new Error('Pedido incompatível com a consulta Essilor ou duplicado. Confira a lista.');
  seen.add(item.order_id);return {order_id:item.order_id,query_ref:item.query_ref,routing:item.routing};
 });
 // The numeric-only query format is the one demonstrated and validated.
 return {version:1,provider:'essilor-grown',supplier_account:input.supplier_account.trim(),orders};
}
