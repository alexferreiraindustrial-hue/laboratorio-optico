import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import {beforeAll,afterAll,beforeEach,it,expect} from "vitest";
import {normalizeSupplierReport} from "@/lib/domain/supplier-orders";
let db:PGlite;
const uid="00000000-0000-4000-8000-000000000001",store="00000000-0000-4000-8000-000000000101",zeissLab="00000000-0000-4000-8000-000000000103";
const token="c".repeat(64);
type Job={id:string;order_id:string;query_ref:string;lease_id:string};
async function value<T>(sql:string,args:unknown[]=[]){return (await db.query<{v:T}>(sql,args)).rows[0].v;}
async function agent(){return (await db.query<{paused:boolean;phase:string;last_error_code:string|null}>("select paused,phase,last_error_code from supplier_agents")).rows[0];}
async function claim(){await db.exec("update supplier_sync_limits set next_lookup_at=now()-interval '1 minute'");return value<{job:Job|null;paused:boolean}>("select claim_supplier_job($1) v",[token]);}
async function beat(phase:string){return value<{paused:boolean}>("select supplier_agent_heartbeat($1,$2) v",[token,phase]);}
function snapshot(ref:string,delivery="23/12/2026",at=new Date()){return normalizeSupplierReport({provider:"zeiss",query_ref:ref,supplier_id:"1234567",collected_at:at.toISOString(),last_stage:"Surfaçagem",expected_delivery_raw:delivery,details:{},prescription:{}},{queryRef:ref,account:"CN015365"});}
async function finish(job:Job,outcome:string,code:string|null=null){return value("select finish_supplier_job($1,$2,$3,$4,$5::jsonb,null,$6) v",[token,job.id,job.lease_id,outcome,outcome==="found"?JSON.stringify(snapshot(job.query_ref)):null,code]);}
async function enroll(auto=true){
 const hash=await value<string>("select encode(extensions.digest($1,'sha256'),'hex') v",[token]);
 const id=await value<string>("select register_zeiss_supplier_agent('PC fictício',$1,'CN015365',$2) v",[store,hash]);
 if(auto)await db.query("select set_supplier_agent_auto($1,true)",[id]);
 return id;
}
// A janela automática depende da hora: o teste a abre para não falhar à noite.
const migration=readFileSync("supabase/migrations/20261217150000_supplier_agent_auto.sql","utf8");
beforeAll(async()=>{
 db=new PGlite();await db.exec(`
 create role anon;create role authenticated;create schema auth;create schema extensions;
 create table auth.users(id uuid primary key);insert into auth.users values('${uid}');
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function current_app_role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
 create function extensions.digest(text,text) returns bytea language sql as $$select decode(md5($1)||md5($1),'hex')$$;
 set test.uid='${uid}';set test.role='admin';
 create table profiles(id uuid primary key,active boolean,role text);insert into profiles values('${uid}',true,'admin');
 create table stores(id uuid primary key,active boolean);insert into stores values('${store}',true);
 create table laboratories(id uuid primary key,code text,name text);insert into laboratories values('${zeissLab}','ZEISS','ZEISS');
 create table service_orders(id uuid primary key default gen_random_uuid(),number text,external_order_id text,lens_supplier_ref text,store_id uuid,laboratory_id uuid,status text default 'aguardando_lentes',lens_arrived_at timestamptz,lens_expected_at timestamptz,due_at timestamptz,created_at timestamptz default now(),audit_off_at timestamptz);
 `);
 for(const file of ["20261128160000_supplier_order_snapshots.sql","20261129010000_supplier_agent_queue.sql","20261130230000_zeiss_single_snapshot.sql","20261201010000_zeiss_vps_queue.sql","20261201170000_zeiss_batch.sql","20261203120000_supplier_waiting_lenses.sql","20261203150000_supplier_frame_measures.sql"])await db.exec(readFileSync(`supabase/migrations/${file}`,"utf8"));
 expect(migration).toContain("not between 7 and 19");
 await db.exec(migration.replace("not between 7 and 19","not between 0 and 23"));
},30000);
beforeEach(async()=>{await db.exec(`reset role;set test.role='admin';delete from supplier_sync_jobs;delete from supplier_sync_batches;delete from supplier_order_snapshots;delete from supplier_agents;delete from service_orders;delete from stores where id<>'${store}';update supplier_sync_limits set blocked_until=null;insert into service_orders(number,store_id,laboratory_id) select (81000+n)::text,case when n%2=0 then '${store}'::uuid end,'${zeissLab}' from generate_series(1,10) n;`);});
afterAll(async()=>{await db?.close();});

