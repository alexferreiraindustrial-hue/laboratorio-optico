import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { LabWorkflow, type LabShortcut } from "@/components/lab-workflow";
import workflowStyles from "@/components/lab-workflow.module.css";
import ProductionDashboard, {type DashboardFilters} from "@/components/production-dashboard";
import { hasProductionOverview, simpleAllowed } from "@/lib/domain/simple-nav";
import { requireProfile } from "@/server/session";

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(new Date()));
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || "";
}

export default async function InicioPage({searchParams}:{searchParams?:Promise<DashboardFilters>}) {
  const session = await requireProfile();
  const { supabase, profile, role } = session;
  if (hasProductionOverview(role)) return <ProductionDashboard session={session} searchParams={searchParams ?? Promise.resolve({})}/>;
  const nowIso = new Date().toISOString();
  const count = (statuses: string[]) =>
    supabase.from("service_orders").select("id", { count: "exact", head: true }).in("status", statuses);

  const [lenses, lensLate, bench, ready, late] = await Promise.all([
    count(["aguardando_lentes"]),
    supabase
      .from("service_orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "aguardando_lentes")
      .is("lens_arrived_at", null)
      .lt("lens_expected_at", nowIso),
    count(["aguardando_montagem", "em_montagem", "em_correcao", "em_conferencia"]),
    count(["pronto"]),
    supabase.from("service_orders").select("id", { count: "exact", head: true }).in("status", ["aguardando_lentes", "aguardando_montagem", "em_montagem", "em_correcao", "em_conferencia"]).lt("due_at", nowIso).or("frame_state.is.null,frame_state.neq.vta,lens_arrived_at.is.null,status.neq.aguardando_lentes").or("medical_review_required.is.null,medical_review_required.eq.false,medical_review_approved_at.not.is.null,status.neq.em_conferencia"),
  ]);

  const countError = [lenses, lensLate, bench, ready, late].some((result) => Boolean(result.error));
  const allCards: LabShortcut[] = [
    { kind: "launch", href: "/laboratorio/rapido", title: "Lançar serviço", detail: "Nova OS ou manutenção rápida" },
    { kind: "lenses", href: "/lentes", title: "Lentes", count: countError ? undefined : `${lenses.count ?? 0} esperando lentes`,
      alert: !countError && lensLate.count ? `${lensLate.count} em atraso` : undefined },
    { kind: "bench", href: "/montagem", title: "Bancada", count: countError ? undefined : `${bench.count ?? 0} na bancada` },
    { kind: "delivery", href: "/entrega", title: "Entrega", count: countError ? undefined : `${ready.count ?? 0} para entregar` },
  ];
  const cards = allCards.filter((card) => simpleAllowed(role, card.href));

  return (
    <div className="mx-auto flex w-full lg-home max-w-5xl flex-col gap-4">
      <section className={workflowStyles.hero} aria-labelledby="lab-home-title">
        <h1 id="lab-home-title" className="text-2xl font-semibold leading-tight md:text-[28px]">
          {greeting()}, {firstName(profile.full_name)}!
        </h1>
        <LabWorkflow shortcuts={cards} />
      </section>

      {countError ? <p role="alert" className="rounded-xl border border-[var(--edge-f1c4be)] bg-[var(--danger-soft)] p-4 text-[var(--danger)]">Não foi possível conferir todos os números. Atualize a página antes de conferir a fila.</p> : (late.count ?? 0) > 0 ? <Link href="/laboratorio?tab=atrasadas" className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-[var(--edge-f1c4be)] bg-[var(--danger-soft)] p-4 font-semibold text-[var(--danger)]"><span>{late.count} serviço(s) com prazo vencido · conferir primeiro</span><ChevronRight size={22} /></Link> : null}

      <form action="/laboratorio" method="get" role="search">
        <label className="flex h-12 w-full items-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 focus-within:border-[var(--accent)]">
          <Search size={22} className="shrink-0 text-[var(--muted)]" aria-hidden />
          <span className="sr-only">Procurar uma OS</span>
          <input
            name="q"
            inputMode="search"
            placeholder="Procurar OS pelo número ou nome do cliente"
            className="min-w-0 flex-1 border-0 bg-transparent text-base text-[var(--ink)] shadow-none outline-none placeholder:text-[var(--muted)] focus:shadow-none md:text-sm"
          />
          <button type="submit" className="hidden h-10 rounded-xl bg-[var(--accent)] px-4 text-base font-semibold text-white sm:block">
            Procurar
          </button>
        </label>
      </form>

      <Link href="/avisos" className="flex min-h-11 items-center rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--link)]">Avisos por vendedora e lista de montados →</Link>
      <details className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4"><summary className="cursor-pointer text-base font-semibold">Como funciona o laboratório?</summary><ol className="mt-3 list-inside list-decimal space-y-2 text-sm leading-relaxed text-[var(--muted)]"><li>Cadastre a OS e coloque o material na gaveta do vendedor.</li><li>Complete o pedido e a previsão de chegada na tela Lentes.</li><li>Quando as lentes chegarem, confirme o recebimento.</li><li>Na montagem, registre cada etapa e qualquer problema encontrado.</li><li>Após a conferência final, libere e registre a retirada.</li></ol><p className="mt-3 text-sm text-[var(--muted)]">Precisa de relatórios ou atalhos? Escolha “Ver menu completo”.</p></details>

    </div>
  );
}
