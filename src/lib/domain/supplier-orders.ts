import {z} from "zod";
import {PENDING_LABORATORY_CODE, INTERNAL_ASSEMBLY_CODE, INTERNAL_MAINTENANCE_CODE} from "./laboratories";
import {AUTO_NUMBER,visibleOrderNumber} from "./orders";

export const ESSILOR_PROVIDER = "essilor-grown" as const;
export const SUPPLIER_READ_LIMIT = 500;
const text = z.string().trim().max(2000);
const optionalText = text.nullable().optional().transform(value => value || null);
const technicalField = z.object({label: text, source_id: text, value: optionalText});
const eye = z.object({lens_description: optionalText, fields: z.array(technicalField).max(30).default([])});
const sourceReport = z.object({
  labgold_order_id:z.uuid().optional(),
  source:z.object({origin:z.literal("https://grownopticalpedidos.essilorluxottica.com"),path:z.string().regex(/^\/consulta(?:rapida)?\/?$/)}),
  requested_order: z.string().trim().min(1).max(80),
  collected_at: z.iso.datetime({offset:true}),
  financial_data_included: z.literal(false),
  identity: z.object({"id do pedido": optionalText, "ordem de compra": text, cliente: text.min(1), emissao: optionalText, tipo: optionalText}),
  logistics: z.array(technicalField).max(30).default([]),
  prescription: z.object({OD: eye.optional(), OE: eye.optional()}).default({}),
  frame_measures: z.array(technicalField).max(20).default([]),
  products: z.array(z.object({"Código":optionalText,"Descrição":optionalText,UN:optionalText,"Qtde.":optionalText})).max(100).default([]),
  history: z.array(z.object({LOCAL:optionalText,"DESCRIÇÃO":optionalText,DATA:optionalText,HORA:optionalText,"OBSERVAÇÃO":optionalText})).max(1000).default([]),
  steps: z.array(z.object({label:text,details:optionalText,marked_visited:z.boolean()})).max(100).default([]),
});
export const normalizeSupplierText = (value:string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/gi,"").toLowerCase();
export const normalizePurchaseOrder = (value:string) => value.trim().replace(/\.$/,"");

export type SupplierRouting = "essilor" | "essilor_provisorio" | "zeiss" | "outro_laboratorio" | "interno";
/** No laboratory assignment is changed by this temporary routing rule. */
export function supplierRouting(lab:{id?:string|null;code?:string|null;name?:string|null}):SupplierRouting {
  if([INTERNAL_ASSEMBLY_CODE,INTERNAL_MAINTENANCE_CODE].includes(lab.code??""))return "interno";
  if(lab.code===PENDING_LABORATORY_CODE||(!lab.id&&!lab.code&&!lab.name))return "essilor_provisorio";
  const name=normalizeSupplierText(`${lab.code??""} ${lab.name??""}`);
  if(name.includes("zeiss"))return "zeiss";
  return name.includes("essilor")||name.includes("grownoptical")?"essilor":"outro_laboratorio";
}

export type SupplierSnapshot = {
  provider: typeof ESSILOR_PROVIDER | "zeiss";
  query_ref:string;
  account:string;
  collected_at:string;
  supplier_id:string|null;
  ordered_at_raw:string|null;
  expected_delivery_raw:string|null;
  dispatched_at_raw:string|null;
  invoiced_at_raw:string|null;
  invoice_number:string|null;
  shipment_number:string|null;
  observation:string|null;
  last_stage:string|null;
  prescription:{OD?:{lens_description:string|null;fields:{label:string;source_id:string;value:string|null}[]};OE?:{lens_description:string|null;fields:{label:string;source_id:string;value:string|null}[]}};
  frame_measures?: Partial<Record<FrameMeasure, string>>;
  products:{code:string|null;description:string|null;unit:string|null;quantity:string|null}[];
  history:{local:string|null;description:string|null;date_raw:string|null;time_raw:string|null;observation:string|null}[];
};
export const FRAME_MEASURES = ["width", "height", "bridge", "diagonal"] as const;
type FrameMeasure = typeof FRAME_MEASURES[number];
const essilorFrameFields: Record<FrameMeasure, string> = {
  width: "mha", height: "mva", bridge: "ponte", diagonal: "dma",
};
const measurePattern = /^\d{1,3}(?:[.,]\d{1,3})?(?:\s*mm)?$/i;

