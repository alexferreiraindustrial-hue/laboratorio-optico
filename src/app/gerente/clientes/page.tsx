import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { OutreachOverview } from "@/components/outreach-overview";
import { Brand, PortalDenied } from "@/components/portal-view";
import { outreachTab } from "@/lib/domain/outreach-board";
import { loadManagerRole } from "@/server/manager";
import { loadManagerOutreach, loadOutreachMessages, outreachPeriodStart } from "@/server/outreach";

export default async function ManagerCustomersPage({ searchParams }: { searchParams: Promise<{ aba?: string; periodo?: string; v?: string }> }) {
  const params = await searchParams;
  const tab = outreachTab(params.aba);
  const summary = !params.aba || params.aba === "resumo";
  const birthdayTab = params.aba === "aniversarios";
  const postTab = !summary && !birthdayTab;
  const period = outreachPeriodStart(postTab && tab === "semana" ? undefined : params.periodo);
  const [{ data, error }, role, messages] = await Promise.all([loadManagerOutreach(period.from), loadManagerRole(), !postTab || tab === "detalhes" ? null : loadOutreachMessages(period.from)]);
  const marketing = Boolean(role?.marketing);
  if (!data) return <PortalDenied message={error ?? "Acesso indisponível."} loginHref="/gerente/login" />;
  type Birthday = {id:string;name:string;sent:number;pending:number;last_sent:string|null};
  const { birthdays, ...postData } = data as typeof data & {birthdays?:Birthday[]};
  const rows = birthdays ?? [];
  const post = data.period.sellers.reduce((n,r)=>n+Number(r.sent),0);
  const sent = rows.reduce((n,r)=>n+r.sent,0);
  const pending = rows.reduce((n,r)=>n+r.pending,0);
  const path = "/gerente/clientes";
  const active = postTab ? "semana" : birthdayTab ? "aniversarios" : "resumo";
  const link = (key:string) => path+"?aba="+key+"&periodo="+period.key;
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pb-16 pt-5 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Brand subtitle={`${marketing ? "Marketing" : "Gerente"} · clientes das vendedoras`} />
        <div className="flex flex-wrap gap-2">
          {marketing ? <Link href="/gerente/mensagens" className="inline-flex min-h-11 items-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)]">Mandar mensagem</Link> : null}
          <Link href="/gerente" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--line)] px-3 text-sm font-semibold text-[var(--link)]"><ArrowLeft size={16} /> Serviços</Link>
        </div>
      </header>
      <h1 className="text-2xl font-semibold tracking-tight">Acompanhamento das vendedoras</h1>
      <nav aria-label="Área de acompanhamento" className="flex gap-4 border-b border-[var(--line)] sm:gap-7">
        {[[ "resumo","Resumo" ],["semana","Pós-venda"],["aniversarios","Aniversariantes"]].map(([key,label])=>
          <Link key={key} href={link(key)} aria-current={active===key?"page":undefined} className={"inline-flex min-h-11 items-center border-b-2 text-sm font-semibold "+(active===key?"border-[var(--accent)] text-[var(--ink)]":"border-transparent text-[var(--muted)]")}>{label}</Link>)}
      </nav>
      {postTab ? <OutreachOverview canEdit={!marketing} data={postData} period={period.key} basePath={path} tab={tab} seller={params.v ?? ""} messages={messages} /> : <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{summary?"Mensagens confirmadas":"Parabéns confirmados"}</h2>
          <nav aria-label="Período dos envios" className="flex flex-wrap gap-1 rounded-xl bg-[var(--surface)] p-1">
            {[["hoje","Hoje"],["semana","Semana"],["mes","Mês"],["30d","30 dias"]].map(([key,label])=>
              <Link key={key} scroll={false} href={path+"?aba="+active+"&periodo="+key} aria-current={period.key===key?"true":undefined} className={"rounded-lg px-3 py-2 text-sm "+(period.key===key?"bg-[var(--accent-soft)] font-semibold text-[var(--accent-strong)]":"text-[var(--muted)]")}>{label}</Link>)}
          </nav>
        </div>
        {summary ? <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[["Total de envios",birthdays?post+sent:"—"],["Pós-venda",post],["Aniversários",birthdays?sent:"—"]].map(([title,value],i)=>
              <div key={title} className={"rounded-2xl border border-[var(--line)] p-5 "+(i===0?"col-span-2 bg-[var(--accent-soft)] sm:col-span-1":"bg-[var(--surface)]")}>
                <p className="text-sm">{title}</p><strong className="mt-2 block text-3xl tabular-nums">{value}</strong>
              </div>)}
          </div>
          <details className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <summary className="cursor-pointer font-semibold">Envios por pessoa</summary>
            <div className="overflow-x-auto"><table className="mt-3 w-full text-right text-sm">
              <thead><tr>{["Equipe","Pós-venda","Aniversários","Total"].map(t=><th key={t} className="whitespace-nowrap p-2 first:text-left">{t}</th>)}</tr></thead>
              <tbody>{Array.from(new Set([...rows.map(r=>r.id),...data.period.sellers.filter(r=>r.sent>0).map(r=>r.id)])).map(id=>{
                const b=rows.find(r=>r.id===id);
                const p=data.period.sellers.find(r=>r.id===id);
                const n=Number(p?.sent??0);
                return <tr className="border-t border-[var(--line)]" key={id}><th className="p-2 text-left capitalize">{b?.name??p?.name}</th><td className="p-2">{n}</td><td className="p-2">{birthdays?b?.sent??0:"—"}</td><td className="p-2 font-semibold">{birthdays?n+(b?.sent??0):"—"}</td></tr>;
              })}</tbody>
            </table></div>
          </details>
        </> : birthdays ? <>
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <h3 className="mb-3 font-semibold">{sent} {sent===1?"envio confirmado":"envios confirmados"} no período</h3>
            {rows.map(r=><div key={r.id} className="flex items-center justify-between gap-3 border-t border-[var(--line)] py-3">
              <div><p className="font-medium capitalize">{r.name}</p>{r.last_sent&&<p className="text-xs text-[var(--muted)]">Último envio em {new Date(r.last_sent).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"})}</p>}</div>
              <strong>{r.sent}</strong></div>)}
          </section>
          <details className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <summary className="cursor-pointer font-semibold">{pending} pendentes · semana atual e próxima</summary>
            {rows.map(r=><div key={r.id} className="mt-3 flex justify-between text-sm capitalize"><span>{r.name}</span><b>{r.pending}</b></div>)}
          </details>
          <Link className="self-start rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-[var(--on-accent)]" href="/gerente/aniversariantes">{marketing ? "Ver a lista e mandar parabéns" : "Gerenciar lista e equipe"} →</Link>
        </> : <p>Métricas de aniversário indisponíveis para este acesso.</p>}
      </>}
    </div>
  );
}
