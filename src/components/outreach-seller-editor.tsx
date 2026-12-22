"use client";

import { Camera, Pencil, Trash2 } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { parseMoney, type Goal } from "@/lib/domain/outreach-board";
import { saveSellerGoal, saveSellerPhoto } from "@/server/outreach-actions";
import { Button } from "./ui";

/** Corta a foto em quadrado e reduz para 240 px antes de enviar. */
async function squarePhoto(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 240;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, 240, 240);
  // Em fotos em pé, o rosto costuma ficar na parte de cima.
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) * 0.25, side, side, 0, 0, 240, 240);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

const text = (value: number | null) => (value ? Number(value).toLocaleString("pt-BR") : "");

/** Meta da semana (ótica e joias, as duas opcionais) e foto da vendedora. */
export function SellerEditor({ id, name, goal, hasPhoto }: { id: string; name: string; goal: Goal; hasPhoto: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const field = "h-11 w-full rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]";

  function photo(file: File | null) {
    start(async () => {
      let image: string | null = null;
      try { if (file) image = await squarePhoto(file); } catch { toast.error("Não consegui abrir essa foto. Use JPG ou PNG."); return; }
      const result = await saveSellerPhoto(id, image);
      if (result.ok) toast.success(result.message); else toast.error(result.message);
    });
  }

  function save(formData: FormData) {
    const read = (key: string) => { const raw = String(formData.get(key) ?? "").trim(); return raw ? parseMoney(raw) ?? NaN : null; };
    const otica = read("otica");
    const joia = read("joia");
    if (Number.isNaN(otica) || Number.isNaN(joia)) { toast.error("Digite a meta só com números. Exemplo: 20.000"); return; }
    start(async () => {
      const result = await saveSellerGoal(id, otica, joia);
      if (result.ok) { toast.success(`Meta da semana de ${name} salva.`); setOpen(false); } else toast.error(result.message);
    });
  }

  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] text-sm font-semibold text-[var(--link)] hover:bg-[var(--background)]">
        <Pencil size={14} /> {open ? "Fechar" : "Meta e foto"}
      </button>
      {open ? (
        <form onSubmit={(event) => { event.preventDefault(); save(new FormData(event.currentTarget)); }} className="mt-3 flex flex-col gap-3 rounded-lg bg-[var(--background)] p-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">Ótica por semana (R$)
              <input name="otica" inputMode="decimal" defaultValue={text(goal.otica)} placeholder="sem meta" className={field} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">Joias por semana (R$)
              <input name="joia" inputMode="decimal" defaultValue={text(goal.joia)} placeholder="sem meta" className={field} />
            </label>
          </div>
          <p className="text-xs text-[var(--muted)]">Deixe em branco para não ter meta. Vale de segunda a domingo e se repete nas próximas semanas até você trocar.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>{pending ? "Salvando..." : "Salvar meta"}</Button>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => fileRef.current?.click()}><Camera size={15} /> {hasPhoto ? "Trocar foto" : "Colocar foto"}</Button>
            {hasPhoto ? <Button type="button" variant="ghost" disabled={pending} onClick={() => { if (window.confirm(`Remover a foto de ${name}?`)) photo(null); }}><Trash2 size={15} /> Remover</Button> : null}
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) photo(file); event.target.value = ""; }} />
        </form>
      ) : null}
    </div>
  );
}
