"use client";

import Link from "next/link";
import { Barcode } from "./barcode";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AUDIT_OPEN_STATUSES, AUDIT_POSITIONS, auditPositionOf, type AuditPosition } from "@/lib/domain/audit";
import { ALL_LENSES, belongsTo, locationAction } from "@/lib/domain/location-audit";
import { locationNumbers } from "@/lib/domain/location-code";
import { visibleOrderNumber } from "@/lib/domain/orders";
import { createClient } from "@/lib/supabase/client";
import { auditMoveOrder, markLocalAuditMissing } from "@/server/audit-actions";
import { Button, Panel } from "./ui";
import { useAutoScan } from "./use-auto-scan";

type Order = {
  id: string; number: string; external_order_id: string | null; client_name: string;
  status: string; seller_id: string | null; laboratory_id: string | null;
  frame_state: string | null; lens_arrived_at: string | null;
  audit_off_at: string | null; updated_at: string;
};
/** ok: já estava certa. corrigida: gravada no sistema. escolher e problema: falta alguém decidir. */
type Seen = { order: Order; result: "ok" | "corrigida" | "escolher" | "problema"; text: string };
type Saved = { location: string; at: number; expected: Order[]; seen: Seen[]; unknown?: string[] };
const STORE = "lg-auditoria-local-v1";
const KEEP_MS = 12 * 60 * 60 * 1000;
/** Um bipe preso (internet caiu) não pode travar os seguintes nem o botão de encerrar. */
const SCAN_TIMEOUT_MS = 20_000;
type Location = { key: string; label: string; number: string };
const fields = "id,number,external_order_id,client_name,status,seller_id,laboratory_id,frame_state,lens_arrived_at,audit_off_at,updated_at";

function locationBarcode(key: string) {
  const [kind, id] = key.split(":");
  if (!id) return "LG-" + kind.toUpperCase();
  const bytes = id.replaceAll("-", "").match(/../g) ?? [];
  const encoded = btoa(String.fromCharCode(...bytes.map(byte => Number.parseInt(byte, 16))))
    .replace(/=+$/, "").replaceAll("+", "-").replaceAll("/", "_");
  return "LG-" + (kind === "seller" ? "V" : "L") + encoded;
}

/** Nome curto para a etiqueta pequena: "Gaveta · Miriele" → "Miriele". */
function shortLabel(label: string) {
  return label.replace(/^Gaveta · /, "").replace(/^Aguardando lente · /, "Lente · ");
}

function readSaved(): Saved | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORE) ?? "null") as Saved | null;
    return saved && Date.now() - saved.at < KEEP_MS ? saved : null;
  } catch { return null; }
}
function writeSaved(saved: Saved | null) {
  try {
    if (saved) window.localStorage.setItem(STORE, JSON.stringify(saved));
    else window.localStorage.removeItem(STORE);
  } catch { /* navegador sem armazenamento: as correções já estão no sistema */ }
}
const focusScan = () => requestAnimationFrame(() => document.getElementById("audit-location-scan")?.focus());

