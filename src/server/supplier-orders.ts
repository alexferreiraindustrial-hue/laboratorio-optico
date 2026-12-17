import type {SupabaseClient} from "@supabase/supabase-js";
import type {SupplierOrderData, SupplierSnapshotRecord} from "@/lib/domain/supplier-orders";

export async function loadSupplierPositions(supabase:SupabaseClient,orderIds:string[]){
  if (!orderIds.length) return new Map<string,{stage:string|null;collectedAt:string}>();
  const {data} = await supabase.rpc("supplier_positions",{p_order_ids:orderIds});
  const rows = (data??[]) as {order_id:string;stage:string|null;collected_at:string}[];
  return new Map(rows.map(row => [row.order_id,{stage:row.stage,collectedAt:row.collected_at}]));
}

export async function loadSupplierOrder(supabase:SupabaseClient,orderId:string,storeId?:string|null,provider:"essilor-grown"|"zeiss"="essilor-grown"):Promise<SupplierOrderData>{
  const {data,error}=await supabase.from("supplier_order_snapshots").select("id,order_id,collected_at,received_at,data").eq("order_id",orderId).order("collected_at",{ascending:false}).limit(10);
  if(error)return {available:false,error:["42P01","PGRST205"].includes(error.code)?"A integração aguarda ativação da estrutura de dados.":"Não foi possível consultar o histórico do fornecedor. Tente novamente.",snapshots:[]};
  // OS sem loja: o banco só aceita a consulta quando há uma única loja ativa.
  const agents=supabase.from("supplier_agents").select("id,paused").eq("provider",provider).eq("active",true);
  const agent=await (storeId?agents.eq("store_id",storeId):agents).limit(1).maybeSingle();
  const job=await supabase.from("supplier_sync_jobs").select("id,status").eq("order_id",orderId).eq("provider",provider).order("created_at",{ascending:false}).limit(1).maybeSingle();
  return {available:true,snapshots:(data??[]) as SupplierSnapshotRecord[],sync:agent.error||job.error?undefined:{agentId:agent.data?.id??null,paused:agent.data?.paused??true,job:job.data??null}};
}
