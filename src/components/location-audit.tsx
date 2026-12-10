"use client";

import Link from "next/link";
import { Barcode } from "./barcode";
import { useCallback, useEffect, useState } from "react";
import { AUDIT_OPEN_STATUSES, auditPositionOf, type AuditPosition } from "@/lib/domain/audit";
import { locationNumbers } from "@/lib/domain/location-code";
import { visibleOrderNumber } from "@/lib/domain/orders";
import { createClient } from "@/lib/supabase/client";
import { auditMoveOrder, markLocalAuditMissing } from "@/server/audit-actions";

type Order = {
  id: string; number: string; external_order_id: string | null; client_name: string;
  status: string; seller_id: string | null; laboratory_id: string | null;
  frame_state: string | null; lens_arrived_at: string | null;
  audit_off_at: string | null; updated_at: string;
};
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

function belongs(order: Order, key: string) {
  const [kind, id] = key.split(":");
  const position = auditPositionOf(order);
  if (kind === "seller") return order.seller_id === id && (position === "pronto" || position === "vta");
  if (kind === "lab") return order.laboratory_id === id && position === "aguardando_lentes";
  if (kind === "montagem") return position === "aguardando_montagem" || position === "em_montagem";
  return key === "medico" && position === "em_conferencia";
}

function destination(order: Order, key: string): AuditPosition {
  if (key.startsWith("seller:")) return auditPositionOf(order) === "vta" ? "vta" : "pronto";
  if (key.startsWith("lab:")) return "aguardando_lentes";
  if (key === "medico") return "em_conferencia";
  return auditPositionOf(order) === "em_montagem" ? "em_montagem" : "aguardando_montagem";
}

