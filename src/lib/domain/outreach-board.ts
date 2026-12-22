// Contas do acompanhamento das vendedoras: compras recentes, projeção, metas e avisos por escrito.
import type { SheetCustomer } from "./customer-sheet";
import { segmentOf, ticket } from "./outreach";

export type SaleKind = "otica" | "joia";
/** Meta da semana (segunda a domingo). */
export type Goal = { otica: number | null; joia: number | null };
export type SalesSum = { count: number; otica: number; joia: number; compared: number; previous: number };
/** Abas do acompanhamento da gestão. */
export type OutreachTab = "semana" | "mensagens" | "detalhes";
export const outreachTab = (value: string | undefined): OutreachTab => (value === "mensagens" || value === "detalhes" ? value : "semana");
export type YearSum = { customers: number; total: number };
export type SheetTotals = {
  recent_customers: number;
  recent_total: number;
  potential_customers: number;
  potential_total: number;
  by_year: Record<string, YearSum>;
};
export type BoardSeller = {
  id: string;
  name: string;
  started: boolean;
  photo: string | null;
  goal: Goal;
  last_goal: Goal;
  week: SalesSum;
  last_week: SalesSum;
  month: SalesSum;
  period: SalesSum;
  daily: Record<string, { sent: number; answered: number }>;
  waiting: number;
  talking: number;
  coming: number;
  sheet: SheetTotals | null;
};

export const SALE_LABEL: Record<SaleKind, string> = { otica: "Ótica", joia: "Joias" };
export const EMPTY_SALES: SalesSum = { count: 0, otica: 0, joia: 0, compared: 0, previous: 0 };

export const money = (value: number) => `R$\u00a0${Math.round(Number(value)).toLocaleString("pt-BR")}`;
export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function addSales(list: SalesSum[]): SalesSum {
  return list.reduce((acc, row) => ({
    count: acc.count + Number(row.count), otica: acc.otica + Number(row.otica), joia: acc.joia + Number(row.joia),
    compared: acc.compared + Number(row.compared), previous: acc.previous + Number(row.previous),
  }), EMPTY_SALES);
}

/** Somas da planilha. Potencial: quem não compra desde o ano recente e tem WhatsApp, pelo que costuma gastar por ano de compra. */
export function sheetTotals(rows: Pick<SheetCustomer, "buys" | "total" | "last_year" | "whatsapp">[], recentYear: number): SheetTotals {
  const totals: SheetTotals = { recent_customers: 0, recent_total: 0, potential_customers: 0, potential_total: 0, by_year: {} };
  for (const row of rows) {
    for (const [year, value] of Object.entries(row.buys)) {
      const sum = (totals.by_year[year] ??= { customers: 0, total: 0 });
      sum.customers += 1;
      sum.total += value;
      if (Number(year) >= recentYear) totals.recent_total += value;
    }
    const segment = segmentOf(row, recentYear);
    if (segment === "recente") totals.recent_customers += 1;
    else if (segment !== "nunca" && row.whatsapp) { totals.potential_customers += 1; totals.potential_total += ticket(row); }
  }
  return totals;
}

export function addTotals(list: (SheetTotals | null)[]): SheetTotals | null {
  const known = list.filter((item): item is SheetTotals => Boolean(item));
  if (!known.length) return null;
  const sum: SheetTotals = { recent_customers: 0, recent_total: 0, potential_customers: 0, potential_total: 0, by_year: {} };
  for (const item of known) {
    sum.recent_customers += Number(item.recent_customers);
    sum.recent_total += Number(item.recent_total);
    sum.potential_customers += Number(item.potential_customers);
    sum.potential_total += Number(item.potential_total);
    for (const [year, value] of Object.entries(item.by_year)) {
      const row = (sum.by_year[year] ??= { customers: 0, total: 0 });
      row.customers += Number(value.customers);
      row.total += Number(value.total);
    }
  }
  return sum;
}

/** Se "rate"% dos clientes parados voltarem e gastarem o que costumavam: quanto entra e quanto sobe sobre o ano recente. */
export function projection(totals: Pick<SheetTotals, "potential_customers" | "potential_total" | "recent_total">, rate: number) {
  const share = Math.min(100, Math.max(0, rate)) / 100;
  const extra = Number(totals.potential_total) * share;
  return {
    customers: Math.round(Number(totals.potential_customers) * share),
    extra,
    rise: totals.recent_total > 0 ? Math.round((extra / Number(totals.recent_total)) * 100) : null,
  };
}

/** Quanto a compra de agora ficou acima (ou abaixo) do que os mesmos clientes costumavam gastar. */
export function upliftOf(sales: Pick<SalesSum, "compared" | "previous">) {
  return Number(sales.previous) > 0 ? Math.round((Number(sales.compared) / Number(sales.previous) - 1) * 100) : null;
}

/** Segunda-feira da semana de "today". */
export function weekStart(today: string) {
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

export function weekDays(today: string) {
  const start = weekStart(today);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${start}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
}

/** Andamento da semana de trabalho, de segunda a sábado. Domingo conta como fim da semana. */
export function weekPace(today: string) {
  const length = 6;
  const day = Math.min(length, daysBetween(weekStart(today), today) + 1);
  return { day, length, left: length - day, expected: Math.round((day / length) * 100) };
}

/** Situação da meta por escrito. */
export function goalText(sold: number, goal: number | null, today: string) {
  if (!goal) return "Sem meta definida";
  if (sold >= goal) return "Meta batida";
  const left = weekPace(today).left;
  return `Faltam ${money(goal - sold)}${left ? " até sábado" : " · último dia da semana"}`;
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);
}

