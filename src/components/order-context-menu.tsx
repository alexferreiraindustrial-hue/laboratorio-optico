"use client";
// Menu de ações rápidas da OS: botão direito do mouse (ou toque longo no celular).
// Usa só as ações que já existem no servidor: changeOrderStatus e confirmClientDelivery.
import { ArrowLeft, ArrowRight, Check, Eye, ChevronDown, ChevronLeft, ChevronRight, ClipboardCopy, ExternalLink, ListPlus, ListX, MoveHorizontal, PackageCheck, Printer, Stethoscope, X, Zap } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { can } from "@/lib/domain/permissions";
import { allowedTargets } from "@/lib/domain/status";
import { STATUS_LABEL, type AppRole, type OrderStatus } from "@/lib/domain/constants";
import { toDateTimeLocalValue } from "@/lib/format";
import { dateTimeLocalToIso } from "@/lib/domain/calendar";
import { changeOrderStatus } from "@/server/actions";
import { confirmClientDelivery } from "@/server/fast-operations-actions";
import { approveMedicalReview } from "@/server/followup-actions";
import { stageStyle } from "./production-visuals";
import { createClient } from "@/lib/supabase/client";
import { FollowupDialog } from "./acompanhamento";
import { labelQueue, useLabelQueue } from "./label-queue";
import { canReposition, REPOSITION_LABEL, REPOSITION_TARGETS, type RepositionTarget } from "@/lib/domain/reposition";
import { repositionOrder } from "@/server/reposition-actions";

export type MenuOrder = {
  id: string; number: string; status: string; clientName: string; detailsHref: string;
  /** Preencha quando souber: libera o botão "Voltou do médico". */
  medicalRequired?: boolean | null; medicalApproved?: string | null; updatedAt?: string | null;
};

/** OS que está esperando o retorno do médico (a liberação médica já leva para Pronto). */
export function awaitingDoctor(order: Pick<MenuOrder, "status" | "medicalRequired" | "medicalApproved">) {
  return order.status === "em_conferencia" && Boolean(order.medicalRequired) && !order.medicalApproved;
}

/** Ordem das etapas, da entrada até a entrega. */
const STAGE_ORDER: string[] = ["aguardando_lentes", "em_montagem", "em_conferencia", "pronto", "entregue"];

/** Para onde a OS pode ir agora, separado em "avançar" e "voltar" (só caminhos que o sistema já aceita). */
export function stageMoves(status: string, role: AppRole) {
  const here = STAGE_ORDER.indexOf(status === "aguardando_montagem" ? "em_montagem" : status);
  const targets = allowedTargets(status as OrderStatus, role).filter((to) => to !== "entregue" && to !== "em_correcao" && to !== "cancelado");
  const forward = targets.filter((to) => STAGE_ORDER.indexOf(to) > here).sort((a, b) => STAGE_ORDER.indexOf(a) - STAGE_ORDER.indexOf(b));
  const back = targets.filter((to) => STAGE_ORDER.indexOf(to) < here).sort((a, b) => STAGE_ORDER.indexOf(b) - STAGE_ORDER.indexOf(a));
  // Avançar pula a conferência médica (ela é opcional e entra pelo menu); voltar vai para a etapa anterior mais próxima.
  const next = forward.find((to) => to !== "em_conferencia") ?? forward[0] ?? null;
  return { forward, back, next, prev: back[0] ?? null };
}

/** Quem pode dar "Entregue ao cliente" (a regra do banco aceita só administrador e gestor). */
function canConfirmClient(role: AppRole, status: string) {
  return can(role, "orders.deliver") && ["admin", "gestor"].includes(role) && ["pronto", "entregue"].includes(status);
}

/** Liga o menu a qualquer elemento (inclusive linhas de tabela): espalhe "handlers" e renderize "element". */
function clampMenu(x: number, y: number) {
  return { x: Math.max(8, Math.min(x, window.innerWidth - 268)), y: Math.max(8, Math.min(y, window.innerHeight - 420)) };
}

