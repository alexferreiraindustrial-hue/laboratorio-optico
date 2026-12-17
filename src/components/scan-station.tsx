"use client";
// PDV da produção: escolhe a ação (teclas F1–F5) e bipa as OS uma atrás da outra.
// Cada bipe usa uma ação que o sistema já tinha (mesmas regras e histórico de sempre).
// Ao lado, o cupom do turno; embaixo, o radar das OS atrasadas ou perto de atrasar.
import { BellRing, Building2, Camera, CameraOff, Check, ClipboardCheck, Expand, Glasses, MoveHorizontal, PackageCheck, PackageOpen, ScanLine, Shrink, Stethoscope, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { STATUS_LABEL, type AppRole, type OrderStatus } from "@/lib/domain/constants";
import { deadlineText, pdvAlerts, RADAR_STATUSES, radarGroups, type RadarLane, type RadarOrder } from "@/lib/domain/pdv";
import { can } from "@/lib/domain/permissions";
import { isPublicCode } from "@/lib/domain/qr";
import { isLocationNumber } from "@/lib/domain/location-code";
import { parseScanCode, SCAN_ACTIONS, scanAlreadyDone, scanBlockReason, type ScanAction } from "@/lib/domain/scan";
import { createClient } from "@/lib/supabase/client";
import { changeOrderStatus } from "@/server/actions";
import { confirmClientDelivery } from "@/server/fast-operations-actions";
import { approveMedicalReview } from "@/server/followup-actions";
import { quickMoveOrders } from "@/server/quick-actions";
import { receiveOrderFrame } from "@/server/operations-actions";
import { repositionOrder } from "@/server/reposition-actions";
import { REPOSITION_LABEL, REPOSITION_TARGETS, type RepositionTarget } from "@/lib/domain/reposition";
import { AUDIT_OPEN_STATUSES, AUDIT_ORDER, AUDIT_POSITIONS, type AuditPosition } from "@/lib/domain/audit";
import { auditMoveOrder, reactivateOrder } from "@/server/audit-actions";
import { useAutoScan } from "./use-auto-scan";
import { laboratoryOptions, updateOrderLaboratory } from "@/server/flow-actions";
import { loadScans, recordScan, type ScanRecord } from "@/server/pdv-scans";
import { AuditPanel, loadAuditSession, saveAuditSession, type AuditRow, type AuditSession } from "./audit-panel";

const ICONS: Record<ScanAction, typeof Check> = { lente: PackageOpen, pronto: Check, medico: Stethoscope, voltou: Undo2, entregue: PackageCheck, armacao: Glasses, corrigir: MoveHorizontal, auditoria: ClipboardCheck, laboratorio: Building2 };
const ORDER: ScanAction[] = ["lente", "pronto", "medico", "voltou", "entregue", "armacao", "corrigir", "auditoria", "laboratorio"];
const KEYS: Record<ScanAction, string> = { lente: "F1", pronto: "F2", medico: "F3", voltou: "F4", entregue: "F5", armacao: "F6", corrigir: "F7", auditoria: "F8", laboratorio: "F9" };

type Found = { audit_off_at?: string | null; laboratory_id?: string | null; id: string; number: string; external_order_id: string | null; client_name: string; status: string; medical_review_required: boolean | null; medical_review_approved_at: string | null; updated_at: string; frame_state: string | null; lens_arrived_at: string | null };
type Fix = { to: RepositionTarget; note: string };
type LogItem = { key: number | string; at: string; who?: string | null; code: string; ok: boolean; repeat?: boolean; audit?: "confere" | "corrigida"; title: string; client?: string; detail: string; action: ScanAction; id?: string };
type Display = { tone: "idle" | "ok" | "err" | "busy" | "rep"; number: string; client: string; line: string };

export function allowedScanActions(role: AppRole): ScanAction[] {
  return ORDER.filter((action) => {
    if (action === "entregue") return ["admin", "gestor"].includes(role) && can(role, "orders.deliver");
    if (action === "voltou") return can(role, "orders.write");
    if (action === "corrigir" || action === "auditoria" || action === "laboratorio") return ["admin", "gestor", "montador"].includes(role);
    return can(role, "orders.status");
  });
}

function beep(ok: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator(); const gain = ctx.createGain();
    osc.frequency.value = ok ? 1250 : 320; gain.gain.value = 0.08;
    osc.connect(gain); gain.connect(ctx.destination); osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.09 : 0.35));
    osc.onended = () => void ctx.close();
  } catch { /* sem som */ }
}

