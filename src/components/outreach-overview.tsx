import { CAMPAIGNS } from "@/lib/domain/outreach";
import type { OutreachSummary } from "@/server/outreach";
import { cn } from "@/lib/utils";
import { OutreachIcon } from "./outreach-icons";

const brl = (value: number) => `R$ ${Math.round(Number(value)).toLocaleString("pt-BR")}`;
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

/** Resultado de todas as vendedoras. Usado pelo dono (painel) e pela gerente (só consulta). */
export function OutreachOverview({ data }: { data: OutreachSummary }) {
  const { settings, sellers, today } = data;
  const sum = (key: "customers" | "whatsapp" | "total" | "stopped" | "contacted" | "answered" | "coming" | "bought") => sellers.reduce((acc, row) => acc + Number(row[key]), 0);
  const sentToday = (row: OutreachSummary["sellers"][number]) => row.days?.[today] ?? 0;
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = new Date(`${today}T12:00:00`);
    date.setDate(date.getDate() - (13 - i));
    const key = date.toISOString().slice(0, 10);
    return { key, label: key.slice(8), full: `${key.slice(8)}/${key.slice(5, 7)}`, value: sellers.reduce((acc, row) => acc + (row.days?.[key] ?? 0), 0) };
  });
  const dayMax = Math.max(1, ...days.map((day) => day.value));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-[var(--muted)]">
        Campanha do mês: <b className="text-[var(--ink)]">{CAMPAIGNS[settings.campaign]?.label ?? "Promoção"}</b>
        {settings.promo ? <> · {settings.promo}</> : null} · limite por vendedora: ideal {settings.daily_ideal}, máximo {settings.daily_max} mensagens por dia
      </p>
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Tile icon="clientes" label="Clientes nas planilhas" value={String(sum("customers"))} hint={`${sum("whatsapp")} com WhatsApp`} />
        <Tile icon="potencial" label="Já compraram" value={brl(sum("total"))} />
        <Tile icon="sumido" label="Parados há 2+ anos" value={String(sum("stopped"))} />
        <Tile icon="enviado" label="Avisados" value={String(sum("contacted"))} hint={`${pct(sum("contacted"), sum("whatsapp"))}% da lista`} />
        <Tile icon="respondeu" label="Responderam" value={String(sum("answered"))} hint={`${pct(sum("answered"), sum("contacted"))}% dos avisados`} />
        <Tile icon="comprou" label="Compraram" value={String(sum("bought"))} hint={`${sum("coming")} vão vir ou vieram`} />
      </section>

      <section className="rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)] p-4">
        <p className="text-xs font-medium text-[var(--muted)]">Mensagens por dia, todas as vendedoras (últimos 14 dias)</p>
        <div className="mt-3 flex h-24 items-end gap-1">
          {days.map((day) => (
            <div key={day.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${day.full}: ${day.value} mensagens`}>
              <span className="tabular text-[10px] font-semibold">{day.value || ""}</span>
              <i className="block w-full rounded-t bg-[var(--ok)]" style={{ height: `${Math.max(2, (day.value / dayMax) * 70)}%` }} />
              <span className="text-[9px] text-[var(--muted)]">{day.label}</span>
            </div>
          ))}
        </div>
      </section>

      {sellers.length ? (
        <div className="overflow-x-auto rounded-[var(--radius-panel)] border border-[var(--line)] bg-[var(--surface)]">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="bg-[var(--background)] text-xs text-[var(--muted)]">
              <tr>
                <th className="px-3 py-2">Vendedora</th>
                <th className="px-3 py-2 text-right">Clientes</th>
                <th className="px-3 py-2 text-right">Já compraram</th>
                <th className="px-3 py-2 text-right">Parados</th>
                <th className="px-3 py-2">Avisados</th>
                <th className="px-3 py-2 text-right">Responderam</th>
                <th className="px-3 py-2 text-right">Vão vir</th>
                <th className="px-3 py-2 text-right">Compraram</th>
                <th className="px-3 py-2 text-right">Hoje</th>
                <th className="px-3 py-2">Planilha</th>
              </tr>
            </thead>
            <tbody>
              {sellers.map((row) => (
                <tr key={row.id} className="border-t border-[var(--line)]">
                  <td className="px-3 py-2 font-semibold">{row.name}</td>
                  <td className="tabular px-3 py-2 text-right">{row.customers}<span className="text-xs text-[var(--muted)]"> · {row.whatsapp} zap</span></td>
                  <td className="tabular px-3 py-2 text-right">{brl(row.total)}</td>
                  <td className="tabular px-3 py-2 text-right">{row.stopped}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-20 rounded-full bg-[var(--surface-secondary)]"><i className="block h-full rounded-full bg-[var(--ok)]" style={{ width: `${pct(row.contacted, row.whatsapp)}%` }} /></div>
                      <span className="tabular text-xs">{row.contacted} · {pct(row.contacted, row.whatsapp)}%</span>
                    </div>
                  </td>
                  <td className="tabular px-3 py-2 text-right">{row.answered}<span className="text-xs text-[var(--muted)]"> · {pct(row.answered, row.contacted)}%</span></td>
                  <td className="tabular px-3 py-2 text-right">{row.coming}</td>
                  <td className="tabular px-3 py-2 text-right font-semibold text-[var(--ok)]">{row.bought}</td>
                  <td className={cn("tabular px-3 py-2 text-right font-semibold", sentToday(row) >= settings.daily_max ? "text-[var(--danger)]" : sentToday(row) >= settings.daily_ideal ? "text-[var(--warning)]" : "")}>{sentToday(row)}</td>
                  <td className="px-3 py-2 text-xs text-[var(--muted)]">{row.imported_at ? new Date(row.imported_at).toLocaleDateString("pt-BR") : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-[var(--radius-panel)] border border-dashed border-[var(--line)] bg-[var(--surface)] p-8 text-center">
          <OutreachIcon name="planilha" size={56} />
          <b>Nenhuma vendedora carregou a planilha ainda</b>
          <span className="max-w-md text-sm text-[var(--muted)]">Cada vendedora entra na área dela (lab.oticahub.com/vendedor), toca em &quot;Meus clientes&quot; e carrega a planilha de compradores.</span>
        </div>
      )}
    </div>
  );
}

function Tile({ icon, label, value, hint }: { icon: Parameters<typeof OutreachIcon>[0]["name"]; label: string; value: string; hint?: string }) {
  return (
    <div className="flex min-h-16 items-center gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5">
      <OutreachIcon name={icon} size={36} />
      <div className="min-w-0">
        <b className="tabular block text-lg font-semibold leading-none">{value}</b>
        <span className="mt-1 block text-xs font-medium leading-tight text-[var(--muted)]">{label}</span>
        {hint ? <span className="block text-[11px] leading-tight text-[var(--muted)]">{hint}</span> : null}
      </div>
    </div>
  );
}
