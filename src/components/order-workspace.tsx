"use client";
import { assistanceKindLabel } from "@/lib/domain/acompanhamento";
import { countsLabTime, labTimeLabel } from "@/lib/domain/assistance";
import {StageNoteEditor} from "./stage-note-editor";
import {ClientContact,type ClientContactInfo} from "./client-contact";
import {OffBanner} from "./off-banner";
import { FollowupBanner } from "./acompanhamento";
import {SupplierOrderPanel} from "./supplier-order-panel";
import { LabPrescription } from "./lab-prescription";
import { LabData, type LabHistory } from "./lab-data";
import { sameName } from "@/lib/domain/lab-name";
import { MedicalReturnChip } from "./medical-return-chip";
import { positionProgress } from "@/lib/domain/lens-progress";
import { compareForecast } from "@/lib/domain/label-dates";
import { drawerWaitingFrame } from "@/lib/domain/operations";
import { allowedTargets } from "@/lib/domain/status";
import { StorePrescriptionCheck } from "./store-prescription-check";
import type {SupplierOrderData} from "@/lib/domain/supplier-orders";

import type {ClientDelivery} from "@/lib/domain/client-followup";
import {MedicalReview} from "./medical-review";
import {awaitingDoctor, DoctorReturnButton, OrderActionsButton, StageArrows} from "./order-context-menu";
import { OrderCodeCard } from "./order-code-card";
import {OrderOperationsEditor,ExpressCountdown} from "./order-operations";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { OrderLaboratory } from "./order-laboratory";
import { OrderActions } from "@/components/order-actions";
import { StatusBadge, UrgencyMark } from "@/components/status-badge";
import { Button, Feedback, Field, Input, Panel, Select, TextArea } from "@/components/ui";
import { STATUS_LABEL, STEP_KEYS, STEP_LABEL, STEP_STATUS_LABEL, type AppRole, type OrderStatus, type StepKey } from "@/lib/domain/constants";
import { can } from "@/lib/domain/permissions";
import { canCompleteStep, canStartStep, prontoBlockers } from "@/lib/domain/assembly";
import { visibleOrderNumber } from "@/lib/domain/orders";
import { dueDeltaLabel } from "@/lib/domain/urgency";
import { safeStoragePath, validateAttachment } from "@/lib/domain/files";
import { formatDateTime, formatDiopter } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { LensSpec, OccurrenceRow, OrderRow, StepRow, StockRow } from "@/lib/types";
import { advanceStep, moveStock, removeAttachment, saveOccurrence, updateOccurrence } from "@/server/actions";
import type { OrderMessage } from "@/server/order-detail";
import { replyMessage } from "@/server/parties";
import { isReadOnly } from "@/lib/domain/permissions";
import { forecastOrder, orderAtDoctor, formatForecastDate, sellerUpdateMessage, whatsappLink } from "@/lib/domain/forecast";
import { NotifySeller, RiskChip } from "./forecast-ui";
import { LensGauge } from "./lens";
import { PrintButton } from "./print-button";
import { cn } from "@/lib/utils";

type HistoryItem = { id: string; from_status: string | null; to_status: string; note: string | null; created_at: string; user_name?: string };
type AttachmentItem = {
  id: string;
  entity_type: string;
  entity_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  created_at?: string;
  url?: string;
};
type MovementItem = { id: string; movement_type: string; quantity: number; signed_delta: number; reason: string; created_at: string; public_code?: string };

