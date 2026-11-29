import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,expect,it} from 'vitest';
const migration=readFileSync('supabase/migrations/20261129160000_seller_portal_tracking.sql','utf8');
let db:PGlite;
const owned='00000000-0000-4000-8000-000000000001', other='00000000-0000-4000-8000-000000000002';
beforeEach(async()=>{
 db=new PGlite();
 await db.exec(`create table portal_credentials(id int);
 create table sellers(id uuid,name text);create table stores(id uuid,trade_name text);create table laboratories(id uuid,name text);
 create table service_orders(id uuid primary key,number text,client_name text,external_order_id text,seller_id uuid,store_id uuid,laboratory_id uuid,entered_at timestamptz,due_at timestamptz,status text,service_description text,priority text,lens_supplier_ref text,lens_expected_at timestamptz,lens_arrived_at timestamptz,frame_state text,lens_spec jsonb,audit_off_at timestamptz);
 create table order_status_history(order_id uuid,from_status text,to_status text,created_at timestamptz);
 create table order_chat_messages(id uuid,order_id uuid,author_kind text,author_label text,body text,created_at timestamptz);
 create table order_messages(id uuid,order_id uuid,sender_kind text,sender_label text,body text,status text,created_at timestamptz,reply_body text,replied_at timestamptz);
 create function portal_credential(text,text) returns portal_credentials language plpgsql as $$begin if $1<>'authorized' then raise exception 'Acesso inválido';end if;return row(1)::portal_credentials;end;$$;
 create function portal_can_see(portal_credentials,service_orders) returns boolean language sql as $$select $2.id='${owned}'::uuid$$;
 insert into service_orders(id,number,client_name,status,lens_expected_at,lens_spec) values('${owned}','DEMO-1','Cliente fictício','aguardando_lentes','2026-12-01T15:00:00Z','{"od_sphere":"-2.25","addition":"+1.50","price":999,"private_notes":"hidden"}'),('${other}','DEMO-2','Outro cliente','em_montagem',null,'{}');`);
 await db.exec(migration);
});
afterEach(async()=>{await db.close();});
async function detail(token='authorized',id=owned){return (await db.query<{data:Record<string,unknown>}>('select portal_order_detail($1,$2,$3) data',[token,'test',id])).rows[0].data;}
it('mantém o escopo do token, nega outra OS e esconde serviço em off',async()=>{
 await expect(detail('invalid')).rejects.toThrow('inválido');await expect(detail('authorized',other)).rejects.toThrow('não encontrada');
 await db.exec(`update service_orders set audit_off_at=now() where id='${owned}'`);await expect(detail()).rejects.toThrow('não encontrada');
});
it('expõe previsão opcional e receita por lista permitida sem valores extras',async()=>{
 const data=await detail();expect(String(data.lens_expected_at)).toContain('2026-12-01');expect(data.lens_arrived_at).toBeNull();
 expect(data.lens_spec).toEqual({od_sphere:'-2.25',addition:'+1.50'});expect(JSON.stringify(data)).not.toContain('999');expect(JSON.stringify(data)).not.toContain('hidden');
});
it('mantém respostas e histórico e reaplica sem alterar nenhuma OS',async()=>{
 await db.exec(`insert into order_messages(order_id,sender_label,body,reply_body,status) values('${owned}','Ana','Confirmar prazo','Previsão registrada','respondido')`);
 await db.exec(`insert into order_chat_messages(order_id,author_kind,author_label,body,created_at) values('${owned}','lab','Laboratório','Resposta do chat','2026-11-29T12:00:00Z')`);
 const before=(await db.query('select to_jsonb(o) row from service_orders o order by id')).rows;
 await db.exec(migration);expect((await db.query('select to_jsonb(o) row from service_orders o order by id')).rows).toEqual(before);
 const data=await detail();expect((data.messages as {reply_body:string}[]).some(m=>m.reply_body==='Previsão registrada')).toBe(true);expect((data.messages as {body:string}[]).some(m=>m.body==='Resposta do chat')).toBe(true);
});