export function useOrderMenu(order: MenuOrder, role: AppRole, initialAt?: { x: number; y: number }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(() => initialAt ? clampMenu(initialAt.x, initialAt.y) : null);
  const [deliver, setDeliver] = useState(false);
  const [doctor, setDoctor] = useState(false);
  const [reposition, setReposition] = useState(false);
  const [followup, setFollowup] = useState(false);
  const press = useRef<number | null>(null);
  function openAt(x: number, y: number) {
    setAt(clampMenu(x, y));
  }
  const stop = () => { if (press.current) window.clearTimeout(press.current); };
  const close = useCallback(() => setAt(null), []);
  const closeDeliver = useCallback(() => setDeliver(false), []);
  const closeDoctor = useCallback(() => setDoctor(false), []);
  const closeReposition = useCallback(() => setReposition(false), []);
  const closeFollowup = useCallback(() => setFollowup(false), []);
  const handlers = {
    onContextMenu: (event: React.MouseEvent) => {
      // O menu normal do navegador continua em campos de texto.
      if ((event.target as HTMLElement).closest("input, textarea, select")) return;
      event.preventDefault();
      openAt(event.clientX, event.clientY);
    },
    onTouchStart: (event: React.TouchEvent) => {
      const touch = event.touches[0];
      press.current = window.setTimeout(() => openAt(touch.clientX, touch.clientY), 550);
    },
    onTouchMove: stop,
    onTouchEnd: stop,
  };
  const element = <>
    {at ? createPortal(<ActionsMenu order={order} role={role} at={at} onClose={close} onDeliver={() => { setAt(null); setDeliver(true); }} onDoctor={() => { setAt(null); setDoctor(true); }} onReposition={() => { setAt(null); setReposition(true); }} onFollowup={() => { setAt(null); setFollowup(true); }} />, document.body) : null}
    {followup ? <FollowupDialog orderId={order.id} number={order.number} clientName={order.clientName} onClose={closeFollowup} /> : null}
    {reposition ? createPortal(<RepositionDialog order={order} onClose={closeReposition} />, document.body) : null}
    {doctor ? createPortal(<DoctorReturnDialog order={order} onClose={closeDoctor} />, document.body) : null}
    {deliver ? createPortal(<DeliverDialog order={order} onClose={closeDeliver} />, document.body) : null}
  </>;
  return { handlers, element, open: (x: number, y: number) => openAt(x, y), openDoctor: () => setDoctor(true) };
}

export function OrderContextMenu({ order, role, children, className }: { order: MenuOrder; role: AppRole; children: ReactNode; className?: string }) {
  const menu = useOrderMenu(order, role);
  return <div className={className} {...menu.handlers}>{children}{menu.element}</div>;
}