export function OrderWorkspace({
  order,
  nowIso,
  steps,
  history,
  occurrences,
  categories,
  attachments,
  movements,
  role,
  mode,
  seller = null,
  messages = [],
  clientDelivery: _clientDelivery=null,
  clientContact=null,
  supplierOrder,
  labHistory = null,
}: {
  supplierOrder?:SupplierOrderData;
  labHistory?: LabHistory | null;
  clientDelivery?:ClientDelivery|null;
  clientContact?:ClientContactInfo|null;
  nowIso:string;
  seller?: { id: string; name: string; phone: string | null; whatsapp: string | null } | null;
  messages?: OrderMessage[];
  order: OrderRow;
  steps: StepRow[];
  history: HistoryItem[];
  occurrences: OccurrenceRow[];
  categories: { id: string; name: string }[];
  attachments: AttachmentItem[];
  movements: MovementItem[];
  role: AppRole;
  mode: "laboratorio" | "montagem";
}) {
  const spec = (order.lens_spec ?? {}) as LensSpec;
  const osNumber = visibleOrderNumber(order);
  const openOccurrences = occurrences.filter((item) => item.status === "aberta" || item.status === "em_tratamento").length;
  const blockers = prontoBlockers({
    steps: steps.map((step) => ({ key: step.step_key, status: step.status })),
    openOccurrences,
  });
  const finished = ["pronto", "entregue", "cancelado"].includes(order.status);
  const waitingFrame = drawerWaitingFrame(order);
  const waitingDoctor = awaitingDoctor({status:order.status,medicalRequired:order.medical_review_required,medicalApproved:order.medical_review_approved_at});
  const menuOrder = {id:order.id,number:osNumber,status:order.status,clientName:order.client_name,detailsHref:"#",medicalRequired:order.medical_review_required,medicalApproved:order.medical_review_approved_at,updatedAt:order.updated_at};
  const snapshot = supplierOrder?.snapshots[0];
  const lens = order.status === "aguardando_lentes" && snapshot ? positionProgress({ stage: snapshot.data.last_stage, step: snapshot.data.history.at(-1)?.description, dispatchedAt: snapshot.data.dispatched_at_raw, collectedAt: snapshot.collected_at }) : null;
  const arrival = compareForecast(order.due_at, order.lens_expected_at);
  const followup = {reason:order.followup_reason??null,note:order.followup_note??null,since:order.followup_since??null};
  const canFollow = ["admin","gestor","montador","estoquista"].includes(role);
  // "Lançamento rápido" é só o texto automático da entrada: não informa nada sobre o serviço.
  const useful = (text: string | null | undefined) => (text && !/^lançamento rápido\.?$/i.test(text.trim()) ? text : null);
  const description = useful(order.service_description);
  const notes = useful(order.notes);
  const orderedSteps = STEP_KEYS.map((key) => steps.find((step) => step.step_key === key)).filter(Boolean) as StepRow[];

  return (
    <div className="lab-ws grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="grid min-w-0 grid-cols-1 gap-4">
        <Panel className="p-4 md:p-5">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-sm text-[var(--link)]">OS {osNumber}</p>
              <h1 className="text-xl font-semibold">{order.client_name}</h1>
              {description ? <p className="mt-1 text-sm text-[var(--muted)]">{description}</p> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {order.priority === "critica" ? <span className="rounded-full bg-[var(--danger-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--danger)]">Prioridade crítica</span> : null}
              <StatusBadge status={order.status} waitingFrame={waitingFrame} />
              {finished || waitingFrame ? null : <UrgencyMark urgency={order.urgency} />}
            </div>
          </div>
          <StatusFlow status={order.status} medical={Boolean(order.medical_review_required)} />

          {/* Avisos que pedem atenção, antes dos dados */}
          <div className="mt-3 grid gap-3 empty:hidden">
            {order.audit_off_at&&<OffBanner id={order.id} offAt={order.audit_off_at} editable={can(role,"orders.status")}/>}
            {waitingDoctor&&can(role,"orders.write")?<div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--warning-soft)] px-3 py-2.5"><p className="min-w-0 flex-1 text-sm text-[var(--warning)]"><b>Aguardando retorno do médico.</b> Quando voltar liberado, confirme aqui.</p><DoctorReturnButton order={menuOrder}/></div>:null}
            {order.medical_review_approved_at && <MedicalReturnChip order={order} />}
            {order.status!=="cancelado"&&order.followup_reason&&<FollowupBanner orderId={order.id} number={osNumber} clientName={order.client_name} state={followup} editable={canFollow}/>}
            <ExpressCountdown operations={order} nowIso={nowIso}/>
          </div>

          <dl className="lg-os-facts">
            <div><dt>{countsLabTime(order) ? "Assistência" : "Prazo do cliente"}</dt><dd>{order.due_at ? formatDateTime(order.due_at) : countsLabTime(order) ? labTimeLabel(order.entered_at, order.completed_at) : "Sem prazo"}</dd>{order.due_at && !finished && !waitingFrame ? <dd data-tone={Date.parse(order.due_at) < Date.parse(nowIso) ? "late" : undefined}>{dueDeltaLabel(order.due_at, new Date(nowIso), order.status)}</dd> : null}</div>
            <div><dt>Lente</dt><dd>{waitingFrame || order.lens_arrived_at ? "Recebida" : lens ? (lens.transit ? "Em percurso" : `${lens.label}${lens.percent != null ? ` · ${lens.percent}%` : ""}`) : order.status === "aguardando_lentes" ? "Sem posição do laboratório" : "—"}</dd>{order.status === "aguardando_lentes" && !waitingFrame ? <dd data-tone={arrival.tone === "risco" ? "late" : undefined}>{order.lens_expected_at ? `Chega ${formatDateTime(order.lens_expected_at)} · ${arrival.label.toLowerCase()}` : arrival.label}</dd> : null}</div>
            <div><dt>Vendedora</dt><dd>{order.seller_name || "Não informada"}</dd>{order.store_name ? <dd>{order.store_name}</dd> : null}</div>
            <div><dt>Laboratório</dt><dd>{order.laboratory_name || "Não informado"}</dd>{order.lens_supplier_ref ? <dd>Pedido {order.lens_supplier_ref}</dd> : null}{order.lab_order_id || order.lab_invoice_number ? <dd>{[order.lab_order_id && order.lab_order_id !== order.lens_supplier_ref ? `Nº no laboratório ${order.lab_order_id}` : null, order.lab_invoice_number ? `Nota ${order.lab_invoice_number}` : null].filter(Boolean).join(" · ")}</dd> : null}{order.doctor_name ? <dd>Médico {order.doctor_name}</dd> : null}</div>
            <div><dt>Entrada</dt><dd>{formatDateTime(order.entered_at)}</dd>{order.external_order_id && order.external_order_id !== osNumber ? <dd>Pedido externo {order.external_order_id}</dd> : null}</div>
            {order.completed_at ? <div><dt>Montagem concluída</dt><dd>{formatDateTime(order.completed_at)}</dd></div> : null}
            {order.delivered_at ? <div><dt>Entregue</dt><dd>{formatDateTime(order.delivered_at)}</dd></div> : null}
          </dl>
          {order.assistance_kind&&<p className="mt-3 text-sm font-semibold text-[var(--link)]">Assistência · {assistanceKindLabel(order.assistance_kind)}{order.assistance_original_number && <> · ID antigo {order.assistance_original_number}</>}{order.assistance_reference && <> · ID {order.assistance_reference}</>}{order.assistance_origin_order_id&&<> · <a className="underline" href={`/laboratorio/${order.assistance_origin_order_id}`}>Ver OS original</a></>}</p>}
          {notes ? <p className="mt-3 whitespace-pre-line rounded-xl bg-[var(--background)] px-3 py-2.5 text-sm">{notes}</p> : null}

          <LabPrescription supplier={supplierOrder} spec={spec} laboratory={order.laboratory_name} />
          <StorePrescriptionCheck supplier={supplierOrder} spec={spec} />

          {/* Um lugar só para mexer na OS: avançar, ações e o que é menos usado recolhido */}
          <div className="lg-os-buttons mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-4">
            {mode === "laboratorio" && can(role,"orders.write") ? <Button variant="secondary" asChild><Link href={`/laboratorio/${order.id}/editar`}>Editar dados</Link></Button> : null}
            <OrderActionsButton role={role} order={menuOrder} />
            <div className="ml-auto"><StageArrows waitingDoctor={waitingDoctor} status={order.status} role={role} orderId={order.id} number={osNumber} /></div>
          </div>
          {order.status === "em_conferencia" && blockers.length > 0 ? (
            <ul className="mt-2 list-disc pl-5 text-sm text-[var(--warning)]">
              {blockers.map((item) => <li key={item}>{item}</li>)}
            </ul>
          ) : null}
          {allowedTargets(order.status, role).length ? <details className="lg-more">
            <summary>Mandar para outra etapa, com observação</summary>
            <OrderActions key={order.status} orderId={order.id} status={order.status} role={role} />
          </details> : null}
          <details className="lg-more" open={order.medical_review_required&&!order.medical_review_approved_at&&!finished ? true : undefined}>
            <summary>Médico, WhatsApp do cliente, armação e lembrete</summary>
            <div className="grid gap-3">
              <MedicalReview key={`medical-${order.updated_at}`} id={order.id} order={order} status={order.status} editable={can(role,"orders.write")}/>
              {clientContact&&order.status!=="cancelado"&&<ClientContact key={`contact-${order.updated_at}`} clientName={order.client_name} id={order.id} status={order.status} contact={clientContact} editable={can(role,"orders.write")}/>}
              {can(role,"orders.write")&&!["pronto","entregue","cancelado"].includes(order.status)&&<OrderOperationsEditor key={order.updated_at} id={order.id} operations={order} status={order.status}/>}
              {can(role,"orders.write") && <OrderLaboratory orderId={order.id}/>}
              {order.status!=="cancelado"&&!order.followup_reason&&canFollow&&<div><FollowupBanner orderId={order.id} number={osNumber} clientName={order.client_name} state={followup} editable/></div>}
            </div>
          </details>
          <details className="lg-more" open={labHistory?.client_name && labHistory.client_name.trim() && !sameName(labHistory.client_name, order.client_name) && !/^os\b/i.test(labHistory.client_name) ? true : undefined}>
            <summary>Dados do laboratório e médico da receita</summary>
            <LabData key={`lab-${order.updated_at}`} orderId={order.id} clientName={order.client_name} doctor={order.doctor_name ?? null} history={labHistory} canEdit={["admin","gestor","montador","estoquista"].includes(role)} canRename={["admin","gestor"].includes(role)} />
          </details>
          <details className="lg-more">
            <summary>Código de barras, etiqueta e impressão</summary>
            <OrderCodeCard id={order.id} number={osNumber} />
            <div className="no-print mt-3"><PrintButton label="Imprimir relatório da OS" /></div>
          </details>
        </Panel>

        <ForecastPanel order={order} steps={steps} seller={seller} messages={messages} role={role} />
        {supplierOrder&&<SupplierOrderPanel key={`${order.id}-${order.lens_supplier_ref??""}-${visibleOrderNumber(order)}`} orderId={order.id} orderNumber={visibleOrderNumber(order)} supplierRef={order.lens_supplier_ref??null} laboratory={{id:order.laboratory_id,code:order.laboratory_code,name:order.laboratory_name}} data={supplierOrder} canConsult={order.status==="aguardando_lentes"&&!order.lens_arrived_at&&!order.audit_off_at} editable={can(role,"orders.write")}/>}

        <div id="fotos" className="scroll-mt-24 empty:hidden"><AttachmentBox
          title="Fotos do serviço"
          entityType="order"
          entityId={order.id}
          orderId={order.id}
          role={role}
          attachments={attachments.filter((item) => item.entity_type === "order")}
        /></div>


        <Panel className="p-4">
<details><summary className="cursor-pointer text-sm font-semibold">Etapas técnicas · opcional</summary>
          <p className="mt-2 text-xs text-[var(--muted)]">Não é preciso finalizar uma a uma para liberar a montagem. Use os registros para descrever o que aconteceu e anexar fotos.</p>
          {order.status === "aguardando_montagem" ? (
            <p className="mt-2 rounded-md bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--link)]">
              Para liberar as etapas, mova a OS para <strong>Em montagem</strong> no botão “Movimentar” acima.
            </p>
          ) : order.status === "aguardando_lentes" ? (
            <p className="mt-2 rounded-md bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--warning)]">
              As etapas ficam bloqueadas até as lentes chegarem.
            </p>
          ) : null}
          <div className="mt-3 grid gap-3">
            {orderedSteps.length === 0 ? <p className="text-sm text-[var(--muted)]">As etapas são criadas com a OS. Se não aparecerem, recarregue após a abertura.</p> : null}
            {orderedSteps.map((step) => (
              <StepCard
                key={step.id}
                step={step}
                steps={orderedSteps}
                orderId={order.id}
                orderStatus={order.status}
                role={role}
                attachments={attachments.filter((item) => item.entity_id === step.id)}
              />
            ))}
          </div>
</details>        </Panel>

        <Panel className="p-4">
          <details open={openOccurrences > 0}>
          <summary className="cursor-pointer text-sm font-semibold">Ocorrências (BO){openOccurrences ? ` · ${openOccurrences} aberta(s)` : " · nenhuma aberta"}</summary>
          <div className="mt-3 grid gap-3">
            {occurrences.length === 0 ? <p className="text-sm text-[var(--muted)]">Nenhuma ocorrência nesta OS.</p> : null}
            {occurrences.map((item) => (
              <OccurrenceCard key={item.id} item={item} role={role} orderId={order.id} />
            ))}
          </div>
          {can(role, "quality.write") ? <OccurrenceForm orderId={order.id} categories={categories} /> : null}
          </details>
        </Panel>

      </div>

      <div className="grid gap-4 self-start">
        <Panel className="overflow-hidden p-0">
          <h2 className="border-b border-[var(--line)] px-4 py-3 font-medium">Histórico da OS</h2>
          <HistoryChat history={history} photos={attachments.filter((item) => item.entity_type === "order")} />
          {can(role,"quality.write")&&!["entregue","cancelado"].includes(order.status)?<div className="lg-chat-compose border-t border-[var(--line)] bg-[var(--surface-secondary)] p-3"><StageNoteEditor key={`${order.id}-${order.status}`} id={order.id} status={order.status}/></div>:null}
        </Panel>
        <ConsumeBox orderId={order.id} role={role} movements={movements} />
      </div>
    </div>
  );
}

