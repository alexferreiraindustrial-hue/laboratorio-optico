import { expect, it } from "vitest";
import { looksScanned } from "./scan-speed";

it("grava sozinho só o que veio do leitor", () => {
  expect(looksScanned(6, 0, 60)).toBe(true); // leitor: 12 ms por tecla
  expect(looksScanned(36, 0, 0)).toBe(true); // leitor que cola o texto de uma vez
  expect(looksScanned(6, 0, 700)).toBe(false); // digitação rápida
  expect(looksScanned(3, 0, 30)).toBe(false); // curto demais para ser etiqueta
});
