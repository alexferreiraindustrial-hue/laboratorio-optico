import { describe, expect, it } from "vitest";
import { countsLabTime, labTimeLabel, validateAssistance } from "./assistance";
import { lensProgress } from "./lens-progress";
import { countStages, dueGroup, filterManagerOrders, managerFilters, managerLate, managerQuery, managerStage } from "./manager";

const past = "2026-12-10T12:00:00Z", now = new Date("2026-12-17T15:00:00Z");
const row = (over: object) => ({ seller_id: "a", seller_name: "Ana", status: "aguardando_lentes", number: "1", client_name: "Cliente", external_order_id: null, due_at: past, ...over });

describe("painel da gerente", () => {
  const waiting = row({ frame_state: "vta", lens_arrived_at: past });
  it("lente na gaveta esperando a armação conta como pronta e nunca como atrasada", () => {
    expect(managerStage(waiting)).toBe("cliente");
    expect(managerLate(waiting, now)).toBe(false);
    expect(dueGroup(waiting, now)).toBeNull();
    expect(countStages([waiting, row({ status: "pronto" }), row({})])).toMatchObject({ total: 3, production: 1, ready: 2, late: 1 });
    expect(filterManagerOrders([waiting, row({})], { etapa: "prontas" })).toEqual([waiting]);
  });
  it("não existe fila: lente que chegou já está na montagem", () => expect(managerStage(row({ status: "aguardando_montagem" }))).toBe("bancada"));
  it("lente expedida passa para a caminho e deixa de ser quando chega", () => {
    const lab = { stage: "EXPEDIÇÃO", dispatched_at: "16/12/2026" };
    expect(managerStage(row({ lab }))).toBe("percurso");
    expect(managerStage(row({ lab, lens_arrived_at: past }))).toBe("lentes");
  });
  it("o modo lista continua no endereço ao trocar de filtro", () => {
    expect(managerQuery({ ...managerFilters({ modo: "lista", ver: "prazos" }), v: "a" })).toBe("?ver=prazos&modo=lista&v=a");
    expect(managerQuery({ modo: undefined })).toBe("");
  });
  it("separa por prazo no horário de Brasília", () => {
    const group = (due_at: string | null) => dueGroup(row({ due_at }), now);
    expect([group(past), group("2026-12-18T02:00:00Z"), group("2026-12-18T04:00:00Z"), group("2026-12-22T12:00:00Z"), group("2027-01-10T12:00:00Z"), group(null)])
      .toEqual(["atrasadas", "hoje", "amanha", "semana", "depois", "sem_prazo"]);
  });
});

describe("andamento da lente no laboratório", () => {
  it("usa as etapas registradas pelos laboratórios, em ordem", () => {
    const steps = ["Entrada na empresa", "Aprovado financeiro", "Enviado para o calculo siou", "Inicio separacao estoque", "Termino separação estoque", "Inicio digital 3", "Termino digital 2", "Inicio coating", "Termino coating", "Forno", "Termino tratamento ar", "Expedicao"];
    const values = steps.map((step) => lensProgress({ step })!.percent!);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(values.at(-1)).toBe(100);
    const zeiss = ["Pedido realizado", "Impressão", "Em produção na Alemanha", "Surfaçagem", "Antirrisco", "Em distribuição para a Filial", "Pedido pronto para entrega"].map((stage) => lensProgress({ stage })!.percent!);
    expect(zeiss).toEqual([10, 20, 40, 55, 65, 90, 100]);
  });
  it("expedida fica em percurso; etapa nova aparece sem percentual inventado", () => {
    expect(lensProgress({ stage: "EXPEDIÇÃO", step: "Faturamento de pedidos", dispatched_at: "16/12" })).toMatchObject({ percent: 100, transit: true });
    expect(lensProgress({ stage: "Pedido pronto para entrega" })).toMatchObject({ label: "Lente pronta", transit: false });
    expect(lensProgress({ stage: "Etapa nova" })).toMatchObject({ percent: null, label: "Etapa nova" });
    expect(lensProgress({ stage: "DIGITAL 1", step: "Etapa nova" })).toMatchObject({ percent: 55, label: "DIGITAL 1" });
    expect(lensProgress(null)).toBeNull();
  });
});

describe("assistência", () => {
  it("mostra o tempo no laboratório e não trava a assistência por falta de texto", () => {
    expect(labTimeLabel("2026-12-14T14:00:00Z", null, now)).toBe("No laboratório há 3 dias");
    expect(labTimeLabel("2026-12-14T14:00:00Z", "2026-12-15T15:00:00Z", now)).toBe("Ficou 1 dia no laboratório");
    expect(countsLabTime({ assistance_kind: "garantia", due_at: past })).toBe(false);
    const base = { kind: "ar_craquelado", description: "", clientName: "Maria", oldNumber: "", newNumber: "", needsLenses: true, medical: false };
    expect(validateAssistance(base)).toBeNull();
    expect(validateAssistance({ ...base, kind: "outro" })).toBeNull();
    expect(validateAssistance({ ...base, clientName: "", newNumber: "9001" })).toBeNull();
    expect(validateAssistance({ ...base, clientName: "" })).toContain("cliente");
  });
});