function ActionsMenu({ order, role, at, onClose, onDeliver, onDoctor, onReposition, onFollowup }: { order: MenuOrder; role: AppRole; at: { x: number; y: number }; onClose: () => void; onDeliver: () => void; onDoctor: () => void; onReposition: () => void; onFollowup: () => void }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();
  const moves = stageMoves(order.status, role);
  const doctor = awaitingDoctor(order) && can(role, "orders.write");
  const ready = moves.forward.includes("pronto") && !awaitingDoctor(order);
  const forward = moves.forward.filter((status) => status !== "pronto");
  const back = moves.back;
  const queued = useLabelQueue().includes(order.id);

  useEffect(() => {
    box.current?.querySelector<HTMLElement>("[role=menuitem]:not(:disabled)")?.focus();
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) onClose(); };
    const keys = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const items = [...(box.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)") ?? [])];
        const index = items.indexOf(document.activeElement as HTMLElement);
        items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    const close = () => onClose();
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", keys);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", keys); window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [onClose]);

  function move(to: OrderStatus) {
    start(async () => {
      try {
        const result = await changeOrderStatus(order.id, to, "Movimentação pelo menu rápido");
        if (!result.ok) toast.error(result.message ?? "Não foi possível mover a OS.");
        else toast.success(`OS ${order.number}: ${STATUS_LABEL[to]}`);
      } catch { toast.error("Não foi possível confirmar. Confira a conexão."); }
      finally { onClose(); router.refresh(); }
    });
  }

  return (
    <div ref={box} role="menu" aria-label={`Ações da OS ${order.number}`} className="ocm" style={{ left: at.x, top: at.y }} onMouseDown={(event) => event.stopPropagation()} onTouchStart={(event) => event.stopPropagation()} onContextMenu={(event) => event.preventDefault()}>
      <p className="ocm-head"><span className="font-mono">{order.number}</span> · {order.clientName}<span className="ocm-status" style={stageStyle(order.status as OrderStatus)}>{STATUS_LABEL[order.status as OrderStatus] ?? order.status}</span></p>
      <Link role="menuitem" href={order.detailsHref} scroll={false} onClick={onClose} className="ocm-item"><ExternalLink size={16} />Abrir a OS</Link>
      {doctor ? <button type="button" role="menuitem" disabled={pending || !order.updatedAt} onClick={onDoctor} className="ocm-item is-main"><Stethoscope size={16} />Voltou do médico · pronto…</button> : null}
      {ready ? <button type="button" role="menuitem" disabled={pending} onClick={() => move("pronto")} className="ocm-item is-main"><Check size={16} />Marcar como pronto</button> : null}
      {canConfirmClient(role, order.status) ? <button type="button" role="menuitem" disabled={pending} onClick={onDeliver} className="ocm-item is-main"><PackageCheck size={16} />Entregue ao cliente…</button> : null}
      {forward.length ? <>
        <p className="ocm-title"><ArrowRight size={13} />Avançar para</p>
        {forward.map((status) => <button key={status} type="button" role="menuitem" disabled={pending} onClick={() => move(status as OrderStatus)} className="ocm-item"><span className="ocm-dot" style={stageStyle(status as OrderStatus)} />{STATUS_LABEL[status as OrderStatus]}</button>)}
      </> : null}
      {back.length ? <>
        <p className="ocm-title"><ArrowLeft size={13} />Voltar para</p>
        {back.map((status) => <button key={status} type="button" role="menuitem" disabled={pending} onClick={() => move(status as OrderStatus)} className="ocm-item"><span className="ocm-dot" style={stageStyle(status as OrderStatus)} />{STATUS_LABEL[status as OrderStatus]}</button>)}
      </> : null}
      {canReposition(role, order.status) ? <button type="button" role="menuitem" disabled={pending} onClick={onReposition} className="ocm-item"><MoveHorizontal size={16} />{order.status === "entregue" ? "Desfazer entrega · mudar posição…" : order.status === "pronto" ? "Desfazer pronto · mudar posição…" : "Mudar posição (inclui VTA)…"}</button> : null}
      {!doctor && !ready && !forward.length && !back.length && !canConfirmClient(role, order.status) && !canReposition(role, order.status) ? <p className="ocm-note">Nenhuma mudança de etapa disponível para o seu perfil agora.</p> : null}
      {["admin", "gestor", "montador", "estoquista"].includes(role) && order.status !== "cancelado" ? <button type="button" role="menuitem" disabled={pending} onClick={onFollowup} className="ocm-item"><Eye size={16} />Lembrete / acompanhamento…</button> : null}
      <hr className="ocm-sep" />
      <Link role="menuitem" href={`/laboratorio/etiquetas?ids=${order.id}`} onClick={onClose} className="ocm-item"><Printer size={16} />Imprimir etiqueta</Link>
      {queued ? <button type="button" role="menuitem" onClick={() => { labelQueue.remove([order.id]); toast.success("Tirada da lista de etiquetas."); onClose(); }} className="ocm-item"><ListX size={16} />Tirar da lista de etiquetas</button>
        : <button type="button" role="menuitem" onClick={() => { labelQueue.add([order.id]); toast.success(`OS ${order.number} na lista de etiquetas.`); onClose(); }} className="ocm-item"><ListPlus size={16} />Pôr na lista de etiquetas</button>}
      <button type="button" role="menuitem" onClick={async () => { try { await navigator.clipboard.writeText(order.number); toast.success("Número da OS copiado."); } catch { toast.error("Não foi possível copiar."); } onClose(); }} className="ocm-item"><ClipboardCopy size={16} />Copiar nº da OS</button>
      {pending ? <p className="ocm-note">Salvando…</p> : null}
    </div>
  );
}

