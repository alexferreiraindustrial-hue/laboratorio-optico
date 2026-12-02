import {AssistanceEntry} from "@/components/assistance-entry";
import {STATUS_LABEL,type OrderStatus} from "@/lib/domain/constants";
import {formatDateTime} from "@/lib/format";
import {followupLabel, assistanceKindLabel} from "@/lib/domain/acompanhamento";
import { Wrench } from "lucide-react";
import Link from "next/link";
import { BoBoard } from "@/components/bo-board";
import { Kpi } from "@/components/lean-ui";
import { PageHeading } from "@/components/shell";
import { Button } from "@/components/ui";
import { STEP_KEYS, STEP_LABEL } from "@/lib/domain/constants";
import { boStage } from "@/lib/domain/flow";
import { can } from "@/lib/domain/permissions";
import { loadBo } from "@/server/flow";
import { requireProfile } from "@/server/session";

export default async function AssistenciaPage({ searchParams }: { searchParams: Promise<{ original?: string; nova?: string }> }) {
  const params = await searchParams;
  const original = String(params.original ?? "").slice(0, 80);
  const { supabase, role } = await requireProfile();
  const assistance=await supabase.from("service_orders").select("id,number,client_name,assistance_kind,assistance_origin_order_id,assistance_reference,status,due_at").not("assistance_kind","is",null).not("status","in","(entregue,cancelado)").order("due_at",{ascending:true,nullsFirst:false}).limit(200);
  const tracked=await supabase.from("service_orders").select("id,number,external_order_id,client_name,status,due_at,followup_reason,followup_note,followup_since").not("followup_reason","is",null).not("status","eq","cancelado").order("followup_since",{ascending:true}).limit(300);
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
      <PageHeading
        title="Assistência e garantias"
        description="Garantias, refações e alterações de prescrição com acompanhamento separado da OS original. As ocorrências da montagem continuam disponíveis abaixo."
      >
        <Button variant="secondary" asChild>
          <Link href="/montagem">
            <Wrench size={16} /> Ir para a bancada
          </Link>
        </Button>
      </PageHeading>
      {can(role,"orders.write")&&<AssistanceEntry original={original} initiallyOpen={params.nova === "1"}/>}
      <section aria-labelledby="assistencias-em-andamento" className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <h2 id="assistencias-em-andamento" className="text-base font-semibold">OS de assistência em andamento</h2>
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
                          OS {item.number} · {item.client_name}
                        </Link>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {assistanceKindLabel(item.assistance_kind)}
                          {item.assistance_reference && <> · ID {item.assistance_reference}</>}
                          {" · "}{STATUS_LABEL[item.status as OrderStatus]}
                          {item.due_at ? ` · Prazo ${formatDateTime(item.due_at)}` : ""}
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
      <section className="overflow-hidden rounded-xl border border-[var(--warning)] bg-[var(--surface)]">
        <h2 className="px-4 py-3 text-sm font-semibold">Em acompanhamento · {tracked.data?.length??0}<span className="ml-2 font-normal text-[var(--muted)]">aparecem para a vendedora no app · coloque pelo botão direito na OS ou na tela da OS</span></h2>
        {tracked.error?<p className="px-4 pb-4 text-sm text-[var(--muted)]">O acompanhamento ainda não foi instalado no banco.</p>:!tracked.data?.length?<p className="px-4 pb-4 text-sm text-[var(--muted)]">Nenhuma OS em acompanhamento.</p>:
        <ul className="divide-y divide-[var(--line)]">{tracked.data.map(item=><li key={item.id}><Link href={`/laboratorio/${item.id}`} className="grid min-h-14 gap-1 px-4 py-3 text-sm hover:bg-[var(--background)] sm:grid-cols-[1.2fr_1.6fr_auto]"><span><strong>{item.client_name}</strong><span className="ml-2 font-mono text-xs text-[var(--muted)]">{item.external_order_id||item.number}</span><span className="block text-xs text-[var(--muted)]">{STATUS_LABEL[item.status as OrderStatus]}</span></span><span><b className="text-[var(--warning)]">{followupLabel(item.followup_reason)}</b>{item.followup_note?<span className="text-[var(--muted)]"> — {item.followup_note}</span>:null}</span><time className="text-xs text-[var(--muted)]">desde {formatDateTime(item.followup_since)}</time></Link></li>)}</ul>}
      </section>

      <h2 className="text-base font-semibold">Ocorrências da montagem · BO</h2>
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
  );
}
