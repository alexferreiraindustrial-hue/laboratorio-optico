import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const sql = (name: string) => read(`supabase/migrations/${name}.sql`);
const migration = sql("20261228120000_marketing_access");
const portal = sql("20261019180000_stores_portal");
const access = sql("20261217190000_manager_access");
const rateHit = portal.slice(portal.indexOf("create or replace function public.portal_rate_hit"), portal.indexOf("create or replace function public.portal_can_see("));
const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [ana, bia, mkt] = [uuid(1), uuid(2), uuid(3)];
const store = "2c6cbd9e-7996-4a95-8ce9-bc2cbdc655e3", vanessa = "21013689-873a-4078-9c60-267d793f9c45";
const tokenAna = "a".repeat(40), tokenBia = "b".repeat(40), tokenVanessa = "v".repeat(40);
const ip = "ip-de-teste-1234567890", password = "senha-ficticia-1";
const phone = (n: number) => `551299999000${n}`;
type Row = { code: string; name: string; date: string; owner: string | null; handler: string | null; mine: boolean; sent: string | null; phone: string | null; contacted: { by: string } | null };
type Board = { rows: Row[]; team: { name: string }[] | null; calendar: { people: unknown[] | null }[]; seller: string | null };
type State = { contacts: Record<string, unknown>; marks: Record<string, { by: string; kind: string; status: string | null }[]> };
let db: PGlite, token = "";