function ForecastPanel({
  order,
  steps,
  seller,
  messages,
  role,
}: {
  order: OrderRow;
  steps: StepRow[];
  seller: { id: string; name: string; phone: string | null; whatsapp: string | null } | null;
  messages: OrderMessage[];
  role: AppRole;
}) {
  const stepsDone = steps.filter((step) => step.status === "concluida").length;
  const forecast = forecastOrder({ status: order.status, dueAt: order.due_at, lensExpectedAt: order.lens_expected_at, stepsDone , atDoctor: orderAtDoctor(order), waitingFrame: drawerWaitingFrame(order) });
  const message = sellerUpdateMessage({
    sellerName: seller?.name ?? order.seller_name,
    number: order.number,
    clientName: order.client_name,
    status: order.status,
    dueAt: order.due_at,
    forecast,
    externalOrderId: order.external_order_id,
  });
  const link = whatsappLink(seller?.whatsapp || seller?.phone, message);
  const pendingMessages = messages.filter((item) => item.status !== "respondido");

  return (
    <Panel className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3.5">
        <h2 className="text-[15px] font-semibold">Previsão e comunicação</h2>
        <RiskChip risk={forecast.risk} />
      </div>
      <div className="grid gap-5 px-5 py-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <LensGauge value={forecast.progress} risk={forecast.risk} size={104} label="concluído" />
            <div className="grid gap-2 text-[13px]">
              <div>
                <p className="text-[var(--muted)]">Estimativa de pronta</p>
                <p className="text-base font-semibold">
                  {forecast.projectedReadyAt ? formatForecastDate(forecast.projectedReadyAt) : forecast.risk === "pronta" ? "Já está pronta" : "—"}
                </p>
              </div>
              <div>
                <p className="text-[var(--muted)]">{countsLabTime(order) ? "Assistência · sem prazo" : "Prazo combinado"}</p>
                <p className="font-medium">{order.due_at ? formatForecastDate(order.due_at) : countsLabTime(order) ? labTimeLabel(order.entered_at, order.completed_at) : "Sem prazo"}</p>
              </div>
            </div>
          </div>
          <p
            className={`rounded-lg px-3 py-2.5 text-[13px] ${forecast.risk === "risco" || forecast.risk === "atrasada" ? "bg-[var(--danger-soft)] font-medium text-[var(--danger)]" : forecast.risk === "atencao" ? "bg-[var(--warning-soft)] text-[var(--warning)]" : "bg-[var(--background)] text-[var(--muted)]"}`}
          >
            {forecast.reason}
            {forecast.risk === "risco" ? " Priorize esta OS e avise o vendedor agora." : ""}
          </p>
        </div>

        <div className="flex flex-col gap-3 lg:border-l lg:border-[var(--line)] lg:pl-5">
          <div className="flex flex-col gap-1">
            <p className="text-[13px] font-medium text-[var(--muted)]">Vendedor</p>
            <p className="text-sm font-semibold">{seller?.name ?? order.seller_name ?? "Não informado"}</p>
            {seller && !link ? <p className="text-xs text-[var(--warning)]">Sem WhatsApp no cadastro do vendedor — copie a mensagem.</p> : null}
          </div>
          {!isReadOnly(role) && (seller || order.seller_name) ? (
            <>
              <pre className="max-h-36 overflow-auto whitespace-pre-wrap rounded-lg bg-[var(--background)] px-3 py-2.5 font-sans text-xs text-[var(--muted)]">{message}</pre>
              <NotifySeller message={message} link={link} sellerName={seller?.name ?? order.seller_name} />
            </>
          ) : null}
          <div id="recados-da-os" className="mt-1 flex scroll-mt-28 items-center justify-between">
            <p className="text-[13px] font-medium text-[var(--muted)]">
              Recados desta OS {pendingMessages.length > 0 ? <span className="ml-1 rounded-md bg-[var(--danger-soft)] px-1.5 text-xs font-semibold text-[var(--danger)]">{pendingMessages.length} sem resposta</span> : null}
            </p>
            <Link href="/recados" className="text-xs font-semibold text-[var(--link)] hover:underline">Todos os recados</Link>
          </div>
          {messages.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">Nenhum recado do vendedor ou da loja nesta OS.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {messages.slice(-4).map((item) => (
                <MessageItem key={item.id} item={item} canReply={can(role, "messages.reply")} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </Panel>
  );
}

function MessageItem({ item, canReply }: { item: OrderMessage; canReply: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <li className="rounded-lg border border-[var(--line)] px-3 py-2.5 text-[13px]">
      <p className="text-[11px] text-[var(--muted)]">{item.sender_label} · {formatDateTime(item.created_at)}</p>
      <p className="mt-0.5 whitespace-pre-wrap">{item.body}</p>
      {item.reply_body ? (
        <p className="mt-2 whitespace-pre-wrap rounded-md bg-[var(--accent-soft)] px-2.5 py-1.5 text-[var(--link)]">
          <span className="font-semibold">Laboratório:</span> {item.reply_body}
        </p>
      ) : canReply ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const formData = new FormData(form);
            formData.set("id", item.id);
            startTransition(async () => {
              const result = await replyMessage(formData);
              if (!result.ok) setError(result.message);
              else {
                setError(null);
                form.reset();
                router.refresh();
              }
            });
          }}
        >
          <input name="reply" required maxLength={800} placeholder="Responder ao vendedor" className="h-8 min-w-0 flex-1 rounded-md border border-[var(--line)] px-2.5 text-[13px] outline-none focus:border-[var(--focus)]" />
          <Button type="submit" size="sm" disabled={pending}>{pending ? "..." : "Responder"}</Button>
        </form>
      ) : null}
      <Feedback error={error} />
    </li>
  );
}

