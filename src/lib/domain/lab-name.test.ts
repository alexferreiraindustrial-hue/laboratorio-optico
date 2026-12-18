import { expect, it } from "vitest";
import { labPersonName, sameName } from "./lab-name";

it("escreve o nome do laboratório como nome de pessoa", () => {
  expect(labPersonName("  BENEDITA DE AVILA  DOS SANTOS ")).toBe("Benedita de Avila dos Santos");
  expect(labPersonName(null)).toBeNull();
  expect(sameName("José da Silva", "JOSE DA SILVA")).toBe(true);
});
