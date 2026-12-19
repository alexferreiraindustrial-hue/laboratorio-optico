"use client";
import { countsLabTime, labTimeLabel } from "@/lib/domain/assistance";
import { OrderReminder } from "./acompanhamento";
import {sellerFilterNames} from "@/lib/domain/seller-filters";
import { ChevronDown, PackageOpen, Printer, Search, SlidersHorizontal } from "lucide-react";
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
import { StageTiles } from "./stage-tiles";
import { inTransit } from "@/lib/domain/lens-progress";
import { Button, Feedback, Field, Input } from "./ui";
export type LensLane = "laboratorio" | "percurso" | "armacao";
const laneOf = (row: LensQueueRow): LensLane => (waitingForFrame(row) ? "armacao" : inTransit(row.supplier_position) ? "percurso" : "laboratorio");
const laneHref = (lane: LensLane) => (lane === "laboratorio" ? "/lentes" : `/lentes?ver=${lane}`);
const EMPTY: Record<LensLane, string> = { laboratorio: "Nenhuma lente sendo feita no laboratório neste filtro.", percurso: "Nenhuma lente em percurso agora. Assim que o laboratório expedir, ela aparece aqui.", armacao: "Nenhuma lente esperando a armação do cliente." };
const ymd = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Sao_Paulo"});

/** VTA: o cliente trouxe a armação. Com a lente já recebida, a OS vai direto para montagem. */
function FrameArrived({orderId}:{orderId:string}){
 const router=useRouter();const[pending,start]=useTransition();
 return <Button size="sm" type="button" className="min-h-11 whitespace-nowrap px-2 text-xs" disabled={pending} title="O cliente trouxe a armação: mandar para montagem" onClick={()=>{if(pending)return;start(async()=>{try{const result=await receiveOrderFrame(orderId,null);if(result.ok)toast.success(result.message);else toast.error(result.message);router.refresh();}catch{toast.error("Não foi possível registrar. Confira a conexão.");}});}}>{pending?"Salvando…":"Armação chegou"}</Button>;
}

