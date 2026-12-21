import { describe, expect, it } from "vitest";
import { EMPTY_SALES, boardInsights, goalText, parseMoney, projection, rhythmOf, sellerStory, sheetTotals, upliftOf, type BoardSeller } from "./outreach-board";

const seller = (change: Partial<BoardSeller>): BoardSeller => ({
  id: "1", name: "Gil", started: true, photo: null, goal: { otica: null, joia: null }, month: EMPTY_SALES, period: EMPTY_SALES,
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
    const gil = seller({ daily: { "2026-12-21": { sent: 5, answered: 1 } }, talking: 1, goal: { otica: 1000, joia: 2000 }, month: { ...EMPTY_SALES, otica: 1100, joia: 100 } });
    expect(sellerStory(gil, "2026-12-21", 9)).toBe("Mandou 5 mensagens hoje, faltam 4 para a meta do dia. 1 cliente respondeu e espera atendimento.");
    expect(boardInsights([gil], "2026-12-21", 9).map((item) => item.tone)).toEqual(["warning", "warning", "ok"]);
    expect(goalText(400, 1000, "2026-12-21")).toBe("Faltam R$\u00a0600 em 10 dias");
    expect(goalText(400, null, "2026-12-21")).toBe("Sem meta definida");
  });

  it("entende o valor digitado", () => {
    expect(["1.250,50", "1250,5", "R$ 1.250", "1250.50", "1.250.000", "abc", ""].map(parseMoney)).toEqual([1250.5, 1250.5, 1250, 1250.5, 1250000, null, null]);
  });
});
