"use client";
import {useEffect,useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {RefreshCw} from "lucide-react";
import type {SupplierOrderSync} from "@/lib/domain/supplier-orders";
import {SYNC_JOB_LABEL} from "@/lib/domain/supplier-sync";
import {enqueueSupplierSync,supplierOrderSyncStatus} from "@/server/supplier-sync-actions";
import {Button,Feedback} from "./ui";
export function SupplierSingleSync({orderId,initial,provider="essilor-grown"}:{orderId:string;initial:SupplierOrderSync;provider?:"essilor-grown"|"zeiss"}){
 const router=useRouter();const[job,setJob]=useState(initial.job);const[pending,start]=useTransition();const[error,setError]=useState<string|null>(null);const[message,setMessage]=useState<string|null>(null);
 const active=Boolean(job&&["pending","running"].includes(job.status));
 useEffect(()=>{if(!active)return;let stopped=false;let timer:ReturnType<typeof setTimeout>;const tick=async()=>{if(!stopped&&document.visibilityState==="visible"){try{const result=await supplierOrderSyncStatus(orderId,provider);if(!stopped&&result){setJob(result);if(!["pending","running"].includes(result.status)){router.refresh();return;}}}catch{if(!stopped)setError("Não foi possível conferir o progresso. Atualize antes de repetir.");}}if(!stopped)timer=setTimeout(tick,5000);};timer=setTimeout(tick,5000);return()=>{stopped=true;clearTimeout(timer);};},[active,orderId,provider,router]);
 return <div className="mt-4 border-t border-[var(--line)] pt-3"><div className="flex flex-wrap items-center gap-3"><Button type="button" variant="secondary" disabled={pending||active||!initial.agentId} onClick={()=>start(async()=>{setError(null);setMessage(null);try{const result=await enqueueSupplierSync(initial.agentId!,orderId);if(!result.ok){setError(result.message);return;}setMessage(result.message??"Consulta na fila.");if(result.queued)setJob({id:"pending",status:"pending"});else{const current=await supplierOrderSyncStatus(orderId,provider);if(current)setJob(current);}router.refresh();}catch{setError("Falha na conexão. Confira antes de repetir a consulta.");}})}><RefreshCw size={16}/>{pending?"Preparando…":active?"Consulta em andamento":provider==="zeiss"?"Consultar esta OS na ZEISS":"Consultar esta OS"}</Button>{job&&<span className="text-xs text-[var(--muted)]">{SYNC_JOB_LABEL[job.status]??"Conferir consulta"}</span>}</div>{!initial.agentId&&<p className="mt-2 text-xs text-[var(--muted)]">Vincule o robô à loja deste serviço para habilitar a consulta individual.</p>}<div className="mt-2"><Feedback error={error} message={message}/></div></div>;
}
