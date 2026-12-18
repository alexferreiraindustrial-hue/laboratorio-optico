import { labTimeLabel } from "@/lib/domain/assistance";
import { DoctorReturnButton } from "@/components/order-context-menu";
import { ManagerAssistance } from "@/components/manager-assistance";
import {STATUS_LABEL,type OrderStatus} from "@/lib/domain/constants";
import {formatDateTime} from "@/lib/format";
import {followupLabel, assistanceKindLabel} from "@/lib/domain/acompanhamento";
import { visibleOrderNumber } from "@/lib/domain/orders";
import Link from "next/link";
import { BoBoard } from "@/components/bo-board";
import { Kpi } from "@/components/lean-ui";
import { STEP_KEYS, STEP_LABEL } from "@/lib/domain/constants";
import { boStage } from "@/lib/domain/flow";
import { can } from "@/lib/domain/permissions";
import { loadBo } from "@/server/flow";
import { requireProfile } from "@/server/session";

export default async function AssistenciaPage({ searchParams }: { searchParams: Promise<{ original?: string; nova?: string; cliente?: string }> }) {
  const params = await searchParams;
  const original = String(params.original ?? "").slice(0, 80);
  const client = String(params.cliente ?? "").slice(0, 200);
  const { supabase, role } = await requireProfile();
  const assistance=await supabase.from("service_orders").select("id,number,client_name,assistance_kind,assistance_origin_order_id,assistance_reference,assistance_original_number,external_order_id,entered_at,completed_at,status,due_at").not("assistance_kind","is",null).not("status","in","(entregue,cancelado)").order("entered_at",{ascending:true}).limit(200);
  const tracked=await supabase.from("service_orders").select("id,number,external_order_id,client_name,status,due_at,followup_reason,followup_note,followup_since").not("followup_reason","is",null).not("status","eq","cancelado").order("followup_since",{ascending:true}).limit(300);
  const doctorQuery=await supabase.from("service_orders").select("id,number,client_name,status,due_at,seller_id,updated_at",{count:"exact"}).is("audit_off_at",null).eq("medical_review_required",true).is("medical_review_approved_at",null).eq("status","em_conferencia").order("due_at",{ascending:true,nullsFirst:false}).limit(200);
  const doctorCount=doctorQuery.count??0;
  const doctorRows=doctorQuery.error?[]:(doctorQuery.data??[]);
  const sellerIds=[...new Set(doctorRows.map(row=>row.seller_id).filter(Boolean))] as string[];
  const sellerNames=new Map<string,string>();
  if(sellerIds.length){const sellers=await supabase.from("sellers").select("id,name").in("id",sellerIds);for(const row of sellers.data??[])sellerNames.set(row.id as string,row.name as string);}
  const atDoctor=doctorRows.map(row=>({...row,seller_name:row.seller_id?sellerNames.get(row.seller_id as string)??null:null}));
  const assistanceOrders = assistance.data ?? [];
  const waitingForLenses = assistanceOrders.filter((item) => item.status === "aguardando_lentes");
  const inOtherStages = assistanceOrders.filter((item) => item.status !== "aguardando_lentes");
  const nowMs = new Date().getTime();
  const since = new Date(nowMs - 30 * 864e5).toISOString();
  const [{ rows, error }, monthResult] = await Promise.all([
    loadBo(),
    supabase.from("quality_occurrences").select("step_key, status").gte("occurred_at", since).neq("status", "dispensada"),
  ]);
  const stages = rows.map((row) => boStage(row));
  const waiting = rows.filter((row) => boStage(row) !== "em_tratamento" && nowMs - new Date(row.notified_at ?? row.occurred_at).getTime() > 24 * 36e5).length;
  const month = monthResult.data ?? [];
  const byStep = STEP_KEYS.map((key) => ({ key, label: STEP_LABEL[key], count: month.filter((item) => item.step_key === key).length }));
  const noStep = month.filter((item) => !item.step_key).length;
  const max = Math.max(1, ...byStep.map((item) => item.count), noStep);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="sr-only">Acompanhamento e assistência</h1>
      <nav className="lg-follow-tiles" aria-label="Resumo do acompanhamento">
        {[
          { href: "#no-medico", image: "conferencia", label: "No médico", count: doctorCount },
          { href: "#acompanhamento", image: "lensometro", label: "Em acompanhamento", count: tracked.data?.length ?? 0 },
          { href: "#assistencias-em-andamento", image: "lentes", label: "Assist. · lente", count: waitingForLenses.length },
          { href: "#assistencias-em-andamento", image: "montagem", label: "Assist. · produção", count: inOtherStages.length },
          { href: "#bo", image: "atencao", label: "BO abertos", count: rows.length, alert: rows.length > 0 },
        ].map((tile) => (
          <a key={tile.label} href={tile.href} className="lg-follow-tile">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/icones/${tile.image}.png`} alt="" width={52} height={52} />
            <span className="lg-follow-n" data-alert={tile.alert || undefined}>{tile.count}</span>
            <span className="lg-follow-label">{tile.label}</span>
          </a>
        ))}
      </nav>
      {can(role,"orders.write")&&<details className="lg-more" open={params.nova === "1" || Boolean(original) || undefined}><summary>+ Nova assistência</summary><ManagerAssistance original={original} client={client}/></details>}
      <Link href="/assistencia/historico" className="lg-more flex min-h-11 items-center justify-between px-4 text-sm font-semibold text-[var(--link)]">Histórico de pedidos antigos · buscar OS, pedido, nota ou cliente <span aria-hidden>→</span></Link>
      <section id="no-medico" className="scroll-mt-20 overflow-hidden rounded-[20px] bg-[var(--surface)] shadow-[var(--shadow-soft)]">
        <h2 className="flex items-center gap-2 px-4 py-3 text-[15px] font-bold">No médico · aguardando retorno <span className="text-[var(--muted)]">{doctorCount}</span></h2>
        {doctorQuery.error ? <p role="alert" className="px-4 pb-4 text-sm text-[var(--danger)]">Não foi possível conferir a lista do médico.</p> : !atDoctor.length ? <p className="px-4 pb-4 text-sm text-[var(--muted)]">Nenhuma OS esperando o médico.</p> :
        <ul className="divide-y divide-[var(--line)]">{atDoctor.map((item) => {
          const exceeded = Boolean(item.due_at) && Date.parse(item.due_at as string) < nowMs;
          return <li key={item.id} className="flex flex-wrap items-center gap-2 px-4 py-2"><Link href={`/laboratorio/${item.id}`} className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-sm hover:underline">
            <span className="min-w-0 flex-1"><strong>{item.client_name}</strong><span className="ml-2 font-mono text-xs text-[var(--muted)]">OS {item.number}</span><span className="block text-xs text-[var(--muted)]">{item.seller_name || "Sem vendedora"}</span></span>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${exceeded ? "bg-[var(--warning-soft)] text-[var(--warning)]" : "bg-[var(--accent-soft)] text-[var(--link)]"}`}>{exceeded ? "Prazo excedido · já pronta" : "Pronta · no médico"}</span>
          </Link>{can(role,"orders.write") && <DoctorReturnButton order={{id:item.id,number:item.number,status:item.status,clientName:item.client_name,detailsHref:`/laboratorio/${item.id}`,updatedAt:item.updated_at}} />}</li>;
        })}</ul>}
        <p className="border-t border-[var(--line)] px-4 py-2 text-xs text-[var(--muted)]">Não contam como atrasadas: o serviço do laboratório já terminou.</p>
      </section>
      <section aria-labelledby="assistencias-em-andamento" className="scroll-mt-20 rounded-[20px] bg-[var(--surface)] p-4 shadow-[var(--shadow-soft)]">
        <h2 id="assistencias-em-andamento" className="text-[15px] font-bold">OS de assistência em andamento</h2>
        {assistance.error ? (
          <p role="alert" className="mt-2 text-sm text-[var(--danger)]">Não foi possível carregar as assistências.</p>
        ) : (
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {[
              { title: "Assistência · aguardando lente", orders: waitingForLenses, waiting: true },
              { title: "Assistência · demais etapas", orders: inOtherStages, waiting: false },
            ].map(({ title, orders, waiting }) => (
              <div key={title} className={`rounded-lg border p-3 ${waiting ? "border-[var(--warning)]" : "border-[var(--line)]"}`}>
                <h3 className="font-semibold">{title} · {orders.length}</h3>
                {orders.length ? (
                  <ul className="mt-2 divide-y divide-[var(--line)]">
                    {orders.map((item) => (
                      <li key={item.id} className="py-2 text-sm">
                        <Link href={`/laboratorio/${item.id}`} className="font-semibold text-[var(--link)]">
                          OS {visibleOrderNumber(item)} · {item.client_name}
                        </Link>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {assistanceKindLabel(item.assistance_kind)}
                          {item.assistance_original_number && <> · ID antigo {item.assistance_original_number}</>}
                          {item.assistance_reference && <> · ID {item.assistance_reference}</>}
                          {" · "}{STATUS_LABEL[item.status as OrderStatus]}
                          {item.due_at ? ` · Prazo ${formatDateTime(item.due_at)}` : ` · ${labTimeLabel(item.entered_at, item.completed_at)}`}
                        </p>
                        {item.assistance_origin_order_id && (
                          <Link href={`/laboratorio/${item.assistance_origin_order_id}`} className="text-xs underline">
                            Ver OS original
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-2 text-sm text-[var(--muted)]">Nenhuma OS nesta etapa.</p>}
              </div>
            ))}
          </div>
        )}
      </section>
      <section id="acompanhamento" className="scroll-mt-20 overflow-hidden rounded-[20px] bg-[var(--surface)] shadow-[var(--shadow-soft)]">
        <h2 className="px-4 py-3 text-[15px] font-bold">Em acompanhamento · {tracked.data?.length??0}<span className="ml-2 text-xs font-normal text-[var(--muted)]">a vendedora também vê no app</span></h2>
        {tracked.error?<p className="px-4 pb-4 text-sm text-[var(--muted)]">O acompanhamento ainda não foi instalado no banco.</p>:!tracked.data?.length?<p className="px-4 pb-4 text-sm text-[var(--muted)]">Nenhuma OS em acompanhamento.</p>:
        <ul className="divide-y divide-[var(--line)]">{tracked.data.map(item=><li key={item.id}><Link href={`/laboratorio/${item.id}`} className="grid min-h-14 gap-1 px-4 py-3 text-sm hover:bg-[var(--background)] sm:grid-cols-[1.2fr_1.6fr_auto]"><span><strong>{item.client_name}</strong><span className="ml-2 font-mono text-xs text-[var(--muted)]">{item.external_order_id||item.number}</span><span className="block text-xs text-[var(--muted)]">{STATUS_LABEL[item.status as OrderStatus]}</span></span><span><b className="text-[var(--warning)]">{followupLabel(item.followup_reason)}</b>{item.followup_note?<span className="text-[var(--muted)]"> — {item.followup_note}</span>:null}</span><time className="text-xs text-[var(--muted)]">desde {formatDateTime(item.followup_since)}</time></Link></li>)}</ul>}
      </section>

      <details id="bo" open={rows.length > 0} className="lg-more scroll-mt-20">
      <summary>Ocorrências da montagem · BO · {rows.length} aberto(s)</summary>
      <div className="grid gap-4 pt-2">
      {error ? <p className="rounded-lg border border-[var(--edge-f3c9c4)] bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">{error}</p> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Óculos em BO" value={String(rows.length)} tone={rows.length ? "warn" : "ok"} hint="ocorrências abertas" tool="BO" />
        <Kpi label="Falta avisar" value={String(stages.filter((stage) => stage === "avisar").length)} tone={stages.includes("avisar") ? "bad" : "ok"} hint="ninguém foi avisado ainda" tool="Avisar" />
        <Kpi label="Parados há mais de 24 h" value={String(waiting)} tone={waiting ? "bad" : "ok"} hint="sem decisão do vendedor/gestor" tool="Cobrar" />
        <Kpi label="Ocorrências em 30 dias" value={String(month.length)} hint="base da análise mensal" tool="Pareto" />
      </div>

      <BoBoard rows={rows} canManage={["admin", "gestor", "montador"].includes(role)} canCancel={can(role, "orders.cancel")} nowMs={nowMs} />

      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold">Onde os defeitos nascem · últimos 30 dias</h2>
            <p className="text-xs text-[var(--muted)]">Cada ocorrência é registrada na etapa em que aconteceu. É a base da reunião mensal de melhoria contínua.</p>
          </div>
          <Link href="/melhoria/indicadores" className="text-[13px] font-semibold text-[var(--link)] hover:underline">
            Ver Pareto completo
          </Link>
        </div>
        <ul className="mt-4 grid gap-2.5">
          {[...byStep, ...(noStep ? [{ key: "sem", label: "Sem etapa informada", count: noStep }] : [])].map((item) => (
            <li key={item.key} className="grid grid-cols-[170px_1fr_40px] items-center gap-3 text-sm">
              <span className="truncate font-medium">{item.label}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                <span className="block h-full rounded-full bg-[var(--danger-solid)] transition-[width] duration-500" style={{ width: `${(item.count / max) * 100}%`, opacity: item.count === max ? 1 : 0.55 }} />
              </span>
              <span className="tabular text-right font-semibold">{item.count}</span>
            </li>
          ))}
        </ul>
      </section>
      </div>
      </details>
    </div>
  );
}