function LensLine({row,now,selected,onToggle,canEdit,canRelease,disabled}:{row:LensQueueRow;now:Date;selected:boolean;onToggle:()=>void;canEdit:boolean;canRelease:boolean;disabled:boolean}) {
 const router=useRouter(); const priority=lensPriority(row,now);
 const risk=lensRisk({dueAt:row.due_at,lensExpectedAt:row.lens_expected_at,now});
 const vta=waitingForFrame(row);
 const tracksLabTime=countsLabTime(row);
 const tone=vta?{label:"Lente chegou · aguardando armação",fg:"var(--warning)",bg:"var(--warning-soft)"}:LENS_RISK[risk.risk];
 // O prazo já mostra atraso e risco ao cliente; aqui só entra o que é da própria lente.
 const lensAlert=!vta&&(risk.risk==="lente_atrasada"||risk.risk==="vai_atrasar");
 const [expanded,setExpanded]=useState(false);
 const [pending,start]=useTransition();const[error,setError]=useState<string|null>(null);const[message,setMessage]=useState<string|null>(null);
 const panelId=`lens-edit-${row.id}`;
 return <li className="lens-priority-row lens-list-row" data-os-id={row.id} data-urgency={priority.level}>
  <div className="lens-list-grid">
   <label className="lens-list-select flex min-h-11 items-center justify-center"><input type="checkbox" checked={selected} disabled={disabled} onChange={onToggle} aria-label={`Selecionar OS ${visibleOrderNumber(row)}`} className="h-4 w-4"/></label>
   <Link href={`${laneHref(laneOf(row))}${laneOf(row)==="laboratorio"?"?":"&"}os=${row.id}`} scroll={false} className="lens-list-client min-w-0 py-1" title={`Abrir OS ${visibleOrderNumber(row)} — ${row.client_name}`}><span className="block truncate text-xs font-semibold text-[var(--link)]">OS {visibleOrderNumber(row)}</span><span className="mt-0.5 block truncate text-sm font-semibold text-[var(--ink)]">{row.client_name}</span>{row.frame_state&&row.frame_state!=="unknown"&&<span className="block truncate text-[10px] text-[var(--muted)]">{FRAME_LABEL[row.frame_state]}</span>}</Link>
   <div className="lens-list-supplier min-w-0 text-xs"><p className="truncate font-medium" title={row.seller_name||"Sem vendedora"}>{row.seller_name||"Sem vendedora"}</p><p className="mt-1 truncate text-[var(--muted)]" title={row.laboratory_name||"Laboratório não informado"}>{row.laboratory_name||"Laboratório não informado"}</p></div>
   <div className="lens-list-deadline min-w-0 text-xs"><p className="font-semibold">{row.due_at?formatDateTime(row.due_at):countsLabTime(row)?"Assistência":"Sem prazo"}</p><p hidden={!row.due_at&&!vta&&!countsLabTime(row)} className={`mt-1 truncate ${vta?"text-[var(--muted)]":"lens-priority-text font-semibold"}`} title={priority.label}>{countsLabTime(row)?labTimeLabel(row.entered_at,null,now):vta?"Só falta a armação":row.due_at?dueDeltaLabel(row.due_at,now,"aguardando_lentes"):priority.label}</p></div>
   <div className="lens-list-forecast min-w-0 text-xs"><p>{vta?"Lente recebida":row.lens_expected_at?`Chega ${formatDateTime(row.lens_expected_at)}`:<span className="text-[var(--muted)]">Sem previsão</span>}</p>{vta?null:<LensProgressBar position={row.supplier_position}/>}{lensAlert?<span className="mt-1 inline-block max-w-full truncate rounded px-1.5 py-0.5 text-[11px] font-semibold" style={{color:tone.fg,background:tone.bg}}>{tone.label}</span>:null}</div>
   <div className="lens-list-actions flex items-center justify-end gap-1">{canRelease&&!vta&&<LensArrival orderId={row.id} showLaboratory={false} compact dense/>}{canRelease&&vta&&<FrameArrived orderId={row.id}/>}<button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={()=>setExpanded(value=>!value)} className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-semibold text-[var(--link)] hover:bg-[var(--accent-soft)]"><span>{expanded?"Fechar":vta?"Mais":canEdit?"Editar":"Mais"}</span><ChevronDown size={15} className={expanded?"rotate-180":""}/></button></div>
  </div>
  <OrderReminder orderId={row.id} number={visibleOrderNumber(row)} clientName={row.client_name} reason={row.followup_reason} note={row.followup_note}/>
  <div id={panelId} hidden={!expanded} className="lens-list-expanded border-t border-[var(--line)] bg-[var(--background)] px-4 py-3">
   {!tracksLabTime&&<div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
    <div><p className="text-xs text-[var(--muted)]">Prazo do cliente</p><p className="text-sm font-semibold">{row.due_at?formatDateTime(row.due_at):"Sem prazo informado"}</p></div>
    {canEdit&&<Button asChild variant="secondary" size="sm"><Link href={`/laboratorio/${row.id}/editar#prazo-cliente`} prefetch={false}>Editar prazo do cliente</Link></Button>}
   </div>}
   <div className="mb-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-[var(--muted)]"><span>Cliente: <strong className="text-[var(--ink)]">{row.client_name}</strong></span><span>Vendedora: {row.seller_name||"Não informada"}{row.store_name?` · ${row.store_name}`:""}</span><span>Laboratório: {row.laboratory_name||"Não informado"}</span>{row.due_at&&<span className="lens-priority-text font-semibold">{dueDeltaLabel(row.due_at,now,"aguardando_lentes")}</span>}</div>
   {canEdit?<div className="mb-2"><OrderReminder orderId={row.id} number={visibleOrderNumber(row)} clientName={row.client_name} reason={row.followup_reason} note={row.followup_note} editable/></div>:null}
   {canEdit?<div className="grid gap-3 lg:grid-cols-[minmax(180px,1fr)_2fr]"><OrderLaboratory orderId={row.id}/><form className="grid items-end gap-2 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_auto]" onSubmit={event=>{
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
 const[filter,setFilter]=useState<LensRisk|"todas">("todas");const[query,setQuery]=useState("");const[seller,setSeller]=useState("");const[selected,setSelected]=useState<Set<string>>(new Set());const[pending,start]=useTransition();
 useEffect(()=>{const tick=()=>setClock(new Date().toISOString());const timer=window.setInterval(tick,60000);window.addEventListener("focus",tick);return()=>{window.clearInterval(timer);window.removeEventListener("focus",tick);};},[]);
 const withRisk=useMemo(()=>sortLensPriority(queueRows,now).map(row=>({row,risk:lensRisk({dueAt:row.due_at,lensExpectedAt:row.lens_expected_at,now}).risk})),[queueRows,now]);
 const counts=withRisk.reduce<Record<string,number>>((acc,item)=>({...acc,[item.risk]:(acc[item.risk]??0)+1}),{});
 const text=query.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
 const visible=withRisk.filter(({row,risk})=>(filter==="todas"||risk===filter)&&(!seller||(row.seller_name||"Sem vendedora")===seller)&&(!text||`${row.number} ${row.external_order_id??""} ${row.client_name} ${row.seller_name??""} ${row.store_name??""} ${row.laboratory_name} ${row.lens_supplier_ref??""}`.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes(text)));
 const selectedIds=visible.filter(({row})=>selected.has(row.id)).map(({row})=>row.id).slice(0,100);
 function changeFilter(next:LensRisk|"todas"){setFilter(next);setSelected(new Set());}
 function release(){if(pending||!selectedIds.length)return;start(async()=>{try{const result=await quickMoveOrders(selectedIds,"aguardando_montagem","Lentes recebidas e encaminhadas à bancada");setSelected(new Set(result.results.filter(item=>!item.ok).map(item=>item.id)));if(result.ok)toast.success(result.message);if(result.results.some(item=>!item.ok)||!result.ok)toast.error(result.results.find(item=>!item.ok)?.message||result.message);router.refresh();}catch{toast.error("Falha na conexão. Confira o resultado antes de tentar novamente.");}});}
 const chips:(LensRisk|"todas")[]=["todas","lente_atrasada","vai_atrasar","apertado","sem_previsao","ok","sem_prazo"];
 return <section className="lab-operational-filters grid gap-2" aria-label="Lista de lentes por prioridade">
  <StageTiles active={laneHref(lane)} tiles={[tile("laboratorio","No laboratório","lentes"),tile("percurso","Em percurso","multifocal"),tile("armacao","Esperando armação","gaveta")]}/>
  <div className="lens-toolbar"><label className="flex min-h-11 items-center gap-2 text-xs font-semibold"><input type="checkbox" disabled={pending||!visible.length} checked={visible.length>0&&visible.slice(0,100).every(({row})=>selected.has(row.id))} onChange={event=>setSelected(event.target.checked?new Set(visible.slice(0,100).map(({row})=>row.id)):new Set())}/>Selecionar todas</label><span className="text-xs text-[var(--muted)]">{visible.length} OS · as mais urgentes primeiro</span><button type="button" aria-expanded={filtersOpen} aria-controls="lens-filters" onClick={()=>setFiltersOpen(value=>!value)} className="ml-auto inline-flex min-h-11 items-center gap-2 px-2 text-sm font-semibold text-[var(--link)] md:min-h-9"><SlidersHorizontal size={16}/>Filtros{query||seller||filter!=="todas"?" ativos":""}</button></div>
  <div id="lens-filters" hidden={!filtersOpen} className="rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--surface)] p-3"><div className="grid gap-3 sm:grid-cols-3"><label className="text-xs font-semibold text-[var(--muted)]">Vendedora<select value={seller} onChange={event=>{setSeller(event.target.value);setSelected(new Set());}} className="mt-1 block min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-normal text-[var(--ink)]"><option value="">Todas as vendedoras</option>{sellerFilterNames(sellers,rows.map(row=>row.seller_name)).map(name=><option key={name}>{name}</option>)}</select></label>
  {lane!=="armacao"?<label className="text-xs font-semibold text-[var(--muted)]">Situação<select value={filter} onChange={event=>changeFilter(event.target.value as LensRisk|"todas")} className="mt-1 block min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-normal text-[var(--ink)]">{chips.filter(key=>key==="todas"||key===filter||counts[key]).map(key=><option key={key} value={key}>{key==="todas"?"Todas":LENS_RISK[key].label} ({key==="todas"?queueRows.length:counts[key]??0})</option>)}</select></label>:null}
  <label className="text-xs font-semibold text-[var(--muted)]">Nesta lista<span className="mt-1 flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--line)] bg-[var(--surface)] px-3"><Search size={16}/><input aria-label="Filtrar por OS, cliente ou número do pedido" value={query} onChange={event=>{setQuery(event.target.value);setSelected(new Set());}} placeholder="OS, cliente ou pedido" className="min-w-0 flex-1 bg-transparent text-sm font-normal text-[var(--ink)] outline-none"/></span></label></div>
  {lane!=="armacao"&&<LensArrivalWeek rows={queueRows} now={now}/>}</div>
  {selectedIds.length>0 && <div className="lg-selection-bar sticky top-[68px] z-10 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--focus)] bg-[var(--surface)] p-3 shadow-[var(--shadow-soft)]"><span className="mr-auto text-sm font-semibold">{selectedIds.length} selecionadas</span><Button size="sm" variant="ghost" disabled={pending} onClick={()=>setSelected(new Set())}>Limpar seleção</Button><Button size="sm" variant="secondary" asChild><Link href={`/laboratorio/etiquetas?ids=${selectedIds.join(",")}`}><Printer size={16}/>Imprimir etiquetas</Link></Button>{canRelease&&lane!=="armacao"&&<Button size="sm" disabled={pending} onClick={release}><PackageOpen size={16}/>{pending?"Enviando…":"Lentes chegaram → bancada"}</Button>}</div>}
  {rows.length>=500&&<p className="text-xs text-[var(--warning)]">Exibindo até 500 OS carregadas. Use os filtros para localizar o serviço desejado.</p>}
  {visible.length?<div className="overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--surface)]"><div className="lens-list-grid lens-list-heading" aria-hidden="true"><span/><span>OS / Cliente</span><span>Vendedora / Laboratório</span><span>Prazo do cliente</span><span>Lente</span><span className="text-right">Ações</span></div><ol>{visible.map(({row})=><LensLine key={row.id} row={row} now={now} canEdit={canEdit} canRelease={canRelease} disabled={pending} selected={selected.has(row.id)} onToggle={()=>{if(!selected.has(row.id)&&selectedIds.length>=100){toast.error("Selecione até 100 OS por lote.");return;}setSelected(current=>{const next=new Set(current);if(next.has(row.id))next.delete(row.id);else next.add(row.id);return next;});}}/>)}</ol></div>:<p className="rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]">{EMPTY[lane]}</p>}
 </section>;
}

function LensArrivalWeek({rows,now}:{sellers?:{name:string;active:boolean}[];rows:LensQueueRow[];now:Date}) {
 const today=zonedYmd(now);
 const counts=new Map<string,number>();
 for(const row of rows)if(row.lens_expected_at){const key=zonedYmd(new Date(row.lens_expected_at));counts.set(key,(counts.get(key)||0)+1);}
 return <details className="mt-3 border-t border-[var(--line)] pt-1"><summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-semibold"><span>Chegadas previstas · próximos 7 dias</span><span className="text-xs font-normal text-[var(--muted)]">Ver semana</span></summary><ol className="lg-week mt-2" aria-label="Lentes previstas por dia">{Array.from({length:7},(_,i)=>{const key=addDays(today,i);const date=new Date(`${key}T12:00:00Z`);const count=counts.get(key)||0;return <li key={key} className="lg-week-day" data-today={key===today}><span className="block text-xs text-[var(--muted)]">{i===0?"Hoje":date.toLocaleDateString("pt-BR",{weekday:"short",timeZone:"America/Sao_Paulo"})}</span><span className="my-1 block font-mono text-sm font-semibold">{date.getUTCDate()}</span><span className="block text-xs text-[var(--link)]" aria-label={`${count} lentes previstas`}>{count}</span></li>;})}</ol><p className="mt-2 text-xs text-[var(--muted)]">Previsões das OS carregadas, no horário de Brasília.</p></details>;
}