/** "Entregue ao cliente": mesma confirmação da tela da OS. Inicia o pós-venda de 5 dias. */
function DeliverDialog({ order, onClose }: { order: MenuOrder; onClose: () => void }) {
  const router = useRouter();
  const [date, setDate] = useState(() => toDateTimeLocalValue(new Date().toISOString()));
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    const esc = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="ocm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={`entregar-${order.id}`}
        className="ocm-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          let delivered: string;
          try { delivered = dateTimeLocalToIso(date); } catch { setError("Confira a data e a hora da entrega."); return; }
          start(async () => {
            setError(null);
            try {
              const result = await confirmClientDelivery(order.id, phone, delivered);
              if (!result.ok) { setError(result.message); return; }
              toast.success(`OS ${order.number}: entregue ao cliente. Pós-venda em 5 dias.`);
              onClose();
              router.refresh();
            } catch { setError("Não foi possível confirmar. Confira a conexão."); }
          });
        }}
      >
        <div className="flex items-start gap-3">
          <span className="ocm-dialog-icon"><PackageCheck size={20} /></span>
          <div className="min-w-0 flex-1">
            <h2 id={`entregar-${order.id}`} className="text-lg font-semibold">Entregue ao cliente</h2>
            <p className="text-sm text-[var(--muted)]"><span className="font-mono">{order.number}</span> · {order.clientName}</p>
          </div>
          <button type="button" aria-label="Fechar" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-secondary)]"><X size={18} /></button>
        </div>
        <p className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--sidebar-active-text,var(--link))]">O pós-venda aparece em <strong>5 dias</strong> para saber se o cliente se adaptou bem aos óculos.</p>
        <label className="grid gap-1 text-sm font-medium">Quando o cliente recebeu<input type="datetime-local" required value={date} max={toDateTimeLocalValue(new Date().toISOString())} onChange={(event) => setDate(event.target.value)} className="ocm-input" /></label>
        <label className="grid gap-1 text-sm font-medium">WhatsApp do cliente <span className="font-normal text-[var(--muted)]">(opcional, com DDD)</span><input type="tel" inputMode="tel" value={phone} maxLength={24} onChange={(event) => setPhone(event.target.value)} placeholder="(12) 99999-9999" className="ocm-input" /></label>
        {error ? <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="ocm-btn">Cancelar</button>
          <button type="submit" disabled={pending} className="ocm-btn is-primary">{pending ? "Confirmando…" : "Confirmar entrega"}</button>
        </div>
      </form>
    </div>
  );
}

/** Linha de tabela com o menu rápido (botão direito). */
export function OrderMenuRow({ order, role, className, children }: { order: MenuOrder; role: AppRole; className?: string; children: ReactNode }) {
  const menu = useOrderMenu(order, role);
  return <tr className={className} {...menu.handlers}>{children}{menu.element}</tr>;
}

