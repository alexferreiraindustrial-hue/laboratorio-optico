"use server";

import {revalidatePath} from "next/cache";
import {z} from "zod";
import {normalizeSupplierReport} from "@/lib/domain/supplier-orders";
import type {ActionResult} from "@/lib/types";
import {requireProfile} from "./session";

export async function importSupplierReport(input:{orderId:string;queryRef:string;account:string;json:string;confirmed:boolean}):Promise<ActionResult>{
  const {supabase,role}=await requireProfile();
  if(!["admin","gestor","montador"].includes(role))return {ok:false,message:"Sem permissão para importar dados do fornecedor."};
  const parsed=z.object({orderId:z.uuid(),queryRef:z.string().trim().min(1).max(80),account:z.string().trim().min(1).max(2000),json:z.string().min(2).max(250000),confirmed:z.literal(true)}).safeParse(input);
  if(!parsed.success)return {ok:false,message:"Informe a ordem de compra, a conta e confirme a correspondência com esta OS. O arquivo deve ter até 250 KB."};
  let snapshot;
  try{snapshot=normalizeSupplierReport(JSON.parse(parsed.data.json),{queryRef:parsed.data.queryRef,account:parsed.data.account,orderId:parsed.data.orderId});}
  catch(error){return {ok:false,message:error instanceof SyntaxError?"O arquivo não contém JSON válido.":error instanceof Error?error.message:"Arquivo não reconhecido."};}
  const {data,error}=await supabase.rpc("receive_supplier_snapshot",{p_order_id:parsed.data.orderId,p_data:snapshot});
  if(error)return {ok:false,message:["42883","42P01","PGRST202","PGRST205"].includes(error.code)?"A estrutura da integração ainda precisa ser ativada.":error.code==="P0001"?error.message:"Não foi possível receber o pedido. Nenhum dado da OS foi alterado."};
  for(const path of ["/lentes","/lentes/fornecedores",`/laboratorio/${input.orderId}`,`/montagem/${input.orderId}`])revalidatePath(path);
  return {ok:true,id:String(data),message:"Consulta do fornecedor registrada. Cadastro, receita interna e posição da OS preservados."};
}