function StepCard({
  step,
  steps,
  orderId,
  orderStatus,
  role,
  attachments,
}: {
  step: StepRow;
  steps: StepRow[];
  orderId: string;
  orderStatus: OrderRow["status"];
  role: AppRole;
  attachments: AttachmentItem[];
}) {
  const snapshots = steps.map((item) => ({ key: item.step_key, status: item.status }));
  const executable = ["em_montagem", "em_correcao", "em_conferencia"].includes(orderStatus);
  const startOk = executable && canStartStep(snapshots, step.step_key);
  const completeOk = executable && canCompleteStep(snapshots, step.step_key);
  const position = STEP_KEYS.indexOf(step.step_key) + 1;
  const isActive = step.status === "em_andamento" || step.status === "reprovada" || startOk;

  if (step.status === "concluida") {
    return (
      <details className="group rounded-lg border border-[var(--line)] bg-[var(--bg-f6faf9)]">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--accent)] text-xs font-bold text-white">✓</span>
          <span className="flex-1 font-medium">{STEP_LABEL[step.step_key]}</span>
          <span className="text-xs text-[var(--muted)]">Concluída {formatDateTime(step.completed_at)}</span>
          <span className="text-xs font-semibold text-[var(--link)] group-open:hidden">Detalhes</span>
        </summary>
        <div className="border-t border-[var(--line)] px-3 pb-3">
          {step.notes ? <p className="mt-2 text-sm">{step.notes}</p> : null}
          {can(role, "assembly.write") ? (
            <StepForm orderId={orderId} stepKey={step.step_key} canStart={false} canComplete={false} canReopen />
          ) : null}
          <AttachmentBox title="Fotos da etapa" entityType="step" entityId={step.id} orderId={orderId} role={role} attachments={attachments} compact />
        </div>
      </details>
    );
  }

  if (!isActive) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-dashed border-[var(--edge-d5dde0)] px-3 py-2.5 text-[var(--muted)]">
        <span className="grid h-6 w-6 place-items-center rounded-full border border-[var(--line)] text-xs font-bold">{position}</span>
        <span className="flex-1 font-medium">{STEP_LABEL[step.step_key]}</span>
        <span className="text-xs">{executable ? "Aguarda a etapa anterior" : "Bloqueada até a montagem começar"}</span>
      </div>
    );
  }

  return (
    <article className="rounded-xl border-2 border-[var(--focus)] bg-[var(--surface)] p-3.5 shadow-[0_6px_18px_-12px_rgba(14,107,98,0.6)]">
      <div className="flex items-center gap-3">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--accent-soft)] text-sm font-bold text-[var(--link)] ring-2 ring-[var(--focus)]">{position}</span>
        <h3 className="flex-1 text-[15px] font-semibold">{STEP_LABEL[step.step_key]}</h3>
        <span
          className={cn(
            "rounded-md px-2 py-0.5 text-xs font-semibold",
            step.status === "reprovada" ? "bg-[var(--danger-soft)] text-[var(--danger)]" : step.status === "em_andamento" ? "bg-[var(--accent-soft)] text-[var(--link)]" : "bg-[var(--surface-secondary)] text-[var(--muted)]",
          )}
        >
          {step.status === "pendente" ? "Próxima etapa" : STEP_STATUS_LABEL[step.status]}
        </span>
      </div>
      {step.started_at ? <p className="mt-1.5 text-xs text-[var(--muted)]">Iniciada {formatDateTime(step.started_at)}</p> : null}
      {step.notes ? <p className="mt-2 text-sm">{step.notes}</p> : null}
      {can(role, "assembly.write") ? (
        <StepForm orderId={orderId} stepKey={step.step_key} canStart={startOk} canComplete={completeOk} canReopen={false} />
      ) : null}
      <AttachmentBox title="Fotos da etapa" entityType="step" entityId={step.id} orderId={orderId} role={role} attachments={attachments} compact />
    </article>
  );
}