const SAFE_REF = /^[\w\-./ ]+$/;
const visible = (order: { number: string; external_order_id: string | null }) => order.external_order_id && order.external_order_id !== order.number ? order.external_order_id : order.number;

async function findOrder(raw: string): Promise<{ order?: Found; error?: string }> {
  const target = parseScanCode(raw);
  if (!target) return { error: "Código não reconhecido." };
  const supabase = createClient();
  // "*" traz também a marca de off da auditoria geral, quando o banco já tiver a coluna.
  const fields = "*";
  if (target.id) {
    const { data, error } = await supabase.from("service_orders").select(fields).eq("id", target.id).maybeSingle();
    if (error) return { error: error.message };
    return data ? { order: data as Found } : { error: "OS não encontrada." };
  }
  const ref = target.ref!;
  if (!SAFE_REF.test(ref)) return { error: "Código com caracteres estranhos. Confira o leitor." };
  const { data, error } = await supabase.from("service_orders").select(fields).or(`number.eq."${ref}",external_order_id.eq."${ref}"`).not("status", "eq", "cancelado").limit(3);
  if (error) return { error: error.message };
  const rows = (data ?? []) as Found[];
  if (rows.length === 0) return { error: `Nenhuma OS com o número ${ref}.` };
  if (rows.length > 1) return { error: `Mais de uma OS com o número ${ref}. Abra pela busca.` };
  return { order: rows[0] };
}

/** Motivo já preenchido em "Corrigir posição"; em OS entregue vira "Entrega dada por engano". */
const DEFAULT_FIX_NOTE = "Pronto dado por engano";

async function run(action: ScanAction, order: Found, fix: Fix, labId: string | null) {
  switch (action) {
    case "laboratorio": return labId ? updateOrderLaboratory(order.id, labId) : { ok: false, message: "Escolha o laboratório antes de bipar." };
    case "lente": {
      // VTA com a lente já recebida: chegou a armação do cliente, vai para montagem.
      if (order.frame_state === "vta" && order.lens_arrived_at) return receiveOrderFrame(order.id, null);
      const result = await quickMoveOrders([order.id], "aguardando_montagem", "Bipe: chegou");
      const item = result.results[0];
      if (item?.ok && item.waitingFrame) {
        // VTA sem lente: chegou tudo de uma vez (lente e armação), vai para montagem.
        const frame = await receiveOrderFrame(order.id, null);
        return frame.ok ? { ok: true, message: "Lente e armação recebidas. Foi para montagem." } : frame;
      }
      return { ok: Boolean(item?.ok), message: item?.ok ? (item.started ? "Chegou. Foi para montagem." : "Chegou. Foi para a bancada.") : item?.message ?? result.message };
    }
    case "armacao": {
      const moved = await auditMoveOrder(order.id, "vta");
      return moved.ok ? { ok: true, message: "VTA: lente chegou, aguardando a armação do cliente." } : moved;
    }
    case "corrigir": return repositionOrder(order.id, fix.to, `Bipe: ${order.status === "entregue" && fix.note === DEFAULT_FIX_NOTE ? "Entrega dada por engano" : fix.note}`);
    case "pronto": return changeOrderStatus(order.id, "pronto", "Bipe: ficou pronto");
    case "medico": return changeOrderStatus(order.id, "em_conferencia", "Bipe: foi para o médico");
    case "voltou": return approveMedicalReview(order.id, "Bipe: voltou do médico, conferido e liberado", order.updated_at);
    case "entregue": return confirmClientDelivery(order.id, "", new Date().toISOString());
  }
}

/** Para onde a OS vai quando a etapa no sistema não aceita a ação bipada. */
const MOVE_TO: Partial<Record<ScanAction, AuditPosition>> = { lente: "em_montagem", armacao: "vta", pronto: "pronto", medico: "em_conferencia", voltou: "pronto", entregue: "pronto" };

