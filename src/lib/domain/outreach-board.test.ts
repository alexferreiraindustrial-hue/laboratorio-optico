import { describe, expect, it } from "vitest";
import { EMPTY_SALES, boardInsights, goalText, properName, weekDays, weekPace, parseMoney, projection, rhythmOf, sellerStory, sheetTotals, upliftOf, type BoardSeller } from "./outreach-board";

const seller = (change: Partial<BoardSeller>): BoardSeller => ({
  id: "1", name: "Gil", started: true, photo: null, goal: { otica: null, joia: null }, last_goal: { otica: null, joia: null }, week: EMPTY_SALES, last_week: EMPTY_SALES, month: EMPTY_SALES, period: EMPTY_SALES,
  daily: {}, waiting: 0, talking: 0, coming: 0, sheet: null, ...change,
});

describe("acompanhamento das vendedoras", () => {
  it("só conta como recente quem comprou em 2026; o resto com WhatsApp vira potencial", () => {
    const totals = sheetTotals([
      { buys: { 2025: 500, 2026: 1000 }, total: 1500, last_year: 2026, whatsapp: "5512999990001" },
      { buys: { 2025: 800 }, total: 800, last_year: 2025, whatsapp: "5512999990002" },
      { buys: { 2022: 600, 2023: 200 }, total: 800, last_year: 2023, whatsapp: "5512999990003" },
      { buys: { 2023: 900 }, total: 900, last_year: 2023, whatsapp: null },
      { buys: {}, total: 0, last_year: null, whatsapp: "5512999990004" },
    ], 2026);
    expect(totals).toMatchObject({ recent_customers: 1, recent_total: 1000, potential_customers: 2, potential_total: 1200 });
    expect(totals.by_year[2025]).toEqual({ customers: 2, total: 1300 });
    expect(projection(totals, 50)).toEqual({ customers: 1, extra: 600, rise: 60 });
    expect(projection({ ...totals, recent_total: 0 }, 50).rise).toBeNull();
  });

  it("compara a venda com o que o cliente costumava gastar", () => {
    expect(upliftOf({ compared: 1200, previous: 1000 })).toBe(20);
    expect(upliftOf(EMPTY_SALES)).toBeNull();
  });

  it("ritmo não conta domingo", () => {
    // 2026-12-19 é sábado, 21 é segunda.
    expect(rhythmOf(seller({ daily: { "2026-12-19": { sent: 3, answered: 0 } } }), "2026-12-21", 9).key).toBe("ritmo");
    expect(rhythmOf(seller({ daily: { "2026-12-17": { sent: 3, answered: 0 } } }), "2026-12-21", 9)).toMatchObject({ key: "parada", idle: 3 });
    expect(rhythmOf(seller({ daily: { "2026-12-21": { sent: 9, answered: 0 } } }), "2026-12-21", 9).key).toBe("meta");
    expect(rhythmOf(seller({ started: false }), "2026-12-21", 9).key).toBe("inicio");
  });

  it("escreve o que se passa e avisa a gestão", () => {
    const gil = seller({ daily: { "2026-12-21": { sent: 5, answered: 1 } }, talking: 1, goal: { otica: 1000, joia: 2000 }, week: { ...EMPTY_SALES, otica: 1100, joia: 100 } });
    expect(sellerStory(gil, "2026-12-21", 9)).toBe("Mandou 5 mensagens hoje, faltam 4 para a meta do dia. 1 cliente respondeu e espera atendimento.");
    expect(boardInsights([gil], "2026-12-21", 9).map((item) => item.tone)).toEqual(["warning", "ok"]);
    expect(boardInsights([gil], "2026-12-23", 9).map((item) => item.tone)).toEqual(["warning", "warning", "ok"]);
    expect(goalText(400, 1000, "2026-12-21")).toBe("Faltam R$\u00a0600 até sábado");
    expect(goalText(400, null, "2026-12-21")).toBe("Sem meta definida");
  });

  it("a semana vai de segunda a domingo e o ritmo conta até sábado", () => {
    expect(weekDays("2026-12-27")).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(weekPace("2026-12-21")).toEqual({ day: 1, length: 6, left: 5, expected: 17 });
    expect(weekPace("2026-12-27")).toEqual({ day: 6, length: 6, left: 0, expected: 100 });
  });

  it("escreve o nome do cliente com maiúsculas certas", () => {
    expect(["MARIA DE SOUZA E SILVA", "ANA DOS REIS", "DENISE"].map(properName)).toEqual(["Maria de Souza e Silva", "Ana dos Reis", "Denise"]);
  });

  it("entende o valor digitado", () => {
    expect(["1.250,50", "1250,5", "R$ 1.250", "1250.50", "1.250.000", "abc", ""].map(parseMoney)).toEqual([1250.5, 1250.5, 1250, 1250.5, 1250000, null, null]);
  });
});
