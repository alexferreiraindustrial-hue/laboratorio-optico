import {createClient,type SupabaseClient} from "@supabase/supabase-js";
import {z} from "zod";
import {supabaseUrl,supabaseAnonKey} from "@/lib/env";
import {normalizeSupplierReport} from "@/lib/domain/supplier-orders";
const phase=z.enum(["browser_open","needs_auth","needs_review","rate_limited","paused","working"]);
const payload=z.discriminatedUnion("action",[
 z.object({action:z.literal("dispatch"),rows:z.array(z.object({ship_day:z.iso.date(),manifest:z.string().regex(/^\d{1,25}$/),supplier_id:z.string().regex(/^\d{1,25}$/),reference:z.string().max(80)})).max(100)}),
 z.object({action:z.literal("claim")}),
 z.object({action:z.literal("heartbeat"),phase,job_id:z.uuid().optional(),lease_id:z.uuid().optional()}),
 z.object({action:z.literal("result"),job_id:z.uuid(),lease_id:z.uuid(),outcome:z.enum(["found","inconclusive","needs_auth","rate_limited"]),report:z.unknown().optional(),retry_after:z.number().int().min(0).max(2147483647).optional(),error_code:z.enum(["unsafe_payload","order_changed","account_mismatch","navigation_unconfirmed","rate_limited","needs_auth"]).optional()}),
]);
function response(body:unknown,status=200){return Response.json(body,{status,headers:{"Cache-Control":"no-store","Vary":"Authorization"}});}
async function readBody(request:Request){
 const reader=request.body?.getReader();if(!reader)throw new Error("body");
 const chunks:Uint8Array[]=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>300000){await reader.cancel();throw new Error("size");}chunks.push(value);}
 const all=new Uint8Array(size);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.byteLength;}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));
}
export async function supplierAgentResponse(request:Request,client?:SupabaseClient):Promise<Response>{
 const token=request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 if(!token)return response({ok:false,code:"unauthorized"},401);
 if(!request.headers.get("content-type")?.startsWith("application/json"))return response({ok:false,code:"invalid_content_type"},415);
 let input:z.infer<typeof payload>;
 try{input=payload.parse(await readBody(request));}catch{return response({ok:false,code:"invalid_payload"},400);}
 const db=client??createClient(supabaseUrl(),supabaseAnonKey(),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 try{
  let data;let error;
  if(input.action==="claim")({data,error}=await db.rpc("claim_supplier_job",{p_token:token}));
  else if(input.action==="dispatch")({data,error}=await db.rpc("grown_dispatch_import",{p_token:token,p_rows:input.rows}));
  else if(input.action==="heartbeat"){
   if(Boolean(input.job_id)!==Boolean(input.lease_id))return response({ok:false,code:"invalid_lease"},400);
   ({data,error}=await db.rpc("supplier_agent_heartbeat",{p_token:token,p_phase:input.phase,p_job_id:input.job_id??null,p_lease_id:input.lease_id??null}));
  }else{
   let snapshot=null;let outcome=input.outcome;let errorCode=input.error_code??null;
   if(outcome==="found"){
    const context=await db.rpc("supplier_job_context",{p_token:token,p_job_id:input.job_id,p_lease_id:input.lease_id});
    if(context.error)return response({ok:false,code:"invalid_agent_or_lease"},409);
    const expected=context.data as {order_id:string;query_ref:string;account:string;provider?:"essilor-grown"|"zeiss";completed?:boolean};
    if(expected.completed)return response({ok:true,duplicate:true});
    try{const normalized=normalizeSupplierReport(input.report,{orderId:expected.order_id,queryRef:expected.query_ref,account:expected.account});if(normalized.provider!==(expected.provider??"essilor-grown"))throw new Error("Fornecedor divergente.");snapshot=normalized;}
    catch{outcome="inconclusive";errorCode="unsafe_payload";}
   }
   ({data,error}=await db.rpc("finish_supplier_job",{p_token:token,p_job_id:input.job_id,p_lease_id:input.lease_id,p_outcome:outcome,p_data:snapshot,p_retry_after:input.retry_after??null,p_error_code:errorCode}));
  }
  if(error)return response({ok:false,code:error.message==="Agente inválido."?"unauthorized":"agent_request_rejected"},error.message==="Agente inválido."?401:409);
  return response({ok:true,...data});
 }catch{return response({ok:false,code:"temporarily_unavailable"},503);}
}