it("monta a rodada sozinho, inclui OS sem loja e não repete antes de 4 horas",async()=>{
 await enroll();const first=await claim();expect(first.job).toBeTruthy();
 expect(await value("select count(*)::int v from supplier_sync_jobs")).toBe(10);
 await db.exec("delete from supplier_sync_jobs");expect((await claim()).job).toBeNull();
 await db.exec("update supplier_agents set last_auto_at=now()-interval '5 hours'");expect((await claim()).job).toBeTruthy();
});
it("ignora OS sem loja quando há mais de uma loja ativa",async()=>{
 await db.exec("insert into stores values('00000000-0000-4000-8000-000000000102',true)");
 await enroll();await claim();expect(await value("select count(*)::int v from supplier_sync_jobs")).toBe(5);
});
it("robô no modo manual continua sem criar rodada e pausa em consulta não confirmada",async()=>{
 const id=await enroll(false);await db.query("select set_supplier_agent_paused($1,false)",[id]);expect((await claim()).job).toBeNull();
 await db.query("select enqueue_supplier_sync($1)",[id]);await finish((await claim()).job!,"inconclusive");expect((await agent()).paused).toBe(true);
 await beat("browser_open");expect((await agent()).paused).toBe(true);
});
it("pedido não localizado não para o robô, e oito seguidos encerram só a rodada",async()=>{
 await enroll();
 for(let n=0;n<7;n++)await finish((await claim()).job!,"inconclusive");
 expect((await agent()).paused).toBe(false);await finish((await claim()).job!,"inconclusive");
 expect(await value("select count(*)::int v from supplier_sync_jobs where status='cancelled'")).toBe(2);
 expect(await agent()).toMatchObject({paused:false});expect((await claim()).job).toBeNull();
});
it("login vencido devolve a OS à fila e o robô volta sozinho depois do login",async()=>{
 await enroll();const job=(await claim()).job!;await finish(job,"needs_auth");
 expect(await agent()).toMatchObject({paused:true,phase:"needs_auth"});expect(await value("select status v from supplier_sync_jobs where id=$1",[job.id])).toBe("pending");
 await beat("needs_auth");expect((await claim()).job).toBeNull();
 expect((await beat("browser_open")).paused).toBe(false);expect((await claim()).job?.id).toBe(job.id);
});
it("mantém a pausa feita por uma pessoa mesmo depois do login",async()=>{
 const id=await enroll();await db.query("select set_supplier_agent_paused($1,true)",[id]);
 await beat("needs_auth");await beat("browser_open");expect(await agent()).toMatchObject({paused:true,phase:"paused"});
});
it("conta errada pausa até alguém conferir",async()=>{
 await enroll();await finish((await claim()).job!,"inconclusive","account_mismatch");await beat("browser_open");expect((await agent()).paused).toBe(true);
});
it("preenche a chegada prevista da ZEISS e respeita o ajuste da equipe",async()=>{
 await enroll();const job=(await claim()).job!;await finish(job,"found");
 const forecast=()=>value<string|null>("select to_char(lens_expected_at at time zone 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') v from service_orders where id=$1",[job.order_id]);
 expect(await forecast()).toBe("23/12/2026 12:00");
 const receive=(date:string,ms:number)=>value("select receive_supplier_snapshot($1,$2::jsonb) v",[job.order_id,JSON.stringify(snapshot(job.query_ref,date,new Date(Date.now()+ms)))]);
 await db.query("update service_orders set lens_expected_at='2026-12-28T15:00:00Z' where id=$1",[job.order_id]);
 await receive("23/12/2026",1000);expect(await forecast()).toBe("28/12/2026 12:00");
 await receive("04/01/2027",2000);expect(await forecast()).toBe("04/01/2027 12:00");
 await receive("99/99/2027",3000);expect(await forecast()).toBe("04/01/2027 12:00");
});
it("só gestor liga o automático",async()=>{
 const id=await enroll(false);await db.exec("set test.role='montador'");await expect(db.query("select set_supplier_agent_auto($1,true)",[id])).rejects.toThrow("Somente gestor");
});
