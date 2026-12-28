import { describe, expect, it } from "vitest";
import { cleanDdd, parseCustomerSheet, pickWhatsapp } from "./customer-sheet";
import { buildMessage, priority, segmentOf, vipThreshold, whatsappLink, type OutreachSettings } from "./outreach";

const settings: OutreachSettings = { campaign: "natal", promo: "", store_label: "Gold Finger", daily_ideal: 9, daily_max: 19, gap_seconds: 90, recent_year: 2026 };

describe("planilha de compradores", () => {
  const rows = [
    ["", "", "", "", "", "", "Data de Movimentação.Ano"],
    ["Loja", "Código Cliente", "Cliente", "Ddd", "Celular", "Telefone 1", 2022, 2023, "", 2024, 2025, "Total Geral"],
    ["005", "C1", "SILVANA FATIMA BIONDI", 12, "99785-6121", "3144-1822", "", "", "", 59820, 20040, 79860],
    ["", "C2", "MARIA FICTICIA", "012", "997775539", "3147-1277", 1500, "", "", "", "", 1500],
    ["", "C3", "JOAO FIXO", "12", "3144-0562", "NAO TEM", "", 300, "", "", "", 300],
    ["", "C4", "ANA OUTRO DDD", "035", "991352321", "03599175-7266", "", "", "", 800, "", 800],
    ["", "C5", "SEM COMPRA", "0120", "98196-6264", "", "", "", "", "", "", 0],
    ["005", "", "", "", "", "", 1800, 300, "", 60620, 20040, 82560],
  ];
  const { customers, years } = parseCustomerSheet(rows);

  it("lê os clientes, os anos e ignora a linha de total", () => {
    expect(years).toEqual([2022, 2023, 2024, 2025]);
    expect(customers.map((item) => item.code)).toEqual(["C1", "C2", "C3", "C4", "C5"]);
    expect(customers[0]).toMatchObject({ name: "SILVANA FATIMA BIONDI", store_code: "005", total: 79860, last_year: 2025, buys: { 2024: 59820, 2025: 20040 } });
  });

  it("acha o WhatsApp mesmo com DDD 012/0120 e telefone com zero na frente; fixo fica sem", () => {
    expect(customers.map((item) => item.whatsapp)).toEqual(["5512997856121", "5512997775539", null, "5535991352321", "5512981966264"]);
    expect(customers[2].phones).toEqual(["3144-0562"]);
    expect(cleanDdd("0120")).toBe("12");
    expect(pickWhatsapp(["(12) 99999-0000"], null)).toBe("5512999990000");
  });

  it("recusa planilha sem a coluna Cliente", () => {
    expect(() => parseCustomerSheet([["a", "b"], [1, 2]])).toThrow("Cliente");
  });
});

describe("grupos, prioridade e mensagens", () => {
  it("separa por tempo sem comprar", () => {
    expect(segmentOf({ last_year: 2026 }, 2026)).toBe("recente");
    expect(segmentOf({ last_year: 2025 }, 2026)).toBe("esfriou");
    expect(segmentOf({ last_year: 2024 }, 2026)).toBe("troca");
    expect(segmentOf({ last_year: 2022 }, 2026)).toBe("sumido");
    expect(segmentOf({ last_year: null }, 2026)).toBe("nunca");
  });

  it("chama primeiro quem gasta bem e está parado", () => {
    const parado = { buys: { 2023: 3000 }, total: 3000, last_year: 2023 };
    const recente = { buys: { 2025: 3000 }, total: 3000, last_year: 2025 };
    expect(priority(parado, 2026)).toBeGreaterThan(priority(recente, 2026));
    expect(vipThreshold([{ total: 10 }, { total: 0 }])).toBe(10);
  });

  it("monta mensagens diferentes, com o nome, a loja e a assinatura", () => {
    const base = { settings, seller: "GIL", year: 2026, hour: 10 };
    const one = buildMessage({ id: "a", name: "SILVANA FATIMA", last_year: 2022 }, base);
    const two = buildMessage({ id: "b", name: "IRENE ROCHA", last_year: 2022 }, base);
    expect(one).toContain("Silvana");
    expect(one).toContain("Gold Finger");
    expect(one).toContain("Gil");
    expect(one).not.toBe(two.replace("Irene", "Silvana"));
    expect(buildMessage({ id: "a", name: "SILVANA", last_year: 2022 }, base)).toBe(buildMessage({ id: "a", name: "SILVANA", last_year: 2022 }, base));
    expect(buildMessage({ id: "a", name: "SILVANA", last_year: 2022 }, { ...base, variant: 1 })).not.toBe(buildMessage({ id: "a", name: "SILVANA", last_year: 2022 }, base));
    const distinct = new Set(Array.from({ length: 40 }, (_, i) => buildMessage({ id: `c${i}`, name: "CLIENTE", last_year: 2023 }, base)));
    expect(distinct.size).toBeGreaterThan(35);
    expect(buildMessage({ id: "a", name: "X", last_year: 2022 }, { ...base, settings: { ...settings, promo: "lentes com 20% de desconto" } })).toContain("lentes com 20% de desconto");
  });
});

describe("link do WhatsApp", () => {
  it("leva os emojis inteiros e não passa pelo wa.me, que os troca por �", () => {
    const text = "🎉💚 Oi! ❤️ *40% OFF*\n🕶️ & mais";
    for (const mode of ["web", "app"] as const) {
      const url = new URL(whatsappLink("5512997000000", text, mode));
      expect(url.hostname).not.toBe("wa.me");
      expect(url.searchParams.get("phone")).toBe("5512997000000");
      expect(url.searchParams.get("text")).toBe(text);
    }
  });
});