function StepForm({
  orderId,
  stepKey,
  canStart,
  canComplete,
  canReopen,
}: {
  orderId: string;
  stepKey: StepKey;
  canStart: boolean;
  canComplete: boolean;
  canReopen: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(action: string, form: HTMLFormElement) {
    const formData = new FormData(form);
    formData.set("action", action);
    formData.set("orderId", orderId);
    formData.set("stepKey", stepKey);
    startTransition(async () => {
      const result = await advanceStep(formData);
      if (!result.ok) {
        setMessage(null);
        setError(result.message);
        return;
      }
      setError(null);
      setMessage(result.message ?? "Etapa registrada.");
      form.reset();
      router.refresh();
    });
  }

  return (
    <form className="mt-3 grid gap-2" onSubmit={(event) => event.preventDefault()}>
      <TextArea name="notes" placeholder="Registro da etapa" />
      <div className="grid gap-2 sm:grid-cols-2">
        <Input name="conferido" placeholder="Valor conferido" />
        <Input name="divergencia" placeholder="Divergência, se houver" />
      </div>
      <Input name="reason" placeholder="Motivo, obrigatório para reprovar ou reabrir" />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" disabled={!canStart || pending} onClick={(event) => submit("iniciar", event.currentTarget.form!)}>Iniciar</Button>
        <Button type="button" disabled={!canComplete || pending} onClick={(event) => submit("concluir", event.currentTarget.form!)}>Concluir</Button>
        <Button type="button" variant="danger" disabled={pending} onClick={(event) => submit("reprovar", event.currentTarget.form!)}>Reprovar</Button>
        <Button type="button" variant="secondary" disabled={!canReopen || pending} onClick={(event) => submit("reabrir", event.currentTarget.form!)}>Devolver para correção</Button>
      </div>
      <Feedback error={error} message={message} />
    </form>
  );
}

function OccurrenceForm({ orderId, categories }: { orderId: string; categories: { id: string; name: string }[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (categories.length === 0) return <p className="mt-3 text-sm">Cadastre uma categoria de defeito em Configurações.</p>;
  return (
    <form
      className="mt-4 grid gap-2 border-t border-[var(--line)] pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const formData = new FormData(form);
        startTransition(async () => {
          const result = await saveOccurrence(formData);
          if (!result.ok) setError(result.message);
          else {
            setError(null);
            form.reset();
            router.refresh();
          }
        });
      }}
    >
      <input type="hidden" name="orderId" value={orderId} />
      <div className="grid gap-2 md:grid-cols-3">
        <Select name="categoryId" required defaultValue={categories[0]?.id}>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </Select>
        <Select name="stepKey" defaultValue="">
          <option value="">Etapa não informada</option>
          {STEP_KEYS.map((key) => <option key={key} value={key}>{STEP_LABEL[key]}</option>)}
        </Select>
        <Select name="severity" defaultValue="media">
          <option value="baixa">Baixa</option>
          <option value="media">Média</option>
          <option value="alta">Alta</option>
          <option value="critica">Crítica</option>
        </Select>
      </div>
      <TextArea name="description" required placeholder="Descrição da ocorrência" />
      <Input name="correctiveAction" placeholder="Ação corretiva" />
      <Button type="submit" disabled={pending}>{pending ? "Salvando..." : "Registrar ocorrência"}</Button>
      <Feedback error={error} />
    </form>
  );
}

function OccurrenceCard({ item, role, orderId }: { item: OccurrenceRow; role: AppRole; orderId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <article className="rounded-md border border-[var(--line)] p-3 text-sm">
      <div className="flex justify-between gap-2">
        <strong>{item.category_name}</strong>
        <span>{item.status}</span>
      </div>
      <p className="mt-1">{item.description}</p>
      <p className="text-xs text-[var(--muted)]">{formatDateTime(item.occurred_at)} · {item.severity} {item.step_key ? `· ${STEP_LABEL[item.step_key]}` : ""}</p>
      {can(role, "quality.write") ? (
        <form
          className="mt-2 grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            startTransition(async () => {
              const result = await updateOccurrence(formData);
              if (!result.ok) setError(result.message);
              else router.refresh();
            });
          }}
        >
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="orderId" value={orderId} />
          <Select name="status" defaultValue={item.status}>
            <option value="aberta">Aberta</option>
            <option value="em_tratamento">Em tratamento</option>
            <option value="resolvida">Resolvida</option>
            <option value="dispensada">Dispensada</option>
          </Select>
          <Input name="correctiveAction" defaultValue={item.corrective_action ?? ""} placeholder="Ação corretiva" />
          <Input name="closingNote" defaultValue={item.closing_note ?? ""} placeholder="Observação de encerramento" />
          <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Salvando..." : "Atualizar ocorrência"}</Button>
          <Feedback error={error} />
        </form>
      ) : null}
    </article>
  );
}