/** "Voltou do médico": registra a liberação médica (mesma função da OS) e a OS passa para Pronto. */
export function DoctorReturnDialog({ order, onClose }: { order: MenuOrder; onClose: () => void }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [drawerConfirmed, setDrawerConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    const esc = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="ocm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={`medico-${order.id}`}
        className="ocm-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          if (!drawerConfirmed) return;
          if (!order.updatedAt) { setError("Atualize a tela e tente novamente."); return; }
          if (note.trim().length < 3) { setError("Escreva quem conferiu ou qual foi o retorno."); return; }
          start(async () => {
            setError(null);
            try {
              const result = await approveMedicalReview(order.id, note.trim(), order.updatedAt!, drawerConfirmed);
              if (!result.ok) { setError(result.message ?? "Não foi possível registrar o retorno médico."); return; }
              toast.success(`OS ${order.number}: conferida pelo médico e na gaveta para entrega.`);
              onClose();
              router.refresh();
            } catch { setError("Não foi possível confirmar. Confira a conexão."); }
          });
        }}
      >
        <div className="flex items-start gap-3">
          <span className="ocm-dialog-icon"><Stethoscope size={20} /></span>
          <div className="min-w-0 flex-1">
            <h2 id={`medico-${order.id}`} className="text-lg font-semibold">Voltou do médico</h2>
            <p className="text-sm text-[var(--muted)]"><span className="font-mono">{order.number}</span> · {order.clientName}</p>
          </div>
          <button type="button" aria-label="Fechar" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-secondary)]"><X size={18} /></button>
        </div>
        <p className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--sidebar-active-text,var(--link))]">Ao confirmar, a OS fica <strong>Pronto para entregar</strong>. Se o médico pediu ajuste, use <strong>Mover para › Em correção</strong> e registre a ocorrência.</p>
        <label className="grid gap-1 text-sm font-medium">Quem conferiu e qual foi o retorno?
          <textarea required minLength={3} maxLength={900} rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ex.: Dr. João · conferido e liberado" className="ocm-input py-2" />
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" required checked={drawerConfirmed} onChange={event=>setDrawerConfirmed(event.target.checked)} />Coloquei a OS na gaveta do vendedor para entrega.</label>
        {error ? <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="ocm-btn">Cancelar</button>
          <button type="submit" disabled={pending || !drawerConfirmed} className="ocm-btn is-primary">{pending ? "Confirmando…" : "Confirmar retorno e gaveta"}</button>
        </div>
      </form>
    </div>
  );
}

/** Gestor: desfazer um pronto dado por engano ou colocar a OS no lugar certo (inclui VTA). */
export function RepositionDialog({ order, onClose }: { order: MenuOrder; onClose: () => void }) {
  const router = useRouter();
  const delivered = order.status === "entregue";
  const [to, setTo] = useState<RepositionTarget>(order.status === "aguardando_montagem" ? "vta" : delivered ? "em_conferencia" : "em_montagem");
  const [note, setNote] = useState(order.status === "pronto" ? "Pronto dado por engano" : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    const esc = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="ocm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={`pos-${order.id}`}
        className="ocm-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          if (note.trim().length < 3) { setError("Escreva o motivo da mudança."); return; }
          start(async () => {
            setError(null);
            try {
              const result = await repositionOrder(order.id, to, note.trim());
              if (!result.ok) { setError(result.message); return; }
              toast.success(`OS ${order.number}: ${REPOSITION_LABEL[to]}`);
              onClose();
              router.refresh();
            } catch { setError("Não foi possível confirmar. Confira a conexão."); }
          });
        }}
      >
        <div className="flex items-start gap-3">
          <span className="ocm-dialog-icon"><MoveHorizontal size={20} /></span>
          <div className="min-w-0 flex-1">
            <h2 id={`pos-${order.id}`} className="text-lg font-semibold">{delivered ? "Desfazer entrega" : order.status === "pronto" ? "Desfazer pronto" : "Mudar posição"}</h2>
            <p className="text-sm text-[var(--muted)]"><span className="font-mono">{order.number}</span> · {order.clientName} · hoje em {STATUS_LABEL[order.status as OrderStatus] ?? order.status}</p>
          </div>
          <button type="button" aria-label="Fechar" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-secondary)]"><X size={18} /></button>
        </div>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Para onde a OS vai?</legend>
          {REPOSITION_TARGETS.map((key) => (
            <label key={key} className="ocm-choice"><input type="radio" name="to" value={key} checked={to === key} onChange={() => setTo(key)} /><span>{REPOSITION_LABEL[key]}{key === "aguardando_lentes" ? <small>A chegada da lente é apagada; a data antiga fica no histórico.</small> : key === "vta" ? <small>Lente chegou e o cliente ainda vai trazer a armação.</small> : null}</span></label>
          ))}
        </fieldset>
        <label className="grid gap-1 text-sm font-medium">Motivo
          <input required minLength={3} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ex.: pronto dado por engano" className="ocm-input" />
        </label>
        <p className="text-xs text-[var(--muted)]">{delivered
          ? "A data de entrega sai da OS (fica no histórico) e o pós-venda de 5 dias que ainda não foi feito é retirado."
          : "Nada é apagado: a mudança fica no histórico da OS com o seu nome."}</p>
        {error ? <p role="alert" className="rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="ocm-btn">Cancelar</button>
          <button type="submit" disabled={pending} className="ocm-btn is-primary">{pending ? "Salvando…" : "Confirmar"}</button>
        </div>
      </form>
    </div>
  );
}