function essilorFrameMeasures(fields: z.infer<typeof technicalField>[]) {
  const result: SupplierSnapshot["frame_measures"] = {};
  for (const key of FRAME_MEASURES) {
    const matches = fields.filter(field => field.source_id === essilorFrameFields[key]);
    const value = matches.length === 1 ? matches[0].value : null;
    if (value && measurePattern.test(value)) result[key] = value;
  }
  return result;
}

function zeissFrameMeasures(input?: string): SupplierSnapshot["frame_measures"] {
  const parts = input?.split(/\s*[/×x]\s*/i);
  if (parts?.length !== 4 || !parts.every(value => measurePattern.test(value))) return {};
  const [bridge, height, width, diagonal] = parts;
  return { bridge, height, width, diagonal };
}

function zeissEyeMeasure(input: string | undefined, eye: "OD" | "OE") {
  const matches = [...(input ?? "").matchAll(/\b(OD|OE)\s*[:=]?\s*(\d{1,3}(?:[.,]\d{1,3})?(?:\s*mm)?)(?![\d.,])/gi)]
    .filter(match => match[1].toUpperCase() === eye);
  return matches.length === 1 ? matches[0][2] : null;
}

const approvedPrescription = new Set(["longeEsferico","longeCilindrico","longeEixo","adicao","pertoEsferico","dnp","altura","Base","descentracao"].flatMap(key=>[`${key}OD`,`${key}OE`]));
const gradeLabels:Record<string,string>={longeEsferico:"Esférico de longe",longeCilindrico:"Cilíndrico de longe",longeEixo:"Eixo",adicao:"Adição",pertoEsferico:"Esférico de perto",dnp:"DNP",altura:"Altura",Base:"Base",descentracao:"Descentração"};
const money = /[$€£¥]|\b(?:BRL|USD|EUR|pre[cç]os?|valor(?:es)?|custos?|descontos?|subtotal|pagamento|boleto|parcelas?|comiss[aã]o)\b/i;
const zeissFields={product:"Produto",treatment:"Tratamento",frame_dimensions:"Medidas da armação",pupillary_distance:"DNP",fitting_height:"Altura de montagem",frame_material:"Material da armação",frame_shape_and_reference:"Formato e referência",minimum_thickness:"Espessura mínima"} as const;
const zeissGrade=z.string().regex(/^[+−-]?\d+(?:[.,]\d+)?°?$/u).optional();
const zeissEye=z.object({sphere:zeissGrade,cylinder:zeissGrade,axis:zeissGrade,addition:zeissGrade});
const zeissReport=z.object({
  provider:z.literal("zeiss"),query_ref:z.string().regex(/^[A-Za-z0-9-]{1,40}$/),supplier_id:z.string().regex(/^\d{1,40}$/),
  collected_at:z.iso.datetime({offset:true}),
  last_stage:z.string().max(100),expected_delivery_raw:z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/),
  details:z.partialRecord(z.enum(Object.keys(zeissFields) as [keyof typeof zeissFields,...(keyof typeof zeissFields)[]]),z.string().max(180)),
  prescription:z.object({OD:zeissEye.optional(),OE:zeissEye.optional()}),
});
function normalizeZeissReport(input:unknown,expected:{queryRef:string;account:string},now:Date):SupplierSnapshot {
  const parsed=zeissReport.safeParse(input);
  if(!parsed.success)throw new Error("Arquivo técnico ZEISS inválido.");
  const report=parsed.data;
  if(report.query_ref.toUpperCase()!==expected.queryRef.trim().toUpperCase())throw new Error("A referência ZEISS diverge desta OS.");
  if(Date.parse(report.collected_at)>now.getTime()+300000)throw new Error("Coleta com data futura.");
  const prescription:SupplierSnapshot["prescription"]={};
  const keys={sphere:"longeEsferico",cylinder:"longeCilindrico",axis:"longeEixo",addition:"adicao"} as const;
  for(const eye of ["OD","OE"] as const){
    const grades=report.prescription[eye];
    const dnp=zeissEyeMeasure(report.details.pupillary_distance,eye);
    const height=zeissEyeMeasure(report.details.fitting_height,eye);
    if(!grades&&!dnp&&!height)continue;
    prescription[eye]={lens_description:report.details.product??null,fields:Object.entries(keys).flatMap(([key,id])=>{
      const value=grades?.[key as keyof typeof keys];
      return value?[{label:gradeLabels[id],source_id:`${id}${eye}`,value}]:[];
    })};
    if (dnp) prescription[eye].fields.push({label:"DNP",source_id:`dnp${eye}`,value:dnp});
    if (height) prescription[eye].fields.push({label:"Altura",source_id:`altura${eye}`,value:height});
  }
  const frameMeasures=zeissFrameMeasures(report.details.frame_dimensions);
  const snapshot:SupplierSnapshot={
    provider:"zeiss",query_ref:report.query_ref.toUpperCase(),account:expected.account.trim(),collected_at:report.collected_at,
    supplier_id:report.supplier_id,ordered_at_raw:null,expected_delivery_raw:report.expected_delivery_raw,
    dispatched_at_raw:null,invoiced_at_raw:null,invoice_number:null,shipment_number:null,last_stage:report.last_stage,
    observation:Object.entries(report.details).map(([key,value])=>`${zeissFields[key as keyof typeof zeissFields]}: ${value}`).join("\n")||null,
    prescription,...(Object.keys(frameMeasures ?? {}).length ? {frame_measures:frameMeasures} : {}),products:[],history:[],
  };
  if(!snapshot.account||money.test(JSON.stringify(snapshot)))throw new Error("Conta ausente ou conteúdo financeiro no arquivo ZEISS.");
  return snapshot;
}
/** Allowlist only: raw source JSON, requester, prices and payment data are never persisted. */
export function normalizeSupplierReport(input:unknown, expected:{queryRef:string;account:string;orderId?:string}, now=new Date()):SupplierSnapshot {
  if(input&&typeof input==="object"&&"provider" in input&&input.provider==="zeiss")return normalizeZeissReport(input,expected,now);
  const parsed=sourceReport.safeParse(input);
  if(!parsed.success)throw new Error("Arquivo inválido. Use o JSON técnico gerado pelo coletor, sem preços.");
  const report=parsed.data;
  if(expected.orderId&&report.labgold_order_id&&report.labgold_order_id!==expected.orderId)throw new Error("Este arquivo foi coletado para outra OS do Lab Gold.");
  const query=normalizePurchaseOrder(expected.queryRef);
  if(!query||normalizePurchaseOrder(report.requested_order)!==query||normalizePurchaseOrder(report.identity["ordem de compra"])!==query)throw new Error("A ordem de compra do arquivo não corresponde ao pedido informado para esta OS.");
  if(!expected.account.trim()||normalizeSupplierText(expected.account)!==normalizeSupplierText(report.identity.cliente))throw new Error("A conta/loja do fornecedor não corresponde à conta confirmada.");
  if(Date.parse(report.collected_at)>now.getTime()+300000)throw new Error("A data da coleta está no futuro. Confira o relógio do agente.");
  function value(id:string){const fields=report.logistics.filter(f=>f.source_id===id);if(fields.length>1)throw new Error("Campo de logística duplicado no arquivo.");return fields[0]?.value??null;}
  const prescription:SupplierSnapshot["prescription"]={};
  for(const key of ["OD","OE"] as const){const data=report.prescription[key];if(!data)continue;const fields=data.fields.filter(f=>approvedPrescription.has(f.source_id)&&f.source_id.endsWith(key)).map(f=>({source_id:f.source_id,label:gradeLabels[f.source_id.slice(0,-2)],value:f.value??null}));if(new Set(fields.map(f=>f.source_id)).size!==fields.length)throw new Error("Medida de receita duplicada no arquivo.");prescription[key]={lens_description:data.lens_description??null,fields};}
  const invoice=report.steps.find(s=>normalizeSupplierText(s.label)==="nfe"&&s.marked_visited);
  const invoiceNumber=invoice?.details?.match(/^\s*([\d.\/-]+)\s+Conclu[ií]do\s*:/i)?.[1]??report.history.map(h=>h["OBSERVAÇÃO"]?.match(/\bNF(?:e)?\.?\s*:\s*([\d.\/-]+)/i)?.[1]).find(Boolean)??null;
  const stage=[...report.steps].reverse().find(s=>s.marked_visited&&normalizeSupplierText(s.label)!=="nfe");
  const frameMeasures=essilorFrameMeasures(report.frame_measures);
  const result:SupplierSnapshot={provider:ESSILOR_PROVIDER,query_ref:query,account:report.identity.cliente,collected_at:report.collected_at,supplier_id:report.identity["id do pedido"]??null,ordered_at_raw:report.identity.emissao??null,expected_delivery_raw:value("PrevisaoEntrega"),dispatched_at_raw:value("DataSaida"),invoiced_at_raw:value("DataFaturamento"),invoice_number:invoiceNumber,shipment_number:value("Romaneio"),observation:value("Obs"),last_stage:stage?.label??null,prescription,...(Object.keys(frameMeasures ?? {}).length ? {frame_measures:frameMeasures} : {}),products:report.products.map(p=>({code:p["Código"]??null,description:p["Descrição"]??null,unit:p.UN??null,quantity:p["Qtde."]??null})),history:report.history.map(h=>({local:h.LOCAL??null,description:h["DESCRIÇÃO"]??null,date_raw:h.DATA??null,time_raw:h.HORA??null,observation:h["OBSERVAÇÃO"]??null}))};
  if(money.test(JSON.stringify(result)))throw new Error("Conteúdo financeiro detectado. A importação foi bloqueada.");
  return result;
}