/** "hoje", "ontem" ou "há 5 dias", contando em dias do calendário de São Paulo. */
export function since(at: string | null, today: string) {
  if (!at) return "nunca";
  const diff = daysBetween(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(at)), today);
  return diff <= 0 ? "hoje" : diff === 1 ? "ontem" : `há ${diff} dias`;
}

export function lastDays(today: string, count: number) {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - (count - 1 - index));
    return date.toISOString().slice(0, 10);
  });
}

export type Rhythm = { key: "meta" | "ritmo" | "devagar" | "parada" | "inicio"; label: string; idle: number | null };

/** Ritmo de envio. Domingo não conta como dia parado. */
export function rhythmOf(seller: Pick<BoardSeller, "daily" | "started">, today: string, ideal: number): Rhythm {
  if (!seller.started) return { key: "inicio", label: "Ainda não começou", idle: null };
  if ((seller.daily[today]?.sent ?? 0) >= ideal) return { key: "meta", label: "Meta do dia batida", idle: 0 };
  const sentDays = Object.keys(seller.daily).filter((day) => seller.daily[day].sent > 0).sort();
  const last = sentDays[sentDays.length - 1];
  if (!last) return { key: "parada", label: "Parada", idle: null };
  const idle = lastDays(today, Math.max(1, daysBetween(last, today))).filter((day) => daysBetween(last, today) > 0 && new Date(`${day}T12:00:00Z`).getUTCDay() !== 0).length;
  return idle <= 1 ? { key: "ritmo", label: "No ritmo", idle } : idle === 2 ? { key: "devagar", label: "Devagar", idle } : { key: "parada", label: "Parada", idle };
}

/** Uma frase dizendo o que se passa com a vendedora hoje. */
export function sellerStory(seller: BoardSeller, today: string, ideal: number) {
  const rhythm = rhythmOf(seller, today, ideal);
  if (rhythm.key === "inicio") return "Ainda não carregou a planilha nem mandou mensagem.";
  const now = seller.daily[today] ?? { sent: 0, answered: 0 };
  const sent = now.sent
    ? `Mandou ${plural(now.sent, "mensagem", "mensagens")} hoje${now.sent < ideal ? `, ${now.sent === ideal - 1 ? "falta" : "faltam"} ${ideal - now.sent} para a meta do dia` : ""}.`
    : rhythm.idle === null ? "Não mandou mensagem nos últimos 28 dias." : rhythm.idle <= 1 ? "Ainda não mandou mensagem hoje." : `Não manda mensagem há ${rhythm.idle} dias úteis.`;
  const next = seller.coming ? `${plural(seller.coming, "cliente ficou", "clientes ficaram")} de vir na loja.`
    : seller.talking ? `${plural(seller.talking, "cliente respondeu", "clientes responderam")} e ${seller.talking === 1 ? "espera" : "esperam"} atendimento.`
    : seller.waiting ? `${plural(seller.waiting, "cliente ainda não respondeu", "clientes ainda não responderam")}.` : "";
  return `${sent} ${next}`.trim();
}

export type Insight = { tone: "danger" | "warning" | "ok"; seller: string; text: string };

/** Avisos para a gestão, do mais urgente para o mais leve. */
export function boardInsights(sellers: BoardSeller[], today: string, ideal: number): Insight[] {
  const list: Insight[] = [];
  const pace = weekPace(today);
  for (const seller of sellers) {
    const rhythm = rhythmOf(seller, today, ideal);
    if (rhythm.key === "parada") list.push({ tone: "danger", seller: properName(seller.name), text: rhythm.idle === null ? "não mandou mensagem nos últimos 28 dias." : `está há ${rhythm.idle} dias úteis sem mandar mensagem.` });
    if (seller.talking) list.push({ tone: "warning", seller: properName(seller.name), text: `tem ${plural(seller.talking, "cliente que respondeu e ainda não marcou visita", "clientes que responderam e ainda não marcaram visita")}.` });
    for (const kind of ["otica", "joia"] as const) {
      const goal = seller.goal[kind];
      if (!goal) continue;
      const done = percent(seller.week[kind], goal);
      if (done >= 100) list.push({ tone: "ok", seller: properName(seller.name), text: `bateu a meta de ${SALE_LABEL[kind].toLowerCase()} da semana (${done}%).` });
      else if (pace.day >= 3 && done < pace.expected - 25) list.push({ tone: "warning", seller: properName(seller.name), text: `está com ${done}% da meta de ${SALE_LABEL[kind].toLowerCase()}; para hoje, o esperado era ${pace.expected}%.` });
    }
    if (!seller.started) list.push({ tone: "warning", seller: properName(seller.name), text: "ainda não começou a usar." });
  }
  const order = { danger: 0, warning: 1, ok: 2 };
  return list.sort((a, b) => order[a.tone] - order[b.tone]);
}

/** Aceita "1.250,50", "1250,5", "R$ 1.250" ou "1250.50". */
export function parseMoney(text: string) {
  const clean = text.replace(/[R$\s]/g, "");
  if (!/^\d[\d.,]*$/.test(clean)) return null;
  const normal = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : /\.\d{1,2}$/.test(clean) ? clean.replace(/\.(?=.*\.)/g, "") : clean.replace(/\./g, "");
  const value = Number(normal);
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
}

/** "ANA DE SOUZA" vira "Ana de Souza". */
export function properName(name: string) {
  return name.trim().toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase()).replace(/ (D[aeo]s?|E)(?= )/g, (word) => word.toLowerCase());
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : parts[0]?.[1] ?? "")).toUpperCase();
}
