// Leitor de planilhas .xlsx no navegador, sem biblioteca externa.
// Abre o arquivo (que é um .zip), lê os textos compartilhados e as linhas de cada aba.

type Cell = string | number;
export type SheetRows = { name: string; rows: Cell[][] };

async function unzip(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("O arquivo não é uma planilha .xlsx. No Excel, use Salvar como > Pasta de Trabalho do Excel (.xlsx).");
  const count = view.getUint16(end + 10, true);
  let pointer = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  const files = new Map<string, () => Promise<string>>();
  for (let index = 0; index < count; index += 1) {
    const method = view.getUint16(pointer + 10, true);
    const size = view.getUint32(pointer + 20, true);
    const nameLength = view.getUint16(pointer + 28, true);
    const extraLength = view.getUint16(pointer + 30, true);
    const commentLength = view.getUint16(pointer + 32, true);
    const offset = view.getUint32(pointer + 42, true);
    const name = decoder.decode(bytes.subarray(pointer + 46, pointer + 46 + nameLength));
    pointer += 46 + nameLength + extraLength + commentLength;
    files.set(name, async () => {
      const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
      const data = bytes.slice(start, start + size);
      if (method === 0) return decoder.decode(data);
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Response(stream).text();
    });
  }
  return files;
}

function columnIndex(ref: string) {
  let index = 0;
  for (const char of ref.replace(/\d+/g, "")) index = index * 26 + char.charCodeAt(0) - 64;
  return index - 1;
}

export async function readXlsx(buffer: ArrayBuffer): Promise<SheetRows[]> {
  const files = await unzip(buffer);
  const parse = (xml: string) => new DOMParser().parseFromString(xml, "application/xml");
  const open = async (name: string) => {
    const file = files.get(name);
    return file ? parse(await file()) : null;
  };
  const sharedDoc = await open("xl/sharedStrings.xml");
  const shared = sharedDoc
    ? [...sharedDoc.getElementsByTagName("si")].map((item) => [...item.getElementsByTagName("t")].filter((t) => t.parentElement?.nodeName !== "rPh").map((t) => t.textContent ?? "").join(""))
    : [];
  const workbook = await open("xl/workbook.xml");
  const rels = await open("xl/_rels/workbook.xml.rels");
  if (!workbook) throw new Error("Não consegui abrir a planilha.");
  const targets = new Map<string, string>();
  for (const rel of rels ? [...rels.getElementsByTagName("Relationship")] : []) targets.set(rel.getAttribute("Id") ?? "", rel.getAttribute("Target") ?? "");

  const result: SheetRows[] = [];
  for (const sheet of [...workbook.getElementsByTagName("sheet")]) {
    const relId = [...sheet.attributes].find((attr) => attr.name.endsWith(":id"))?.value ?? "";
    const target = targets.get(relId) ?? "";
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
    const doc = await open(path);
    if (!doc) continue;
    const rows: Cell[][] = [];
    for (const row of [...doc.getElementsByTagName("row")]) {
      const rowIndex = Number(row.getAttribute("r")) - 1;
      const cells: Cell[] = [];
      for (const cell of [...row.getElementsByTagName("c")]) {
        const type = cell.getAttribute("t");
        const raw = cell.getElementsByTagName("v")[0]?.textContent ?? null;
        let value: Cell = "";
        if (type === "s") value = shared[Number(raw)] ?? "";
        else if (type === "inlineStr") value = [...cell.getElementsByTagName("t")].map((t) => t.textContent ?? "").join("");
        else if (type === "str" || type === "b" || type === "e") value = raw ?? "";
        else if (raw !== null) value = Number(raw);
        const col = columnIndex(cell.getAttribute("r") ?? "");
        cells[col >= 0 ? col : cells.length] = value;
      }
      rows[rowIndex >= 0 ? rowIndex : rows.length] = Array.from(cells, (value) => value ?? "");
    }
    result.push({ name: sheet.getAttribute("name") ?? "", rows: Array.from(rows, (row) => row ?? []) });
  }
  return result;
}

export function readCsv(text: string): SheetRows[] {
  const first = text.split(/\r?\n/)[0] ?? "";
  const separator = (first.match(/;/g) ?? []).length > (first.match(/,/g) ?? []).length ? ";" : ",";
  return [{ name: "csv", rows: text.split(/\r?\n/).map((line) => line.split(separator).map((cell) => cell.replace(/^"|"$/g, "").trim())) }];
}
