"use client";
import {useState,useEffect,useRef} from "react";
import { Copy, Cake, Upload, Users, MessageCircle, Check, RefreshCw } from "lucide-react";
import {birthdayAction,type BirthdayBoard,type BirthdayMode} from "@/server/birthday-actions";
import {birthdays,type BirthdayInput} from "@/lib/domain/birthdays";
import {firstName,markLabel,senderName,whatsappLink} from "@/lib/domain/outreach";

const button="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] px-3 text-sm font-semibold disabled:opacity-50";
const primary=button+" bg-[var(--accent)] text-[var(--on-accent)]";
const time=(s:string)=>new Date(s).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
const monthName=(m:number)=>new Date(2000,m-1,1).toLocaleString("pt-BR",{month:"long"});
type CalendarDay={month:number;day:number;total:number;people:{name:string;code:string;mobile:boolean}[]|null};
type Row=BirthdayBoard["rows"][number];
function weeksFor(month:number,year:number){
 const offset=(new Date(Date.UTC(year,month-1,1)).getUTCDay()+6)%7;
 const end=new Date(Date.UTC(year,month,0)).getUTCDate();
 const ranges:{start:number;end:number}[]=[];
 for(let start=1;start<=end;){
  const last=Math.min(end,start===1?7-offset:start+6);
  ranges.push({start,end:last});
  start=last+1;
 }
 return ranges;
}
function birthdayVersion(key:string,name:string,signature:string,date:string,today:string,version:number){
 const seed=Array.from(key).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0);
 const early=date>today, late=date<today;
 const month=monthName(Number(date.slice(5,7)));
 const label=month.charAt(0).toUpperCase()+month.slice(1);
 const upcoming=date.slice(0,7)>today.slice(0,7);
 const past=date.slice(0,7)<today.slice(0,7);
 const greetings=early?[
  "Oi, "+name+"! Seu aniversário está chegando e já quero te desejar muitas felicidades! 🎉",
  name+", vim deixar um abraço antecipado pelo seu aniversário! 💛",
  "Já está em contagem regressiva, "+name+"? Parabéns adiantado! 🎂",
  "Olá, "+name+"! A equipe Goldfinger se adiantou para te desejar um lindo aniversário.",
  "Seu dia está quase aí, "+name+"! Que a comemoração seja do seu jeito.",
  "Oi, "+name+"! Antes de chegar o seu dia, quero te desejar um novo ciclo muito feliz.",
  name+", os parabéns chegaram um pouquinho mais cedo por aqui! 🥳",
  "Falta pouco para o seu aniversário, "+name+"! Um brinde ao ano que vem pela frente. ✨"
 ]:late?[
  "Parabéns com um pouquinho de atraso, "+name+"! 🎂",
  "Oi, "+name+"! Espero que seu aniversário tenha sido lindo.",
  "Mesmo depois da festa, ainda é tempo de te desejar felicidades, "+name+"!",
  "Os parabéns chegaram um pouquinho depois, "+name+", mas com muito carinho! 💛",
  "Olá, "+name+"! Como foi seu aniversário?",
  "Passando para deixar um abraço pelo seu aniversário, "+name+"!",
  name+", espero que você tenha comemorado do seu jeito! 🎉",
  "Oi, "+name+"! Ainda dá tempo de comemorar seu novo ciclo? 🥳"
 ]:[
  "Oii, "+name+"! Tudo bem? Feliz aniversário! 🎉",
  "Parabéns, "+name+"! Como está sendo o seu dia?",
  "Oi, "+name+"! A equipe Goldfinger veio te desejar um lindo aniversário. 💛",
  name+", hoje é dia de celebrar você! 🎂",
  "Que alegria poder te dar os parabéns, "+name+"!",
  "Olá, "+name+"! Passando para deixar um abraço especial de aniversário.",
  "Dia de festa por aí, "+name+"? 🥳 Muitas felicidades!",
  "Um brinde ao seu novo ciclo, "+name+"! ✨"
 ];
 const wishes=[
  "Que venham muitos motivos para sorrir e boas histórias para contar.",
  "Desejamos saúde, paz e tempo para aproveitar o que você mais gosta.",
  "Que este ano traga boas surpresas e muitos encontros com quem você ama.",
  "Que os seus planos ganhem vida neste novo ano. Estamos na torcida!",
  "Que não faltem carinho, boas risadas e momentos para guardar na memória."
 ];
 const n=(seed%40+version)%40;
 const heading=upcoming?label+" está chegando! A Goldfinger preparou vantagens especiais para comemorar seu mês com você! 🥳✨"
  :past?"Seu aniversário foi em "+month+" e a gente não queria deixar de mandar um abraço! 💚"
  :label+" é o seu mês e a Goldfinger preparou vantagens especiais para comemorar com você! 🥳✨";
 const invites=[
  "Que tal se presentear com aquela peça que chamou sua atenção? ❤️",
  "Tem algum modelo que combina com você? Posso te mandar algumas opções por aqui. 🎁",
  "Se pudesse escolher um presente de aniversário, o que escolheria? Me conta! 💚",
  "Um relógio novo ou uma joia para marcar esse momento? Vou adorar te ajudar a escolher! ✨",
  "Que tal experimentar uma armação diferente ou os óculos de sol que você tanto queria? 🕶️"
 ];
 const parts=["🎉💚 "+greetings[n%8]+" "+wishes[n%5],heading,
  "🎁 *SEU MÊS, SEUS DESCONTOS!*",
  "Olha só as condições exclusivas de aniversariante!\n\n💍 *40% OFF* em joias de ouro e prata!\n🕶️ *30% OFF* em óculos de sol e armações!\n⌚ *30% OFF* em relógios!",
  "Descontos válidos no mês do aniversário. Produtos com preço promocional não participam."];
 if(past)parts.push("O mês da promoção já passou, mas o carinho continua. Esperamos te ver em breve! 💚");
 else {
  parts.push(month==="dezembro"&&n%5===0?"Com o fim do ano chegando, que tal se presentear ou surpreender alguém especial? ❤️🎁":invites[n%5]);
  parts.push("*Venha comemorar com a gente!* Esperamos por você na Goldfinger"+(upcoming?" em "+month:"")+"! 💚");
 }
 parts.push(signature+"\nGoldfinger – presentes para sempre!","Se preferir não receber ofertas, é só nos avisar.");
 return parts.join("\n\n");
}

