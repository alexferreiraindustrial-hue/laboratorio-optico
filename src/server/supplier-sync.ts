import type {SupplierAgent,SupplierSyncBatch,SupplierSyncData,SupplierSyncJob} from "@/lib/domain/supplier-sync";
import {requireProfile} from "./session";
export async function loadSupplierSync():Promise<SupplierSyncData>{
 const {supabase}=await requireProfile();
 const [agents,stores,batches]=await Promise.all([
  supabase.from("supplier_agents").select("id,name,provider,store_id,account_label,active,paused,phase,last_error_code,last_seen_at,blocked_until,auto_sync,last_auto_at").eq("active",true).order("created_at",{ascending:false}).limit(20),
  supabase.from("stores").select("id,trade_name").eq("active",true).order("trade_name"),
  supabase.from("supplier_sync_batches").select("id,agent_id,created_at").order("created_at",{ascending:false}).limit(5),
 ]);
 if(agents.error||batches.error||stores.error)return {available:false,error:"A conexão do robô ainda não está disponível. A recepção manual continua funcionando.",agents:[],stores:stores.data??[],batches:[]};
 const ids=(batches.data??[]).map(b=>b.id);const jobs=ids.length?await supabase.from("supplier_sync_jobs").select("id,order_id,batch_id,query_ref,status,error_code,completed_at").in("batch_id",ids).order("created_at"): {data:[],error:null};
 if(jobs.error)return {available:false,error:"Não foi possível conferir o progresso. Atualize antes de iniciar outra sincronização.",agents:[],stores:stores.data??[],batches:[]};
 return {available:true,agents:(agents.data??[]) as SupplierAgent[],stores:stores.data??[],batches:(batches.data??[]).map(b=>({...b,jobs:(jobs.data??[]).filter(j=>j.batch_id===b.id) as SupplierSyncJob[]})) as SupplierSyncBatch[]};
}
