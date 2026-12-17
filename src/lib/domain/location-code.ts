// Número fixo de cada local da auditoria, para a etiqueta colada na gaveta ou prateleira.
// Só dígitos: qualquer leitor lê, sem depender do teclado do computador (letras, "-" e "_"
// mudam de lugar conforme o layout). Começa com 99 e tem 8 dígitos para não se confundir com
// número de OS.
//   991xxxxx  gaveta da vendedora (xxxxx = código rápido dela no cadastro)
//   992xxxxx  aguardando lente de um laboratório
//   99300000  montagem
//   99400000  médico
//   99400001  aguardando lente, todos os laboratórios

export type LocationSource = { key: string; quickCode?: number | null; createdAt?: string | null };

/** O bipe é a etiqueta fixa de um local (e não uma OS)? */
export function isLocationNumber(value: string) {
  return /^99[1-4]\d{5}$/.test(value.trim());
}

export const FIXED_LOCATION_NUMBERS: Record<string, string> = { montagem: "99300000", medico: "99400000", lentes: "99400001" };

const pad = (n: number) => String(n).padStart(5, "0");
const hash = (id: string) => Number.parseInt(id.replaceAll("-", "").slice(0, 12), 16) || 0;
const byAge = (a: LocationSource, b: LocationSource) =>
  (a.createdAt ?? "").localeCompare(b.createdAt ?? "") || a.key.localeCompare(b.key);

/**
 * Número de cada local. Vendedora: o código rápido do cadastro (1 a 999). Laboratório, ou
 * vendedora sem código: um número tirado do id; em caso de repetição, o local mais antigo
 * fica com o número e o mais novo passa para o seguinte, então etiqueta impressa não muda.
 */
export function locationNumbers(items: LocationSource[]): Record<string, string> {
  const out: Record<string, string> = {};
  const used = new Set<string>();
  const take = (key: string, prefix: string, start: number, min: number) => {
    let n = start;
    while (used.has(prefix + pad(n))) n = n + 1 > 99999 ? min : n + 1;
    used.add(prefix + pad(n));
    out[key] = prefix + pad(n);
  };
  for (const item of items) {
    if (FIXED_LOCATION_NUMBERS[item.key]) out[item.key] = FIXED_LOCATION_NUMBERS[item.key];
    const [kind] = item.key.split(":");
    if (kind === "seller" && item.quickCode && item.quickCode >= 1 && item.quickCode <= 999) {
      used.add("991" + pad(item.quickCode));
      out[item.key] = "991" + pad(item.quickCode);
    }
  }
  for (const item of [...items].sort(byAge)) {
    if (out[item.key]) continue;
    const [kind, id = ""] = item.key.split(":");
    if (kind === "seller") take(item.key, "991", 1000 + (hash(id) % 99000), 1000);
    else if (kind === "lab") take(item.key, "992", hash(id) % 100000, 0);
  }
  return out;
}