export function BirthdayList({mode,initial,signature}:{mode:BirthdayMode;initial:BirthdayBoard;signature?:string}){
 const manages=mode==="admin"||mode==="manager";
 const sends=mode==="seller"||mode==="marketing";
 const [responsible,setResponsible]=useState("");
 const [board,setBoard]=useState(initial);
 function nextMonday(iso:string){
  const d=new Date(iso+"T00:00:00Z");
  d.setUTCDate(d.getUTCDate()+7-((d.getUTCDay()+6)%7));
  return d.toISOString().slice(0,10);
 }
 const [period,selectPeriod]=useState<"today"|"week"|"next"|number>(initial.rows.length ? (initial.rows.some(r=>r.date===initial.today)?"today":initial.rows.some(r=>r.date<nextMonday(initial.today))?"week":"next") : initial.months?.[0]?.month??"today");
 const [query,search]=useState("");
 const [day,selectDay]=useState(0); 
 const [range,setRange]=useState(0);
 const [selected,setSelected]=useState("");
 const [resume,setResume]=useState("");
 const uploader=useRef<HTMLInputElement>(null);
 const team=board.team??[];
 const activeCount=team.filter(s=>!s.paused).length;
 const week=period==="week";
 const calendar=(board as BirthdayBoard & {calendar?:CalendarDay[]}).calendar??[];
 const monthly=calendar.filter(d=>d.month===period); 
 const month=typeof period==="number"?period:1;
 const year=Number(board.today.slice(0,4))+(month<Number(board.today.slice(5,7))?1:0);
 const weeks=weeksFor(month,year);
 const inRange=(d:{day:number},w:{start:number;end:number})=>d.day>=w.start&&d.day<=w.end;
 const matches=monthly.filter(d=>!day||day===d.day).map(d=>({...d,people:d.people?.filter(person=>(person.name+" "+person.code).toLowerCase().includes(query.trim().toLowerCase()))})).filter(d=>!d.people||d.people.length);
 function choose(value:typeof period){selectPeriod(value);changeFilter("all");selectDay(0);setRange(0);search("");notify("");}

 const [file,preview]=useState<BirthdayInput[]>([]);
 const [busy,lock]=useState(false);
 const [notice,notify]=useState("");
 const [copyNote,setCopyNote]=useState<{draft:string,msg:string,text:string}|null>(null);
 const [versions,rotate]=useState<Record<string,number>>({});
 const [edit,setEdit]=useState<Record<string,string>>({});
 const writing=useRef(false);
 const version=useRef(0);
 useEffect(()=>{
  async function refresh(){
   if(document.hidden||writing.current)return;
   const current=++version.current;
   try{
    const data=await birthdayAction(mode);
    if(current!==version.current)return;
    if(data)setBoard(data);else window.location.reload();
   }catch{notify("Sem conexão. Atualize antes de iniciar um contato.");}
  }
  const timer=setInterval(refresh,60000);
  window.addEventListener("focus",refresh);
  return ()=>{clearInterval(timer);window.removeEventListener("focus",refresh);};
 },[mode]);
 async function run(action:string,row?:Pick<Row,"code"|"date">){
  if(writing.current)return;
  writing.current=true;version.current++;lock(true);notify("");
  try{
   const data=await birthdayAction(mode,action,row?.code,row?.date||null,action==="import"?file:null);
   if(data){
    setBoard(data);
    if(action==="import"){choose(file[0].month);notify("Lista publicada para a equipe.");preview([]);}
    if(action==="sent")notify("Envio confirmado e registrado em seu nome."); 
    if(action==="pause"||action==="resume"){setSelected("");setResume("");notify(action==="pause"?"Participação pausada. Pendências redistribuídas entre as ativas.":"Vendedora reativada.");}
   }else{
    notify(action==="import"?"Não foi possível publicar. Confira os dados e a permissão.":"Ação não registrada. Confira a responsável e atualize a lista.");
    const latest=await birthdayAction(mode);
    if(latest)setBoard(latest);else window.location.reload();
   }
  }catch{notify("Não foi possível confirmar a ação. Atualize para conferir.");}
  finally{lock(false);writing.current=false;}
 }
 async function load(f:File){
  lock(true);preview([]);notify("");
  try{
   if(f.size>8000000)throw Error("Use um arquivo de até 8 MB.");
   const {readXlsx}=await import("@/lib/xlsx-reader");
   const sheets=await readXlsx(await f.arrayBuffer());
   const sheet=sheets.find(s=>s.rows.some(r=>r.some(c=>String(c).trim()==="Nasc")));
   if(!sheet)throw Error("Não encontrei a coluna Nasc.");
   preview(birthdays(sheet.rows));
  }catch(e){notify(e instanceof Error?e.message:"Confira o arquivo Excel.");}finally{lock(false);}
 }
 const today=board.rows.filter(r=>r.date===board.today);
 const boundary=nextMonday(board.today);
 const currentWeek=board.rows.filter(r=>r.date<boundary);
 const upcoming=board.rows.filter(r=>r.date>=boundary);
 const shown=week?currentWeek:period==="next"?upcoming:today;
 const [filter,changeFilter]=useState("all");
 const handler=(r:Row)=>(r as Row & {handler?:string|null}).handler;
 const assigned=shown.filter(r=>r.available||r.sent);
 const done=assigned.filter(r=>r.sent).length;
 const visible=shown.filter(r=>filter==="all"||(filter==="sent"?!!r.sent:!r.sent&&r.available)).filter(r=>!responsible||r.owner===responsible||handler(r)===responsible).filter(r=>(r.name+" "+r.code).toLowerCase().includes(query.trim().toLowerCase()));
 if(board.paused)return <section className="rounded-xl border p-5"><h1 className="text-xl font-semibold">Aniversariantes</h1><p>Sua participação está pausada. Fale com Vanessa para voltar à lista.</p><button className={button} onClick={()=>run("read")}>Atualizar</button></section>;
 return <div className="grid gap-4">
 <header className="flex flex-wrap items-center justify-between gap-3">
 <h1 className="flex items-center gap-2 text-2xl font-bold"><Cake aria-hidden/> Aniversariantes</h1>
 <button className={button} disabled={busy} onClick={()=>run("read")}><RefreshCw size={16}/> Atualizar</button></header>
 <p className="text-sm text-[var(--muted)]">Loja 5 · Lista compartilhada de segunda a domingo. Os envios ficam separados da meta de compradores.</p>
 {manages&&<section className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
 <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Planilha de aniversariantes</h2>
 <p className="text-sm text-[var(--muted)]">Loja 5 · Excel (.xlsx) · Um mês por arquivo</p></div>
 <button className={primary} disabled={busy} onClick={()=>uploader.current?.click()}><Upload size={16}/>Trocar planilha</button></div>
 {board.months?.map(m=><p key={m.month} className="text-sm capitalize">{monthName(m.month)} · {m.total} clientes · {time(m.stamp)}</p>)}
 <input ref={uploader} className="hidden" type="file" accept=".xlsx" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void load(f);}}/>
 {!!file.length&&<><p>Publicar a lista de {monthName(file[0].month)} por {file.length} clientes? {file.filter(x=>!x.phone).length} sem celular válido. A publicação substitui somente o mês informado. As confirmações existentes serão mantidas por código e data.</p>
 <div className="flex gap-2"><button className={primary} disabled={busy} onClick={()=>run("import")}>Publicar para a equipe</button><button disabled={busy} className={button} onClick={()=>preview([])}>Cancelar</button></div></>}
 </section>}
 {manages&&<details className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
 <summary className="cursor-pointer font-semibold"><Users size={18} className="mr-2 inline"/>Equipe de aniversariantes · {activeCount} de {team.length} ativas</summary>
 <p className="my-3 text-sm text-[var(--muted)]">A pausa vale somente para aniversariantes. Envios confirmados ficam no histórico.</p>
 {team.map(s=><div key={s.id} className="border-t border-[var(--line)] py-3">
 <div className="flex flex-wrap items-center justify-between gap-3"><div><b>{s.name}</b>
 <p className={s.paused?"text-sm text-[var(--warning)]":"text-sm text-[var(--ok)]"}>{s.paused?(s.resume?"Férias · volta em "+s.resume.split("-").reverse().join("/"):"Pausada até reativação"):"Ativa · "+s.pending+" pendentes"}</p></div>
 <button disabled={busy} className={button} onClick={()=>{setResume("");if(s.paused)void run("resume",{code:s.id,date:""});else setSelected(selected===s.id?"":s.id);}}>{s.paused?"Reativar":selected===s.id?"Cancelar":"Pausar por férias"}</button></div>
 {selected===s.id&&!s.paused&&<div className="mt-3 grid gap-3 rounded-xl bg-[var(--background)] p-3">
 <label className="grid gap-1 text-sm">Primeiro dia de volta (opcional)<input className="rounded-lg border bg-[var(--surface)] p-2" type="date" value={resume} min={board.today} onChange={e=>setResume(e.target.value)}/></label>
 <p className="text-sm">Sem data, a volta será manual. Ao pausar, os contatos pendentes de {s.name} ficarão livres para a equipe.</p>
 {resume&&resume<=board.today&&<p>Escolha uma data após hoje.</p>}
 <button className={primary} disabled={busy||!!resume&&resume<=board.today} onClick={()=>run("pause",{code:s.id,date:resume})}>Confirmar pausa</button>
 </div>}</div>)}</details>}
 <div className="flex flex-wrap gap-2">
 <button className={period==="today"?primary:button} aria-pressed={period==="today"} onClick={()=>choose("today")}>Hoje · {today.length}</button>
 <button className={week?primary:button} aria-pressed={week} onClick={()=>choose("week")}>Esta semana · {currentWeek.length}</button>
 <button className={period==="next"?primary:button} aria-pressed={period==="next"} onClick={()=>choose("next")}>Próxima semana · {upcoming.length}</button>
 {board.months?.map(m=><button key={m.month} className={(period===m.month?primary:button)+" capitalize"} aria-pressed={period===m.month} onClick={()=>choose(m.month)}>{monthName(m.month)} · {m.total}</button>)}
 {(typeof period!=="number"||mode!=="seller")&&<input className="min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2" placeholder="Buscar nome ou código" aria-label="Buscar cliente" value={query} onChange={e=>search(e.target.value)}/>}</div>
 {typeof period==="number"?<>
 <div className="flex flex-wrap items-center justify-between gap-3">
 <p role="status" className="text-sm">{notice||(mode==="seller"?"Sua lista é automática. Toque em Mensagem para reservar o contato por 30 minutos.":"Consulta mensal · Para ver responsáveis e envios, selecione Hoje, Esta semana ou Próxima semana.")}</p>
 <select aria-label="Filtrar por dia" className="rounded-xl border bg-[var(--surface)] p-2" value={day} onChange={e=>{selectDay(Number(e.target.value));setRange(0);}}><option value={0}>Todos os dias</option>{monthly.map(d=><option key={d.day} value={d.day}>Dia {d.day} · {d.total}</option>)}</select></div>
 <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
 {weeks.map((w,i)=>{const total=monthly.filter(d=>inRange(d,w)).reduce((sum,d)=>sum+d.total,0);
 return <button key={w.start} aria-pressed={range===w.start} onClick={()=>{selectDay(0);setRange(range===w.start?0:w.start);}} className={"rounded-xl border p-3 text-left "+(range===w.start?"border-[var(--accent)] bg-[var(--accent-soft)]":"border-[var(--line)] bg-[var(--surface)]")}>
 <span className="block text-xs font-semibold text-[var(--muted)]">Semana {i+1}</span>
 <b className="block text-lg">{total}</b><span className="text-xs">{w.start} a {w.end} de {monthName(month)}</span></button>})}</div>
 <div className="flex items-center justify-between"><h2 className="font-semibold capitalize">{monthName(month)} de {year}</h2>
 {(range!==0||!!day)&&<button className={button} onClick={()=>{selectDay(0);setRange(0);}}>Ver mês inteiro</button>}</div>
 {!matches.some(d=>!range||weeks.some(w=>range===w.start&&inRange(d,w)))&&<p>Nenhum resultado para este filtro.</p>}
 {weeks.map((w,i)=>{
 const days=matches.filter(d=>inRange(d,w));
 if(!days.length||range&&range!==w.start)return null;
 return <section key={w.start} className="grid gap-2">
 <h3 className="flex flex-wrap justify-between gap-2 border-b border-[var(--line)] py-2 font-semibold"><span>Semana {i+1} · {w.start} a {w.end} de {monthName(month)}</span><span>{days.reduce((n,d)=>n+(d.people?.length??d.total),0)} aniversariantes</span></h3>
 <div className={mode==="seller"?"grid grid-cols-2 gap-3 sm:grid-cols-4":"grid gap-3"}>
 {days.map(d=><details key={d.month+"-"+d.day} open={!!query||!!day||!!range&&days[0]?.day===d.day} className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
 <summary className="cursor-pointer p-4 font-semibold">{new Date(Date.UTC(year,month-1,d.day)).toLocaleDateString("pt-BR",{weekday:"short",timeZone:"UTC"})} {String(d.day).padStart(2,"0")}/{String(d.month).padStart(2,"0")} · {d.people?.length??d.total}</summary>
 {d.people?<ul>{d.people.map(person=><li key={person.code} className="flex flex-wrap justify-between gap-2 border-t border-[var(--line)] px-4 py-3 text-sm"><span>{person.name}<span className="block text-[var(--muted)]">Código do cliente: <b className="tabular select-all text-[var(--ink)]">{person.code}</b></span></span><span className="text-[var(--muted)]">{person.mobile?"Celular cadastrado":"Conferir celular"}</span></li>)}</ul>:<p className="px-4 pb-4 text-sm">Veja os nomes na semana do aniversário.</p>}
 </details>)}</div></section>;})}
 </>:<>
 <p role="status" className="text-sm font-medium">{notice}</p>
 <div className="grid grid-cols-3 gap-2">{[["all","Contatos",assigned.length],["pending","Pendentes",assigned.length-done],["sent","Enviados",done]].map(([id,label,n])=><button key={id} aria-pressed={filter===id} className={"rounded-xl border p-3 text-left text-xs "+(filter===id?"border-[var(--link)] text-[var(--link)]":"border-[var(--line)]")} onClick={()=>changeFilter(String(id))}>{label}<strong className="block text-xl">{n}</strong></button>)}</div>
 <progress aria-label="Envios confirmados" className="w-full" max={assigned.length||1} value={done}/>
 {mode!=="seller"&&<section className="rounded-xl border border-[var(--line)] p-3">
 <h2 className="font-semibold">Desempenho da equipe · {assigned.length?Math.round(done*100/assigned.length):0}% concluído</h2>
 <p className="my-2 text-xs">{shown.length-assigned.length} sem contato disponível. A coluna Envios conta quem confirmou a mensagem.</p>
 <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Equipe","Atribuídos","Pendentes","Envios"].map(t=><th className="p-2" key={t}>{t}</th>)}</tr></thead><tbody>{team.map(s=>{
 const own=assigned.filter(r=>r.owner===s.name);
 return <tr key={s.id} className="border-t border-[var(--line)]"><td className="p-2 capitalize">{s.name}</td><td className="p-2">{own.length}</td><td className="p-2">{own.filter(r=>!r.sent).length}</td><td className="p-2">{assigned.filter(r=>r.sent&&(handler(r)??r.owner)===s.name).length}</td></tr>;
 })}</tbody></table></div></section>}
 {mode!=="seller"&&<label className="flex flex-wrap items-center gap-2 text-sm font-semibold">Direcionado para
 <select className="min-h-11 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 font-semibold capitalize" value={responsible} onChange={e=>setResponsible(e.target.value)}><option value="">Todas</option>{team.map(s=><option key={s.id} value={s.name}>{s.name} · {assigned.filter(r=>r.owner===s.name||handler(r)===s.name).length}</option>)}</select></label>}
 {!visible.length&&<p className="rounded-xl border p-5">{query?"Nenhum nome encontrado.":"Nenhum aniversariante neste período. Confira os meses disponíveis acima."}</p>}
 {visible.map(row=>{
  const key=row.date+row.code;
  const draft=JSON.stringify([key,board.today]);
  const version=versions[draft]??0;
  const sign=firstName(senderName(signature??board.seller??""));
  const original=birthdayVersion(key,firstName(row.name),sign,row.date,board.today,version);
  const msg=edit[draft]??original;
  return <article key={key} className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
   <div className="flex flex-wrap items-center justify-between gap-3">
    <div><span className="text-sm font-bold text-[var(--link)]">{row.date.slice(5).split("-").reverse().join("/")}</span>
    <h2 className="font-semibold">{row.name}</h2>
    <p className="text-sm text-[var(--muted)]">Código do cliente: <b className="tabular select-all text-[var(--ink)]">{row.code}</b></p>
    {row.sent&&/^marketing/i.test(handler(row)??"")&&mode!=="marketing"?<p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[var(--ok-soft)] px-3 py-1 text-sm font-bold text-[var(--ok)]"><Check size={14} aria-hidden/>Marketing já enviou · {time(row.sent)}</p>:row.sent?<p className="text-sm font-medium text-[var(--ok)]">Enviado por {handler(row)??row.owner} · {time(row.sent)}</p>:<p className="text-sm">{row.owner?"Responsável · "+row.owner:"Disponível"}{!row.available?" · Sem celular válido ou contato bloqueado":""}</p>}
    {row.contacted&&<p className="mt-1 inline-flex rounded-full bg-[var(--warning-soft)] px-3 py-1 text-xs font-bold text-[var(--warning)]">Pós-venda: {markLabel(row.contacted)}</p>}</div>
    {sends&&!row.sent&&row.available&&row.owner&&(!handler(row)||row.mine)&&<button disabled={busy} className={row.mine?button:primary} onClick={()=>run(row.mine?"release":"take",row)}>{row.mine?"Fechar e liberar":"Mensagem"}</button>}
   </div>
   {!row.sent&&handler(row)&&<p className="text-xs">Em atendimento por {handler(row)}</p>}
   {row.mine&&!row.sent&&row.date>board.today&&<p className="text-sm">Parabéns antecipados · confira a data antes de enviar.</p>}
   {row.phone&&row.mine&&!row.sent&&<><div className="mt-3 border-t border-dashed border-[var(--line)] pt-3"><div className="flex flex-wrap items-center gap-2">
   <strong className="text-sm">🎁 Promoção de {monthName(Number(row.date.slice(5,7)))}</strong>
   </div>
      <textarea rows={11} aria-label="Mensagem de aniversário" className="mt-2 w-full rounded-lg border border-[var(--line)] bg-[var(--background)] p-3 text-sm leading-relaxed" value={msg} onChange={e=>setEdit({...edit,[draft]:e.target.value})}/>
   <div className="mt-2 flex flex-wrap items-center gap-2">
   <button type="button" className={button} onClick={()=>{
    if(edit[draft]!==undefined&&edit[draft]!==original&&!window.confirm("Trocar o texto editado por outra versão?"))return;
    rotate(current=>({...current,[draft]:((current[draft]??0)+1)%40}));
    setEdit(current=>{const copy={...current};delete copy[draft];return copy;});
   }}><RefreshCw size={15}/>Outra versão</button>
   <span className="text-xs text-[var(--muted)]">{version+1} de 40</span>
   <button type="button" className={button} disabled={!msg.trim()} onClick={async()=>{
    try{await navigator.clipboard.writeText(msg);setCopyNote({draft,msg,text:"Mensagem copiada!"});}
    catch{setCopyNote({draft,msg,text:"Selecione o texto e copie manualmente."});}
    window.setTimeout(()=>setCopyNote(null),3000);
   }}><Copy size={14}/>Copiar</button>
   {copyNote?.draft===draft&&copyNote.msg===msg&&<span role="status" className="self-center text-sm">{copyNote.text}</span>}
   </div><div className="mt-2 flex flex-wrap gap-2"><a className={primary} target="_blank" rel="noreferrer" onClick={e=>{if(!msg.trim()||!window.confirm("O cliente autorizou receber promoções por WhatsApp?")){e.preventDefault();return;}
    if(/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent))e.currentTarget.href=whatsappLink(row.phone!,msg,"app");}} href={whatsappLink(row.phone,msg,"web")}><MessageCircle size={17}/>Abrir WhatsApp</a>
   <button className={button} disabled={busy} onClick={()=>{if(window.confirm("Você já enviou a mensagem para "+row.name+" pelo WhatsApp?"))void run("sent",row);}}><Check size={16}/>Confirmar envio</button></div></div>
   <p className="text-xs text-[var(--muted)]">Envie no WhatsApp e volte para confirmar. A equipe verá seu nome e horário.</p></>}
  </article>;
 })}
 </>}
 </div>;
}