function AttachmentBox({
  title,
  entityType,
  entityId,
  orderId,
  role,
  attachments,
  compact = false,
}: {
  title: string;
  entityType: "order" | "step" | "occurrence";
  entityId: string;
  orderId: string;
  role: AppRole;
  attachments: AttachmentItem[];
  compact?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const canUpload = can(role, "orders.write") || can(role, "assembly.write") || can(role, "stock.write");

  function uploadFile(file: File | undefined, input: HTMLInputElement) {
    if (!file) return;
    const invalid = validateAttachment(file);
    if (invalid) {
      setError(invalid);
      input.value = "";
      return;
    }
    startTransition(async () => {
      const id = crypto.randomUUID();
      const path = safeStoragePath(entityType, entityId, file.type, id);
      const supabase = createClient();
      const { data: authData } = await supabase.auth.getUser();
      const uploaded = await supabase.storage.from("lab-files").upload(path, file, { contentType: file.type });
      if (uploaded.error) {
        setError(uploaded.error.message);
        input.value = "";
        return;
      }
      const inserted = await supabase.from("attachments").insert({
        id,
        entity_type: entityType,
        entity_id: entityId,
        storage_path: path,
        file_name: file.name.slice(0, 120),
        mime_type: file.type,
        size_bytes: file.size,
        uploaded_by: authData.user?.id,
      });
      if (inserted.error) {
        setError(inserted.error.message);
        input.value = "";
        return;
      }
      setError(null);
      input.value = "";
      router.refresh();
    });
  }

  return (
    <div className={compact ? "mt-3" : ""}>
      <Panel className={compact ? "border-0 p-0 shadow-none" : "p-4"}>
        {!compact ? (
          <>
            <h2 className="font-medium">{title}</h2>
            <p className="mt-1 text-xs text-[var(--muted)]">Fica no histórico da OS e sai no relatório impresso.</p>
          </>
        ) : (
          <p className="mt-2 text-xs font-medium text-[var(--muted)]">{title}</p>
        )}
        {attachments.length === 0 && !compact ? <p className="mt-2 text-sm text-[var(--muted)]">Nenhuma foto nesta OS ainda.</p> : null}
        <ul className={compact ? "mt-2 grid gap-2" : "mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3"}>
          {attachments.map((item) => {
            const isImage = item.mime_type.startsWith("image/");
            return (
              <li key={item.id} className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                {item.url && isImage ? (
                  <a href={item.url} target="_blank" rel="noreferrer" className="block">
                    <img src={item.url} alt={item.file_name} className="h-36 w-full object-cover" />
                  </a>
                ) : (
                  <p className="px-3 py-4 text-sm">
                    {item.url ? (
                      <a className="text-[var(--link)] underline" href={item.url} target="_blank" rel="noreferrer">{item.file_name}</a>
                    ) : (
                      item.file_name
                    )}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs text-[var(--muted)]">
                  <span className="truncate">{formatDateTime(item.created_at)}</span>
                  <button
                    className="shrink-0 text-[var(--danger)]"
                    type="button"
                    onClick={() => {
                      startTransition(async () => {
                        const result = await removeAttachment(item.id, item.storage_path, orderId);
                        if (!result.ok) setError(result.message);
                        else router.refresh();
                      });
                    }}
                  >
                    Excluir
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        {canUpload ? (
          <details className="mt-3"><summary className="cursor-pointer py-1 text-sm font-semibold text-[var(--link)]">Adicionar foto ou PDF</summary><div className={compact ? "mt-2 grid gap-2" : "mt-2 flex flex-wrap gap-2"}>
            <Field label="Tirar foto">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                disabled={pending}
                onChange={(event) => uploadFile(event.target.files?.[0], event.target)}
              />
            </Field>
            <Field label="Galeria ou PDF">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                disabled={pending}
                onChange={(event) => uploadFile(event.target.files?.[0], event.target)}
              />
            </Field>
          </div></details>
        ) : null}
        {pending ? <p className="mt-2 text-xs text-[var(--muted)]">Enviando…</p> : null}
        <Feedback error={error} />
      </Panel>
    </div>
  );
}

function ConsumeBox({ orderId, role, movements }: { orderId: string; role: AppRole; movements: MovementItem[] }) {
  const router = useRouter();
  const [results, setResults] = useState<StockRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <Panel className="p-4">
      <details open={movements.length > 0}><summary className="min-h-9 cursor-pointer text-sm font-semibold">Consumo de lentes do estoque{movements.length ? ` · ${movements.length}` : ""}</summary>
      <p className="mt-1 text-xs text-[var(--muted)]">A baixa não acontece ao mudar o status. Cada OS consome o mesmo item uma única vez.</p>
      <ul className="mt-3 grid gap-2 text-sm">
        {movements.map((item) => (
          <li key={item.id}>
            {item.public_code} · {item.movement_type} · {item.signed_delta > 0 ? "+" : ""}{item.signed_delta} · {formatDateTime(item.created_at)}
          </li>
        ))}
        {movements.length === 0 ? <li className="text-[var(--muted)]">Nenhum consumo registrado.</li> : null}
      </ul>
      {can(role, "stock.consume") ? (
        <form
          className="mt-3 grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            formData.set("type", "consumo");
            formData.set("orderId", orderId);
            startTransition(async () => {
              const result = await moveStock(formData);
              if (!result.ok) {
                setMessage(null);
                setError(result.message);
                return;
              }
              setError(null);
              setMessage(result.message ?? "Consumo registrado.");
              router.refresh();
            });
          }}
        >
          <Input
            placeholder="Buscar código LN-"
            onChange={(event) => {
              const value = event.target.value.trim();
              if (value.length < 3) return;
              const supabase = createClient();
              void supabase
                .from("lens_prescription_stock")
                .select("*")
                .ilike("public_code", `%${value.replace(/[%_]/g, "")}%`)
                .limit(6)
                .then(({ data }) => setResults((data ?? []) as StockRow[]));
            }}
          />
          <Select name="stockId" required defaultValue="">
            <option value="" disabled>Selecione a lente</option>
            {results.map((item) => (
              <option key={item.id} value={item.id}>
                {item.public_code} · {formatDiopter(item.sphere_cents)} / {formatDiopter(item.cylinder_cents)} · saldo {item.current_qty}
              </option>
            ))}
          </Select>
          <Input name="quantity" type="number" min={1} required placeholder="Quantidade" />
          <Input name="reason" required placeholder="Motivo do consumo" defaultValue="Consumo na montagem" />
          <Button type="submit" disabled={pending}>{pending ? "Registrando..." : "Registrar consumo"}</Button>
          <Feedback error={error} message={message} />
        </form>
      ) : null}
      </details>
    </Panel>
  );
}

/** Ordem do fluxo para as pílulas de status (Conferência Médico só quando há indicação médica). */
function StatusFlow({ status, medical }: { status: OrderStatus; medical: boolean }) {
  if (status === "cancelado") return null;
  const flow: OrderStatus[] = ["aguardando_lentes", "em_montagem", ...(medical || status === "em_conferencia" ? (["em_conferencia"] as OrderStatus[]) : []), "pronto", "entregue"];
  const at = status === "em_correcao" ? flow.indexOf("em_montagem") : flow.indexOf(status === "aguardando_montagem" ? "em_montagem" : status);
  return (
    <ol aria-label="Status da OS" className="mt-3 flex flex-wrap items-center gap-1.5">
      {flow.map((item, index) => (
        <li key={item} className="flex items-center gap-1.5">
          <span className="lg-pill" data-state={index < at ? "done" : index === at ? "current" : undefined} aria-current={index === at ? "step" : undefined}>
            {status === "em_correcao" && index === at ? "Em correção" : STATUS_LABEL[item]}
          </span>
          {index < flow.length - 1 ? <span aria-hidden className="text-[var(--muted)]">›</span> : null}
        </li>
      ))}
    </ol>
  );
}

/** Histórico de status e fotos em formato de conversa, do mais antigo para o mais novo. */
function HistoryChat({ history, photos }: { history: HistoryItem[]; photos: AttachmentItem[] }) {
  const items = [
    ...history.map((item) => ({ kind: "status" as const, at: item.created_at, item })),
    ...photos.map((item) => ({ kind: "photo" as const, at: item.created_at, item })),
  ].sort((a, b) => Date.parse(a.at ?? "") - Date.parse(b.at ?? ""));
  if (!items.length) return <p className="p-4 text-sm text-[var(--muted)]">Nenhum registro ainda.</p>;
  return (
    <ol className="lg-chat max-h-[560px] overflow-y-auto" aria-label="Histórico da OS">
      {items.map((entry) => {
        if (entry.kind === "photo") {
          const photo = entry.item;
          return (
            <li key={`foto-${photo.id}`} className="lg-bubble" data-out="true">
              <span className="block text-xs font-semibold text-[var(--sidebar-active-text,var(--link))]">Foto anexada</span>
              {photo.url && photo.mime_type.startsWith("image/") ? (
                <a className="mt-1 block" href={photo.url} target="_blank" rel="noreferrer"><img src={photo.url} alt={photo.file_name} className="h-28 w-28 rounded-md object-cover" /></a>
              ) : <span className="block text-sm">{photo.file_name}</span>}
              <span className="mt-1 block text-right text-[11px] text-[var(--muted)]">{formatDateTime(photo.created_at)}</span>
            </li>
          );
        }
        const item = entry.item;
        const label = `${item.from_status ? `${STATUS_LABEL[item.from_status as OrderStatus] ?? item.from_status} → ` : ""}${STATUS_LABEL[item.to_status as OrderStatus] ?? item.to_status}`;
        return (
          <li key={item.id} className="contents">
            <span className="lg-chat-event">{label} · {formatDateTime(item.created_at)}</span>
            {item.note ? (
              <span className="lg-bubble" data-out="true">
                {item.user_name ? <span className="block text-xs font-semibold text-[var(--sidebar-active-text,var(--link))]">{item.user_name}</span> : null}
                <span className="block text-sm">{item.note}</span>
                <span className="mt-1 block text-right text-[11px] text-[var(--muted)]">{formatDateTime(item.created_at)}</span>
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