export function LocationAudit({ canMarkOff }: { canMarkOff: boolean }) {
  const [locations, setLocations] = useState<Location[]>([]);
  const [location, setLocation] = useState("");
  const [expected, setExpected] = useState<Order[]>([]);
  const [seen, setSeen] = useState<Seen[]>([]);
  /** Bipadas na gaveta que não existem no sistema. */
  const [unknown, setUnknown] = useState<string[]>([]);
  const [scan, setScan] = useState("");
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const [message, setMessage] = useState("");
  const [printing, setPrinting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [started, setStarted] = useState(false);
  /** Encerrada: mostra o resultado, as que faltaram e a escolha do próximo local. */
  const [closing, setClosing] = useState(false);
  const [next, setNext] = useState("");
  // Os bipes entram numa fila: bipar rápido não perde nenhuma OS enquanto a anterior grava.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const open = useRef("");

  const start = useCallback(async (key: string) => {
    setBusy(true);
    try {
      const db = createClient();
      const rows: Order[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await db.from("service_orders").select(fields)
          .in("status", AUDIT_OPEN_STATUSES).is("audit_off_at", null).order("id").range(offset, offset + 499);
        if (error) throw error;
        rows.push(...data as Order[]);
        if (data.length < 500) break;
      }
      open.current = key;
      setExpected(rows.filter(order => belongsTo(order, key)));
      setLocation(key);
      setSeen([]);
      setUnknown([]);
      setSelected([]);
      setStarted(true);
      setClosing(false);
      setNext("");
      setMessage("Local aberto. Bipe as OS que estão na gaveta.");
      focusScan();
    } catch {
      setMessage("Não foi possível obter a lista completa do local.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const db = createClient();
    let active = true;
    void Promise.all([
      db.from("sellers").select("id,name,quick_code,created_at").eq("active", true).order("name"),
      db.from("laboratories").select("id,name,created_at").eq("active", true).order("name"),
    ]).then(async ([sellers, labs]) => {
      if (sellers.error || labs.error) throw new Error("Não foi possível carregar os locais.");
      const base = [
        { key: ALL_LENSES, label: "Aguardando lente · todos os laboratórios" },
        ...sellers.data.map(row => ({ key: "seller:" + row.id, label: "Gaveta · " + row.name, quickCode: row.quick_code as number | null, createdAt: row.created_at as string })),
        ...labs.data.map(row => ({ key: "lab:" + row.id, label: "Aguardando lente · " + row.name, createdAt: row.created_at as string })),
        { key: "montagem", label: "Montagem" }, { key: "medico", label: "Médico" },
      ];
      const numbers = locationNumbers(base);
      const items: Location[] = base.map(item => ({ key: item.key, label: item.label, number: numbers[item.key] }));
      if (!active) return;
      setLocations(items);
      // ?codigo=99100004 vem do bipe da etiqueta no PDV; ?local=… dos QR antigos.
      const params = new URLSearchParams(window.location.search);
      const requested = items.find(item => item.number === params.get("codigo"))?.key ?? params.get("local");
      const saved = readSaved();
      if (saved && items.some(item => item.key === saved.location) && (!requested || requested === saved.location)) {
        open.current = saved.location;
        setLocation(saved.location); setExpected(saved.expected); setSeen(saved.seen); setUnknown(saved.unknown ?? []); setStarted(true);
        setMessage("Conferência continuada de onde parou.");
        focusScan();
      } else if (requested && items.some(item => item.key === requested)) void start(requested);
    }).catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [start]);

  useEffect(() => {
    if (started && location && !closing) writeSaved({ location, at: Date.now(), expected, seen, unknown });
  }, [started, closing, location, expected, seen, unknown]);

  const put = (row: Seen) => setSeen(current => [row, ...current.filter(item => item.order.id !== row.order.id)]);

  /** Grava a posição no sistema e mostra o resultado na linha da OS. */
  async function move(order: Order, to: AuditPosition, note?: string) {
    const from = auditPositionOf(order);
    const result = await auditMoveOrder(order.id, to).catch(() => ({ ok: false, message: "Sem conexão. Bipe de novo." }));
    const fixed: Order = result.ok ? { ...order, audit_off_at: null, status: to === "vta" ? "aguardando_lentes" : to, frame_state: to === "vta" ? "vta" : order.frame_state === "vta" ? "present" : order.frame_state, lens_arrived_at: to === "aguardando_lentes" ? null : order.lens_arrived_at ?? new Date().toISOString() } : order;
    const text = !result.ok ? result.message ?? "Não foi possível corrigir."
      : [from && from !== to ? `Corrigida: ${AUDIT_POSITIONS[from]} → ${AUDIT_POSITIONS[to]}` : "Estava em Off, voltou a ficar ativa", note].filter(Boolean).join(" · ");
    put({ order: fixed, result: result.ok ? "corrigida" : "problema", text });
    setMessage(`${visibleOrderNumber(order)} · ${text}`);
  }

  async function readScan(value: string) {
    let url: URL | null = null;
    try { url = new URL(value); } catch { /* Número digitado ou código de barras. */ }
    // Etiqueta numérica (atual) ou o código antigo LG-… das etiquetas já impressas.
    const barcodeLocation = locations.find(item => item.number === value || locationBarcode(item.key) === value);
    if (barcodeLocation || (url?.origin === window.location.origin && url.pathname === "/laboratorio/auditoria-local")) {
      const key = barcodeLocation?.key ?? url?.searchParams.get("local");
      if (key && locations.some(item => item.key === key)) await start(key);
      else setMessage("Local inválido ou inativo.");
      return;
    }
    const key = open.current;
    if (!key) { setMessage("Escolha o local antes de bipar a OS."); return; }
    const id = url?.origin === window.location.origin ? url.pathname.match(/^\/laboratorio\/([0-9a-f-]{36})$/i)?.[1] : null;
    if (!id && (url || !/^[\p{L}\p{N} ._-]{1,80}$/u.test(value))) { setMessage("Código de OS inválido."); return; }
    try {
      const db = createClient();
      const query = db.from("service_orders").select(fields);
      const { data, error } = await (id ? query.eq("id", id) :
        query.or(`number.eq."${value}",external_order_id.eq."${value}"`)).limit(2);
      if (error) throw error;
      if (!data.length) setUnknown(current => current.includes(value) ? current : [...current, value]);
      if (data.length !== 1) { setMessage(data.length ? `${value}: número duplicado. Use o QR da OS.` : `${value}: OS não encontrada no sistema.`); return; }
      const order = data[0] as Order;
      const action = locationAction(order, key);
      if (action.kind === "mover") { await move(order, action.to, action.note); return; }
      const row: Seen = action.kind === "ok" ? { order, result: "ok", text: action.note ?? "Confere" }
        : action.kind === "escolher" ? { order, result: "escolher", text: "No sistema ainda aguarda a lente. Como ela está na gaveta?" }
        : { order, result: "problema", text: "No sistema está entregue ou cancelada. Abra a OS para corrigir." };
      put(row);
      setMessage(`${visibleOrderNumber(order)} · ${row.text}`);
    } catch {
      setMessage(`${value}: não foi possível consultar. Bipe novamente.`);
    }
  }

  function enqueue(run: () => Promise<void>) {
    setWaiting(count => count + 1);
    const limited = () => {
      let timer: number | undefined;
      const limit = new Promise<never>((_, reject) => { timer = window.setTimeout(() => reject(new Error("demorou")), SCAN_TIMEOUT_MS); });
      return Promise.race([run(), limit]).finally(() => window.clearTimeout(timer));
    };
    queue.current = queue.current.then(limited).catch(() => setMessage("A gravação demorou demais. Confira a internet e bipe de novo.")).finally(() => setWaiting(count => count - 1));
  }

  function register(raw: string) {
    const value = raw.trim();
    if (!value) return;
    setScan("");
    enqueue(() => readScan(value));
    focusScan();
  }
  const autoScan = useAutoScan(register);

  const missing = useMemo(() => { const ids = new Set(seen.map(row => row.order.id)); return expected.filter(order => !ids.has(order.id)); }, [expected, seen]);
  const count = (result: Seen["result"]) => seen.filter(row => row.result === result).length;
  const pending = count("escolher") + count("problema");

  async function markMissing() {
    if (!window.confirm(`Colocar ${selected.length} OS em Off? Elas saem das listas e voltam se forem bipadas.`)) return;
    setBusy(true);
    try {
      const result = await markLocalAuditMissing(missing.filter(row => selected.includes(row.id)).map(row => ({ id: row.id, updated_at: row.updated_at })));
      setMessage(result.message ?? (result.ok ? "Alteração registrada." : "Não foi possível salvar a alteração."));
      if (result.ok) {
        setExpected(current => current.filter(row => !result.ids?.includes(row.id)));
        setSelected([]);
      }
    } finally { setBusy(false); }
  }

  function finish() {
    writeSaved(null);
    setClosing(true);
    setMessage("");
    // Os bipes que ainda estão na fila terminam neste local.
    queue.current = queue.current.then(() => { open.current = ""; });
    focusScan();
  }
  function resume() {
    queue.current = queue.current.then(() => { open.current = location; });
    setClosing(false);
    setMessage("");
    focusScan();
  }
  const label = locations.find(item => item.key === location)?.label;

  return <main className="grid gap-4">
    <div className="no-print grid gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{started && !closing ? label : "Auditoria por local"}</h1>
          <p className="text-sm text-[var(--muted)]">Cada bipe já grava no sistema, sem apertar Enter.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="secondary"><Link href="/laboratorio/auditoria">Folha de auditoria</Link></Button>
          <Button type="button" variant="secondary" disabled={!locations.length} onClick={() => {
            setPrinting(true);
            requestAnimationFrame(() => requestAnimationFrame(() => { window.print(); setPrinting(false); }));
          }}>Imprimir etiquetas dos locais</Button>
          {started && !closing ? <Button type="button" variant="secondary" onClick={finish}>Encerrar e trocar de local</Button> : null}
        </div>
      </header>
      {closing ? <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--accent-soft)] p-4">
        <div>
          <p className="font-semibold">{waiting > 0 ? "Gravando os últimos bipes…" : `Conferência encerrada: ${label}`}</p>
          <p className="text-sm">{missing.length ? `${missing.length} OS não ${missing.length === 1 ? "foi bipada" : "foram bipadas"}. Veja abaixo o que fazer com ${missing.length === 1 ? "ela" : "elas"}.` : "Todas as OS deste local foram bipadas."}</p>
        </div>
        <Button type="button" variant="secondary" onClick={resume}>Voltar a bipar</Button>
      </div> : null}
      <Panel className="grid gap-3 p-4">
        {!started || closing ? <div className="flex flex-wrap gap-2">
          <select aria-label="Local para conferir" className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3" value={next} disabled={busy} onChange={event => setNext(event.target.value)}>
            <option value="">{closing ? "Escolha o próximo local" : "Escolha o local"}</option>
            {locations.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
          <Button type="button" disabled={!next || busy || waiting > 0} onClick={() => void start(next)}>Abrir local</Button>
        </div> : null}
        <form className="flex gap-2" onSubmit={event => {
          event.preventDefault();
          register(scan);
        }}>
          <input id="audit-location-scan" autoComplete="off" aria-label="Bipe ou digite a OS" className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3" value={scan} onChange={event => { setScan(event.target.value); autoScan(event.target); }} placeholder={started && !closing ? "Bipe ou digite o número da OS" : "Bipe a etiqueta do local"} />
          <Button type="submit" disabled={!scan.trim()}>Registrar</Button>
        </form>
        <p role="status" className="min-h-5 text-sm font-medium">{waiting > 0 ? "Gravando… " : ""}{message}</p>
      </Panel>
      {started ? <>
        <p className="text-sm"><b>{seen.length}</b> bipadas · <b>{count("ok")}</b> já certas · <b>{count("corrigida")}</b> corrigidas{pending ? <> · <b className="text-[var(--danger)]">{pending} para resolver</b></> : null} · <b>{missing.length}</b> faltam</p>
        {unknown.length ? <div className="rounded-xl bg-[var(--warning-soft)] px-4 py-3 text-sm text-[var(--warning)]"><b>Não estão cadastradas no sistema ({unknown.length}):</b> {unknown.join(", ")}. <Link className="font-semibold underline" href="/laboratorio/rapido">Lançar serviço</Link></div> : null}
        {seen.length ? <Panel><ul className="divide-y divide-[var(--line)]">{[...seen].sort((a, b) => Number(b.result === "escolher" || b.result === "problema") - Number(a.result === "escolher" || a.result === "problema")).map(({ order, result, text }) => <li key={order.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <Link className="font-semibold text-[var(--link)]" href={"/laboratorio/" + order.id}>{visibleOrderNumber(order)} · {order.client_name}</Link>
            <p className={`text-sm ${result === "problema" ? "text-[var(--danger)]" : result === "escolher" ? "text-[var(--warning)]" : "text-[var(--muted)]"}`}>{text}</p>
          </div>
          {result === "escolher" ? <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={waiting > 0} onClick={() => enqueue(() => move(order, "pronto"))}>Está pronta</Button>
            <Button type="button" size="sm" variant="secondary" disabled={waiting > 0} onClick={() => enqueue(() => move(order, "vta"))}>Só a lente, falta a armação</Button>
          </div> : null}
        </li>)}</ul></Panel> : null}
        {missing.length ? <details className="lg-more" key={closing ? "fim" : "bipando"} open={closing || undefined}>
          <summary>Faltam bipar · {missing.length}</summary>
          <div className="grid gap-2 pb-3">
            {canMarkOff ? <label className="flex min-h-9 items-center gap-2 font-semibold"><input type="checkbox" disabled={busy} checked={selected.length === missing.length} onChange={event => setSelected(event.target.checked ? missing.map(order => order.id) : [])} />Selecionar todas</label> : null}
            {missing.map(order => <label key={order.id} className="flex min-h-9 items-center gap-2">
              <input type="checkbox" disabled={!canMarkOff || busy} checked={selected.includes(order.id)} onChange={event => setSelected(current => event.target.checked ? [...current, order.id] : current.filter(id => id !== order.id))} />
              {visibleOrderNumber(order)} · {order.client_name}
            </label>)}
            {canMarkOff ? <div><Button type="button" variant="secondary" disabled={busy || !selected.length} onClick={() => void markMissing()}>Não estão na gaveta: colocar em Off</Button></div> : null}
          </div>
        </details> : null}
      </> : null}
    </div>
    {printing && <div className="au-sheet loc-tags">
      {locations.map(item => <section key={item.key} className="loc-tag">
        <b>{shortLabel(item.label)}</b>
        <Barcode value={item.number} module={1} height={30} showText={false} className="loc-tag-bars" />
        <span>{item.number}</span>
      </section>)}
    </div>}
  </main>;
}
