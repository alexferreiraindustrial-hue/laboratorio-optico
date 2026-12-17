import type {SupabaseClient} from "@supabase/supabase-js";
import type {SupplierOrderData, SupplierSnapshotRecord} from "@/lib/domain/supplier-orders";
import type {SupplierPosition} from "@/lib/domain/lens-progress";

export async function loadSupplierPositions(supabase:SupabaseClient,orderIds:string[]){
  if (!orderIds.length) return new Map<string,SupplierPosition>();
  const {data} = await supabase.rpc("supplier_positions",{p_order_ids:orderIds});
  const rows = (data??[]) as {order_id:string;stage:string|null;collected_at:string}[];
  const positions = new Map<string,SupplierPosition>(rows.map(row => [row.order_id,{stage:row.stage,collectedAt:row.collected_at}]));
  // Expedição e última movimentação da mesma consulta. Se falhar, fica a etapa, sem inventar "em percurso".
  const groups = Array.from({length:Math.ceil(rows.length/60)},(_,i) => rows.slice(i*60,i*60+60));
  await Promise.all(groups.map(async group => {
    const {data:details} = await supabase.from("supplier_order_snapshots")
      .select("order_id,collected_at,step:data->history->-1->>description,dispatched_at:data->>dispatched_at_raw")
      .in("order_id",group.map(row => row.order_id)).in("collected_at",[...new Set(group.map(row => row.collected_at))]);
    for (const detail of (details??[]) as unknown as {order_id:string;collected_at:string;step:string|null;dispatched_at:string|null}[]) {
      const position = positions.get(detail.order_id);
      if (position && Date.parse(position.collectedAt) === Date.parse(detail.collected_at)) {
        position.step = detail.step || null;
        position.dispatchedAt = detail.dispatched_at || null;
      }
    }
  }));
  return positions;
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
