import type {SupabaseClient} from "@supabase/supabase-js";
import type {SupplierOrderData, SupplierSnapshotRecord} from "@/lib/domain/supplier-orders";

export async function loadSupplierOrder(supabase:SupabaseClient,orderId:string):Promise<SupplierOrderData>{
  const {data,error}=await supabase.from("supplier_order_snapshots").select("id,order_id,collected_at,received_at,data").eq("order_id",orderId).order("collected_at",{ascending:false}).limit(10);
  if(error)return {available:false,error:["42P01","PGRST205"].includes(error.code)?"A integração aguarda ativação da estrutura de dados.":"Não foi possível consultar o histórico do fornecedor. Tente novamente.",snapshots:[]};
  return {available:true,snapshots:(data??[]) as SupplierSnapshotRecord[]};
}
