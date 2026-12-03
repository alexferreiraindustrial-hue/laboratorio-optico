import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import {beforeAll,afterAll,beforeEach,it,expect} from "vitest";
import {normalizeSupplierReport} from "@/lib/domain/supplier-orders";
let db:PGlite;
const uid="00000000-0000-4000-8000-000000000001",store="00000000-0000-4000-8000-000000000101",otherStore="00000000-0000-4000-8000-000000000102";
const token="a".repeat(64),badToken="b".repeat(64);
type Job={id:string;order_id:string;query_ref:string;lease_id:string;account:string};
async function value<T>(sql:string,args:unknown[]=[]){return (await db.query<{v:T}>(sql,args)).rows[0].v;}
async function enroll(){const hash=await value<string>("select encode(extensions.digest($1,'sha256'),'hex') v",[token]);return value<string>("select register_supplier_agent('VPS fictícia',$1,'Loja fictícia',$2) v",[store,hash]);}
async function ready(){const id=await enroll();await db.query("select set_supplier_agent_paused($1,false)",[id]);return id;}
async function enqueue(id:string){return value<{queued:number;batch_id:string}>("select enqueue_supplier_sync($1) v",[id]);}
async function claim(){return value<{job:Job|null;paused:boolean;wait_seconds:number}>("select claim_supplier_job($1) v",[token]);}
async function finish(job:Job,outcome="found",extra:Record<string,unknown>={}){
 const snapshot=outcome==="found"?normalizeSupplierReport({source:{origin:"https://grownopticalpedidos.essilorluxottica.com",path:"/consulta"},requested_order:job.query_ref,collected_at:new Date().toISOString(),financial_data_included:false,identity:{"ordem de compra":job.query_ref,cliente:job.account,"id do pedido":"FICTICIO"}},{queryRef:job.query_ref,account:job.account}):null;
 return value("select finish_supplier_job($1,$2,$3,$4,$5::jsonb,$6,$7) v",[token,job.id,job.lease_id,outcome,JSON.stringify(snapshot?{...snapshot,...extra}:null),outcome==="rate_limited"?3600:null,null]);
}
beforeAll(async()=>{
 db=new PGlite();await db.exec(`
 create role anon;create role authenticated;create schema auth;create schema extensions;
 create table auth.users(id uuid primary key);insert into auth.users values('${uid}');
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function current_app_role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
 create function extensions.digest(text,text) returns bytea language sql as $$select decode(md5($1)||md5($1),'hex')$$;
 set test.uid='${uid}';set test.role='admin';
 create table profiles(id uuid primary key,active boolean,role text);insert into profiles values('${uid}',true,'admin');
 create table stores(id uuid primary key,active boolean);insert into stores values('${store}',true),('${otherStore}',true);
 create table laboratories(id uuid primary key,code text,name text);insert into laboratories values('${uid}','LAB_A_DEFINIR','A definir'),('${otherStore}','OTHER','Outro laboratório');
 create table service_orders(id uuid primary key default gen_random_uuid(),number text,external_order_id text,lens_supplier_ref text,store_id uuid,laboratory_id uuid,status text default 'aguardando_lentes',lens_arrived_at timestamptz,due_at timestamptz,created_at timestamptz default now(),audit_off_at timestamptz,notes text default 'preservar',lens_spec jsonb default '{}');
 insert into service_orders(number,store_id,laboratory_id) values('100001','${store}','${uid}'),('100002','${store}','${uid}'),('100003','${store}','${uid}'),('100004','${store}','${uid}'),('100005','${otherStore}','${uid}'),('100006','${store}','${otherStore}'),('100007','${store}','${uid}'),('100008','${store}','${uid}'),('100009','${store}','${uid}');
 update service_orders set lens_supplier_ref='200002' where number='100002';
 update service_orders set number='OS-2026-000003',external_order_id='100003' where number='100003';
 update service_orders set number='OS-2026-000004',lens_supplier_ref='200004' where number='100004';
 update service_orders set lens_arrived_at=now() where number='100007';
 update service_orders set status='pronto' where number='100008';
 update service_orders set audit_off_at=now() where number='100009';
 `);
 for(const file of ["20261128160000_supplier_order_snapshots.sql","20261129010000_supplier_agent_queue.sql","20261130230000_zeiss_single_snapshot.sql","20261201010000_zeiss_vps_queue.sql","20261201170000_zeiss_batch.sql","20261203120000_supplier_waiting_lenses.sql","20261203150000_supplier_frame_measures.sql"])await db.exec(readFileSync(`supabase/migrations/${file}`,"utf8"));
},30000);
beforeEach(async()=>{await db.exec(`reset role;set test.uid='${uid}';set test.role='admin';delete from supplier_sync_jobs;delete from supplier_sync_batches;delete from supplier_order_snapshots;delete from supplier_agents;update supplier_sync_limits set next_lookup_at=now()-interval '1 minute',blocked_until=null;update profiles set active=true,role='admin';`);});
afterAll(async()=>{await db?.close();});
it("vincula uma consulta ZEISS à OS correspondente sem enfileirar ou alterar serviços",async()=>{
 const lab="00000000-0000-4000-8000-000000000103";
 await db.query("insert into laboratories values($1,'ZEISS','ZEISS')",[lab]);
 const id=await value<string>("insert into service_orders(number,store_id,laboratory_id) values('81000g',$1,$2) returning id v",[store,lab]);
 try{
  const snapshot=normalizeSupplierReport({
   provider:"zeiss",query_ref:"81000g",supplier_id:"1234567",collected_at:new Date(Date.now()-31*60000).toISOString(),
   last_stage:"Pedido pronto para entrega",expected_delivery_raw:"04/12/2026",details:{treatment:"Tratamento fictício",frame_dimensions:"18 / 36 / 52 / 56"},
   prescription:{OD:{sphere:"-1,25"}},
  },{queryRef:"81000G",account:"CN015365"});
  const receive=(orderId:string,data:unknown)=>value<string>("select receive_supplier_snapshot($1,$2::jsonb) v",[orderId,JSON.stringify(data)]);
  const other=await value<string>("select id v from service_orders where number='100001'");
  await expect(receive(other,snapshot)).rejects.toThrow("laboratório ZEISS");
  await expect(receive(id,{...snapshot,query_ref:"81000"})).rejects.toThrow("incompatível");
  const before=await value("select to_jsonb(o) v from service_orders o where id=$1",[id]);
  const saved=await receive(id,snapshot);
  await expect(receive(id,snapshot)).resolves.toBe(saved);
  expect(await value("select data->>'supplier_id' v from supplier_order_snapshots where id=$1",[saved])).toBe("1234567");
  expect(await value("select data#>>'{frame_measures,width}' v from supplier_order_snapshots where id=$1",[saved])).toBe("52");
  await expect(receive(id,{...snapshot,frame_measures:{width:"50kg"}})).rejects.toThrow("Medida do aro");
  expect(await value("select stage v from supplier_positions(array[$1::uuid])",[id])).toBe("Pedido pronto para entrega");
  expect(await value("select count(*)::int v from supplier_sync_jobs")).toBe(0);
  expect(await value("select to_jsonb(o) v from service_orders o where id=$1",[id])).toEqual(before);
  const zeissToken="c".repeat(64);
  const fingerprint=await value<string>("select encode(extensions.digest($1,'sha256'),'hex') v",[zeissToken]);
  const agent=await value<string>("select register_zeiss_supplier_agent('ZEISS fictício',$1,'CN015365',$2) v",[store,fingerprint]);

  expect(await value("select (enqueue_supplier_sync($1,$2)->>'queued')::int v",[agent,other])).toBe(0);
  await db.query("update service_orders set status='pronto' where id=$1",[id]);
  expect(await value("select (enqueue_supplier_sync($1,$2)->>'queued')::int v",[agent,id])).toBe(0);
  expect((await enqueue(agent)).queued).toBe(0);
  await db.query("update service_orders set status='aguardando_lentes',lens_arrived_at=now() where id=$1",[id]);
  expect(await value("select (enqueue_supplier_sync($1,$2)->>'queued')::int v",[agent,id])).toBe(0);
  await db.query("update service_orders set lens_arrived_at=null where id=$1",[id]);
  expect((await enqueue(agent)).queued).toBe(1);
  expect((await enqueue(agent)).queued).toBe(0);
  await db.query("select set_supplier_agent_paused($1,false)",[agent]);
  const claimed=await value<{job:Job&{provider:string}}>("select claim_supplier_job($1) v",[zeissToken]);
  expect(claimed.job).toMatchObject({provider:"zeiss",query_ref:"81000G",account:"CN015365"});
  const done=await value<{ok:boolean}>("select finish_supplier_job($1,$2,$3,'found',$4::jsonb) v",[zeissToken,claimed.job.id,claimed.job.lease_id,JSON.stringify({...snapshot,account:"CN015365",collected_at:new Date(Date.now()+1000).toISOString()})]);
  expect(done.ok).toBe(true);
 }finally{
  await db.query("delete from supplier_sync_jobs where order_id=$1",[id]);
  await db.query("delete from supplier_order_snapshots where order_id=$1",[id]);
  await db.query("delete from service_orders where id=$1",[id]);
  await db.query("delete from laboratories where id=$1",[lab]);
 }
});
it("enfileira só OS reais da loja/fornecedor, sem reescrever serviços",async()=>{
 const before=JSON.stringify((await db.query("select * from service_orders order by id")).rows);
 const id=await enroll();expect((await enqueue(id)).queued).toBe(3);
 expect((await db.query<{query_ref:string}>("select query_ref from supplier_sync_jobs order by query_ref")).rows.map(j=>j.query_ref)).toEqual(["100001","100003","200002"]);
 expect((await enqueue(id)).queued).toBe(0);expect(JSON.stringify((await db.query("select * from service_orders order by id")).rows)).toBe(before);expect((await claim()).job).toBeNull();
});
it("mantém uma consulta por vez e intervalo após conclusão",async()=>{
 const id=await ready();await enqueue(id);const first=(await claim()).job!;expect(first).toBeTruthy();expect((await claim()).job).toBeNull();
 const before=JSON.stringify((await db.query("select * from service_orders order by id")).rows);
 await finish(first);expect((await claim()).job).toBeNull();expect(await value<number>("select extract(epoch from(next_lookup_at-now()))::int v from supplier_sync_limits where provider='essilor-grown'")).toBeGreaterThanOrEqual(4);
 expect(JSON.stringify((await db.query("select * from service_orders order by id")).rows)).toBe(before);
 await db.exec("update supplier_sync_limits set next_lookup_at=now()-interval '1 second'");expect((await claim()).job?.id).not.toBe(first.id);
});
it("enfileira apenas a OS escolhida na consulta individual e continua exigindo a loja correta",async()=>{
 const id=await ready();const selected=(await db.query<{id:string}>("select id from service_orders where number='100001'")).rows[0].id;
 const result=await value<{queued:number}>("select enqueue_supplier_sync($1,$2) v",[id,selected]);expect(result.queued).toBe(1);
 expect(await value<number>("select count(*)::int v from supplier_sync_jobs")).toBe(1);expect((await claim()).job?.order_id).toBe(selected);
 const other=(await db.query<{id:string}>("select id from service_orders where number='100005'")).rows[0].id;
 expect((await value<{queued:number}>("select enqueue_supplier_sync($1,$2) v",[id,other])).queued).toBe(0);
});
it("recusa token, lease, conta e conteúdo financeiro inválidos",async()=>{
 const id=await ready();await enqueue(id);const j=(await claim()).job!;
 await expect(value("select claim_supplier_job($1) v",[badToken])).rejects.toThrow("Agente inválido");
 await expect(value("select finish_supplier_job($1,$2,gen_random_uuid(),'inconclusive') v",[token,j.id])).rejects.toThrow("expirada");
 await expect(finish(j,"found",{account:"Outra loja"})).rejects.toThrow("divergente");await expect(finish(j,"found",{price:"10,00"})).rejects.toThrow("não autorizado");expect(await value<number>("select count(*)::int v from supplier_order_snapshots")).toBe(0);
});
it("grava sucesso uma vez e não repete consultas recentes",async()=>{
 const id=await ready();await enqueue(id);const j=(await claim()).job!;await finish(j);await finish(j);expect(await value<number>("select count(*)::int v from supplier_order_snapshots")).toBe(1);expect((await enqueue(id)).queued).toBe(0);
});
it("reconhece resultado recebido e permite revogar o agente sem alterar serviços",async()=>{
 const id=await ready();await enqueue(id);const j=(await claim()).job!;await finish(j);
 expect(await value<{completed:boolean}>("select supplier_job_context($1,$2,$3) v",[token,j.id,j.lease_id])).toMatchObject({completed:true});
 const before=JSON.stringify((await db.query("select * from service_orders order by id")).rows);
 await db.query("select revoke_supplier_agent($1)",[id]);await expect(claim()).rejects.toThrow("Agente inválido");expect(await value<number>("select count(*)::int v from supplier_sync_jobs where status in ('pending','running')")).toBe(0);
 expect(JSON.stringify((await db.query("select * from service_orders order by id")).rows)).toBe(before);
});
it("pausa resposta inconclusiva sem inventar que o pedido não foi feito",async()=>{
 const id=await ready();await enqueue(id);await finish((await claim()).job!,"inconclusive");expect((await claim()).paused).toBe(true);expect(await value<number>("select count(*)::int v from supplier_order_snapshots")).toBe(0);
});
it("respeita limite do fornecedor mesmo se o operador tentar retomar",async()=>{
 const id=await ready();await enqueue(id);await finish((await claim()).job!,"rate_limited");await expect(db.query("select set_supplier_agent_paused($1,false)",[id])).rejects.toThrow("intervalo");expect((await claim()).job).toBeNull();
});
it("expira leases com no máximo duas tentativas e rejeita lease anterior",async()=>{
 const id=await ready();await enqueue(id);const first=(await claim()).job!;
 await db.query("update supplier_sync_jobs set lease_until=now()-interval '1 minute' where id=$1",[first.id]);await db.exec("update supplier_sync_limits set next_lookup_at=now()-interval '1 minute'");
 const retry=(await claim()).job!;expect(retry.lease_id).not.toBe(first.lease_id);await expect(finish(first)).rejects.toThrow("expirada");
 await db.query("update supplier_sync_jobs set lease_until=now()-interval '1 minute' where id=$1",[retry.id]);await db.exec("update supplier_sync_limits set next_lookup_at=now()-interval '1 minute'");await claim();expect(await value<string>("select status v from supplier_sync_jobs where id=$1",[first.id])).toBe("failed");
});
it("nega cadastro a consulta e protege hash e escrita direta",async()=>{
 await db.exec("set test.role='consulta'");await expect(enroll()).rejects.toThrow("Somente gestor");await db.exec("set test.role='admin'");await enroll();await db.exec("set role authenticated");
 await expect(db.query("select token_hash from supplier_agents")).rejects.toThrow("permission denied");await expect(db.exec("insert into supplier_sync_jobs default values")).rejects.toThrow("permission denied");await db.exec("reset role;update profiles set active=false");await expect(claim()).rejects.toThrow("Agente inválido");
});
it("reaplica a estrutura sem reescrever serviços, agentes ou fila",async()=>{
 const id=await ready();await enqueue(id);
 const snapshot=async()=>JSON.stringify((await db.query("select (select jsonb_agg(to_jsonb(s) order by id) from service_orders s) os,(select jsonb_agg(to_jsonb(a) order by id) from supplier_agents a) agents,(select jsonb_agg(to_jsonb(j) order by id) from supplier_sync_jobs j) jobs")).rows);
 const before=await snapshot();await db.exec(readFileSync("supabase/migrations/20261129010000_supplier_agent_queue.sql","utf8"));expect(await snapshot()).toBe(before);
});