/** Botão grande "Voltou do médico" para colocar em qualquer tela (Bancada, OS aberta). */
export function DoctorReturnButton({ order, className }: { order: MenuOrder; className?: string }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <>
    <button type="button" disabled={!order.updatedAt} onClick={() => setOpen(true)} className={className ?? "ocm-btn is-primary inline-flex items-center gap-2"}><Stethoscope size={16} />Voltou do médico · pronto</button>
    {open ? createPortal(<DoctorReturnDialog order={order} onClose={close} />, document.body) : null}
  </>;
}

/** Botão visível "Ações": abre o mesmo menu do botão direito, logo abaixo do botão. */
export function OrderActionsButton({ order, role, className, compact = false }: { order: MenuOrder; role: AppRole; className?: string; compact?: boolean }) {
  const menu = useOrderMenu(order, role);
  return <>
    <button type="button" aria-haspopup="menu" aria-label={`Ações da OS ${order.number}`} title="Ações rápidas: pronto, entregue, mover…"
      onClick={(event) => { event.preventDefault(); event.stopPropagation(); const rect = event.currentTarget.getBoundingClientRect(); menu.open(rect.right - 260, rect.bottom + 6); }}
      onPointerDown={(event) => event.stopPropagation()}
      className={className ?? "ocm-trigger"} data-compact={compact || undefined}>
      <Zap size={15} />{compact ? null : <><span>Ações</span><ChevronDown size={14} /></>}
    </button>
    {menu.element}
  </>;
}

const SHORT: Record<string, string> = { aguardando_lentes: "Lentes", aguardando_montagem: "Fila", em_montagem: "Montagem", em_conferencia: "Médico", pronto: "Pronto", entregue: "Entregue" };