export function LocationAudit({ canMarkOff }: { canMarkOff: boolean }) {
  const [locations, setLocations] = useState<Location[]>([]);
  const [location, setLocation] = useState("");
  const [expected, setExpected] = useState<Order[]>([]);
  const [seen, setSeen] = useState<Order[]>([]);
  const [scan, setScan] = useState("");
  const [manual, setManual] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [printing, setPrinting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const [started, setStarted] = useState(false);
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
      setExpected(rows.filter(order => belongs(order, key)));
      setLocation(key);
      setSeen([]);
      setSelected([]);
      setReview(false);
      setStarted(true);
      setMessage("Local aberto. Bipe as OS encontradas.");
      requestAnimationFrame(() => document.getElementById("audit-location-scan")?.focus());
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
        ...sellers.data.map(row => ({ key: "seller:" + row.id, label: "Gaveta · " + row.name, quickCode: row.quick_code as number | null, createdAt: row.created_at as string })),
        ...labs.data.map(row => ({ key: "lab:" + row.id, label: "Aguardando lente · " + row.name, createdAt: row.created_at as string })),
        { key: "montagem", label: "Montagem" }, { key: "medico", label: "Médico" },
      ];
      const numbers = locationNumbers(base);
      const items: Location[] = base.map(item => ({ key: item.key, label: item.label, number: numbers[item.key] }));
      if (!active) return;
      setLocations(items);
      const requested = new URLSearchParams(window.location.search).get("local");
      if (requested && items.some(item => item.key === requested)) {
        setLocation(requested);
        void start(requested);
      }
      const QR = await import("qrcode");
      const codes = await Promise.all(items.map(async item => [item.key, await QR.toDataURL(
        window.location.origin + "/laboratorio/auditoria-local?local=" + encodeURIComponent(item.key),
        { width: 220, margin: 3 },
      )]));
      if (active) setLabels(Object.fromEntries(codes));
    }).catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [start]);

  async function readScan(fromManual = false) {
    const value = (fromManual ? manual : scan).trim();
    if (!value) return;
    if (!fromManual) setScan("");
    let url: URL | null = null;
    try { url = new URL(value); } catch { /* Número digitado ou código de barras. */ }
    // Etiqueta numérica (atual) ou o código antigo LG-… das etiquetas já impressas.
    const barcodeLocation = locations.find(item => item.number === value || locationBarcode(item.key) === value);
    if (!fromManual && (barcodeLocation || (url?.origin === window.location.origin && url.pathname === "/laboratorio/auditoria-local"))) {
      if (started && !window.confirm("Trocar de local e descartar a conferência aberta?")) return;
      const key = barcodeLocation?.key ?? url?.searchParams.get("local");
      if (key && locations.some(item => item.key === key)) await start(key);
      else setMessage("Local inválido ou inativo.");
      return;
    }
    if (!started || review) { setMessage("Abra um local antes de bipar a OS."); return; }
    const id = url?.origin === window.location.origin ? url.pathname.match(/^\/laboratorio\/([0-9a-f-]{36})$/i)?.[1] : null;
    if (!id && (url || !/^[\p{L}\p{N} ._-]{1,80}$/u.test(value))) { setMessage("Código de OS inválido."); return; }
    setBusy(true);
    try {
      const db = createClient();
      const query = db.from("service_orders").select(fields);
      const { data, error } = await (id ? query.eq("id", id) :
        query.or(`number.eq."${value}",external_order_id.eq."${value}"`)).limit(2);
      if (error) throw error;
      if (data.length !== 1) { setMessage(data.length ? "Número duplicado. Use o QR da OS." : "OS não encontrada."); return; }
      const order = data[0] as Order;
      if (!auditPositionOf(order)) { setMessage("OS entregue ou cancelada. Confira o histórico."); return; }
      setSeen(current => current.some(row => row.id === order.id) ? current : [...current, order]);
      if (fromManual) setManual("");
      setMessage("Conferida · " + visibleOrderNumber(order));
    } catch {
      setMessage("Não foi possível consultar a OS. Bipe novamente.");
    } finally {
      setBusy(false);
      if (!fromManual) requestAnimationFrame(() => document.getElementById("audit-location-scan")?.focus());
    }
  }

  const missing = expected.filter(order => !seen.some(row => row.id === order.id));
  const mismatches = seen.filter(order => order.audit_off_at || !belongs(order, location));
  async function correct(order: Order) {
    if (location.startsWith("seller:") && order.seller_id !== location.split(":")[1] ||
        location.startsWith("lab:") && order.laboratory_id !== location.split(":")[1]) {
      setMessage("Confira a vendedora ou o laboratório no cadastro da OS antes de corrigir a etapa.");
      return;
    }
    setBusy(true);
    try {
      const result = await auditMoveOrder(order.id, destination(order, location));
      setMessage(result.message ?? (result.ok ? "Alteração registrada." : "Não foi possível salvar a alteração."));
      if (result.ok && (!order.audit_off_at || result.reactivated)) {
        setSeen(current => current.map(row => row.id === order.id ? {
          ...row, audit_off_at: null, status: destination(order, location) === "vta" ? "aguardando_lentes" : destination(order, location),
        } : row));
      }
    } finally { setBusy(false); }
  }

  async function markMissing() {
    if (!window.confirm("Colocar somente as OS selecionadas em Off?")) return;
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

  return <main className="grid gap-4">
    <div className="no-print grid gap-3">
      <Link href="/laboratorio/auditoria">Folha de auditoria</Link>
      <h1 className="text-xl font-semibold">{started ? locations.find(item => item.key === location)?.label : "Auditoria por local"}</h1>
      <div className="flex flex-wrap gap-3">
        <select aria-label="Local para conferir" value={location} disabled={started || busy} onChange={event => setLocation(event.target.value)}>
          <option value="">Escolha o local</option>
          {locations.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
        <button type="button" className="ocm-trigger" disabled={!location || started || busy} onClick={() => void start(location)}>Abrir local</button>
        <button type="button" className="ocm-trigger" disabled={!locations.length || Object.keys(labels).length !== locations.length} onClick={() => {
          setPrinting(true);
          requestAnimationFrame(() => requestAnimationFrame(() => { window.print(); setPrinting(false); }));
        }}>Imprimir etiquetas dos locais</button>
      </div>
      <form className="flex gap-2" onSubmit={event => { event.preventDefault(); if (!busy) void readScan(); }}>
        <input id="audit-location-scan" aria-label="Bipe o código do local ou da OS" className="border p-2" value={scan} onChange={event => setScan(event.target.value)} placeholder="Bipe o código do local ou da OS" />
        <button className="ocm-trigger" disabled={busy || !scan.trim()}>Registrar bipe</button>
      </form>
      {started && !review && <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault();
        if (!busy) void readScan(true);
      }}>
        <label className="grid gap-1">Número da OS sem código de barras
          <input className="border p-2" value={manual} onChange={event => setManual(event.target.value)} />
        </label>
        <button type="submit" className="ocm-trigger" disabled={busy || !manual.trim()}>Adicionar OS</button>
      </form>}
      <p role="status">{message}</p>
      {started && <p>{seen.length} OS bipadas · {expected.length} esperadas no início</p>}
      {started && !review && <button type="button" className="ocm-trigger" disabled={busy} onClick={() => setReview(true)}>Concluir conferência</button>}
      {review && <>
        <h2 className="font-semibold">Conferidas no local · {seen.length - mismatches.length}</h2>
        <h2 className="font-semibold">Encontradas fora do local · {mismatches.length}</h2>
        {mismatches.map(order => <div key={order.id} className="flex gap-3">
          <Link href={"/laboratorio/" + order.id}>{visibleOrderNumber(order)} · {order.client_name}</Link>
          <button type="button" className="ocm-trigger" disabled={busy} onClick={() => void correct(order)}>Corrigir localização</button>
        </div>)}
        <h2 className="font-semibold">Faltantes · {missing.length}</h2>
        {missing.map(order => <label key={order.id} className="flex gap-2">
          <input type="checkbox" disabled={!canMarkOff || busy} checked={selected.includes(order.id)} onChange={event => setSelected(current => event.target.checked ? [...current, order.id] : current.filter(id => id !== order.id))} />
          {visibleOrderNumber(order)} · {order.client_name}
        </label>)}
        {canMarkOff && <button type="button" className="ocm-trigger" disabled={busy || !selected.length} onClick={() => void markMissing()}>Colocar selecionadas em Off</button>}
        <button type="button" className="ocm-trigger" disabled={busy} onClick={() => { setReview(false); setStarted(false); setSelected([]); setMessage(""); }}>Encerrar e trocar de local</button>
      </>}
    </div>
    {printing && <div className="au-sheet grid grid-cols-2 gap-4 bg-white p-4 text-black">
      {locations.map(item => <section key={item.key} className="break-inside-avoid border border-black p-4 text-center">
        <h2 className="text-lg font-bold">{item.label}</h2>
        <Barcode value={item.number} module={3} height={60} showText={false} className="mx-auto my-2 max-w-full" />
        <p className="font-mono text-2xl font-bold tracking-widest">{item.number}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={labels[item.key]} alt="" width={110} height={110} className="mx-auto" />
      </section>)}
    </div>}
  </main>;
}
