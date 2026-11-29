import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import {beforeAll,afterAll,it,expect} from "vitest";
import {normalizeSupplierReport} from "@/lib/domain/supplier-orders";
let db:PGlite;
const user="00000000-0000-4000-8000-000000000001",order="00000000-0000-4000-8000-000000000002",other="00000000-0000-4000-8000-000000000003";
const migration=()=>readFileSync("supabase/migrations/20261128160000_supplier_order_snapshots.sql","utf8");
const report=()=>normalizeSupplierReport({source:{origin:"https://grownopticalpedidos.essilorluxottica.com",path:"/consulta"},requested_order:"TEST-001",collected_at:"2026-11-20T12:00:00Z",financial_data_included:false,identity:{"ordem de compra":"TEST-001",cliente:"Loja Fictícia"}},{queryRef:"TEST-001",account:"Loja Fictícia"});
const receive=(data:unknown=report(),id=order)=>db.query("select receive_supplier_snapshot($1,$2::jsonb) as id",[id,JSON.stringify(data)]);
beforeAll(async()=>{
 db=new PGlite();await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values('${user}');create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;create function public.current_app_role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;set test.uid='${user}';set test.role='admin';create table laboratories(id uuid primary key,code text,name text);insert into laboratories values('${user}','LAB_A_DEFINIR','A definir'),('${other}','OTHER','Outro laboratório');create table service_orders(id uuid primary key,laboratory_id uuid references laboratories(id),lens_supplier_ref text,status text,lens_spec jsonb,lens_arrived_at timestamptz,notes text);insert into service_orders values('${order}','${user}','TEST-001','em_montagem','{"od_sphere":"original"}',null,'Preservar'),('${other}','${other}','TEST-001','aguardando_lentes','{}',null,'Preservar outro');`);
 await db.exec(migration());
},30000);
afterAll(async()=>{await db?.close();});
it("aplica estrutura e recebe consulta sem alterar qualquer coluna da OS",async()=>{
 const before=(await db.query("select * from service_orders order by id")).rows;
 await receive();expect((await db.query("select * from service_orders order by id")).rows).toEqual(before);
 expect((await db.query<{n:number}>("select count(*)::int n from supplier_order_snapshots")).rows[0].n).toBe(1);
});
it("é idempotente e mantém consultas anteriores quando dados desaparecem",async()=>{
 await receive();expect((await db.query<{n:number}>("select count(*)::int n from supplier_order_snapshots")).rows[0].n).toBe(1);
 await receive({...report(),collected_at:"2026-11-21T12:00:00Z",supplier_id:"SUPPLIER-TEST"});
 await receive({...report(),collected_at:"2026-11-22T12:00:00Z"});
 expect((await db.query<{n:number}>("select count(*)::int n from supplier_order_snapshots")).rows[0].n).toBe(3);
 expect((await db.query<{data:{supplier_id:string}}>("select data from supplier_order_snapshots where collected_at='2026-11-21T12:00:00Z'")).rows[0].data.supplier_id).toBe("SUPPLIER-TEST");
 await expect(receive({...report(),supplier_id:"DIVERGENTE"})).rejects.toThrow("divergente");
});
it("recusa fornecedor incompatível, vínculo trocado e referência diferente",async()=>{
 await expect(receive(report(),other)).rejects.toThrow("outro laboratório");
 await expect(receive({...report(),query_ref:"TEST-002"})).rejects.toThrow("Ordem de compra");
 await expect(receive({...report(),account:"Outra loja"})).rejects.toThrow("outro vínculo");
});
it("rejeita campos financeiros mesmo em chamada RPC direta",async()=>{
 await expect(receive({...report(),price:100})).rejects.toThrow("não autorizado");
 await expect(receive({...report(),products:[{code:"1",price:"10,00"}]})).rejects.toThrow("não autorizado");
 await expect(receive({...report(),observation:"Preço: R$ 10,00"})).rejects.toThrow("financeiro");
 await expect(receive({...report(),prescription:{OD:{fields:[{source_id:"precoOD",label:"Preço",value:"10,00"}]}}})).rejects.toThrow("não autorizada");
});
it("nega anon, consulta e escrita direta na tabela",async()=>{
 await db.exec("set test.role='consulta'");await expect(receive()).rejects.toThrow("Sem permissão");
 await db.exec("set test.role='admin';set test.uid=''");await expect(receive()).rejects.toThrow("Sem permissão");
 await db.exec(`set test.uid='${user}';set role authenticated`);
 await expect(db.exec("insert into supplier_order_snapshots default values")).rejects.toThrow("permission denied");
 await db.exec("reset role");
});
it("pode reaplicar a migração preservando registros e consultas",async()=>{
 const before=JSON.stringify((await db.query("select * from supplier_order_snapshots order by id")).rows);
 await db.exec(migration());expect(JSON.stringify((await db.query("select * from supplier_order_snapshots order by id")).rows)).toBe(before);
});
