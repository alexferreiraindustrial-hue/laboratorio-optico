import { describe, expect, it } from "vitest";
import { code128Widths } from "./code128";
import { isLocationNumber, locationNumbers } from "./location-code";

const SELLER = "seller:00000000-0000-0000-0000-000000000001";

describe("número fixo do local", () => {
  it("usa números fixos para montagem e médico e o código rápido da vendedora", () => {
    const numbers = locationNumbers([{ key: "montagem" }, { key: "medico" }, { key: SELLER, quickCode: 5 }]);
    expect(numbers).toEqual({ montagem: "99300000", medico: "99400000", [SELLER]: "99100005" });
  });

  it("dá números de 8 dígitos, só com algarismos, diferentes entre os locais", () => {
    const keys = ["lab:3f2c1d00-aaaa-4bbb-8ccc-000000000001", "lab:9e8d7c00-aaaa-4bbb-8ccc-000000000002", "seller:12ab0000-aaaa-4bbb-8ccc-000000000003"];
    const numbers = Object.values(locationNumbers(keys.map((key) => ({ key }))));
    expect(numbers.every((n) => /^99\d{6}$/.test(n))).toBe(true);
    expect(new Set(numbers).size).toBe(3);
  });

  it("mantém o número do laboratório mais antigo quando dois coincidem", () => {
    // Mesmos 12 primeiros dígitos do id: o mesmo número de partida.
    const old = { key: "lab:aaaaaaaa-aaaa-0000-0000-000000000009", createdAt: "2026-01-01" };
    const fresh = { key: "lab:aaaaaaaa-aaaa-0000-0000-000000000001", createdAt: "2026-06-01" };
    const alone = locationNumbers([old])[old.key];
    const both = locationNumbers([fresh, old]);
    expect(both[old.key]).toBe(alone);
    expect(both[fresh.key]).not.toBe(alone);
  });
});

describe("bipe da etiqueta de local", () => {
  it("reconhece a etiqueta e não confunde com número de OS", () => {
    expect(isLocationNumber("99100004")).toBe(true);
    expect(isLocationNumber(" 99300000\n")).toBe(true);
    expect(isLocationNumber("488577")).toBe(false);
    expect(isLocationNumber("99500000")).toBe(false);
    expect(isLocationNumber("OS-2026-000123")).toBe(false);
  });
});

describe("código de barras numérico", () => {
  it("usa o conjunto C para número com quantidade par de dígitos", () => {
    const widths = code128Widths("12345678");
    // início C + 4 pares + verificador, 6 larguras cada, + 7 do fim
    expect(widths.length).toBe(6 * 6 + 7);
    expect(widths.slice(0, 6).join("")).toBe("211232");
    // verificador: (105 + 12·1 + 34·2 + 56·3 + 78·4) % 103 = 47, padrão do símbolo 47
    expect(widths.slice(30, 36).join("")).toBe("133121");
  });

  it("continua no conjunto B para texto", () => {
    expect(code128Widths("OS-1").slice(0, 6).join("")).toBe("211214");
  });
});
