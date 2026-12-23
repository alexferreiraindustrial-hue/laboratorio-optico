"use client";
import { countsLabTime, labTimeLabel } from "@/lib/domain/assistance";
import { OrderReminder } from "./acompanhamento";
import {sellerFilterNames} from "@/lib/domain/seller-filters";
import { Check, MoreHorizontal, PackageOpen, Printer, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { addDays, zonedYmd } from "@/lib/domain/calendar";
import {waitingForFrame,FRAME_LABEL} from "@/lib/domain/operations";
import {OrderOperationsEditor} from "./order-operations";
import { LENS_RISK, lensRisk, type LensRisk } from "@/lib/domain/flow";
import { lensPriority, sortLensPriority } from "@/lib/domain/lens-priority";
import { visibleOrderNumber } from "@/lib/domain/orders";
import { dueDeltaLabel } from "@/lib/domain/urgency";
import { formatDateTime } from "@/lib/format";
import { updateLensForecast } from "@/server/flow-actions";
import { quickMoveOrders } from "@/server/quick-actions";
import { receiveOrderFrame } from "@/server/operations-actions";
import type { LensQueueRow } from "@/server/flow";
import { LensArrival } from "./lens-arrival";
import { OrderLaboratory } from "./order-laboratory";
import { LensProgressBar } from "./supplier-position-chip";
import { inTransit } from "@/lib/domain/lens-progress";
import { cn } from "@/lib/utils";
import { Button, Feedback, Field, Input } from "./ui";
export type LensLane = "laboratorio" | "percurso" | "armacao";
const laneOf = (row: LensQueueRow): LensLane => (waitingForFrame(row) ? "armacao" : inTransit(row.supplier_position) ? "percurso" : "laboratorio");
const labOf = (row: LensQueueRow) => row.laboratory_name || "Sem laboratório";
const laneHref = (lane: LensLane) => (lane === "laboratorio" ? "/lentes" : `/lentes?ver=${lane}`);
const EMPTY: Record<LensLane, string> = { laboratorio: "Nenhuma lente sendo feita no laboratório neste filtro.", percurso: "Nenhuma lente em percurso agora. Assim que o laboratório expedir, ela aparece aqui.", armacao: "Nenhuma lente esperando a armação do cliente." };
/** Colunas da lista larga; em espaço estreito cada OS vira um bloco de duas colunas. */
const GRID = "grid items-center gap-x-3 gap-y-2 px-4 @4xl:gap-x-4 @4xl:px-5 @4xl:grid-cols-[28px_minmax(0,1.5fr)_minmax(0,.7fr)_minmax(0,1.1fr)_minmax(0,1.3fr)_208px]";
const PILL = "inline-flex min-h-11 md:h-11 md:min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 !text-sm font-semibold text-[var(--link)] hover:bg-[var(--accent-soft)]";
const CHIP = { late: "bg-[var(--danger-soft)] text-[var(--danger)]", soon: "bg-[var(--warning-soft)] text-[var(--warning)]", ok: "bg-[var(--ok-soft)] text-[var(--ok)]", none: "bg-[var(--surface-secondary)] text-[var(--muted)]" };
const dayMonth = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/** O que a pessoa precisa saber do prazo, em poucas palavras. */
function deadlineChip(row: LensQueueRow, now: Date): { text: string; tone: keyof typeof CHIP; lensDate?: boolean } {
  if (waitingForFrame(row)) return { text: "Só falta a armação", tone: "soon" };
  if (countsLabTime(row)) return { text: labTimeLabel(row.entered_at, null, now), tone: "none" };
  // "Urgente" já aparece ao lado do nome; aqui a cor mostra só o prazo.
  const { level, label } = lensPriority({ ...row, priority: "normal" }, now);
  if (!row.due_at) return { text: label, tone: level === "critical" ? "late" : level === "soon" ? "soon" : "none" };
  const { risk } = lensRisk({ dueAt: row.due_at, lensExpectedAt: row.lens_expected_at, now });
  if (level !== "late" && risk === "vai_atrasar" && row.lens_expected_at) return { text: `Lente chega ${dayMonth.format(new Date(row.lens_expected_at))}`, tone: "late", lensDate: true };
  return { text: dueDeltaLabel(row.due_at, now, "aguardando_lentes"), tone: level === "late" || level === "critical" ? "late" : level === "soon" || level === "attention" ? "soon" : "ok" };
}

const ymd = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Sao_Paulo"});

/** VTA: o cliente trouxe a armação. Com a lente já recebida, a OS vai direto para montagem. */
function FrameArrived({orderId}:{orderId:string}){
 const router=useRouter();const[pending,start]=useTransition();
 return <Button variant="secondary" type="button" className={PILL} disabled={pending} title="O cliente trouxe a armação: mandar para montagem" onClick={()=>{if(pending)return;start(async()=>{try{const result=await receiveOrderFrame(orderId,null);if(result.ok)toast.success(result.message);else toast.error(result.message);router.refresh();}catch{toast.error("Não foi possível registrar. Confira a conexão.");}});}}><Check size={16} aria-hidden/>{pending?"Salvando…":"Armação chegou"}</Button>;
}

function LensLine({row,now,selected,onToggle,canEdit,canRelease,disabled}:{row:LensQueueRow;now:Date;selected:boolean;onToggle:()=>void;canEdit:boolean;canRelease:boolean;disabled:boolean}) {
 const router=useRouter(); const priority=lensPriority(row,now); const chip=deadlineChip(row,now);
 const risk=lensRisk({dueAt:row.due_at,lensExpectedAt:row.lens_expected_at,now});
 const vta=waitingForFrame(row);
 const tracksLabTime=countsLabTime(row);
 // Cobrar o laboratório: a data que ele prometeu já passou.
 const overdue=!vta&&risk.risk==="lente_atrasada";
 const [expanded,setExpanded]=useState(false);
 const [pending,start]=useTransition();const[error,setError]=useState<string|null>(null);const[message,setMessage]=useState<string|null>(null);
 const panelId=`lens-edit-${row.id}`;
 return <li className="border-t border-[var(--line)]" data-os-id={row.id} data-urgency={priority.level}>
  <div className={cn(GRID,"grid-cols-[28px_minmax(0,1fr)_minmax(0,auto)] py-2.5 hover:bg-[var(--background)]",selected&&"bg-[var(--accent-soft)] hover:bg-[var(--accent-soft)]")}>
   <label className="flex min-h-11 items-center"><input type="checkbox" checked={selected} disabled={disabled} onChange={onToggle} aria-label={`Selecionar OS ${visibleOrderNumber(row)}`} className="h-5 !min-h-0 w-5 accent-[var(--accent)]"/></label>
   <Link href={`${laneHref(laneOf(row))}${laneOf(row)==="laboratorio"?"?":"&"}os=${row.id}`} scroll={false} className="block min-w-0 py-1 hover:underline" title={`Abrir OS ${visibleOrderNumber(row)} — ${row.client_name}`}>
    <span className="block break-words text-[15px] font-semibold leading-snug text-[var(--ink)]">{row.client_name}</span>
    <span className="block text-[13px] text-[var(--muted)]">OS {visibleOrderNumber(row)} · {row.seller_name||"Sem vendedora"}<span className="@4xl:hidden"> · {row.laboratory_name||"Laboratório não informado"}</span></span>
    {row.priority==="critica"||row.frame_state&&row.frame_state!=="unknown"?<span className="block text-xs"><b className="font-semibold text-[var(--danger)]">{row.priority==="critica"?"Urgente":""}</b><span className="text-[var(--muted)]">{row.priority==="critica"&&row.frame_state&&row.frame_state!=="unknown"?" · ":""}{row.frame_state&&row.frame_state!=="unknown"?FRAME_LABEL[row.frame_state]:""}</span></span>:null}
   </Link>
   <p className="hidden min-w-0 break-words text-sm @4xl:block">{row.laboratory_name||"Não informado"}</p>
   <div className="flex min-w-0 flex-col items-end gap-1 text-right text-sm @4xl:items-start @4xl:text-left"><span className="tabular">{row.due_at?formatDateTime(row.due_at):tracksLabTime?"Assistência":"Sem prazo"}</span><span title={priority.label} className={cn("rounded-2xl px-2.5 py-0.5 text-xs font-semibold leading-snug",CHIP[chip.tone])}>{chip.text}</span></div>
   <div className="col-[2/-1] min-w-0 text-[13px] @xl:col-[2/3] @4xl:col-auto">{vta?<p>Lente recebida</p>:<><LensProgressBar position={row.supplier_position}/>{chip.lensDate?null:<p className={overdue?"mt-1 font-semibold text-[var(--danger)]":"mt-1 text-[var(--muted)]"}>{row.lens_expected_at?`${overdue?"Devia ter chegado":"Chega"} ${formatDateTime(row.lens_expected_at)}`:"Sem previsão de chegada"}</p>}</>}</div>
   <div className="col-[2/-1] flex items-center gap-1.5 @xl:col-[3/4] @xl:justify-end @4xl:col-auto">{canRelease&&!vta&&<LensArrival orderId={row.id} className={PILL}/>}{canRelease&&vta&&<FrameArrived orderId={row.id}/>}<button type="button" aria-expanded={expanded} aria-controls={panelId} aria-label={`${expanded?"Fechar":canEdit?"Editar e ver mais":"Ver mais"} da OS ${visibleOrderNumber(row)}`} title={expanded?"Fechar":canEdit?"Editar e ver mais":"Ver mais"} onClick={()=>setExpanded(value=>!value)} className={cn(PILL,"w-11 shrink-0 !px-0",expanded&&"bg-[var(--accent-soft)]")}>{expanded?<X size={18} aria-hidden/>:<MoreHorizontal size={18} aria-hidden/>}</button></div>
  </div>
  {row.followup_note?.trim()&&!expanded?<div className="px-4 pb-3 pl-[56px] @4xl:pl-[64px] @4xl:pr-5"><OrderReminder orderId={row.id} number={visibleOrderNumber(row)} clientName={row.client_name} reason={row.followup_reason} note={row.followup_note}/></div>:null}
  <div id={panelId} hidden={!expanded} className="border-t border-[var(--line)] bg-[var(--background)] px-4 py-3">
   {!tracksLabTime&&<div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
    <div><p className="text-xs text-[var(--muted)]">Prazo do cliente</p><p className="text-sm font-semibold">{row.due_at?formatDateTime(row.due_at):"Sem prazo informado"}</p></div>
    {canEdit&&<Button asChild variant="secondary" size="sm"><Link href={`/laboratorio/${row.id}/editar#prazo-cliente`} prefetch={false}>Editar prazo do cliente</Link></Button>}
   </div>}
   <div className="mb-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-[var(--muted)]"><span>Cliente: <strong className="text-[var(--ink)]">{row.client_name}</strong></span><span>Vendedora: {row.seller_name||"Não informada"}{row.store_name?` · ${row.store_name}`:""}</span><span>Laboratório: {row.laboratory_name||"Não informado"}</span>{row.due_at&&<span className="font-semibold text-[var(--ink)]">{dueDeltaLabel(row.due_at,now,"aguardando_lentes")}</span>}</div>
   {canEdit?<div className="mb-2"><OrderReminder orderId={row.id} number={visibleOrderNumber(row)} clientName={row.client_name} reason={row.followup_reason} note={row.followup_note} editable/></div>:null}
   {canEdit?<div className="grid gap-3 @4xl:grid-cols-[minmax(180px,1fr)_2fr]"><OrderLaboratory orderId={row.id}/><form className="grid items-end gap-2 @xl:grid-cols-2 @5xl:grid-cols-[1fr_1fr_auto]" onSubmit={event=>{
      event.preventDefault();if(pending)return;const data=new FormData(event.currentTarget);
      start(async()=>{setError(null);setMessage(null);try{const result=await updateLensForecast(row.id,String(data.get("date")||"")||null,String(data.get("ref")||"")||null);if(!result.ok){setError(result.message);return;}setMessage(result.message??"Pedido atualizado.");router.refresh();}catch{setError("Não foi possível salvar. Confira a conexão e tente novamente.");}});
     }}>
      <Field label="Chegada prevista da lente" hint="Não altera o prazo do cliente."><Input name="date" type="date" defaultValue={row.lens_expected_at?ymd.format(new Date(row.lens_expected_at)):""} disabled={pending}/></Field>
      <Field label="Pedido no fornecedor"><Input name="ref" maxLength={60} defaultValue={row.lens_supplier_ref??""} disabled={pending}/></Field>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>{pending?"Salvando…":"Salvar dados da lente"}</Button><div className="col-span-full"><Feedback error={error} message={message}/></div>
     </form></div>:<p className="text-xs text-[var(--muted)]">Pedido no fornecedor: {row.lens_supplier_ref||"Não informado"}</p>}
   {canEdit&&<div className="mt-3"><OrderOperationsEditor key={row.updated_at} id={row.id} operations={row} status="aguardando_lentes"/></div>}
  </div>
 </li>;
}
export function LensBoard({lane="laboratorio",sellers = [],rows,canEdit,canRelease,nowIso}:{lane?:LensLane;sellers?:{name:string;active:boolean}[];rows:LensQueueRow[];canEdit:boolean;canRelease:boolean;nowIso:string}) {
 const router=useRouter();const[clock,setClock]=useState(nowIso);const now=useMemo(()=>new Date(clock),[clock]);
 const queueRows=useMemo(()=>rows.filter(row=>laneOf(row)===lane),[rows,lane]);
 const tile=(key:LensLane,label:string,icon:string)=>{const list=rows.filter(row=>laneOf(row)===key);return{label,icon,href:laneHref(key),count:list.length,late:key==="armacao"?0:list.filter(row=>row.due_at&&Date.parse(row.due_at)<now.getTime()).length};};
 const[filtersOpen,setFiltersOpen]=useState(false);
 const[filter,setFilter]=useState<LensRisk|"todas">("todas");const[query,setQuery]=useState("");const[seller,setSeller]=useState("");const[lab,setLab]=useState("");const[selected,setSelected]=useState<Set<string>>(new Set());const[pending,start]=useTransition();
 useEffect(()=>{const tick=()=>setClock(new Date().toISOString());const timer=window.setInterval(tick,60000);window.addEventListener("focus",tick);return()=>{window.clearInterval(timer);window.removeEventListener("focus",tick);};},[]);
 const withRisk=useMemo(()=>sortLensPriority(queueRows,now).map(row=>({row,risk:lensRisk({dueAt:row.due_at,lensExpectedAt:row.lens_expected_at,now}).risk})),[queueRows,now]);
 const counts=withRisk.reduce<Record<string,number>>((acc,item)=>({...acc,[item.risk]:(acc[item.risk]??0)+1}),{});
 const labs=[...queueRows.reduce((map,row)=>map.set(labOf(row),(map.get(labOf(row))??0)+1),new Map<string,number>())].sort((a,b)=>b[1]-a[1]);
 const text=query.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
 const visible=withRisk.filter(({row,risk})=>(filter==="todas"||risk===filter)&&(!lab||labOf(row)===lab)&&(!seller||(row.seller_name||"Sem vendedora")===seller)&&(!text||`${row.number} ${row.external_order_id??""} ${row.client_name} ${row.seller_name??""} ${row.store_name??""} ${row.laboratory_name} ${row.lens_supplier_ref??""}`.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes(text)));
 const selectedIds=visible.filter(({row})=>selected.has(row.id)).map(({row})=>row.id).slice(0,100);
 function changeFilter(next:LensRisk|"todas"){setFilter(next);setSelected(new Set());}
 function release(){if(pending||!selectedIds.length)return;start(async()=>{try{const result=await quickMoveOrders(selectedIds,"aguardando_montagem","Lentes recebidas e encaminhadas à bancada");setSelected(new Set(result.results.filter(item=>!item.ok).map(item=>item.id)));if(result.ok)toast.success(result.message);if(result.results.some(item=>!item.ok)||!result.ok)toast.error(result.results.find(item=>!item.ok)?.message||result.message);router.refresh();}catch{toast.error("Falha na conexão. Confira o resultado antes de tentar novamente.");}});}
 const review: typeof visible = [];
 const regular: typeof visible = [];
 for (const item of visible) {
   const needsReview = lane === "laboratorio" && !item.row.lens_expected_at &&
     !/\b(?:roya|hoya)\b/i.test(labOf(item.row));
   (needsReview ? review : regular).push(item);
 }
 function group(items: typeof visible, title: string, warning = false) {
   if (!items.length) return null;
   return <section aria-label={title}>
     {review.length > 0 && <div className={cn("border-t border-[var(--line)] px-4 py-3 @4xl:px-5", warning && "bg-amber-500/10")}>
       <h3 className={cn("text-sm font-semibold", warning && "text-[var(--warning)]")}>{title} · {items.length} OS</h3>
       {warning && <p className="mt-1 text-sm">Confirme se o pedido foi feito e em qual laboratório. O fornecedor também pode ainda não ter informado a previsão.</p>}
     </div>}
     <div className={cn(GRID,"grid-cols-[28px_1fr] border-t border-[var(--line)] py-1 text-xs font-semibold text-[var(--muted)]")}><label className="flex min-h-11 items-center"><input type="checkbox" aria-label={`Selecionar todas · ${title}`} disabled={pending} checked={items.slice(0,100).every(({row})=>selected.has(row.id))} onChange={event=>setSelected(event.target.checked?new Set(items.slice(0,100).map(({row})=>row.id)):new Set(selectedIds.filter(id=>!items.some(({row})=>row.id===id))))} className="h-5 !min-h-0 w-5 accent-[var(--accent)]"/></label><span><span className="hidden @4xl:inline">Cliente</span><span className="@4xl:hidden">Selecionar todas · {items.length} OS</span></span><span className="hidden @4xl:block">Laboratório</span><span className="hidden @4xl:block">Prazo do cliente</span><span className="hidden @4xl:block">Andamento da lente</span><span className="hidden text-right @4xl:block">{items.length} OS</span></div><ol>{items.map(({row})=><LensLine key={row.id} row={row} now={now} canEdit={canEdit} canRelease={canRelease} disabled={pending} selected={selected.has(row.id)} onToggle={()=>{if(!selected.has(row.id)&&selectedIds.length>=100){toast.error("Selecione até 100 OS por lote.");return;}setSelected(current=>{const next=new Set(current);if(next.has(row.id))next.delete(row.id);else next.add(row.id);return next;});}}/>)}</ol>
   </section>;
 }
 const moreActive=Boolean(query||seller||(filter!=="todas"&&filter!=="vai_atrasar"));
 const tiles=[tile("laboratorio","No laboratório","lentes"),tile("percurso","Em percurso","multifocal"),tile("armacao","Esperando armação","gaveta")];
 const chipClass=(active:boolean)=>cn("min-h-11 shrink-0 rounded-full border px-4 !text-sm font-semibold",active?"border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]":"border-[var(--line)] bg-[var(--surface)]");
 const chips:(LensRisk|"todas")[]=["todas","lente_atrasada","vai_atrasar","apertado","sem_previsao","ok","sem_prazo"];
 return <section className="@container grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4" aria-label="Lista de lentes por prioridade">
  <nav className="bc-lanes grid-cols-3" aria-label="Onde estão as lentes">
   {tiles.map(item=><Link key={item.href} href={item.href} aria-current={item.href===laneHref(lane)?"true":undefined} className="bc-lane">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={`/icones/${item.icon}.png`} alt="" width={42} height={42} draggable={false}/>
    <span className="min-w-0 flex-1 basis-16 text-left"><b className="tabular block text-[22px] leading-tight">{item.count}</b><span className="block text-[13px] font-semibold leading-tight">{item.label}</span></span>
    {item.late?<span className="ml-auto shrink-0 rounded-full bg-[var(--danger-soft)] px-2 py-0.5 text-xs font-bold text-[var(--danger)]">{item.late} em atraso</span>:null}
   </Link>)}
  </nav>
  <div className="overflow-clip rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)]">
  <div className="flex gap-2 overflow-x-auto px-4 py-3 @xl:flex-wrap @4xl:px-5" role="group" aria-label="Filtros rápidos">
   <button type="button" aria-pressed={filter==="todas"&&!lab} onClick={()=>{changeFilter("todas");setLab("");}} className={chipClass(filter==="todas"&&!lab)}>Todas <span className="font-medium">{queueRows.length}</span></button>
   {lane!=="armacao"&&(counts.vai_atrasar||filter==="vai_atrasar")?<button type="button" aria-pressed={filter==="vai_atrasar"} onClick={()=>changeFilter(filter==="vai_atrasar"?"todas":"vai_atrasar")} className={chipClass(filter==="vai_atrasar")}>Vão atrasar <span className="font-medium">{counts.vai_atrasar??0}</span></button>:null}
   {labs.length>1||lab?labs.map(([name,count])=><button key={name} type="button" aria-pressed={lab===name} onClick={()=>{setLab(lab===name?"":name);setSelected(new Set());}} className={chipClass(lab===name)}>{name} <span className="font-medium">{count}</span></button>):null}
   <button type="button" aria-expanded={filtersOpen} aria-controls="lens-filters" onClick={()=>setFiltersOpen(value=>!value)} className={cn(chipClass(moreActive),"inline-flex items-center gap-2 @4xl:ml-auto")}><SlidersHorizontal size={16} aria-hidden/>{moreActive?"Filtros ativos":"Mais filtros"}</button>
  </div>
  <div id="lens-filters" hidden={!filtersOpen} className="border-t border-[var(--line)] bg-[var(--background)] px-4 py-3 @4xl:px-5"><div className="grid gap-3 @2xl:grid-cols-3"><label className="text-xs font-semibold text-[var(--muted)]">Vendedora<select value={seller} onChange={event=>{setSeller(event.target.value);setSelected(new Set());}} className="mt-1 block min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-normal text-[var(--ink)]"><option value="">Todas as vendedoras</option>{sellerFilterNames(sellers,rows.map(row=>row.seller_name)).map(name=><option key={name}>{name}</option>)}</select></label>
  {lane!=="armacao"?<label className="text-xs font-semibold text-[var(--muted)]">Situação<select value={filter} onChange={event=>changeFilter(event.target.value as LensRisk|"todas")} className="mt-1 block min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-normal text-[var(--ink)]">{chips.filter(key=>key==="todas"||key===filter||counts[key]).map(key=><option key={key} value={key}>{key==="todas"?"Todas":LENS_RISK[key].label} ({key==="todas"?queueRows.length:counts[key]??0})</option>)}</select></label>:null}
  <label className="text-xs font-semibold text-[var(--muted)]">Nesta lista<span className="mt-1 flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--surface)] px-3"><Search size={16}/><input aria-label="Filtrar por OS, cliente ou número do pedido" value={query} onChange={event=>{setQuery(event.target.value);setSelected(new Set());}} placeholder="OS, cliente ou pedido" className="min-w-0 flex-1 bg-transparent text-sm font-normal text-[var(--ink)] outline-none"/></span></label></div>
  {lane!=="armacao"&&<LensArrivalWeek rows={queueRows} now={now}/>}</div>
  {selectedIds.length>0 && <div role="status" className="sticky top-[68px] z-10 flex flex-wrap items-center gap-2 border-t border-[var(--line)] bg-[var(--accent-soft)] px-4 py-2 text-[var(--accent-strong)] @4xl:px-5"><span className="mr-auto text-sm font-bold">{selectedIds.length} {selectedIds.length===1?"selecionada":"selecionadas"}</span><Button size="sm" variant="ghost" disabled={pending} onClick={()=>setSelected(new Set())}>Limpar seleção</Button><Button size="sm" variant="secondary" asChild><Link href={`/laboratorio/etiquetas?ids=${selectedIds.join(",")}`}><Printer size={16}/>Imprimir etiquetas</Link></Button>{canRelease&&lane!=="armacao"&&<Button size="sm" disabled={pending} onClick={release}><PackageOpen size={16}/>{pending?"Enviando…":"Marcar que chegaram"}</Button>}</div>}
  {rows.length>=500&&<p className="px-4 pb-2 text-xs text-[var(--warning)] @4xl:px-5">Exibindo até 500 OS carregadas. Use os filtros para localizar o serviço desejado.</p>}
  {visible.length?<>{group(review,"Sem previsão · Conferir pedidos",true)}{group(regular,"Acompanhamento normal")}</>:<p className="border-t border-[var(--line)] p-8 text-center text-sm text-[var(--muted)]">{queueRows.length?"Nenhuma OS com esse filtro.":EMPTY[lane]}</p>}
  </div>
 </section>;
}

function LensArrivalWeek({rows,now}:{sellers?:{name:string;active:boolean}[];rows:LensQueueRow[];now:Date}) {
 const today=zonedYmd(now);
 const counts=new Map<string,number>();
 for(const row of rows)if(row.lens_expected_at){const key=zonedYmd(new Date(row.lens_expected_at));counts.set(key,(counts.get(key)||0)+1);}
 return <details className="mt-3 border-t border-[var(--line)] pt-1"><summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-semibold"><span>Chegadas previstas · próximos 7 dias</span><span className="text-xs font-normal text-[var(--muted)]">Ver semana</span></summary><ol className="lg-week mt-2" aria-label="Lentes previstas por dia">{Array.from({length:7},(_,i)=>{const key=addDays(today,i);const date=new Date(`${key}T12:00:00Z`);const count=counts.get(key)||0;return <li key={key} className="lg-week-day" data-today={key===today}><span className="block text-xs text-[var(--muted)]">{i===0?"Hoje":date.toLocaleDateString("pt-BR",{weekday:"short",timeZone:"America/Sao_Paulo"})}</span><span className="my-1 block font-mono text-sm font-semibold">{date.getUTCDate()}</span><span className="block text-xs text-[var(--link)]" aria-label={`${count} lentes previstas`}>{count}</span></li>;})}</ol><p className="mt-2 text-xs text-[var(--muted)]">Previsões das OS carregadas, no horário de Brasília.</p></details>;
}
