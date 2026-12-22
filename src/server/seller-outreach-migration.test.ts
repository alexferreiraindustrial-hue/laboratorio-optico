import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/20261221120000_seller_outreach.sql", "utf8");
const metrics = readFileSync("supabase/migrations/20261222090000_outreach_metrics.sql", "utf8");
const board = readFileSync("supabase/migrations/20261223090000_outreach_board.sql", "utf8");
const weekly = readFileSync("supabase/migrations/20261224090000_outreach_weekly.sql", "utf8");
const portal = readFileSync("supabase/migrations/20261019180000_stores_portal.sql", "utf8").replace(/\r\n/g, "\n");
const rateHit = portal.slice(portal.indexOf("create or replace function public.portal_rate_hit"), portal.indexOf("create or replace function public.portal_can_see("));
const gil = "00000000-0000-4000-8000-000000000001", bia = "00000000-0000-4000-8000-000000000002", loja = "00000000-0000-4000-8000-000000000009";
const tokenGil = "g".repeat(40), tokenBia = "b".repeat(40), tokenLoja = "l".repeat(40);
const ip = "ip-de-teste-1234567890";
let db: PGlite;

async function call<T>(sql: string, args: unknown[] = []) { return (await db.query<{ v: T }>(`select ${sql} v`, args)).rows[0].v; }
const zap = (i: number) => `55129999900${String(i).padStart(2, "0")}`;
beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
  create role anon;create role authenticated;create schema auth;create schema extensions;create extension pgcrypto schema extensions;
  grant usage on schema extensions to anon,authenticated;
  create function current_app_role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
  create table portal_rate_buckets(bucket text primary key,hits integer,window_start timestamptz);
  create table sellers(id uuid primary key,name text,active boolean default true,access_pin_hash text);
  create table stores(id uuid primary key,trade_name text,active boolean default true);
  create table portal_credentials(id uuid primary key default gen_random_uuid(),subject_type text,store_id uuid,seller_id uuid,token_hash text unique,token_prefix text,revoked_at timestamptz,last_used_at timestamptz);
  create table manager_access(id uuid primary key default gen_random_uuid(),name text,active boolean default true);
  create table manager_sessions(token_hash text,manager_id uuid,expires_at timestamptz);
  create function manager_session_name(p_token text) returns text language sql as $$select m.name from manager_sessions s join manager_access m on m.id=s.manager_id where s.token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex') and s.expires_at>now()$$;
  insert into sellers values('${gil}','Gil',true),('${bia}','Bia',true);
  insert into stores values('${loja}','Loja 5',true);
  insert into portal_credentials(subject_type,seller_id,token_hash,token_prefix) values
    ('seller','${gil}',encode(extensions.digest('${tokenGil}','sha256'),'hex'),'g'),
    ('seller','${bia}',encode(extensions.digest('${tokenBia}','sha256'),'hex'),'b');
  insert into portal_credentials(subject_type,store_id,token_hash,token_prefix) values('store','${loja}',encode(extensions.digest('${tokenLoja}','sha256'),'hex'),'l');
  ${rateHit}`);
  await db.exec(migration);
  await db.exec(metrics);
  await db.exec(board);
  await db.exec(weekly);
}, 30000);

beforeEach(async () => {
  await db.exec("reset role;delete from outreach_events;delete from outreach_uploads;delete from outreach_sales;delete from outreach_goals;delete from outreach_week_goals;delete from outreach_messages;delete from outreach_photos;delete from portal_rate_buckets;update outreach_settings set daily_ideal=9,daily_max=19,gap_seconds=90;");
});
afterAll(async () => { await db?.close(); });

it("planilha e situação não guardam nome nem telefone de cliente", async () => {
  await call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)]);
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenGil, ip, zap(1), "respondeu"]);
  await call("seller_outreach_upload($1,$2,$3,$4,$5,$6)", [tokenGil, ip, 371, 361, 546295, 260]);
  const dump = JSON.stringify((await db.query("select * from outreach_events")).rows) + JSON.stringify((await db.query("select * from outreach_uploads")).rows);
  expect(dump).not.toContain("99999001");
  expect(dump).not.toContain("CLIENTE");
  const columns = (await db.query<{ column_name: string }>("select column_name from information_schema.columns where table_name in ('outreach_events','outreach_uploads')")).rows.map((row) => row.column_name);
  expect(columns).not.toContain("name");
  expect(columns).not.toContain("phone");
});

it("cada vendedora só vê os próprios contatos, e a loja não entra", async () => {
  await call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)]);
  const gilState = await call<{ contacts: Record<string, { status: string }>; settings: { daily_max: number } }>("seller_outreach_state($1,$2,$3)", [tokenGil, ip, [zap(1), zap(2)]]);
  expect(Object.keys(gilState.contacts)).toEqual([zap(1)]);
  expect(gilState.contacts[zap(1)].status).toBe("avisado");
  expect(gilState.settings.daily_max).toBe(19);
  const biaState = await call<{ contacts: Record<string, unknown> }>("seller_outreach_state($1,$2,$3)", [tokenBia, ip, [zap(1)]]);
  expect(biaState.contacts).toEqual({});
  await expect(call("seller_outreach_state($1,$2,$3)", [tokenLoja, ip, []])).rejects.toThrow("não é de um vendedor");
  await expect(call("seller_outreach_state($1,$2,$3)", ["x".repeat(40), ip, []])).rejects.toThrow("Link inválido");
  await expect(call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, "123"])).rejects.toThrow("WhatsApp inválido");
});

it("tabelas fechadas para acesso direto", async () => {
  await db.exec("set role anon");
  await expect(db.query("select * from outreach_events")).rejects.toThrow();
  await expect(db.query("select * from outreach_secret")).rejects.toThrow();
  await db.exec("reset role");
});

it("conta os envios do dia e trava no máximo", async () => {
  await db.exec("update outreach_settings set daily_ideal=1,daily_max=2,gap_seconds=30");
  expect((await call<{ sent_today: number }>("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(0)])).sent_today).toBe(1);
  await expect(call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)])).rejects.toThrow("Espere um pouco");
  await db.exec("update outreach_events set created_at=now()-interval '5 minutes'");
  expect((await call<{ sent_today: number }>("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)])).sent_today).toBe(2);
  await db.exec("update outreach_events set created_at=now()-interval '5 minutes'");
  await expect(call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(2)])).rejects.toThrow("Limite de 2");
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenGil, ip, zap(3), "naoquer"]);
  await db.exec("update outreach_settings set daily_max=19");
  await expect(call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(3)])).rejects.toThrow("não receber");
});

it("dono vê o resumo de todas e muda a campanha; outros papéis não", async () => {
  await call("seller_outreach_upload($1,$2,$3,$4,$5,$6)", [tokenGil, ip, 3, 3, 330, 1]);
  await call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)]);
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenGil, ip, zap(1), "vaivir"]);
  await db.exec("set test.role='admin'");
  await call("outreach_settings_save($1,$2,$3,$4,$5,$6)", ["promo", "lentes com 20% de desconto", "Gold Finger", 9, 19, 90]);
  const data = await call<{ settings: { campaign: string; promo: string }; sellers: Record<string, unknown>[] }>("outreach_overview()");
  expect(data.settings).toMatchObject({ campaign: "promo", promo: "lentes com 20% de desconto" });
  expect(data.sellers).toEqual([expect.objectContaining({ name: "Gil", customers: 3, whatsapp: 3, stopped: 1, contacted: 1, answered: 1, coming: 1 })]);
  await expect(call("outreach_settings_save($1,$2,$3,$4,$5,$6)", ["promo", "", "", 9, 30, 90])).rejects.toThrow("máximo 19");
  await db.exec("set test.role='operador'");
  await expect(call("outreach_overview()")).rejects.toThrow("Apenas gestor");
  await db.exec("set test.role=''");
  expect(await call("manager_outreach_overview($1)", ["sem-sessao"])).toBeNull();
});
it("ao trocar a planilha, a vendedora vê as datas em que já mandou mensagem", async () => {
  await call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)]);
  await db.exec("update outreach_events set day=day-10, created_at=created_at-interval '10 days'");
  await call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)]);
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenGil, ip, zap(1), "respondeu"]);
  // Planilha nova (com outros clientes junto): o histórico volta pelo telefone.
  const state = await call<{ contacts: Record<string, { status: string; status_day: string; last_sent: string; sent_days: string[] }> }>(
    "seller_outreach_state($1,$2,$3)", [tokenGil, ip, [zap(5), zap(1), zap(6)]]);
  expect(Object.keys(state.contacts)).toEqual([zap(1)]);
  const today = (await db.query<{ d: string }>("select outreach_today()::text d")).rows[0].d;
  const before = (await db.query<{ d: string }>("select (outreach_today()-10)::text d")).rows[0].d;
  expect(state.contacts[zap(1)]).toEqual({ status: "respondeu", status_day: today, last_sent: today, sent_days: [before, today] });
});

it("métricas do período por vendedora, sem dados de cliente", async () => {
  await db.exec("update outreach_settings set daily_ideal=2");
  // Gil: 1 cliente avisado há 40 dias e de novo hoje, mais 2 clientes novos hoje.
  await call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)]);
  await db.exec("update outreach_events set day=day-40, created_at=created_at-interval '40 days'");
  for (const i of [1, 2, 3]) {
    await call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(i)]);
    await db.exec("update outreach_events set created_at=created_at-interval '5 minutes'");
  }
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenGil, ip, zap(2), "respondeu"]);
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenGil, ip, zap(3), "comprou"]);
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenBia, ip, zap(9), "naoquer"]);
  await db.exec("set test.role='gestor'");
  const from = (await db.query<{ d: string }>("select (outreach_today()-6)::text d")).rows[0].d;
  const report = await call<{ sellers: unknown[]; period: { from: string; days: number; sellers: Record<string, unknown>[] } }>("outreach_report($1::date)", [from]);
  expect(report.sellers).toHaveLength(2);
  expect(report.period).toMatchObject({ from, days: 7 });
  expect(report.period.sellers).toEqual([
    expect.objectContaining({ name: "Bia", sent: 0, reached: 0, answered: 1, reached_answered: 0, optout: 1 }),
    expect.objectContaining({ name: "Gil", sent: 3, reached: 3, repeated: 1, active_days: 1, goal_days: 1, answered: 2, reached_answered: 2, coming: 1, bought: 1, reached_bought: 1, optout: 0 }),
  ]);
  const all = await call<{ period: { sellers: { name: string; sent: number }[] } }>("outreach_report($1::date)", ["2000-01-01"]);
  expect(all.period.sellers.find((row) => row.name === "Gil")?.sent).toBe(4);
  expect(JSON.stringify(all)).not.toContain("9999900");
  await db.exec("set test.role='operador'");
  await expect(call("outreach_report($1::date)", [from])).rejects.toThrow("Apenas gestor");
  await db.exec("set test.role=''");
  expect(await call("manager_outreach_report($1,$2::date)", ["sem-sessao", from])).toBeNull();
  await db.exec("set role anon");
  await expect(db.query("select outreach_period(current_date)")).rejects.toThrow();
  await expect(db.query("select outreach_report(current_date)")).rejects.toThrow();
  await db.exec("reset role");
});

type Me = { photo: string | null; goal: { otica: number | null; joia: number | null }; month: Record<string, number>; sales: { id: string; amount: number }[] };

it("venda guarda valor e tipo, sem ligação com o cliente, e a própria vendedora corrige", async () => {
  const sale = (token: string, phone: string, kind: string, amount: number, previous: number | null) =>
    call<Me>("seller_outreach_sale($1,$2,$3,$4,$5,$6)", [token, ip, phone, kind, amount, previous]);
  await sale(tokenGil, zap(1), "otica", 1200, 1000);
  const me = await sale(tokenGil, zap(2), "joia", 500.5, null);
  expect(me.month).toEqual({ count: 2, otica: 1200, joia: 500.5, compared: 1200, previous: 1000 });
  const columns = (await db.query<{ c: string }>("select column_name c from information_schema.columns where table_name='outreach_sales'")).rows.map((row) => row.c).sort();
  expect(columns).toEqual(["amount", "day", "id", "kind", "previous", "seller_id"]);
  await expect(call("seller_outreach_sale_delete($1,$2,$3)", [tokenBia, ip, me.sales[0].id])).rejects.toThrow("não encontrada");
  const after = await call<Me>("seller_outreach_sale_delete($1,$2,$3)", [tokenGil, ip, me.sales.find((row) => row.amount === 500.5)!.id]);
  expect(after.month).toMatchObject({ count: 1, joia: 0 });
  await expect(sale(tokenGil, zap(3), "relogio", 10, null)).rejects.toThrow("ótica ou joia");
  await expect(sale(tokenGil, zap(3), "joia", 0, null)).rejects.toThrow("inválido");
  await expect(sale(tokenLoja, zap(3), "joia", 10, null)).rejects.toThrow("não é de um vendedor");
});

it("gerente e dono definem metas e fotos; vendedora e visitante não", async () => {
  const gerente = "m".repeat(40);
  await db.exec(`delete from manager_sessions;delete from manager_access;insert into manager_access(id,name) values('${loja}','Gerente');
    insert into manager_sessions values(encode(extensions.digest('${gerente}','sha256'),'hex'),'${loja}',now()+interval '1 day')`);
  await db.exec("set test.role='';set role anon");
  await call("outreach_goal_save($1,$2,$3,$4)", [gerente, gil, 20000, 0]);
  await call("outreach_photo_save($1,$2,$3)", [gerente, gil, "data:image/jpeg;base64,QUJD"]);
  await expect(call("outreach_photo_save($1,$2,$3)", [gerente, gil, "data:image/svg+xml;base64,QUJD"])).rejects.toThrow("Foto inválida");
  await expect(call("outreach_goal_save($1,$2,$3,$4)", [tokenGil, gil, 1, 1])).rejects.toThrow("Apenas a gestão");
  await expect(call("outreach_goal_save($1,$2,$3,$4)", [null, gil, 1, 1])).rejects.toThrow("Apenas a gestão");
  await expect(db.query("select * from outreach_photos")).rejects.toThrow();
  await expect(db.query("select outreach_board(current_date)")).rejects.toThrow();
  await expect(db.query("select outreach_recent_year_save(2026)")).rejects.toThrow();
  const me = await call<Me>("seller_outreach_me($1,$2)", [tokenGil, ip]);
  expect(me.goal).toEqual({ otica: 20000, joia: null });
  expect(me.photo).toContain("QUJD");
  await db.exec("reset role");
  // A meta vale nas semanas seguintes até ser trocada.
  await db.exec("update outreach_week_goals set week=week-14");
  expect((await call<Me>("seller_outreach_me($1,$2)", [tokenGil, ip])).goal.otica).toBe(20000);
});

it("quadro da gestão: ritmo, potencial da planilha e correção de toque errado", async () => {
  await call("seller_outreach_summary($1,$2,$3)", [tokenGil, ip, JSON.stringify({ customers: 10, whatsapp: 9, total: 9000, stopped: 4, recent_customers: 3, recent_total: 3000,
    potential_customers: 6, potential_total: 4200, by_year: { 2025: { customers: 2, total: 800 }, 2026: { customers: 3, total: 3000 }, MARIA: { customers: 1, total: 1 }, 2024: "x" } })]);
  await call("seller_outreach_sent($1,$2,$3)", [tokenGil, ip, zap(1)]);
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenGil, ip, zap(1), "comprou"]);
  await db.exec("update outreach_events set created_at=created_at-interval '1 minute'");
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenGil, ip, zap(1), "respondeu"]);
  await db.exec("set test.role='admin'");
  const data = await call<{ period: { sellers: Record<string, number>[] }; board: { sellers: Record<string, unknown>[] } }>("outreach_report(null)");
  expect(data.period.sellers[0]).toMatchObject({ answered: 1, bought: 0 });
  const today = (await db.query<{ d: string }>("select outreach_today()::text d")).rows[0].d;
  expect(data.board.sellers).toEqual([expect.objectContaining({ name: "Gil", started: true, talking: 1, waiting: 0, daily: { [today]: { sent: 1, answered: 1 } },
    sheet: { recent_customers: 3, recent_total: 3000, potential_customers: 6, potential_total: 4200, by_year: { 2025: { customers: 2, total: 800 }, 2026: { customers: 3, total: 3000 } } } })]);
  await db.exec("set test.role=''");
});

it("mensagem guarda nome, hora e texto sem telefone, só para a gestão e por 30 dias", async () => {
  const gerente = "n".repeat(40);
  await db.exec(`delete from manager_sessions;delete from manager_access;insert into manager_access(id,name) values('${loja}','Gerente');
    insert into manager_sessions values(encode(extensions.digest('${gerente}','sha256'),'hex'),'${loja}',now()+interval '1 day')`);
  const send = (i: number, name: string) => call<{ sent_today: number }>("seller_outreach_sent_message($1,$2,$3,$4,$5)", [tokenGil, ip, zap(i), name, `Oi ${name}, tudo bem?`]);
  await db.exec("set role anon");
  expect((await send(1, "MARIA TESTE")).sent_today).toBe(1);
  // As travas do envio continuam valendo, e o que foi barrado não entra na lista.
  await expect(send(2, "JOANA TESTE")).rejects.toThrow("Espere um pouco");
  await call("seller_outreach_status($1,$2,$3,$4)", [tokenGil, ip, zap(1), "respondeu"]);
  type Row = { customer: string; message: string; seller: string; status: string; at: string };
  const rows = await call<Row[]>("outreach_messages_list($1,$2)", [gerente, null]);
  expect(rows).toEqual([expect.objectContaining({ customer: "MARIA TESTE", message: "Oi MARIA TESTE, tudo bem?", seller: "Gil", status: "respondeu" })]);
  expect(JSON.stringify(rows)).not.toContain(zap(1));
  await expect(call("outreach_messages_list($1,$2)", [tokenGil, null])).rejects.toThrow("Apenas a gestão");
  await expect(call("outreach_messages_list($1,$2)", [null, null])).rejects.toThrow("Apenas a gestão");
  await expect(db.query("select * from outreach_messages")).rejects.toThrow();
  await db.exec("reset role;update outreach_messages set created_at=now()-interval '31 days'");
  await call("outreach_messages_list($1,$2)", [gerente, "2026-01-01"]);
  expect((await db.query("select 1 from outreach_messages")).rows).toHaveLength(0);
});

it("quadro separa a semana atual da passada", async () => {
  await db.exec(`insert into outreach_uploads(seller_id,day) values('${gil}',current_date);
    insert into outreach_week_goals(seller_id,week,otica) values('${gil}',outreach_week()-7,1000),('${gil}',outreach_week(),2000);
    insert into outreach_sales(seller_id,kind,amount,day) values('${gil}','otica',300,outreach_week()),('${gil}','joia',70,outreach_week()-1),('${gil}','otica',50,outreach_week()-8)`);
  const data = await call<{ sellers: Record<string, unknown>[] }>("outreach_board(null)");
  expect(data.sellers[0]).toMatchObject({ goal: { otica: 2000 }, last_goal: { otica: 1000 }, week: { otica: 300, joia: 0 }, last_week: { otica: 0, joia: 70, count: 1 } });
});