async function call<T>(text: string, args: unknown[] = []) { return (await db.query<{ v: T }>(`select ${text} v`, args)).rows[0].v; }
const board = (key: string, action = "read", code = "", date: string | null = null, mode = "seller") => call<Board>("birthday_board($1,$2,$3,$4,$5,$6)", [mode, key, ip, action, code, date]);
const state = (key: string, phones: string[]) => call<State>("seller_outreach_state($1,$2,$3)", [key, ip, phones]);
const send = (key: string, to: string) => call("seller_outreach_sent_message($1,$2,$3,'Cliente Fictício','Olá')", [key, ip, to]);

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
  create role anon;create role authenticated;create schema auth;create schema extensions;create extension pgcrypto schema extensions;
  grant usage on schema extensions to anon,authenticated;
  create function auth.uid() returns uuid language sql as $$select null::uuid$$;
  create function current_app_role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
  create table portal_rate_buckets(bucket text primary key,hits integer,window_start timestamptz);
  create table sellers(id uuid primary key,name text,active boolean default true,access_pin_hash text);
  create table stores(id uuid primary key,trade_name text,active boolean default true);
  create table seller_stores(seller_id uuid,store_id uuid);
  create table portal_credentials(id uuid primary key default gen_random_uuid(),subject_type text,store_id uuid,seller_id uuid,token_hash text unique,token_prefix text,revoked_at timestamptz,last_used_at timestamptz);
  create table laboratories(id uuid primary key,name text);
  create table service_orders(id uuid primary key,number text,client_name text,external_order_id text,seller_id uuid,store_id uuid,laboratory_id uuid,entered_at timestamptz,due_at timestamptz,status text,service_description text,priority text,lens_supplier_ref text,lens_expected_at timestamptz,lens_arrived_at timestamptz,frame_state text,audit_off_at timestamptz,medical_review_required boolean,medical_review_approved_at timestamptz,assistance_kind text,assistance_origin_order_id uuid,followup_reason text,followup_note text,followup_since timestamptz);
  create table order_status_history(order_id uuid,from_status text,to_status text,created_at timestamptz);
  create table supplier_order_snapshots(order_id uuid,data jsonb,collected_at timestamptz);
  create function portal_supplier_summary(uuid) returns jsonb language sql as $$select null::jsonb$$;
  insert into sellers values('${ana}','Ana',true,'x'),('${bia}','Bia',true,'x'),('${mkt}','Marketing Gold Finger',true,null);
  insert into stores values('${store}','Loja 5',true);
  insert into seller_stores select id,'${store}' from sellers;
  insert into portal_credentials(subject_type,seller_id,token_hash,token_prefix) values
    ('seller','${ana}',encode(extensions.digest('${tokenAna}','sha256'),'hex'),'a'),('seller','${bia}',encode(extensions.digest('${tokenBia}','sha256'),'hex'),'b');
  ${rateHit}`);
  for (const part of [access, sql("20261221120000_seller_outreach"), sql("20261222090000_outreach_metrics"), sql("20261223090000_outreach_board"), sql("20261224090000_outreach_weekly"), read("src/server/fixtures/birthday-live.sql")]) await db.exec(part);
  await db.exec(`insert into birthday_roster values('${ana}',false),('${bia}',false),('${mkt}',true);
  insert into manager_access(id,name,login,password_hash) values('${vanessa}','Vanessa','vanessa','x');
  insert into manager_sessions values(encode(extensions.digest('${tokenVanessa}','sha256'),'hex'),'${vanessa}',now()+interval '1 day');`);
  await db.exec(migration);
  await db.exec(migration); // aplicar duas vezes não muda nada
}, 60000);

beforeEach(async () => {
  await db.exec(`reset role;set test.role='admin';delete from outreach_events;delete from outreach_messages;delete from birthday_contacts;delete from birthday_people;delete from portal_rate_buckets;delete from manager_access where id<>'${vanessa}';
  insert into birthday_people(code,name,month,day,phone) select 'C'||n,'Cliente '||n,extract(month from outreach_today()),extract(day from outreach_today()),'551299999000'||n from generate_series(1,4) n;
  select save_marketing_access('Júlia','marketing','${password}');set test.role='';`);
  token = (await call<{ token: string }>("manager_login('marketing',$1,$2)", [password, ip])).token;
});
afterAll(async () => { await db?.close(); });

it("só dono ou gestor cria o acesso, sem tomar o login da gerente", async () => {
  await expect(db.query("select save_marketing_access('X','outro',$1)", [password])).rejects.toThrow("Apenas administrador");
  await db.exec("set test.role='admin'");
  await expect(db.query("select save_marketing_access('X','Vanessa',$1)", [password])).rejects.toThrow("já é da gerente");
  expect((await db.query("select login,marketing from list_manager_access()")).rows).toEqual([{ login: "marketing", marketing: true }, { login: "vanessa", marketing: false }]);
  expect(await call("manager_role($1)", [token])).toEqual({ name: "Júlia", marketing: true });
  expect(await call("manager_role($1)", [tokenVanessa])).toEqual({ name: "Vanessa", marketing: false });
  expect(await call("manager_role('invalido')")).toBeNull();
});

it("marketing vê o que a gerente vê, mas não muda meta nem foto; a gerente não envia", async () => {
  await send(tokenAna, phone(1));
  const report = await call<{ birthdays: unknown[] }>("manager_outreach_report($1,null)", [token]);
  expect(report.birthdays).toHaveLength(3);
  expect(await call("outreach_messages_list($1,null)", [token])).toMatchObject([{ seller: "Ana", customer: "Cliente Fictício" }]);
  await expect(call("outreach_goal_save($1,$2,100,100)", [token, ana])).rejects.toThrow("Apenas a gestão");
  await expect(call("outreach_photo_save($1,$2,null)", [token, ana])).rejects.toThrow("Apenas a gestão");
  await call("outreach_goal_save($1,$2,100,100)", [tokenVanessa, ana]);
  await expect(send(tokenVanessa, phone(2))).rejects.toThrow();
  await expect(board(token, "read", "", null, "manager")).rejects.toThrow("Sem acesso");
});

it("pós-venda: o envio do marketing vira etiqueta só para quem tem o cliente", async () => {
  await send(token, phone(1));
  const seen = await state(tokenAna, [phone(1), phone(2)]);
  expect(seen.marks).toEqual({ [phone(1)]: [expect.objectContaining({ by: "Marketing Gold Finger", kind: "posvenda" })] });
  expect(seen.contacts).toEqual({});
  expect((await state(tokenBia, [phone(2)])).marks).toEqual({});
  // Uma vendedora não vê os envios da outra; o marketing vê os de todas.
  await send(tokenBia, phone(3));
  expect((await state(tokenAna, [phone(3)])).marks).toEqual({});
  expect((await state(token, [phone(3)])).marks[phone(3)]).toMatchObject([{ by: "Bia" }]);
  expect(await call("outreach_messages_list($1,null)", [tokenVanessa])).toHaveLength(2);
});

it("aniversário: marketing vê a quem está direcionado, atende e a vendedora vê que já foi", async () => {
  const before = await board(token);
  expect(before.rows).toHaveLength(4);
  expect(new Set(before.rows.map((row) => row.owner))).toEqual(new Set(["Ana", "Bia"]));
  expect(before.team).toHaveLength(3);
  expect(before.calendar[0].people).toHaveLength(4);
  expect(before.rows.every((row) => row.phone === null)).toBe(true);
  const target = before.rows.find((row) => row.owner === "Ana")!;
  const mine = (await board(token, "take", target.code, target.date)).rows.find((row) => row.code === target.code)!;
  expect(mine).toMatchObject({ mine: true, handler: "Marketing Gold Finger" });
  expect(mine.phone).toMatch(/^55/);
  await expect(board(tokenAna, "take", target.code, target.date)).rejects.toThrow("Lista alterada");
  await board(token, "sent", target.code, target.date);
  const ofAna = await board(tokenAna);
  expect(ofAna.rows.find((row) => row.code === target.code)).toMatchObject({ handler: "Marketing Gold Finger", owner: "Ana", sent: expect.any(String) });
  expect(ofAna.team).toBeNull();
  expect(ofAna.calendar[0].people).toBeNull();
  expect((await state(tokenBia, [mine.phone!])).marks[mine.phone!]).toMatchObject([{ kind: "aniversario" }]);
  for (const action of ["pause", "import"]) await expect(board(token, action, ana)).rejects.toThrow();
});

it("aniversariante que já recebeu pós-venda do marketing aparece avisado", async () => {
  await send(token, phone(1));
  await send(tokenBia, phone(2));
  const rows = [...(await board(tokenAna)).rows, ...(await board(tokenBia)).rows];
  expect(rows.find((row) => row.code === "C1")?.contacted).toMatchObject({ by: "Marketing Gold Finger" });
  expect(rows.find((row) => row.code === "C2")?.contacted).toBeNull();
  expect((await board(token)).rows.find((row) => row.code === "C2")?.contacted).toMatchObject({ by: "Bia" });
});

it("quem pediu para não receber fica bloqueado dos dois lados", async () => {
  await call("seller_outreach_status($1,$2,$3,'naoquer')", [token, ip, phone(1)]);
  await expect(send(tokenAna, phone(1))).rejects.toThrow("pediu para não receber");
  await call("seller_outreach_status($1,$2,$3,'naoquer')", [tokenBia, ip, phone(2)]);
  await expect(send(token, phone(2))).rejects.toThrow("pediu para não receber");
  await send(tokenAna, phone(2)); // entre vendedoras continua como antes
});

it("acesso desativado para na hora e as funções internas não ficam abertas", async () => {
  const id = await call<string>("(select id from manager_access where login='marketing')");
  await db.exec("set test.role='admin'");
  await call("set_manager_access_active($1,false)", [id]);
  await expect(send(token, phone(1))).rejects.toThrow();
  await db.exec("set role anon");
  for (const fn of ["marketing_seller('x')", `outreach_marks('${ana}','{}')`, "save_marketing_access('a','b','c')", "list_manager_access()"]) await expect(db.query(`select ${fn}`)).rejects.toThrow("permission denied");
  await db.exec("reset role");
});
