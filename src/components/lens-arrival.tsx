"use client";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { quickMoveOrders } from "@/server/quick-actions";
import { Button,Feedback } from "./ui";
export function LensArrival({orderId,className}:{orderId:string;className?:string}) {
 const router=useRouter();const[pending,start]=useTransition();const[error,setError]=useState<string|null>(null);const[done,setDone]=useState(false);
 return <div className="grid gap-1">{done?<Link href="/montagem" className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--link)]">Abrir na bancada</Link>:<Button variant="secondary" type="button" title="Registrar chegada e mandar direto para montagem" className={className} disabled={pending} onClick={()=>{if(pending)return;start(async()=>{try{const result=await quickMoveOrders([orderId],"aguardando_montagem","Lentes recebidas e encaminhadas à bancada");if(!result.ok){setError(result.message);return;}setError(null);setDone(!result.results[0]?.waitingFrame);toast.success(result.results[0]?.waitingFrame?"Lentes recebidas. VTA: aguardando armação do cliente.":result.results[0]?.started?"Lentes recebidas. OS foi para montagem.":"Lentes recebidas. OS enviada à bancada de montagem.");router.refresh();}catch{setError("Não foi possível registrar a chegada. Tente novamente.");}});}}><Check size={16} aria-hidden/>{pending?"Enviando…":"Chegou"}</Button>}<Feedback error={error}/></div>;
}
