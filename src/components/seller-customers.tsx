"use client";

import { ArrowLeft, ChevronDown, Copy, RefreshCw, Search, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { parseCustomerSheet, type SheetCustomer } from "@/lib/domain/customer-sheet";
import {
  CAMPAIGNS, SEGMENT_INFO, STATUS_INFO, STATUS_ORDER, boughtYears, buildMessage, firstName, markLabel, priority, segmentOf, ticket, vipThreshold, whatsappLink,
  type OutreachCustomer, type OutreachMark, type OutreachSegment, type OutreachStatus,
} from "@/lib/domain/outreach";
import { EMPTY_SALES, money, percent, plural, sellerStory, sheetTotals, type SaleKind } from "@/lib/domain/outreach-board";
import { readCsv, readXlsx } from "@/lib/xlsx-reader";
import { cn } from "@/lib/utils";
import { markCustomerSent, markCustomerStatus, outreachContacts, registerSale, registerSheetSummary, removeSale } from "@/server/outreach-actions";
import type { SellerMe, SellerOutreachState } from "@/server/outreach";
import { OutreachIcon, WhatsappGlyph, type OutreachIconName } from "./outreach-icons";
import { SaleForm } from "./outreach-sale-form";
import { OutreachSimulator } from "./outreach-simulator";
import { GoalBars, SERIES, SellerAvatar, UpliftText, YearBars } from "./outreach-visuals";
import { Brand } from "./portal-view";

const brl = (value: number) => `R$ ${Math.round(value).toLocaleString("pt-BR")}`;
const fmtWait = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const clock = () => Date.now();
const jitter = () => Math.random();
const spToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const SEGMENTS: (OutreachSegment | "vip" | "")[] = ["", "vip", "sumido", "troca", "esfriou", "recente", "nunca"];
const STATUS_TONE: Record<string, string> = {
  muted: "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]",
  info: "border-[#bcd3ea] bg-[#eaf2fb] text-[#2f5f8f]",
  warn: "border-[var(--warning)]/40 bg-[var(--warning-soft)] text-[var(--warning)]",
  gold: "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-strong)]",
  ok: "border-[var(--ok)]/40 bg-[var(--ok-soft)] text-[var(--ok)]",
  late: "border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]",
};
const SEGMENT_TONE: Record<OutreachSegment, string> = {
  sumido: "bg-[var(--danger-soft)] text-[var(--danger)]",
  troca: "bg-[var(--warning-soft)] text-[var(--warning)]",
  esfriou: "bg-[var(--accent-soft)] text-[var(--accent-strong)]",
  recente: "bg-[var(--ok-soft)] text-[var(--ok)]",
  nunca: "bg-[var(--surface-secondary)] text-[var(--muted)]",
};

// A planilha fica só neste navegador e só no dia em que foi carregada.
// Telefone e valores nunca são gravados no servidor. Ao mandar mensagem, a gestão vê nome, hora e texto por 30 dias.
const STORE_KEY = "oticahub-clientes-do-dia";
type DayStore = { day: string; seller: string; rows: SheetCustomer[]; notes: Record<string, string>; sold?: string[] };

function readStore(day: string, seller: string): DayStore | null {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORE_KEY) ?? "null") as DayStore | null;
    if (parsed && parsed.day === day && parsed.seller === seller && Array.isArray(parsed.rows)) return parsed;
  } catch { /* nada guardado */ }
  window.localStorage.removeItem(STORE_KEY);
  return null;
}

function writeStore(store: DayStore) {
  try { window.localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* navegador sem espaço: fica só na tela */ }
}

type Customer = OutreachCustomer & { marks: OutreachMark[] };
const refused = (customer: Customer) => customer.status === "naoquer" || customer.marks.some((mark) => mark.status === "naoquer");

const noop = () => () => {};
const ddmm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** Só monta a tela no navegador, porque a planilha do dia fica guardada nele. */
type Props = { sellerName: string; initial: SellerOutreachState; initialMe: SellerMe | null; marketing?: boolean };

export function SellerCustomers(props: Props) {
  const ready = useSyncExternalStore(noop, () => true, () => false);
  if (!ready) return <div className="mx-auto w-full max-w-5xl px-4 pt-5 text-sm text-[var(--muted)]">Carregando…</div>;
  return <CustomersOfTheDay {...props} />;
}

