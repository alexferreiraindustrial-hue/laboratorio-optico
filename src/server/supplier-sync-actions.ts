"use server";
import {z} from "zod";
import {revalidatePath} from "next/cache";
import type {ActionResult} from "@/lib/types";
import {requireProfile} from "./session";
import {loadSupplierSync} from "./supplier-sync";
function safeError(error:{code?:string;message:string}){return error.code==="P0001"?error.message:error.code==="23505"?"Já existe um robô vinculado a essa loja. Pause o anterior antes de substituí-lo.":"Não foi possível atualizar a conexão do robô.";}
export async function refreshSupplierSync(){await requireProfile();return loadSupplierSync();}
export async function supplierOrderSyncStatus(orderId:string,provider:"essilor-grown"|"zeiss"="essilor-grown"){
 const {supabase}=await requireProfile();if(!z.uuid().safeParse(orderId).success)return null;
 const {data,error}=await supabase.from("supplier_sync_jobs").select("id,status").eq("order_id",orderId).eq("provider",provider).order("created_at",{ascending:false}).limit(1).maybeSingle();
 if(error)throw new Error("Não foi possível conferir a consulta.");return data as {id:string;status:string}|null;
}
export async function registerSupplierAgent(input:{name:string;storeId:string;account:string;fingerprint:string;provider?:"essilor-grown"|"zeiss"}):Promise<ActionResult>{
 const {supabase,role}=await requireProfile();if(!["admin","gestor"].includes(role))return {ok:false,message:"Somente gestor pode vincular um robô."};
 const parsed=z.object({provider:z.enum(["essilor-grown","zeiss"]).default("essilor-grown"),name:z.string().trim().min(1).max(80),storeId:z.uuid(),account:z.string().trim().min(1).max(200),fingerprint:z.string().trim().regex(/^[a-f0-9]{64}$/)}).safeParse(input);
 if(!parsed.success)return {ok:false,message:"Confira loja, conta, nome e impressão digital de 64 caracteres."};
 const {data,error}=await supabase.rpc(parsed.data.provider==="zeiss"?"register_zeiss_supplier_agent":"register_supplier_agent",{p_name:parsed.data.name,p_store_id:parsed.data.storeId,p_account:parsed.data.account,p_hash:parsed.data.fingerprint});
 if(error)return {ok:false,message:safeError(error)};revalidatePath("/lentes/fornecedores");return {ok:true,id:String(data),message:"Robô vinculado e pausado. Faça o login no navegador do robô antes de liberá-lo."};
}
export async function pauseSupplierAgent(id:string,paused:boolean):Promise<ActionResult>{
 const {supabase,role}=await requireProfile();if(!["admin","gestor"].includes(role)||!z.uuid().safeParse(id).success||typeof paused!=="boolean")return {ok:false,message:"Sem permissão para alterar o robô."};
 const {error}=await supabase.rpc("set_supplier_agent_paused",{p_agent_id:id,p_paused:paused});if(error)return {ok:false,message:safeError(error)};revalidatePath("/lentes/fornecedores");return {ok:true,message:paused?"Robô pausado. A consulta em andamento pode terminar.":"Robô liberado. As consultas seguem uma por vez."};
}
export async function setSupplierAgentAuto(id:string,auto:boolean):Promise<ActionResult>{
 const {supabase,role}=await requireProfile();if(!["admin","gestor"].includes(role)||!z.uuid().safeParse(id).success||typeof auto!=="boolean")return {ok:false,message:"Sem permissão para alterar o robô."};
 const {error}=await supabase.rpc("set_supplier_agent_auto",{p_agent_id:id,p_auto:auto});if(error)return {ok:false,message:safeError(error)};revalidatePath("/lentes/fornecedores");return {ok:true,message:auto?"Automático ligado: o robô consulta a lista a cada 4 horas, das 7h às 20h.":"Automático desligado: o robô só consulta quando alguém pedir."};
}
export async function enqueueSupplierSync(id:string,orderId?:string):Promise<ActionResult & {queued?:number}>{
 const {supabase,role}=await requireProfile();if(!["admin","gestor","montador"].includes(role)||!z.uuid().safeParse(id).success||(orderId!==undefined&&!z.uuid().safeParse(orderId).success))return {ok:false,message:"Sem permissão para sincronizar."};
 const {data,error}=await supabase.rpc("enqueue_supplier_sync",{p_agent_id:id,p_order_id:orderId??null});if(error)return {ok:false,message:safeError(error)};
 const result=data as {batch_id:string;queued:number;paused:boolean};revalidatePath("/lentes/fornecedores");return {ok:true,id:result.batch_id,queued:result.queued,message:result.queued?`${result.queued} pedidos na fila.${result.paused?" O robô está pausado: confira o login antes de liberá-lo.":" Serão consultados um por vez, com pausa mínima de 5 segundos."}`:orderId?"A consulta exige uma OS aguardando lentes, com laboratório vinculado. Confira também se já está na fila ou foi consultada nos últimos 5 segundos.":"Nenhum pedido novo para consultar: confira loja, laboratório, OS e consultas dos últimos 30 minutos."};
}
export async function revokeSupplierAgent(id:string):Promise<ActionResult>{
 const {supabase,role}=await requireProfile();if(!["admin","gestor"].includes(role)||!z.uuid().safeParse(id).success)return {ok:false,message:"Sem permissão para desvincular."};
 const {error}=await supabase.rpc("revoke_supplier_agent",{p_agent_id:id});if(error)return {ok:false,message:safeError(error)};revalidatePath("/lentes/fornecedores");return {ok:true,message:"Acesso do robô revogado e consultas pendentes canceladas. Serviços e consultas anteriores preservados."};
}