const DONE: Record<ScanAction, string> = { lente: "Lente registrada", pronto: "Marcada como pronta", medico: "Enviada ao médico", voltou: "Liberada pelo médico", entregue: "Entregue ao cliente", armacao: "Em VTA: aguardando armação", corrigir: "Posição corrigida", auditoria: "Conferida", laboratorio: "Laboratório gravado" };

export function ScanStation({ role, embedded = false }: { role: AppRole; embedded?: boolean }) {
  const router = useRouter();
  const actions = allowedScanActions(role);
  const canMove = ["admin", "gestor", "montador"].includes(role);
  const [action, setAction] = useState<ScanAction | null>(actions[0] ?? null);
  const [code, setCode] = useState("");
  const [log, setLog] = useState<LogItem[]>([]);
  const [display, setDisplay] = useState<Display>({ tone: "idle", number: "", client: "", line: "" });
  const [pending, start] = useTransition();
  const [camera, setCamera] = useState(false);
  const [full, setFull] = useState(false);
  const [radar, setRadar] = useState<RadarOrder[] | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [unread, setUnread] = useState(0);
  const [fix, setFix] = useState<Fix>({ to: "em_montagem", note: DEFAULT_FIX_NOTE });
  const [auditAt, setAuditAt] = useState<AuditPosition>("pronto");
  const [auditRows, setAuditRows] = useState<AuditRow[] | null>(null);
  const [auditSession, setAuditSession] = useState<AuditSession | null>(null);
  const [labs, setLabs] = useState<{ id: string; name: string }[] | null>(null);
  const [labId, setLabId] = useState<string | null>(null);
  const [scansReady, setScansReady] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  // Mesmo código lido de novo: ignorado por 2 s; depois de um registro certo, por 15 s.
  const last = useRef<{ code: string; until: number } | null>(null);
  const inflight = useRef(new Set<string>());

  const loadRadar = useCallback(async () => {
    const supabase = createClient();
    const [{ data, error }, messages] = await Promise.all([
      supabase.from("orders_enriched")
        .select("id, number, external_order_id, client_name, status, due_at, lens_expected_at, seller_name, entered_at, completed_at")
        .in("status", RADAR_STATUSES).limit(800),
      supabase.from("order_messages").select("id", { count: "exact", head: true }).eq("status", "novo"),
    ]);
    setUnread(messages.count ?? 0);
    if (error || !data) { setRadar((current) => current ?? []); setNow(new Date()); return; }
    // Os dados do médico ficam na tabela da OS (não estão na visão).
    const ids = data.map((row) => row.id as string);
    const medical = new Map<string, { medical_review_required: boolean | null; medical_review_approved_at: string | null; frame_state?: string | null; lens_arrived_at?: string | null }>();
    for (let i = 0; i < ids.length; i += 150) {
      const { data: rows } = await supabase.from("service_orders").select("id, medical_review_required, medical_review_approved_at, frame_state, lens_arrived_at").in("id", ids.slice(i, i + 150));
      for (const row of rows ?? []) medical.set(row.id as string, row as { medical_review_required: boolean | null; medical_review_approved_at: string | null; frame_state?: string | null; lens_arrived_at?: string | null });
    }
    setRadar(data.map((row) => ({ ...row, medical_review_required: medical.get(row.id as string)?.medical_review_required ?? null, medical_review_approved_at: medical.get(row.id as string)?.medical_review_approved_at ?? null, frame_state: medical.get(row.id as string)?.frame_state ?? null, lens_arrived_at: medical.get(row.id as string)?.lens_arrived_at ?? null })) as RadarOrder[]);
    setNow(new Date());
  }, []);

  useEffect(() => {
    let active = true;
    const tick = () => { if (active) void loadRadar(); };
    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [loadRadar]);

  useEffect(() => { input.current?.focus(); }, [action]);

  // Cupom do turno: bipes de hoje salvos no sistema (todas as pessoas, qualquer aparelho).
  const loadCupom = useCallback(async () => {
    const result = await loadScans().catch(() => null);
    if (!result?.ready) return;
    setScansReady(true);
    setLog(result.scans.map(fromRecord));
  }, []);
  useEffect(() => {
    let active = true;
    const tick = () => { if (active) void loadCupom(); };
    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [loadCupom]);

  useEffect(() => {
    if (action !== "laboratorio" || labs) return;
    void laboratoryOptions().then((list) => {
      const real = list.filter((lab) => !/^__|a definir|montagem interna|teste/i.test(`${lab.id} ${lab.name}`) && lab.id !== list[0]?.id);
      const preferred = real.filter((lab) => /essilor|zeiss|hoya|roya|outro/i.test(lab.name));
      const options = preferred.length ? preferred : real;
      setLabs(options);
      setLabId((current) => current ?? options[0]?.id ?? null);
    }).catch(() => setLabs([]));
  }, [action, labs]);
  const chosenLab = labs?.find((lab) => lab.id === labId) ?? null;

  const loadAudit = useCallback(async () => {
    const { data } = await createClient().from("service_orders")
      .select("id, number, external_order_id, client_name, status, frame_state, lens_arrived_at")
      .in("status", AUDIT_OPEN_STATUSES).order("number").limit(3000);
    if (data) setAuditRows(data as AuditRow[]);
  }, []);
  useEffect(() => {
    if (action !== "auditoria") return;
    // Lê a sessão guardada neste computador só quando a auditoria é aberta.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAuditSession((current) => current ?? loadAuditSession());
    void loadAudit();
  }, [action, loadAudit]);
  const markAudit = useCallback((id: string, changed: boolean) => {
    setAuditSession((current) => {
      const base = current ?? loadAuditSession();
      const next = { ...base, seen: { ...base.seen, [id]: { at: new Date().toISOString(), changed: changed || Boolean(base.seen[id]?.changed) } } };
      saveAuditSession(next);
      return next;
    });
  }, []);

  // Teclas F1–F8 trocam a ação, como num caixa.
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const hit = actions.find((key) => KEYS[key] === event.key);
      if (!hit) return;
      event.preventDefault();
      setAction(hit);
    };
    const onFull = () => setFull(Boolean(document.fullscreenElement));
    window.addEventListener("keydown", keys);
    document.addEventListener("fullscreenchange", onFull);
    return () => { window.removeEventListener("keydown", keys); document.removeEventListener("fullscreenchange", onFull); };
  }, [actions]);

  function push(item: Omit<LogItem, "key" | "at">) {
    beep(item.ok);
    void recordScan({ order_id: item.id ?? null, action: item.action, result: item.audit ?? (item.repeat ? "repetido" : item.ok ? "ok" : "recusado"), title: item.title, client: item.client ?? null, detail: item.detail }).catch(() => undefined);
    setLog((current) => [{ ...item, key: ++seq.current, at: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) }, ...current].slice(0, 80));
    setDisplay({ tone: item.repeat || item.audit === "corrigida" ? "rep" : item.ok ? "ok" : "err", number: item.title, client: item.client ?? "", line: item.detail });
  }

  function submit(raw: string) {
    const text = raw.trim();
    setCode("");
    // Etiqueta fixa da gaveta/prateleira: abre direto a auditoria daquele local, em qualquer modo.
    if (isLocationNumber(text)) { router.push(`/laboratorio/auditoria-local?codigo=${text}`); return; }
    if (!text || !action) return;
    if (inflight.current.has(text)) return;
    if (last.current && last.current.code === text && Date.now() < last.current.until) return;
    last.current = { code: text, until: Date.now() + 2000 };
    const stock = text.toUpperCase().match(/LN-[A-Z2-9]{10}/)?.[0];
    if (stock && isPublicCode(stock)) { router.push(`/estoque/codigo/${stock}`); return; }
    const chosen = action;
    setDisplay({ tone: "busy", number: text, client: "", line: "Consultando…" });
    inflight.current.add(text);
    const settle = (ok: boolean) => { if (ok) last.current = { code: text, until: Date.now() + 15_000 }; };
    start(async () => {
      try {
        const found = await findOrder(text);
        if (!found.order) { push({ ok: false, code: text, action: chosen, title: text, detail: found.error ?? "Não encontrada." }); return; }
        const order = found.order;
        const number = visible(order);
        if (chosen === "auditoria") {
          const where = auditAt;
          const result = await auditMoveOrder(order.id, where);
          settle(result.ok);
          if (result.ok) markAudit(order.id, Boolean(result.changed));
          push({ ok: result.ok, audit: result.ok ? (result.changed ? "corrigida" : "confere") : undefined, code: text, action: chosen, id: order.id, title: number, client: order.client_name, detail: result.ok && result.changed && result.detail ? `${result.message} (${result.detail})` : result.message ?? "" });
          if (result.ok && result.changed) { void loadRadar(); void loadAudit(); }
          return;
        }
        // OS em off (auditoria geral) que apareceu: volta a ficar ativa antes de registrar a ação.
        let revived = false;
        if (order.audit_off_at && canMove) revived = (await reactivateOrder(order.id)).ok;
        const state = { status: order.status, medicalRequired: order.medical_review_required, medicalApproved: order.medical_review_approved_at, frameState: order.frame_state, lensArrived: order.lens_arrived_at };
        if (chosen === "laboratorio" && chosenLab && order.laboratory_id === chosenLab.id) { settle(true); push({ ok: true, repeat: !revived, code: text, action: chosen, id: order.id, title: number, client: order.client_name, detail: revived ? `Estava em off: voltou a ficar ativa. Já era ${chosenLab.name}.` : `Já estava como ${chosenLab.name}.` }); return; }
        if (scanAlreadyDone(chosen, state)) { settle(true); push({ ok: true, repeat: !revived, code: text, action: chosen, id: order.id, title: number, client: order.client_name, detail: revived ? "Estava em off: voltou a ficar ativa." : "Já estava registrada. Nada mudou." }); if (revived) void loadRadar(); return; }
        const block = chosen === "corrigir" && fix.note.trim().length < 3 ? "Escreva o motivo da correção." : scanBlockReason(chosen, state, (status) => STATUS_LABEL[status as OrderStatus] ?? status, role);
        // Onde bipou, a OS vai: se a etapa no sistema não aceita a ação, leva a OS direto para lá.
        const target = MOVE_TO[chosen];
        if (block && target && chosen !== "corrigir" && canMove && order.status !== "entregue" && order.status !== "cancelado") {
          const moved = await auditMoveOrder(order.id, target);
          if (!moved.ok) { push({ ok: false, code: text, action: chosen, id: order.id, title: number, client: order.client_name, detail: moved.message ?? "Não foi possível mudar a posição." }); return; }
          if (chosen !== "entregue") {
            settle(true);
            push({ ok: true, audit: "corrigida", code: text, action: chosen, id: order.id, title: number, client: order.client_name, detail: moved.message ?? `Movida para ${AUDIT_POSITIONS[target]}` });
            void loadRadar();
            return;
          }
          const fresh = (await findOrder(text)).order;
          if (!fresh) { push({ ok: false, code: text, action: chosen, id: order.id, title: number, client: order.client_name, detail: "Movida para Pronto, mas não foi possível dar a entrega. Bipe de novo." }); return; }
          Object.assign(order, fresh);
        } else if (block) { push({ ok: false, code: text, action: chosen, id: order.id, title: number, client: order.client_name, detail: `Não registrado. ${block}` }); return; }
        const result = await run(chosen, order, fix, chosenLab?.id ?? null);
        settle(Boolean(result?.ok));
        push({ ok: Boolean(result?.ok), code: text, action: chosen, id: order.id, title: number, client: order.client_name, detail: result?.ok ? (chosen === "laboratorio" ? `Laboratório: ${chosenLab?.name ?? ""}` : chosen === "lente" || chosen === "armacao" || chosen === "corrigir" ? result.message ?? DONE[chosen] : DONE[chosen]) : result?.message ?? "Não foi possível registrar." });
        if (result?.ok) void loadRadar();
      } catch {
        push({ ok: false, code: text, action: chosen, title: text, detail: "Falha na conexão. Bipe de novo." });
      } finally {
        inflight.current.delete(text);
        input.current?.focus();
      }
    });
  }

  const autoScan = useAutoScan(submit);

  async function toggleFull() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.current?.requestFullscreen();
    } catch { /* navegador sem tela cheia */ }
    input.current?.focus();
  }

  if (!action) return <p className="text-sm">Seu perfil não movimenta OS pelo bipe.</p>;
  const okCount = log.filter((item) => item.ok && !item.repeat).length;
  const repeatCount = log.filter((item) => item.repeat).length;
  const groups = radar ? radarGroups(radar, now) : null;
  const alerts = radar ? pdvAlerts(radar, now, { unreadMessages: unread }) : [];
  const Icon = ICONS[action];

  return (
    <div ref={root} className={`pdv${full ? " is-full" : ""}`} onClick={(event) => { if (!(event.target as HTMLElement).closest("input, button, a, select")) input.current?.focus(); }}>
      <div className="pdv-main">
        <header className="pdv-head">
          <div>
            <h1>{embedded ? "Bipar" : "Caixa da produção"}</h1>
            <p>Escolha a ação (F1 a F{actions.length}) e passe o leitor. Um bipe, uma OS registrada.</p>
          </div>
          <button type="button" className="pdv-tool" onClick={() => setCamera((value) => !value)} aria-pressed={camera}>{camera ? <CameraOff size={16} /> : <Camera size={16} />}Câmera</button>
          {embedded ? null : <button type="button" className="pdv-tool" onClick={toggleFull}>{full ? <Shrink size={16} /> : <Expand size={16} />}{full ? "Sair da tela cheia" : "Tela cheia"}</button>}
        </header>

        {radar ? <AlertBoard alerts={alerts} /> : null}

        <section className={`pdv-lcd is-${display.tone} is-${action}`} aria-live="polite">
          <div className="pdv-lcd-mode"><Icon size={18} aria-hidden /><span>{SCAN_ACTIONS[action].label}</span><kbd>{KEYS[action]}</kbd></div>
          {display.tone === "idle" ? (
            <p className="pdv-lcd-big is-wait">Aguardando bipe</p>
          ) : (
            <>
              <p className="pdv-lcd-big">{display.number}</p>
              {display.client ? <p className="pdv-lcd-client">{display.client}</p> : null}
              <p className="pdv-lcd-line">{display.tone === "ok" || display.tone === "rep" ? <Check size={18} aria-hidden /> : display.tone === "err" ? <X size={18} aria-hidden /> : null}{display.line}</p>
            </>
          )}
          {action === "auditoria" ? (
            <div className="pdv-fix is-audit">
              <label>Estou conferindo<select value={auditAt} onChange={(event) => { setAuditAt(event.target.value as AuditPosition); input.current?.focus(); }}>{AUDIT_ORDER.map((key) => <option key={key} value={key}>{AUDIT_POSITIONS[key]}</option>)}</select></label>
              <p>Cada OS bipada aqui fica registrada neste local. Se o sistema mostrava outro lugar, ele corrige e grava no histórico.</p>
            </div>
          ) : null}
          {action === "laboratorio" ? (
            <div className="pdv-fix is-audit">
              <div role="radiogroup" aria-label="Laboratório do pedido" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {labs === null ? <span>Carregando laboratórios…</span> : labs.length === 0 ? <span>Nenhum laboratório ativo.</span> : labs.map((lab) => (
                  <button key={lab.id} type="button" role="radio" aria-checked={labId === lab.id} onClick={() => { setLabId(lab.id); input.current?.focus(); }} className="pdv-tool" style={labId === lab.id ? { background: "var(--accent)", color: "#fff", borderColor: "var(--accent)" } : undefined}>{lab.name}</button>
                ))}
              </div>
              <p>Escolha o laboratório e bipe todas as OS dele. Cada bipe grava o laboratório na OS.</p>
            </div>
          ) : null}
          {action === "corrigir" ? (
            <div className="pdv-fix">
              <label>Mandar para<select value={fix.to} onChange={(event) => setFix((current) => ({ ...current, to: event.target.value as RepositionTarget }))}>{REPOSITION_TARGETS.map((key) => <option key={key} value={key}>{REPOSITION_LABEL[key]}</option>)}</select></label>
              <label>Motivo<input value={fix.note} maxLength={200} onChange={(event) => setFix((current) => ({ ...current, note: event.target.value }))} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); input.current?.focus(); } }} /></label>
            </div>
          ) : null}
          <form className="pdv-slot" onSubmit={(event) => { event.preventDefault(); submit(code); }}>
            <ScanLine size={22} aria-hidden />
            <input ref={input} value={code} onChange={(event) => { setCode(event.target.value); autoScan(event.target); }} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-label="Código da OS" placeholder="Bipe a etiqueta ou digite o nº da OS" />
            <button type="submit" disabled={pending || !code.trim()}>Registrar</button>
          </form>
        </section>
        {camera ? <CameraReader onCode={submit} /> : null}

        <div className="pdv-keys" role="radiogroup" aria-label="Ação do bipe">
          {actions.map((key) => {
            const KeyIcon = ICONS[key];
            return (
              <button key={key} type="button" role="radio" aria-checked={action === key} onClick={() => setAction(key)} className={`pdv-key is-${key}`}>
                <kbd>{KEYS[key]}</kbd>
                <KeyIcon size={24} aria-hidden />
                <b>{SCAN_ACTIONS[key].label}</b>
                <small>{SCAN_ACTIONS[key].hint}</small>
              </button>
            );
          })}
        </div>

        {action === "auditoria" && auditSession ? <AuditPanel canManage={role === "admin" || role === "gestor"} rows={auditRows} session={auditSession} onReset={() => { const fresh = { startedAt: new Date().toISOString(), seen: {} }; saveAuditSession(fresh); setAuditSession(fresh); input.current?.focus(); }} /> : null}

        <section className="pdv-radar" aria-label="Prazos que pedem cuidado">
          <div className="pdv-radar-head">
            <h2>Radar de prazos</h2>
            <p>{groups ? <>Atualizado às {now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. Clique com o botão direito numa OS para agir.</> : "Carregando as OS abertas…"}</p>
          </div>
          {groups ? (
            <>
              <div className="pdv-flow">
                {(["aguardando_lentes", "aguardando_montagem", "em_montagem", "em_conferencia", "pronto"] as OrderStatus[]).map((status) => (
                  <span key={status}><b>{groups.counts[status] ?? 0}</b>{STATUS_LABEL[status]}</span>
                ))}
              </div>
              <div className="pdv-lanes">
                <RadarColumn lane="atrasada" title="Atrasadas" empty="Nenhuma atrasada. Bom trabalho." items={groups.lanes.atrasada} now={now} />
                <RadarColumn lane="risco" title="Vão atrasar" empty="Nenhuma com prazo estourando." items={groups.lanes.risco} now={now} />
                <RadarColumn lane="atencao" title="Folga curta" empty="Nenhuma com folga apertada." items={groups.lanes.atencao} now={now} />
              </div>
            </>
          ) : null}
        </section>
      </div>

      <aside className="pdv-receipt" aria-label="Cupom do turno">
        <div className="pdv-paper">
          <p className="pdv-paper-title">Lab Gold · cupom do turno</p>
          <p className="pdv-paper-sub">{new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })}</p>
          <hr />
          {log.length === 0 ? <p className="pdv-paper-empty">Nenhum bipe hoje ainda. Cada OS registrada aparece aqui.</p> : null}
          <ol>
            {log.map((item) => (
              <li key={item.key} className={item.repeat || item.audit === "corrigida" ? "is-rep" : item.ok ? "is-ok" : "is-err"} data-os-id={item.id}>
                <span className="pdv-line-top"><time>{item.at}</time><b>{item.title}</b><em>{item.audit === "confere" ? "CONFERE" : item.audit === "corrigida" ? "CORRIGIDA" : item.repeat ? "JÁ FEITO" : item.ok ? "OK" : "RECUSADO"}</em></span>
                <span className="pdv-line-sub">{SCAN_ACTIONS[item.action]?.label ?? item.action}{item.client ? ` · ${item.client}` : ""}{item.who ? ` · ${item.who.split(" ")[0]}` : ""}</span>
                {!item.ok || item.repeat || item.audit === "corrigida" ? <span className="pdv-line-why">{item.detail}</span> : null}
                {item.id ? <Link href={`/laboratorio/${item.id}`} className="pdv-line-open">Abrir</Link> : null}
              </li>
            ))}
          </ol>
          <hr />
          <p className="pdv-total"><span>Registradas</span><b>{okCount}</b></p>
          {repeatCount ? <p className="pdv-total is-muted"><span>Já estavam feitas</span><b>{repeatCount}</b></p> : null}
          <p className="pdv-total is-muted"><span>Recusadas</span><b>{log.length - okCount - repeatCount}</b></p>
          {scansReady ? <p className="pdv-paper-empty">Salvo no sistema: aparece em qualquer aparelho e zera sozinho no dia seguinte.</p> : log.length ? <button type="button" className="pdv-tear" onClick={() => { setLog([]); setDisplay({ tone: "idle", number: "", client: "", line: "" }); input.current?.focus(); }}>Novo cupom</button> : null}
        </div>
      </aside>
    </div>
  );
}

