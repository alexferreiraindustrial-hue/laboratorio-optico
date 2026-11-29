import {describe,it,expect} from "vitest";
import {normalizeSupplierReport,supplierRouting,createSupplierManifest,type SupplierCandidate} from "./supplier-orders";

// All fixtures are fictitious. No real customer, prescription or account data.
export const fictitiousReport=()=>({source:{origin:"https://grownopticalpedidos.essilorluxottica.com",path:"/consultarapida"},requested_order:"TEST-001",collected_at:"2026-11-28T12:00:00Z",financial_data_included:false,identity:{"id do pedido":"ID-TEST","ordem de compra":"TEST-001.",cliente:"Loja Fictícia",emissao:"20/11/2026"},prescription:{OD:{lens_description:"Lente fictícia",fields:[{label:"Esférico",source_id:"longeEsfericoOD",value:"-2,50"},{label:"Adição",source_id:"adicaoOD",value:"+2,00"}]}},logistics:[],steps:[],products:[],history:[]});
const expected={queryRef:"TEST-001",account:"Loja Fictícia"};
describe("normalização de consultas externas",()=>{
 it("preserva os graus e aceita campos ausentes sem criar informações",()=>{
  const snapshot=normalizeSupplierReport(fictitiousReport(),expected);
  expect(snapshot.prescription.OD?.fields.map(f=>f.value)).toEqual(["-2,50","+2,00"]);
  expect(snapshot).toMatchObject({invoice_number:null,expected_delivery_raw:null,last_stage:null,supplier_id:"ID-TEST",ordered_at_raw:"20/11/2026"});
  expect(snapshot.prescription.OE).toBeUndefined();
 });
 it("não exporta campos não aprovados, preços ou dados do solicitante",()=>{
  const snapshot=normalizeSupplierReport({...fictitiousReport(),password:"segredo",identity:{...fictitiousReport().identity,solicitante:"Nome privado"},products:[{"Código":"TEST","Descrição":"Produto técnico",UN:"UN","Qtde.":"2,00",preco:"99,90"}],logistics:[{label:"Preço",source_id:"Valor",value:"R$ 99,90"}]},expected);
  expect(JSON.stringify(snapshot)).not.toMatch(/segredo|99,90|solicitante|Nome privado|preco/i);
 });
 it("bloqueia preço misturado com texto técnico e falsificação de origem",()=>{
  expect(()=>normalizeSupplierReport({...fictitiousReport(),history:[{LOCAL:"1","DESCRIÇÃO":"Valor: R$ 10,00"}]},expected)).toThrow("financeiro");
  expect(()=>normalizeSupplierReport({...fictitiousReport(),history:[{LOCAL:"1","DESCRIÇÃO":"Preço unitário 10,00"}]},expected)).toThrow("financeiro");
  expect(()=>normalizeSupplierReport({...fictitiousReport(),source:{origin:"https://outro.example",path:"/consulta"}},expected)).toThrow("inválido");
 });
 it("exige correspondência exata de conta e ordem e rejeita data futura",()=>{
  expect(()=>normalizeSupplierReport(fictitiousReport(),{...expected,queryRef:"TEST-002"})).toThrow("ordem de compra");
  expect(()=>normalizeSupplierReport(fictitiousReport(),{...expected,account:"Outra loja"})).toThrow("conta/loja");
  expect(()=>normalizeSupplierReport({...fictitiousReport(),collected_at:"2099-01-01T00:00:00Z"},expected)).toThrow("futuro");
 });
 it("identifica NF sem baixar documento e não confunde NF com etapa de fabricação",()=>{
  const snapshot=normalizeSupplierReport({...fictitiousReport(),steps:[{label:"EXPEDIÇÃO",details:"Concluido: 28/11/2026 10:00",marked_visited:true},{label:"NFe",details:"123.4 Concluído: 28/11/2026",marked_visited:true}]},expected);
  expect(snapshot).toMatchObject({invoice_number:"123.4",last_stage:"EXPEDIÇÃO"});
  expect(snapshot).not.toHaveProperty("lens_arrived_at");
 });
});
describe("roteamento provisório Essilor",()=>{
 it("inclui só Essilor ou explicitamente sem laboratório e preserva outros",()=>{
  expect(supplierRouting({id:null})).toBe("essilor_provisorio");
  expect(supplierRouting({id:"1",code:"LAB_A_DEFINIR"})).toBe("essilor_provisorio");
  expect(supplierRouting({id:"1",name:"Essilor"})).toBe("essilor");
  expect(supplierRouting({id:"1",name:"Grown Optical"})).toBe("essilor");
  expect(supplierRouting({id:"1",name:"Lab Teste Centro"})).toBe("outro_laboratorio");
  expect(supplierRouting({id:"1",code:"LAB_MONTAGEM_INTERNA"})).toBe("interno");
 });
 it("prepara uma única loja sem inventar números a partir da OS nem incluir lentes recebidas",()=>{
  const base:SupplierCandidate={id:"1",number:"OS-INTERNAL",store_id:"loja-a",store_name:"Loja A",laboratory_id:"pending",laboratory_code:"LAB_A_DEFINIR",laboratory_name:"A definir",lens_supplier_ref:"123456"};
  const rows=[base,{...base,id:"2",lens_supplier_ref:null},{...base,id:"3",store_id:"loja-b"},{...base,id:"4",laboratory_code:"OTHER",laboratory_name:"Outro"},{...base,id:"5",lens_arrived_at:"2026-11-28T10:00:00Z"}];
  const before=JSON.stringify(rows);
  const manifest=createSupplierManifest(rows,{account:"Loja A no portal",storeKey:"loja-a"});
  expect(manifest.orders).toEqual([{order_id:"1",query_ref:"123456",routing:"essilor_provisorio"}]);
  expect(manifest.missing_reference).toBe(1);expect(JSON.stringify(rows)).toBe(before);
  expect(()=>createSupplierManifest(rows,{account:"",storeKey:"loja-a"})).toThrow("Selecione");
 });
});