export type SupplierSnapshotRecord={id:string;order_id:string;collected_at:string;received_at:string;data:SupplierSnapshot};
export function sameSupplierOrder(a:SupplierSnapshot,b:SupplierSnapshot){
  return a.provider===b.provider && a.query_ref===b.query_ref
    && normalizeSupplierText(a.account)===normalizeSupplierText(b.account)
    && (!a.supplier_id || !b.supplier_id || a.supplier_id===b.supplier_id);
}

export type SupplierOrderSync={agentId:string|null;paused:boolean;job:{id:string;status:string}|null};
export type SupplierOrderData={available:boolean;error?:string;snapshots:SupplierSnapshotRecord[];sync?:SupplierOrderSync};

export type SupplierCandidate={id:string;number:string;external_order_id?:string|null;store_id?:string|null;store_name:string|null;laboratory_id?:string|null;laboratory_code?:string|null;laboratory_name:string;lens_supplier_ref:string|null;lens_arrived_at?:string|null};
/** Confirmed by the operator: a real company OS is the supplier purchase order fallback.
 * Generated service IDs never authorize a supplier lookup, even with a supplier reference. */
export function supplierReference(row:{number:string;external_order_id?:string|null;lens_supplier_ref?:string|null}){
  const orderNumber=visibleOrderNumber(row).trim();
  const hasOrderNumber=Boolean(orderNumber)&&!AUTO_NUMBER.test(orderNumber.toUpperCase());
  if(!hasOrderNumber)return {hasOrderNumber:false,orderNumber,queryRef:null,source:null};
  const explicit=row.lens_supplier_ref?.trim();
  return {hasOrderNumber:true,orderNumber,queryRef:normalizePurchaseOrder(explicit||orderNumber),source:explicit?"supplier_ref" as const:"os_number" as const};
}
export function candidateRouting(row:SupplierCandidate){return supplierRouting({id:row.laboratory_id,code:row.laboratory_code,name:row.laboratory_name});}
export const candidateStoreKey=(row:SupplierCandidate)=>row.store_id??"sem_loja";
export function createSupplierManifest(rows:SupplierCandidate[],input:{account:string;storeKey:string}){
  if(!input.account.trim()||!input.storeKey)throw new Error("Selecione a loja e confirme a conta no portal Essilor.");
  const candidates=rows.filter(row=>candidateStoreKey(row)===input.storeKey&&!row.lens_arrived_at&&["essilor","essilor_provisorio"].includes(candidateRouting(row)));
  const withOS=candidates.map(row=>({row,ref:supplierReference(row)})).filter(item=>item.ref.hasOrderNumber);
  const ready=withOS.filter(item=>/^\d{1,20}$/.test(item.ref.queryRef??""));
  if(!ready.length)throw new Error("Nenhum serviço com OS e referência numérica válida neste filtro. Serviços sem OS não são pesquisados.");
  return {version:2,provider:ESSILOR_PROVIDER,created_at:new Date().toISOString(),supplier_account:input.account.trim(),orders:ready.map(({row,ref})=>({order_id:row.id,order_number:ref.orderNumber,query_ref:ref.queryRef!,reference_source:ref.source!,routing:candidateRouting(row)})),without_os:candidates.length-withOS.length,using_os:ready.filter(item=>item.ref.source==="os_number").length,unsupported_reference:withOS.length-ready.length};
}
