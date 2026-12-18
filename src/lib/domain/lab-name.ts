/** Mesma regra do banco: "MURILO GIGLIO DE SOUZA" → "Murilo Giglio de Souza". */
export function labPersonName(raw: string | null | undefined) {
  const text = (raw ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!text) return null;
  return text.replace(/(^|\s)(\S)/g, (_, space: string, letter: string) => space + letter.toUpperCase())
    .replace(/ D(a|e|o|as|os)(?= )/g, " d$1").replace(/ E(?= )/g, " e");
}

const key = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z ]+/g, " ").replace(/\s+/g, " ").trim();
export function sameName(a: string, b: string) {
  return key(a) === key(b);
}
