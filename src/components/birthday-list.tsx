"use client";
import {useState,useEffect,useRef} from "react";
import { Cake, MessageCircle, Check, RefreshCw } from "lucide-react";
import {birthdayAction,type BirthdayBoard,type BirthdayMode} from "@/server/birthday-actions";
import {birthdays,type BirthdayInput} from "@/lib/domain/birthdays";
import {firstName,whatsappLink} from "@/lib/domain/outreach";

const button="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] px-3 text-sm font-semibold disabled:opacity-50";
const primary=button+" bg-[var(--accent)] text-[var(--on-accent)]";
const time=(s:string)=>new Date(s).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
const monthName=(m:number)=>new Date(2000,m-1,1).toLocaleString("pt-BR",{month:"long"});
type CalendarDay={month:number;day:number;total:number;people:{name:string;code:string;mobile:boolean}[]|null};
type Row=BirthdayBoard["rows"][number];
export function BirthdayList({mode,initial}:{mode:BirthdayMode;initial:BirthdayBoard}){
 const [board,setBoard]=useState(initial);
 const [period,selectPeriod]=useState<"today"|"week"|number>(initial.rows.length ? (initial.rows.some(r=>r.date===initial.today)?"today":"week") : initial.months?.[0]?.month??"today");
 const [query,search]=useState("");
 const [day,selectDay]=useState(0);
 const week=period==="week";
 const calendar=(board as BirthdayBoard & {calendar?:CalendarDay[]}).calendar??[];
 const monthly=calendar.filter(d=>d.month===period);
 const matches=monthly.filter(d=>!day||day===d.day).map(d=>({...d,people:d.people?.filter(person=>person.name.toLowerCase().includes(query.trim().toLowerCase()))})).filter(d=>!d.people||d.people.length);
 function choose(value:typeof period){selectPeriod(value);selectDay(0);search("");notify("");}

 const [file,preview]=useState<BirthdayInput[]>([]);
 const [busy,lock]=useState(false);
 const [notice,notify]=useState("");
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
 async function run(action:string,row?:Row){
  if(writing.current)return;
  writing.current=true;version.current++;lock(true);notify("");
  try{
   const data=await birthdayAction(mode,action,row?.code,row?.date,action==="import"?file:null);
   if(data){
    setBoard(data);
    if(action==="import"){choose(file[0].month);notify("Lista publicada para a equipe.");preview([]);}
    if(action==="sent")notify("Envio confirmado e registrado em seu nome.");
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
 const shown=week?board.rows:today;
 const visible=shown.filter(r=>r.name.toLowerCase().includes(query.trim().toLowerCase()));
 return <div className="grid gap-4">
 <header className="flex flex-wrap items-center justify-between gap-3">
 <h1 className="flex items-center gap-2 text-2xl font-bold"><Cake aria-hidden/> Aniversariantes</h1>
 <button className={button} disabled={busy} onClick={()=>run("read")}><RefreshCw size={16}/> Atualizar</button></header>
 <p className="text-sm text-[var(--muted)]">Loja 5 · Lista compartilhada de segunda a domingo. Os envios ficam separados da meta de compradores.</p>
 {mode!=="seller"&&<section className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
 <b>Atualizar aniversariantes da loja</b>
 {board.months?.map(m=><p key={m.month} className="text-sm capitalize">{monthName(m.month)} · {m.total} clientes · {time(m.stamp)}</p>)}
 <label className="grid gap-2 text-sm">Planilha mensal da Loja 5 (.xlsx)<input type="file" accept=".xlsx" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void load(f);}}/></label>
 {!!file.length&&<><p>Substituir a lista de {monthName(file[0].month)} por {file.length} clientes? {file.filter(x=>!x.phone).length} sem celular válido. As confirmações existentes serão mantidas por código e data.</p>
 <div className="flex gap-2"><button className={primary} disabled={busy} onClick={()=>run("import")}>Publicar para a equipe</button><button disabled={busy} className={button} onClick={()=>preview([])}>Cancelar</button></div></>}
 </section>}
 <div className="flex flex-wrap gap-2">
 <button className={period==="today"?primary:button} aria-pressed={period==="today"} onClick={()=>choose("today")}>Hoje · {today.length}</button>
 <button className={week?primary:button} aria-pressed={week} onClick={()=>choose("week")}>Esta semana · {board.rows.length}</button>
 {board.months?.map(m=><button key={m.month} className={(period===m.month?primary:button)+" capitalize"} aria-pressed={period===m.month} onClick={()=>choose(m.month)}>{monthName(m.month)} · {m.total}</button>)}
 {(typeof period!=="number"||mode!=="seller")&&<input className="min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2" placeholder="Buscar cliente" aria-label="Buscar cliente" value={query} onChange={e=>search(e.target.value)}/>}</div>
 {typeof period==="number"?<>
 <div className="flex flex-wrap items-center justify-between gap-3">
 <p role="status" className="text-sm">{notice||(mode==="seller"?"Os nomes e a opção de assumir aparecem na semana do aniversário.":"Consulta mensal · Para ver responsáveis e envios, selecione Hoje ou Esta semana.")}</p>
 <select aria-label="Filtrar por dia" className="rounded-xl border bg-[var(--surface)] p-2" value={day} onChange={e=>selectDay(Number(e.target.value))}><option value={0}>Todos os dias</option>{monthly.map(d=><option key={d.day} value={d.day}>Dia {d.day} · {d.total}</option>)}</select></div>
 {!matches.length&&<p>Nenhum resultado para este filtro.</p>}
 <div className={mode==="seller"?"grid grid-cols-2 gap-3 sm:grid-cols-4":"grid gap-3"}>
 {matches.map(d=><details key={d.month+"-"+d.day} open={!!query||!!day||monthly[0]?.day===d.day} className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
 <summary className="cursor-pointer p-4 font-semibold">{String(d.day).padStart(2,"0")}/{String(d.month).padStart(2,"0")} · {d.people?.length??d.total}</summary>
 {d.people?<ul>{d.people.map(person=><li key={person.code} className="flex flex-wrap justify-between gap-2 border-t border-[var(--line)] px-4 py-3 text-sm"><span>{person.name}</span><span className="text-[var(--muted)]">{person.code} · {person.mobile?"Celular cadastrado":"Conferir celular"}</span></li>)}</ul>:<p className="px-4 pb-4 text-sm">Veja os nomes na semana do aniversário.</p>}
 </details>)}</div>
 </>:<>
 <p role="status" className="text-sm font-medium">{notice||shown.filter(r=>r.sent).length+" de "+shown.length+" com envio confirmado"}</p>
 {!visible.length&&<p className="rounded-xl border p-5">{query?"Nenhum nome encontrado.":"Nenhum aniversariante neste período. Confira os meses disponíveis acima."}</p>}
 {visible.map(row=>{
  const key=row.date+row.code;
  const msg=edit[key]??("Olá, "+firstName(row.name)+"! "+(row.date===board.today?"Feliz aniversário! 🎉":"Mesmo com um pouquinho de atraso, feliz aniversário! 🎉")+" Que seu novo ciclo seja cheio de saúde, alegria e bons momentos. Um abraço de "+firstName(board.seller??"")+" e de toda a equipe Gold Finger!");
  return <article key={key} className="grid gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
   <div className="flex flex-wrap items-center justify-between gap-3">
    <div><span className="text-sm font-bold text-[var(--link)]">{row.date.slice(5).split("-").reverse().join("/")}</span>
    <h2 className="font-semibold">{row.name}</h2>
    {row.sent?<p className="text-sm font-medium text-[var(--ok)]">Enviado por {row.owner} · {time(row.sent)}</p>:<p className="text-sm">{row.owner?"Responsável · "+row.owner:"Disponível"}{!row.available?" · Sem celular válido ou contato bloqueado":""}</p>}</div>
    {mode==="seller"&&!row.sent&&row.available&&(!row.owner||row.mine)&&<button disabled={busy} className={row.mine?button:primary} onClick={()=>run(row.mine?"release":"take",row)}>{row.mine?"Liberar":"Assumir contato"}</button>}
   </div>
   {row.mine&&!row.sent&&row.date>board.today&&<p className="text-sm">WhatsApp disponível no dia do aniversário.</p>}
   {row.phone&&row.mine&&!row.sent&&<><textarea aria-label="Mensagem de aniversário" className="min-h-28 w-full rounded-xl border bg-[var(--background)] p-3" value={msg} onChange={e=>setEdit({...edit,[key]:e.target.value})}/>
   <div className="flex flex-wrap gap-2">
   <a className={primary} target="_blank" rel="noreferrer" href={whatsappLink(row.phone,msg,"app")}><MessageCircle size={17}/>Abrir WhatsApp</a>
   <button className={button} disabled={busy} onClick={()=>{if(window.confirm("Você já enviou a mensagem para "+row.name+" pelo WhatsApp?"))void run("sent",row);}}><Check size={16}/>Confirmar envio</button></div>
   <p className="text-xs text-[var(--muted)]">Envie no WhatsApp e volte para confirmar. A equipe verá seu nome e horário.</p></>}
  </article>;
 })}
 </>}
 </div>;
}