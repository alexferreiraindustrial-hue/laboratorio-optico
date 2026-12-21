// Leitura da planilha de compradores da vendedora (ex.: "LOJA 05 - VENDEDORA GIL.xlsx").
// Colunas esperadas: Loja, Código Cliente, Cliente, Ddd, Celular, Telefone 1, anos (2022, 2023...) e Total Geral.
// Os nomes das colunas podem variar um pouco: a busca ignora acento e maiúscula.

export type SheetCustomer = {
  code: string;
  name: string;
  store_code: string | null;
  ddd: string | null;
  phones: string[];
  whatsapp: string | null;
  buys: Record<string, number>;
  total: number;
  last_year: number | null;
};

type Cell = string | number | null | undefined;

export function normText(value: Cell) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function toNumber(value: Cell) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const text = String(value ?? "").replace(/[R$\s]/g, "");
  if (!text) return 0;
  const normalized = text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text;
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** DDD com zero na frente ("012", "0120") vira "12". */
export function cleanDdd(value: Cell) {
  const digits = String(value ?? "").replace(/\D/g, "").replace(/^0+/, "").slice(0, 2);
  return digits.length === 2 ? digits : null;
}

/** Primeiro celular da lista no formato do WhatsApp (55 + DDD + 9 dígitos). Fixo não tem WhatsApp. */
export function pickWhatsapp(phones: Cell[], ddd: string | null) {
  for (const phone of phones) {
    let digits = String(phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
    if (!digits) continue;
    if (digits.startsWith("55") && digits.length >= 12) digits = digits.slice(2);
    if (digits.length === 9 && digits[0] === "9" && ddd) return `55${ddd}${digits}`;
    if (digits.length === 11 && digits[2] === "9") return `55${digits}`;
  }
  return null;
}

export function parseCustomerSheet(rows: Cell[][]): { customers: SheetCustomer[]; years: number[] } {
  let headerRow = -1;
  for (let index = 0; index < Math.min(rows.length, 15); index += 1) {
    if ((rows[index] ?? []).some((cell) => /^cliente|^nome/.test(normText(cell)))) { headerRow = index; break; }
  }
  if (headerRow < 0) throw new Error('Não achei a coluna "Cliente" na planilha.');
  const header = (rows[headerRow] ?? []).map(normText);
  const find = (pattern: RegExp) => header.findIndex((cell) => pattern.test(cell));
  const col = {
    store: find(/^loja/),
    code: find(/codigo|^cod\b/),
    name: find(/^cliente$|^nome/) >= 0 ? find(/^cliente$|^nome/) : find(/cliente/),
    ddd: find(/^ddd/),
    mobile: find(/celular|whats/),
    phones: header.map((cell, index) => (/telefone|fone|\btel\b/.test(cell) ? index : -1)).filter((index) => index >= 0),
    total: find(/total/),
  };
  const years = (rows[headerRow] ?? [])
    .map((cell, index) => ({ year: Number(String(cell ?? "").trim()), index, ok: /^(19|20)\d{2}$/.test(String(cell ?? "").trim()) }))
    .filter((item) => item.ok)
    .sort((a, b) => a.year - b.year);

  const customers: SheetCustomer[] = [];
  const seen = new Set<string>();
  let store = "";
  for (let r = headerRow + 1; r < rows.length; r += 1) {
    const row = rows[r] ?? [];
    if (col.store >= 0 && String(row[col.store] ?? "").trim()) store = String(row[col.store]).trim();
    const name = String(row[col.name] ?? "").replace(/\s+/g, " ").trim();
    if (!name || /^total/i.test(name)) continue;
    const ddd = cleanDdd(col.ddd >= 0 ? row[col.ddd] : null);
    const raw = [col.mobile, ...col.phones].filter((index) => index >= 0).map((index) => String(row[index] ?? "").trim())
      .filter((phone) => phone && !/^n(ao|ão)\s*tem$|^nt$/i.test(phone));
    const phones = [...new Set(raw)];
    const whatsapp = pickWhatsapp(raw, ddd);
    const buys: Record<string, number> = {};
    for (const { year, index } of years) {
      const value = Math.round(toNumber(row[index]) * 100) / 100;
      if (value > 0) buys[String(year)] = value;
    }
    let total = col.total >= 0 ? toNumber(row[col.total]) : 0;
    if (!total) total = Object.values(buys).reduce((sum, value) => sum + value, 0);
    const bought = Object.keys(buys).map(Number);
    const code = String(col.code >= 0 ? row[col.code] ?? "" : "").trim() || `${name}|${whatsapp ?? phones[0] ?? r}`;
    if (seen.has(code)) continue;
    seen.add(code);
    customers.push({
      code, name, store_code: store || null, ddd, phones, whatsapp, buys,
      total: Math.round(total * 100) / 100,
      last_year: bought.length ? Math.max(...bought) : null,
    });
  }
  return { customers, years: years.map((item) => item.year) };
}