/** Letreiro de avisos, como o painel de um caixa de supermercado. */
function AlertBoard({ alerts }: { alerts: ReturnType<typeof pdvAlerts> }) {
  if (alerts.length === 0) return <div className="pdv-alerts is-calm"><BellRing size={18} aria-hidden /><span>Sem avisos agora. Nenhuma OS atrasada ou parada.</span></div>;
  const items = alerts.map((alert) => (
    <Link key={alert.key} href={alert.href} className={`pdv-alert is-${alert.tone}`}><b>{alert.count}</b>{alert.text}</Link>
  ));
  return (
    <div className="pdv-alerts" role="region" aria-label="Avisos">
      <span className="pdv-alerts-tag"><BellRing size={16} aria-hidden />Avisos</span>
      <div className="pdv-alerts-track">
        <div className="pdv-alerts-run">{items}</div>
        <div className="pdv-alerts-run" aria-hidden>{alerts.map((alert) => <span key={alert.key} className={`pdv-alert is-${alert.tone}`}><b>{alert.count}</b>{alert.text}</span>)}</div>
      </div>
    </div>
  );
}

function RadarColumn({ lane, title, empty, items, now }: { lane: RadarLane; title: string; empty: string; items: { order: RadarOrder; reason: string }[]; now: Date }) {
  const shown = items.slice(0, 8);
  return (
    <div className={`pdv-lane is-${lane}`}>
      <h3><span>{title}</span><b>{items.length}</b></h3>
      {shown.length === 0 ? <p className="pdv-lane-empty">{empty}</p> : null}
      <ul>
        {shown.map(({ order, reason }) => (
          <li key={order.id} data-os-id={order.id}>
            <Link href={`/laboratorio/${order.id}`}>
              <span className="pdv-os">{visible(order)}</span>
              <span className="pdv-when">{deadlineText(order.due_at, now)}</span>
              <span className="pdv-who">{order.client_name}</span>
              <span className="pdv-stage">{STATUS_LABEL[order.status]}{lane === "atrasada" ? "" : ` · ${reason}`}</span>
            </Link>
          </li>
        ))}
      </ul>
      {items.length > shown.length ? <Link className="pdv-lane-more" href="/laboratorio?tab=atrasadas">Mais {items.length - shown.length} na fila de produção</Link> : null}
    </div>
  );
}