/** Botões ◀ Voltar / Avançar ▶ no cartão do Kanban. Usa a mesma movimentação de status já existente. */
export function StageArrows({ status, role, orderId, number, onMove, disabled, waitingDoctor = false }: { status: string; role: AppRole; orderId: string; number: string; onMove?: (to: string) => void; disabled?: boolean; waitingDoctor?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const moves = stageMoves(status, role);
  // Esperando o médico: "Pronto" só pelo botão "Voltou do médico", que registra a liberação.
  const next = waitingDoctor && moves.next === "pronto" ? null : moves.next;
  const prev = moves.prev;
  if (!next && !prev) return null;
  function go(to: string) {
    if (onMove) { onMove(to); return; }
    start(async () => {
      try {
        const result = await changeOrderStatus(orderId, to as OrderStatus, "Movimentação pelo Kanban");
        if (!result.ok) toast.error(result.message ?? "Não foi possível mover a OS.");
        else toast.success(`OS ${number}: ${STATUS_LABEL[to as OrderStatus]}`);
      } catch { toast.error("Não foi possível confirmar. Confira a conexão."); }
      finally { router.refresh(); }
    });
  }
  const busy = pending || disabled;
  return (
    <div className="ocm-arrows" onPointerDown={(event) => event.stopPropagation()}>
      {prev ? <button type="button" disabled={busy} onClick={() => go(prev)} className="ocm-arrow" title={`Voltar para ${STATUS_LABEL[prev as OrderStatus]}`} aria-label={`Voltar OS ${number} para ${STATUS_LABEL[prev as OrderStatus]}`}><ChevronLeft size={16} /><span><i className="ocm-verb">Voltar · </i>{SHORT[prev] ?? STATUS_LABEL[prev as OrderStatus]}</span></button> : <span />}
      {next ? <button type="button" disabled={busy} onClick={() => go(next)} className="ocm-arrow is-next" title={`Avançar para ${STATUS_LABEL[next as OrderStatus]}`} aria-label={`Avançar OS ${number} para ${STATUS_LABEL[next as OrderStatus]}`}><span><i className="ocm-verb">Avançar · </i>{SHORT[next] ?? STATUS_LABEL[next as OrderStatus]}</span><ChevronRight size={16} /></button> : null}
    </div>
  );
}

const OS_LINK = /\/(laboratorio|montagem|lentes|entrega|assistencia)(?:\/|\?(?:[^#]*&)?os=)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

/** Acha a OS do ponto clicado: atributo data-os-id ou um link que abre a OS. */
export function orderIdFromElement(target: Element | null) {
  const tagged = target?.closest<HTMLElement>("[data-os-id]");
  if (tagged?.dataset.osId) return tagged.dataset.osId;
  const link = target?.closest<HTMLAnchorElement>("a[href]");
  const direct = link?.getAttribute("href")?.match(OS_LINK)?.[2]?.toLowerCase();
  if (direct) return direct;
  // Clique em outro ponto da linha/cartão: usa a OS do link que está dentro dela (se for uma só).
  const row = target?.closest("li, tr, article, [role=row], [data-kanban-card], .lg-os-row-wrap, .bk-card, .bc-row");
  if (!row) return null;
  const ids = new Set([...row.querySelectorAll<HTMLAnchorElement>("a[href]")].map((a) => a.getAttribute("href")?.match(OS_LINK)?.[2]?.toLowerCase()).filter(Boolean));
  return ids.size === 1 ? [...ids][0]! : null;
}

type Opened = { order: MenuOrder; at: { x: number; y: number }; stamp: number };

/**
 * Botão direito em qualquer tela: onde houver uma OS (link ou cartão), abre o menu de ações.
 * Telas que já têm o próprio menu continuam com o delas.
 */
export function GlobalOrderMenu({ role }: { role: AppRole }) {
  const pathname = usePathname();
  const [opened, setOpened] = useState<Opened | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    async function onContext(event: MouseEvent) {
      if (event.defaultPrevented || event.shiftKey) return;
      const target = event.target as Element | null;
      if (!target || target.closest("input, textarea, select, [contenteditable=true], .ocm, .ocm-dialog")) return;
      const id = orderIdFromElement(target);
      if (!id) return;
      event.preventDefault();
      const ticket = ++seq.current;
      const supabase = createClient();
      const { data } = await supabase.from("orders_enriched")
        .select("id, number, external_order_id, client_name, status, medical_review_required, medical_review_approved_at, updated_at")
        .eq("id", id).maybeSingle();
      if (!data || ticket !== seq.current) { if (!data) toast.error("Não foi possível abrir as ações desta OS."); return; }
      const external = (data.external_order_id as string | null)?.trim();
      const number = external && external !== data.number ? external : data.number as string;
      const base = pathname.startsWith("/montagem") ? `/montagem?os=${id}` : pathname.startsWith("/lentes") ? `/lentes?os=${id}` : pathname === "/laboratorio" ? `/laboratorio?os=${id}` : `/laboratorio/${id}`;
      setOpened({ stamp: ticket, at: { x: event.clientX, y: event.clientY }, order: { id, number, status: data.status as string, clientName: data.client_name as string, detailsHref: base, medicalRequired: data.medical_review_required as boolean | null, medicalApproved: data.medical_review_approved_at as string | null, updatedAt: data.updated_at as string | null } });
    }
    document.addEventListener("contextmenu", onContext);
    return () => document.removeEventListener("contextmenu", onContext);
  }, [pathname]);
  return opened ? <GlobalMenuHost key={opened.stamp} opened={opened} role={role} /> : null;
}

function GlobalMenuHost({ opened, role }: { opened: Opened; role: AppRole }) {
  const menu = useOrderMenu(opened.order, role, opened.at);
  return menu.element;
}
