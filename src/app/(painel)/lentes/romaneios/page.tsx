import Link from "next/link";
import { requireProfile } from "@/server/session";
import { zonedYmd, addDays } from "@/lib/domain/calendar";

type Shipment = {manifest:string; id:string; ref:string; matched:boolean; checked:string};
export default async function Romaneios({searchParams}:{searchParams:Promise<{dia?:string}>}){
 const {role,supabase}=await requireProfile();
 if(!["admin","gestor","montador"].includes(role))return <p>Sem acesso.</p>;
 const today=zonedYmd(new Date());
 const requested=(await searchParams).dia;
 const date=requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested<=today ? requested : today;
 const {data,error}=await supabase.rpc("grown_dispatch_day",{p_day:date});
 const rows=(data??[]) as Shipment[];
 const groups=[...new Set(rows.map(r=>r.manifest))];
 const stamp=(value:string)=>new Date(value).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"});
 return <div className="mx-auto grid w-full max-w-5xl gap-5 p-4">
   <Link className="text-sm text-[var(--link)]" href="/lentes">← Lentes</Link>
   <header><h1 className="text-2xl font-bold">Romaneios Grow</h1><p className="text-sm text-[var(--muted)]">Gold Finger Cruzeiro · Expedição em {date.split("-").reverse().join("/")}</p></header>
   <form className="flex flex-wrap items-end gap-3">
    <label className="grid gap-1 text-sm">Data de expedição<input className="rounded-lg border bg-[var(--surface)] p-2" type="date" name="dia" required defaultValue={date} key={date} max={today}/></label>
    <button className="rounded-lg bg-[var(--accent)] px-4 py-2 text-[var(--on-accent)]">Consultar</button>
    <Link className="p-2 text-[var(--link)]" href="/lentes/romaneios">Hoje</Link>
    <Link className="p-2 text-[var(--link)]" href={"/lentes/romaneios?dia="+addDays(today,-1)}>Ontem</Link>
   </form>
   <p className="text-sm">A lista mostra os pedidos identificados na Grow. A expedição não confirma o recebimento. Confira os itens sem vínculo antes de dar baixa.</p>
   {error?<p role="alert">Não foi possível consultar os romaneios.</p>:!rows.length?<p className="rounded-xl border p-5">Nenhum pedido importado para esta data. Pode haver expedições ainda não consultadas.</p>:<>
   <p className="font-semibold">{rows.length} pedidos · {rows.filter(r=>!r.matched).length} sem vínculo confirmado</p>
   {groups.map(group=>{
    const items=rows.filter(r=>r.manifest===group);
    return <section key={group} className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)]">
     <h2 className="bg-[var(--surface-secondary)] p-4 font-semibold">Romaneio {group} · {items.length} {items.length===1?"pedido":"pedidos"}</h2>
     {items.map(item=><div className="grid gap-1 border-t border-[var(--line)] p-4 sm:grid-cols-3" key={item.id}>
      <div><b>OC {item.ref||"não informada"}</b><p className="text-sm">ID Grow {item.id}</p></div>
      <span className={item.matched?"text-[var(--ok)]":"font-semibold text-[var(--warning)]"}>{item.matched?"Vínculo confirmado":"Conferir vínculo com a OS"}</span>
      <span className="text-sm text-[var(--muted)]">Consulta em {stamp(item.checked)}</span>
     </div>)}
    </section>;
   })}
   </>}
 </div>;
}