function CustomersOfTheDay({ sellerName, initial, initialMe, marketing = false }: Props) {
  const [me, setMe] = useState<SellerMe>(initialMe ?? { photo: null, goal: { otica: null, joia: null }, week: EMPTY_SALES, month: EMPTY_SALES, sales: [] });
  const [selling, setSelling] = useState<string | null>(null);
  const [milestone, setMilestone] = useState<number | null>(null);
  const [store, setStore] = useState<DayStore | null>(() => readStore(initial.today, sellerName));
  const [contacts, setContacts] = useState(initial.contacts);
  const [marks, setMarks] = useState(initial.marks ?? {});
  const [days, setDays] = useState(initial.days);
  const [nextAllowed, setNextAllowed] = useState(() => (initial.last_sent_at ? Date.parse(initial.last_sent_at) + initial.settings.gap_seconds * 1000 : 0));
  const [now, setNow] = useState(0);
  const [segment, setSegment] = useState<(typeof SEGMENTS)[number]>("");
  const [status, setStatus] = useState<OutreachStatus | "" | "jaavisado" | "etiqueta">("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [variants, setVariants] = useState<Record<string, number>>({});
  const [mode] = useState<"web" | "app">(() => (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? "app" : "web"));
  const [uploading, startUpload] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const settings = initial.settings;

  // Erro do servidor. Se o acesso deste aparelho foi encerrado, oferece entrar de novo.
  function showError(message: string) {
    if (/Entre de novo/.test(message)) toast.error(message, { duration: 15000, action: { label: "Entrar", onClick: () => router.push(marketing ? "/gerente/login" : "/vendedor/login") } });
    else toast.error(message);
  }
  // Só é compra recente a do ano definido pela gestão (2026) em diante.
  const year = settings.recent_year;

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(clock());
      // Virou o dia com a tela aberta: apaga a planilha e começa do zero.
      if (spToday() !== initial.today) { window.localStorage.removeItem(STORE_KEY); window.location.reload(); }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [initial.today]);

  // Planilha que já estava aberta hoje: busca no servidor só a situação de cada telefone.
  // Repete ao voltar para a tela, para a etiqueta de quem já recebeu mensagem aparecer sem recarregar.
  useEffect(() => {
    let last = 0;
    function refresh(first: boolean) {
      if (document.hidden || clock() - last < 60_000) return;
      const phones = (readStore(initial.today, sellerName)?.rows ?? []).map((row) => row.whatsapp).filter((phone): phone is string => Boolean(phone));
      if (!phones.length) return;
      last = clock();
      void outreachContacts(phones).then((result) => {
        if (!result.ok || !result.data) return;
        if (first) setContacts(result.data.contacts);
        setMarks(result.data.marks ?? {});
      }).catch(() => { /* sem conexão: tenta na próxima */ });
    }
    refresh(true);
    const again = () => refresh(false);
    const timer = window.setInterval(again, 180_000);
    window.addEventListener("focus", again);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", again); };
  }, [initial.today, sellerName]);

  const customers: Customer[] = useMemo(() => (store?.rows ?? []).map((row) => {
    const info = row.whatsapp ? contacts[row.whatsapp] : undefined;
    return {
      id: row.code, code: row.code, name: row.name, ddd: row.ddd, phones: row.phones, whatsapp: row.whatsapp,
      buys: row.buys, total: row.total, last_year: row.last_year,
      status: row.whatsapp ? info?.status ?? "pendente" : "semzap",
      note: store?.notes[row.code] ?? null,
      last_sent: info?.last_sent ?? null,
      sent_days: info?.sent_days ?? (info?.last_sent ? [info.last_sent] : []),
      status_day: info?.status_day ?? null,
      marks: (row.whatsapp && marks[row.whatsapp]) || [],
    };
  }), [store, contacts, marks]);

  const sentToday = days[initial.today] ?? 0;
  const wait = now ? Math.max(0, Math.ceil((nextAllowed - now) / 1000)) : 0;
  const blocked = sentToday >= settings.daily_max ? `Limite de ${settings.daily_max} mensagens de hoje atingido.` : wait > 0 ? `Aguarde ${fmtWait(wait)}` : null;

  const enriched = useMemo(() => {
    const vipMin = vipThreshold(customers);
    return customers.map((customer) => ({
      ...customer,
      segment: segmentOf(customer, year),
      vip: customer.total >= vipMin && customer.total > 0,
      prio: priority(customer, year),
      ticket: ticket(customer),
    }));
  }, [customers, year]);

  const years = useMemo(() => {
    const all = new Set<number>();
    for (const customer of customers) for (const key of Object.keys(customer.buys)) all.add(Number(key));
    const list = [...all].sort((a, b) => a - b);
    return list.length ? Array.from({ length: list[list.length - 1] - list[0] + 1 }, (_, i) => list[0] + i).slice(-5) : [];
  }, [customers]);

  const withZap = enriched.filter((item) => item.whatsapp);
  const contacted = enriched.filter((item) => item.status !== "pendente" && item.status !== "semzap").length;
  const answered = enriched.filter((item) => ["respondeu", "vaivir", "comprou", "naoquer"].includes(item.status)).length;
  const coming = enriched.filter((item) => item.status === "vaivir" || item.status === "comprou").length;
  const bought = enriched.filter((item) => item.status === "comprou").length;
  const recent = enriched.filter((item) => item.segment === "recente");
  const comeback = enriched.filter((item) => item.whatsapp && ["sumido", "troca", "esfriou"].includes(item.segment));
  const talking = enriched.filter((item) => item.status === "respondeu").length;
  const visiting = enriched.filter((item) => item.status === "vaivir").length;
  const totals = useMemo(() => (store ? sheetTotals(store.rows, year) : null), [store, year]);
  const story = sellerStory({
    id: "", name: sellerName, started: true, photo: null, goal: me.goal, last_goal: me.goal, week: me.week, last_week: EMPTY_SALES, month: me.month, period: me.month, sheet: null,
    daily: Object.fromEntries(Object.entries(days).map(([day, sent]) => [day, { sent, answered: 0 }])),
    waiting: enriched.filter((item) => item.status === "avisado").length, talking, coming: visiting,
  }, initial.today, settings.daily_ideal);

  const list = useMemo(() => {
    const q = query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    return enriched
      .filter((item) => (segment === "vip" ? item.vip : segment ? item.segment === segment : true))
      .filter((item) => (status === "etiqueta" ? item.marks.length > 0 : status === "jaavisado" ? item.sent_days.length > 0 : status ? item.status === status : true))
      .filter((item) => !q || `${item.name} ${item.code} ${item.phones.join(" ")}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q))
      // Primeiro quem ainda não foi avisado e tem WhatsApp, por prioridade; depois o resto.
      .sort((a, b) => Number(!a.whatsapp) - Number(!b.whatsapp) || Number(a.status !== "pendente") - Number(b.status !== "pendente") || Number(a.marks.length > 0) - Number(b.marks.length > 0) || b.prio - a.prio);
  }, [enriched, segment, status, query]);

  function setContact(phone: string, change: { status?: OutreachStatus; last_sent?: string | null; sent_days?: string[]; status_day?: string | null }) {
    setContacts((current) => ({ ...current, [phone]: { status: current[phone]?.status ?? "pendente", last_sent: current[phone]?.last_sent ?? null, sent_days: current[phone]?.sent_days ?? [], status_day: current[phone]?.status_day ?? null, ...change } }));
  }

  function messageFor(customer: OutreachCustomer) {
    return buildMessage(customer, { settings, seller: sellerName, year, hour: new Date().getHours(), variant: variants[customer.id] ?? 0 });
  }

  async function send(customer: Customer) {
    if (!customer.whatsapp || blocked) { if (blocked) toast.error(blocked); return; }
    if (refused(customer)) { toast.error("Este cliente pediu para não receber mensagens."); return; }
    if (customer.marks.length && !window.confirm(`${markLabel(customer.marks[0])} para ${firstName(customer.name)}. Mandar outra mesmo assim?`)) return;
    if (customer.sent_days.length && !window.confirm(`${firstName(customer.name)} já recebeu mensagem em ${customer.sent_days.map(ddmm).join(", ")} (situação: ${STATUS_INFO[customer.status].label}). Mandar de novo?`)) return;
    if (!customer.sent_days.length && customer.status !== "pendente" && !window.confirm(`${firstName(customer.name)} já está como "${STATUS_INFO[customer.status].label}". Mandar de novo?`)) return;
    const phone = customer.whatsapp;
    const box = document.querySelector<HTMLTextAreaElement>(`textarea[data-msg="${customer.id}"]`);
    const text = box?.value || messageFor(customer);
    // Abre na hora do clique (o navegador bloqueia janelas abertas depois).
    window.open(whatsappLink(phone, text, mode), "oticahub_whatsapp");
    // Espera um pouco diferente a cada envio, para não ficar com cara de robô.
    setNextAllowed(clock() + settings.gap_seconds * (1 + jitter() * 0.6) * 1000);
    const result = await markCustomerSent(phone, customer.name, text);
    if (!result.ok) { showError(result.message); return; }
    setContact(phone, { status: ["pendente", "avisado"].includes(customer.status) ? "avisado" : customer.status, last_sent: initial.today, sent_days: [...customer.sent_days.filter((day) => day !== initial.today), initial.today] });
    setDays((current) => ({ ...current, [initial.today]: result.data?.sent_today ?? sentToday + 1 }));
    const total = result.data?.sent_today ?? 0;
    if (total === settings.daily_ideal || total === settings.daily_max) setMilestone(total);
    else toast.success(`WhatsApp de ${firstName(customer.name)} aberto. Confira a mensagem e aperte enviar.`);
  }

  async function changeStatus(customer: OutreachCustomer, next: OutreachStatus) {
    if (!customer.whatsapp) return;
    const phone = customer.whatsapp;
    const previous = customer.status;
    const previousDay = customer.status_day;
    setContact(phone, { status: next, status_day: initial.today });
    const result = await markCustomerStatus(phone, next);
    if (!result.ok) { setContact(phone, { status: previous, status_day: previousDay }); showError(result.message); }
  }

  async function sell(customer: OutreachCustomer, kind: SaleKind, amount: number) {
    if (!customer.whatsapp) return;
    // Só a primeira venda do cliente no dia entra na comparação com o gasto antigo.
    const first = !store?.sold?.includes(customer.code);
    const result = await registerSale(customer.whatsapp, kind, amount, first ? ticket(customer) || null : null);
    if (!result.ok || !result.data) { showError(result.message); return; }
    setMe(result.data);
    setContact(customer.whatsapp, { status: "comprou", status_day: initial.today });
    if (store && first) { const next = { ...store, sold: [...(store.sold ?? []), customer.code] }; setStore(next); writeStore(next); }
    setSelling(null);
    toast.success(`Venda de ${money(amount)} registrada.`);
  }

  async function dropSale(id: string) {
    if (!window.confirm("Apagar esta venda? Ela sai da sua meta.")) return;
    const result = await removeSale(id);
    if (result.ok && result.data) { setMe(result.data); toast.success(result.message); } else showError(result.message);
  }

  function saveNote(customer: OutreachCustomer, note: string) {
    if (!store || (store.notes[customer.code] ?? "") === note.trim()) return;
    const notes = { ...store.notes };
    if (note.trim()) notes[customer.code] = note.trim().slice(0, 300); else delete notes[customer.code];
    const next = { ...store, notes };
    setStore(next);
    writeStore(next);
  }

  function clearDay() {
    if (!window.confirm("Apagar a planilha desta tela agora? O que você já marcou (avisado, respondeu…) continua contando.")) return;
    window.localStorage.removeItem(STORE_KEY);
    setStore(null);
    toast.success("Planilha apagada deste navegador.");
  }

  function upload(file: File) {
    startUpload(async () => {
      try {
        if (/\.xls$/i.test(file.name)) throw new Error('Essa planilha é do formato antigo (.xls). No Excel, use "Salvar como" > Pasta de Trabalho do Excel (.xlsx).');
        const buffer = await file.arrayBuffer();
        const sheets = /\.csv$/i.test(file.name) ? readCsv(new TextDecoder().decode(buffer)) : await readXlsx(buffer);
        let best: ReturnType<typeof parseCustomerSheet> | null = null;
        for (const sheet of sheets) {
          try {
            const parsed = parseCustomerSheet(sheet.rows);
            if (!best || parsed.customers.length > best.customers.length) best = parsed;
          } catch { /* aba sem clientes */ }
        }
        if (!best?.customers.length) throw new Error('Não encontrei clientes. A planilha precisa ter a coluna "Cliente".');
        const rows = best.customers;
        const phones = rows.map((row) => row.whatsapp).filter((phone): phone is string => Boolean(phone));
        const state = await outreachContacts(phones);
        if (!state.ok || !state.data) throw new Error(state.message);
        const next: DayStore = { day: initial.today, seller: sellerName, rows, notes: store?.notes ?? {}, sold: store?.sold };
        writeStore(next);
        setStore(next);
        setContacts(state.data.contacts);
        setMarks(state.data.marks ?? {});
        const marked = Object.keys(state.data.marks ?? {}).length;
        const stoppedRows = rows.filter((row) => { const seg = segmentOf({ ...row, last_year: row.last_year }, year); return seg === "sumido" || seg === "troca"; });
        // A planilha do marketing repete clientes das vendedoras: não entra no resumo da equipe.
        if (!marketing) void registerSheetSummary({ customers: rows.length, whatsapp: phones.length, total: rows.reduce((sum, row) => sum + row.total, 0), stopped: stoppedRows.length, ...sheetTotals(rows, year) });
        const known = Object.keys(state.data.contacts).length;
        toast.success(`${rows.length} clientes carregados para hoje.`, {
          description: [
            known ? `${known} já receberam mensagem antes: aparecem com a data do envio.` : marked ? "" : "Nenhum deles recebeu mensagem ainda.",
            marked ? `${marked} já receberam ${marketing ? "de uma vendedora" : "do Marketing"}: estão com etiqueta.` : "",
          ].filter(Boolean).join(" "),
          duration: 8000,
        });
      } catch (error) {
        showError(error instanceof Error ? error.message : "Não foi possível ler a planilha.");
      }
    });
  }


  const dayList = Array.from({ length: 14 }, (_, i) => {
    const date = new Date(`${initial.today}T12:00:00`);
    date.setDate(date.getDate() - (13 - i));
    const key = date.toISOString().slice(0, 10);
    return { key, label: key.slice(8), full: `${key.slice(8)}/${key.slice(5, 7)}`, value: days[key] ?? 0 };
  });
  const dayMax = Math.max(settings.daily_max, ...dayList.map((day) => day.value));

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 pb-16 pt-5 sm:px-6"
      onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
      onDrop={(event) => { const file = event.dataTransfer.files?.[0]; if (file) { event.preventDefault(); upload(file); } }}>
      {milestone !== null && <DailyCelebration total={milestone} max={settings.daily_max} name={firstName(sellerName)} day={initial.today} dismiss={() => setMilestone(null)} />}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Brand subtitle={marketing ? "Marketing · mandar mensagem" : "Área do vendedor · meus clientes"} />
        <Link href={marketing ? "/gerente/clientes" : "/vendedor"} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)]">
          <ArrowLeft size={16} /> {marketing ? "Acompanhamento" : "Meus serviços"}
        </Link>
      </header>

      <input ref={fileRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) upload(file); event.target.value = ""; }} />

      <section className="flex flex-wrap items-center gap-4 rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] px-4 py-4 sm:px-5">
        <OutreachIcon name="clientes" size={48} />
        <div className="min-w-[200px] flex-1">
          <p className="text-xs font-medium text-[var(--muted)]">Campanha do mês: {CAMPAIGNS[settings.campaign]?.label ?? "Promoção"}{settings.promo ? ` · ${settings.promo}` : ""}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{marketing ? "Mandar mensagem" : "Meus clientes"}</h1>
        </div>
        <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)] hover:bg-[var(--background)] disabled:opacity-60 sm:w-auto">
          {uploading ? <RefreshCw size={16} className="animate-spin" /> : <Upload size={16} />} {customers.length ? "Trocar planilha" : "Carregar planilha"}
        </button>
        {customers.length ? (
          <button type="button" onClick={clearDay} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--muted)] hover:bg-[var(--background)] sm:w-auto">
            <Trash2 size={16} /> Apagar agora
          </button>
        ) : null}
      </section>

      {marketing ? <p className="text-sm text-[var(--muted)]">Os envios daqui saem no nome do Marketing. Se o cliente também estiver na lista de uma vendedora, ela vê uma etiqueta avisando.</p> : <section className="grid gap-5 rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 lg:grid-cols-2">
        <div className="flex items-start gap-4">
          <SellerAvatar name={sellerName} photo={me.photo} size={88} sent={sentToday} ideal={settings.daily_ideal} />
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight">Seu dia, {firstName(sellerName)}</h2>
            <p className="mt-1 text-sm leading-relaxed">Você {story.charAt(0).toLowerCase() + story.slice(1)}</p>
            <p className="mt-2 text-sm leading-relaxed"><UpliftText sales={me.month} /></p>
          </div>
        </div>
        <div>
          <h2 className="mb-3 text-sm font-semibold">Sua meta da semana</h2>
          <GoalBars goal={me.goal} week={me.week} today={initial.today} />
          <p className="mt-3 text-xs text-[var(--muted)]">No mês você já vendeu <b className="text-[var(--ink)]">{money(me.month.otica + me.month.joia)}</b> pelo WhatsApp.</p>
          {me.sales.length ? (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer font-semibold text-[var(--link)]">Ver {plural(me.sales.length, "venda registrada", "vendas registradas")}</summary>
              <ul className="mt-2 max-h-56 divide-y divide-[var(--line)] overflow-y-auto">
                {me.sales.map((sale) => (
                  <li key={sale.id} className="flex min-h-11 items-center gap-2">
                    <i aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[sale.kind] }} />
                    <span className="text-[var(--muted)]">{ddmm(sale.day)} · {sale.kind === "otica" ? "Ótica" : "Joias"}</span>
                    <b className="tabular ml-auto">{money(sale.amount)}</b>
                    <button type="button" aria-label={`Apagar venda de ${money(sale.amount)}`} onClick={() => dropSale(sale.id)} className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--background)]"><Trash2 size={15} /></button>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </section>}

      {!customers.length ? (
        <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
          className="flex flex-col items-center gap-3 rounded-[var(--radius-panel)] border-2 border-dashed border-[var(--line)] bg-[var(--surface)] px-6 py-12 text-center hover:border-[var(--accent)]">
          <OutreachIcon name="planilha" size={64} />
          <b className="text-lg">Arraste aqui a sua planilha de compradores</b>
          <span className="max-w-md text-sm text-[var(--muted)]">Arraste ou escolha a planilha do Excel (colunas Cliente, Ddd, Celular e os anos de compra). A planilha fica só neste navegador e some no fim do dia. Amanhã é só carregar de novo.</span>
        </button>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Tile icon="clientes" label="Clientes com WhatsApp" value={String(withZap.length)} hint={`de ${customers.length}`} />
            <Tile icon="potencial" label="Para trazer de volta" value={String(comeback.length)} hint={`não compram desde ${year - 1} ou antes`} tone="gold" />
            <Tile icon="enviado" label="Avisados" value={String(contacted)} hint={`${withZap.length ? Math.round((contacted / withZap.length) * 100) : 0}% da lista`} />
            <Tile icon="respondeu" label="Responderam" value={String(answered)} hint={`${percent(answered, contacted)}% dos avisados`} />
            <Tile icon="vaivir" label="Vão vir na loja" value={String(coming)} tone={coming ? "gold" : undefined} />
            <Tile icon="comprou" label="Compraram" value={String(bought)} tone={bought ? "ok" : undefined} />
          </section>

          {totals ? (
            <section className="grid gap-3 lg:grid-cols-[1fr_1.3fr]">
              <div className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-4">
                <h2 className="text-sm font-semibold">Compra recente é só a de {year}</h2>
                <p className="mb-3 mt-1 text-sm text-[var(--muted)]"><b className="text-[var(--ink)]">{plural(recent.length, "cliente comprou", "clientes compraram")}</b> em {year}. Quem comprou em {year - 1} ou antes já tem mais de 1 ano e vale a pena chamar.</p>
                <YearBars byYear={totals.by_year} recentYear={year} />
              </div>
              <div className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-4">
                <h2 className="mb-3 text-sm font-semibold">Quanto você pode vender a mais</h2>
                <OutreachSimulator recentYear={year} items={[{ id: "eu", name: sellerName, totals, reached: contacted, bought, open: talking + visiting }]} />
              </div>
            </section>
          ) : null}

          <section className="grid gap-3 lg:grid-cols-[1fr_1.3fr]">
            <div className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-4">
              <p className="text-xs font-medium text-[var(--muted)]">Mensagens de hoje</p>
              <p className="mt-1 flex items-baseline gap-2">
                <b className={cn("tabular text-3xl font-semibold", sentToday >= settings.daily_max ? "text-[var(--ok)]" : sentToday >= settings.daily_ideal ? "text-[var(--warning)]" : "text-[var(--ok)]")}>{sentToday}</b>
                <span className="text-sm text-[var(--muted)]">ideal {settings.daily_ideal} · máximo {settings.daily_max}</span>
              </p>
              <div className="relative mt-3 h-2 rounded-full bg-[var(--surface-secondary)]">
                <i className={cn("block h-full rounded-full", sentToday >= settings.daily_max ? "bg-[var(--ok)]" : sentToday >= settings.daily_ideal ? "bg-[var(--warning)]" : "bg-[var(--ok)]")} style={{ width: `${Math.min(100, (sentToday / settings.daily_max) * 100)}%` }} />
                <span className="absolute -top-1 h-4 w-0.5 bg-[var(--warning)]" style={{ left: `${(settings.daily_ideal / settings.daily_max) * 100}%` }} title="Ideal do dia" />
              </div>
              <p className="mt-3 text-sm text-[var(--muted)]">
                {sentToday >= settings.daily_max ? "Limite do dia atingido. Para proteger o número, continue amanhã."
                  : sentToday >= settings.daily_ideal ? `Meta cumprida! Próximo patamar: ${settings.daily_max} contatos. Respeite o intervalo entre mensagens.`
                  : wait > 0 ? `Próxima mensagem liberada em ${fmtWait(wait)}. Enquanto isso, responda quem já falou com você.`
                  : `Faltam ${settings.daily_ideal - sentToday} para a meta ideal de hoje.`}
              </p>
            </div>
            <div className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-4">
              <p className="text-xs font-medium text-[var(--muted)]">Mensagens por dia (últimos 14 dias)</p>
              <div className="mt-3 flex h-24 items-end gap-1">
                {dayList.map((day) => (
                  <div key={day.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${day.full}: ${day.value} mensagens`}>
                    <span className="tabular text-[10px] font-semibold">{day.value || ""}</span>
                    <i className={cn("block w-full rounded-t", day.value > settings.daily_ideal ? "bg-[var(--warning)]" : "bg-[var(--ok)]")} style={{ height: `${Math.max(2, (day.value / dayMax) * 70)}%` }} />
                    <span className="text-[9px] text-[var(--muted)]">{day.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {SEGMENTS.map((key) => {
                const count = key === "vip" ? enriched.filter((item) => item.vip).length : key ? enriched.filter((item) => item.segment === key).length : enriched.length;
                const icon: OutreachIconName | null = key === "vip" ? "vip" : key === "sumido" ? "sumido" : key === "troca" ? "atencao" : null;
                return (
                  <button key={key || "todos"} type="button" onClick={() => setSegment(key)}
                    className={cn("inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm font-semibold", segment === key ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]")}>
                    {icon ? <OutreachIcon name={icon} size={22} /> : null}
                    {key === "" ? "Todos" : key === "vip" ? "VIP" : key === "recente" ? `Recente (${year})` : SEGMENT_INFO[key].short}
                    <span className="tabular text-xs opacity-80">{count}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="flex min-h-11 flex-1 basis-full items-center gap-2 rounded-xl sm:basis-auto border border-[var(--line)] bg-[var(--surface)] px-3">
                <Search size={16} className="text-[var(--muted)]" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar nome, código ou telefone" className="h-10 w-full bg-transparent text-sm outline-none" />
              </label>
              <select value={status} onChange={(event) => setStatus(event.target.value as OutreachStatus | "" | "jaavisado" | "etiqueta")} className="min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold sm:w-auto">
                <option value="">Todas as situações</option>
                <option value="pendente">Ainda não avisados</option>
                <option value="jaavisado">Já receberam mensagem</option>
                <option value="etiqueta">{marketing ? "Já receberam de uma vendedora" : "Já receberam do Marketing"}</option>
                <option value="avisado">Avisados sem resposta</option>
                <option value="respondeu">Responderam</option>
                <option value="vaivir">Vão vir na loja</option>
                <option value="comprou">Compraram</option>
                <option value="naoquer">Não querem receber</option>
                <option value="semzap">Sem WhatsApp</option>
              </select>
            </div>
            <p className="text-xs text-[var(--muted)]">{list.length} clientes · os que mais valem a pena chamar aparecem primeiro</p>
          </section>

          <section className="flex flex-col gap-2">
            {list.slice(0, 200).map((customer) => {
              const isOpen = open === customer.id;
              const max = Math.max(1, ...years.map((y) => customer.buys[String(y)] ?? 0));
              return (
                <article key={customer.id} className={cn("rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-3 sm:p-4", ["comprou", "naoquer"].includes(customer.status) && "opacity-80")}>
                  <div className="grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_150px_120px_170px]">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                        <span className="truncate">{customer.name}</span>
                        {customer.vip ? <span className="inline-flex items-center gap-1 rounded-full bg-[#2b2620] px-2 py-0.5 text-[11px] font-bold text-[#e9c77e]">VIP</span> : null}
                        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", SEGMENT_TONE[customer.segment])}>{SEGMENT_INFO[customer.segment].short}</span>
                      </p>
                      {/* Sem a coluna de código na planilha, "code" é nome|telefone e não serve para mostrar. */}
                      {customer.code.includes("|") ? null : <p className="mt-0.5 text-xs text-[var(--muted)]">Código do cliente: <b className="tabular select-all text-[var(--ink)]">{customer.code}</b></p>}
                      <p className="mt-0.5 truncate text-xs text-[var(--muted)]">{customer.phones.map((phone) => (customer.ddd ? `(${customer.ddd}) ${phone}` : phone)).join(" · ") || "sem telefone"}</p>
                      {customer.marks.length ? (
                        <p className="mt-1.5 flex flex-wrap gap-1.5">
                          {customer.marks.map((mark) => (
                            <span key={`${mark.by}-${mark.kind}`} className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-soft)] px-2.5 py-1 text-xs font-bold text-[var(--warning)]">
                              <WhatsappGlyph size={12} /> {markLabel(mark)}{mark.status === "naoquer" ? " · não quer receber" : ""}
                            </span>
                          ))}
                        </p>
                      ) : null}
                      {customer.note ? <p className="mt-1 truncate text-xs font-medium text-[var(--accent-strong)]">{customer.note}</p> : null}
                    </div>
                    <div className="flex h-10 items-end gap-1" aria-label="Compras por ano">
                      {years.map((y) => {
                        const value = customer.buys[String(y)] ?? 0;
                        return (
                          <div key={y} className="flex h-full flex-1 flex-col items-center justify-end" title={`${y}: ${brl(value)}`}>
                            <i className={cn("block w-full rounded-t", value ? "bg-[var(--accent)]" : "bg-[var(--line)]")} style={{ height: value ? `${Math.max(12, (value / max) * 75)}%` : "3px" }} />
                            <span className="text-[9px] text-[var(--muted)]">{String(y).slice(2)}</span>
                          </div>
                        );
                      })}
                    </div>
                    <div>
                      <b className="tabular">{brl(customer.total)}</b>
                      <p className="text-xs text-[var(--muted)]">{customer.last_year ? `última compra ${customer.last_year}` : "sem compra"}{boughtYears(customer) > 1 ? ` · ${brl(customer.ticket)}/ano` : ""}</p>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {customer.whatsapp ? (
                        <button type="button" onClick={() => send(customer)} disabled={Boolean(blocked) || refused(customer)}
                          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#1f9d55] px-3 text-sm font-semibold text-white hover:bg-[#188046] disabled:cursor-not-allowed disabled:bg-[#9fb7a8]">
                          <WhatsappGlyph size={17} />
                          {refused(customer) ? "Não quer receber" : wait > 0 && sentToday < settings.daily_max ? fmtWait(wait) : sentToday >= settings.daily_max ? "Limite do dia" : "WhatsApp"}
                        </button>
                      ) : <span className="text-center text-xs text-[var(--muted)]">sem celular</span>}
                      <button type="button" onClick={() => setOpen(isOpen ? null : customer.id)} className="inline-flex min-h-9 items-center justify-center gap-1 rounded-xl border border-[var(--line)] text-xs font-semibold text-[var(--link)]">
                        {isOpen ? "Fechar" : "Ver mensagem"} <ChevronDown size={14} className={cn("transition", isOpen && "rotate-180")} />
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {customer.whatsapp ? STATUS_ORDER.filter((key) => key !== "semzap" && (key !== "pendente" || customer.status === "pendente")).map((key) => (
                      <button key={key} type="button" onClick={() => (key === "comprou" && !marketing ? setSelling(selling === customer.id ? null : customer.id) : key !== customer.status && changeStatus(customer, key))}
                        className={cn("min-h-8 rounded-full border px-2.5 text-xs font-semibold transition", key === customer.status ? STATUS_TONE[STATUS_INFO[key].tone] : "border-transparent text-[var(--muted)] hover:border-[var(--line)]")}>
                        {key === "comprou" && !marketing && customer.status === "comprou" ? "Comprou · lançar outra venda" : STATUS_INFO[key].label}
                      </button>
                    )) : <span className="text-xs text-[var(--muted)]">Sem celular para WhatsApp</span>}
                    {customer.sent_days.length ? (
                      <span className="inline-flex min-h-8 items-center gap-1 self-center rounded-full bg-[var(--ok-soft)] px-2.5 text-[11px] font-semibold text-[var(--ok)]" title={`Mensagens enviadas em ${customer.sent_days.map(ddmm).join(", ")}`}>
                        <WhatsappGlyph size={12} />
                        {customer.sent_days.length === 1 ? `Mensagem enviada em ${ddmm(customer.sent_days[0])}` : `${customer.sent_days.length} mensagens: ${customer.sent_days.slice(-3).map(ddmm).join(", ")}`}
                      </span>
                    ) : null}
                    {customer.status_day && !["pendente", "avisado"].includes(customer.status) ? <span className="self-center text-[11px] text-[var(--muted)]">{STATUS_INFO[customer.status].label} em {ddmm(customer.status_day)}</span> : null}
                  </div>
                  {selling === customer.id ? (
                    <SaleForm name={firstName(customer.name)} usual={store?.sold?.includes(customer.code) ? null : customer.ticket || null}
                      onSave={(kind, amount) => sell(customer, kind, amount)}
                      onSkip={customer.status === "comprou" ? null : () => { setSelling(null); void changeStatus(customer, "comprou"); }}
                      onCancel={() => setSelling(null)} />
                  ) : null}
                  {isOpen ? (
                    <div className="mt-3 border-t border-dashed border-[var(--line)] pt-3">
                      <textarea key={variants[customer.id] ?? 0} data-msg={customer.id} defaultValue={messageFor(customer)} rows={11}
                        className="w-full rounded-lg border border-[var(--line)] bg-[var(--background)] p-3 text-sm leading-relaxed" />
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button type="button" onClick={() => setVariants((current) => ({ ...current, [customer.id]: (current[customer.id] ?? 0) + 1 }))}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--line)] px-3 text-xs font-semibold text-[var(--link)]"><RefreshCw size={14} /> Outra versão</button>
                        <button type="button" onClick={() => { const box = document.querySelector<HTMLTextAreaElement>(`textarea[data-msg="${customer.id}"]`); void navigator.clipboard.writeText(box?.value ?? "").then(() => toast.success("Mensagem copiada.")); }}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--line)] px-3 text-xs font-semibold text-[var(--link)]"><Copy size={14} /> Copiar</button>
                        <span className="text-xs text-[var(--muted)]">Pode mudar o texto antes de mandar. Cada cliente recebe uma combinação diferente.</span>
                      </div>
                      <input defaultValue={customer.note ?? ""} maxLength={300} onBlur={(event) => saveNote(customer, event.target.value)}
                        placeholder="Anotação de hoje (ex.: vem sábado, quer óculos de sol). Some no fim do dia." className="mt-2 min-h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 text-sm" />
                    </div>
                  ) : null}
                </article>
              );
            })}
            {list.length > 200 ? <p className="text-center text-xs text-[var(--muted)]">Mostrando os 200 primeiros. Use a busca ou os filtros para ver os outros.</p> : null}
            {!list.length ? <p className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--muted)]">Nenhum cliente com esses filtros.</p> : null}
          </section>
          <p className="text-center text-xs text-[var(--muted)]">As mensagens saem do seu WhatsApp, uma por vez, quando você aperta enviar. A planilha fica só neste navegador e é apagada no fim do dia. De cada mensagem enviada, a gestão vê o nome do cliente, a hora e o texto por 30 dias.</p>
        </>
      )}
    </div>
  );
}