/** Leitura pela câmera (celular/tablet): código de barras ou QR. */
function CameraReader({ onCode }: { onCode: (text: string) => void }) {
  const [state, setState] = useState("Abrindo câmera…");
  const handler = useRef(onCode);
  useEffect(() => { handler.current = onCode; }, [onCode]);
  useEffect(() => {
    let scanner: { stop: () => Promise<void> } | null = null;
    let active = true;
    void (async () => {
      try {
        if (!window.isSecureContext) { setState("A câmera precisa de HTTPS."); return; }
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
        if (!active) return;
        const instance = new Html5Qrcode("sc-camera", { formatsToSupport: [Html5QrcodeSupportedFormats.CODE_128, Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
        scanner = instance;
        await instance.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 280, height: 140 } }, (text) => handler.current(text), () => undefined);
        setState("Aponte para o código.");
      } catch { setState("Não foi possível abrir a câmera. Use o leitor ou digite o número."); }
    })();
    return () => { active = false; void scanner?.stop().catch(() => undefined); };
  }, []);
  return <div className="sc-camera"><div id="sc-camera" /><p className="text-sm text-[var(--muted)]">{state}</p></div>;
}

function fromRecord(record: ScanRecord): LogItem {
  const time = new Date(record.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  return {
    key: record.id,
    at: time,
    who: record.user_name,
    code: record.title ?? "",
    ok: record.result !== "recusado",
    repeat: record.result === "repetido",
    audit: record.result === "confere" || record.result === "corrigida" ? record.result : undefined,
    title: record.title ?? "",
    client: record.client ?? undefined,
    detail: record.detail ?? "",
    action: record.action as ScanAction,
    id: record.order_id ?? undefined,
  };
}