function Tile({ icon, label, value, hint, tone }: { icon: OutreachIconName; label: string; value: string; hint?: string; tone?: "ok" | "gold" }) {
  return (
    <div className={cn("flex min-h-16 items-center gap-2.5 rounded-lg border px-3 py-2.5", tone === "ok" ? "border-[var(--ok)] bg-[var(--ok-soft)]" : tone === "gold" ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--line)] bg-[var(--surface)]")}>
      <OutreachIcon name={icon} size={36} />
      <div className="min-w-0">
        <b className="tabular block text-xl font-semibold leading-none">{value}</b>
        <span className="mt-1 block text-xs font-medium leading-tight text-[var(--muted)]">{label}</span>
        {hint ? <span className="block text-[11px] leading-tight text-[var(--muted)]">{hint}</span> : null}
      </div>
    </div>
  );
}

function DailyCelebration({ total, max, name, day, dismiss }: {
  total: number; max: number; name: string; day: string; dismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sky = useRef<HTMLDivElement>(null);
  const final = total >= max;
  const thanks = [
    "Agradecemos por dedicar um tempo a cada cliente. Um simples “como você está?” pode mudar o dia de alguém.",
    "Obrigada por ouvir com atenção e lembrar de quem já passou por aqui. É assim que a confiança cresce.",
    "Nossa gratidão pelo seu cuidado de hoje. Cada cliente merece se sentir lembrado, e você fez a sua parte.",
    "Que você termine o dia com orgulho do que fez. Agradecemos por cada conversa e por toda a dedicação.",
  ];
  useEffect(() => {
    const box = dialog.current;
    const field = sky.current;
    if (!box || !field) return;
    function reveal() {
      if (!box || !field || box.open || document.hidden || !document.hasFocus()) return;
      box.showModal();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const colors = ["#ffdd89", "#69edda", "#ff96bb", "#a3baff"];
      const bursts = [[18, 25], [81, 30], [54, 13], [24, 76], [79, 78], [39, 20], [68, 22]];
      bursts.slice(0, final ? 7 : 4).forEach(([x, y], n) => {
        for (let i = 0; i < 32; i++) {
          const spark = document.createElement("i");
          const angle = i * Math.PI / 16 + n;
          const radius = 9 + (i * 7 % 11);
          const color = colors[(n + (i % 3 === 0 ? 1 : 0)) % colors.length];
          spark.style.cssText = `position:absolute;left:${x}%;top:${y}%;width:4px;height:4px;border-radius:50%;background:${color};box-shadow:0 0 8px ${color};opacity:0`;
          field.appendChild(spark);
          const dx = radius * Math.cos(angle), dy = radius * Math.sin(angle);
          spark.animate([
            { transform: "translate(0,0)", opacity: 1 },
            { transform: `translate(${dx * .85}vmin,${dy * .85}vmin)`, opacity: .95, offset: .48 },
            { transform: `translate(${dx}vmin,${dy + 7}vmin) scale(.3)`, opacity: 0 },
          ], { duration: 1450, delay: n * 390 });
        }
      });
    }
    window.addEventListener("focus", reveal);
    document.addEventListener("visibilitychange", reveal);
    reveal();
    return () => {
      window.removeEventListener("focus", reveal);
      document.removeEventListener("visibilitychange", reveal);
      field.replaceChildren();
      box.close();
    };
  }, [final]);
  return (
    <dialog ref={dialog} aria-labelledby="daily-win" onCancel={dismiss}
      className="fixed inset-0 m-auto w-[min(90vw,26rem)] overflow-visible rounded-3xl border border-amber-200/40 bg-[#102338] p-0 text-center text-white shadow-2xl backdrop:bg-[#061124]/85">
      <div ref={sky} aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden" />
      <div className="relative max-h-[90dvh] overflow-auto rounded-3xl bg-[#102338] px-6 py-8">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-200">{final ? "Patamar máximo" : "Meta cumprida"}</p>
        <h2 id="daily-win" className="mt-4 text-2xl font-bold">Parabéns, {name}!</h2>
        <p className="my-3 text-xl font-semibold text-teal-200">{total} contatos hoje</p>
        <p className="leading-relaxed text-slate-100">{final ? thanks[Number(day.slice(-2)) % thanks.length] : `Você atingiu a meta do dia! Com mais ${max - total} contatos, você chega ao próximo patamar de ${max}. Uma conversa de cada vez!`}</p>
        <button type="button" onClick={dismiss} className="mt-6 min-h-11 rounded-full bg-amber-200 px-7 font-bold text-slate-950">Voltar aos clientes</button>
      </div>
    </dialog>
  );
}
