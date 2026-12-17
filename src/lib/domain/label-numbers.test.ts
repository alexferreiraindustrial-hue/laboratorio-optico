import { expect, it } from "vitest";
import { parseLabelNumbers } from "./label-numbers";

it("aceita vários números de uma vez, sem repetir", () => {
  expect(parseLabelNumbers("489022, 489136\n489215;489022  OS-2026-000011")).toEqual(["489022", "489136", "489215", "OS-2026-000011"]);
  expect(parseLabelNumbers("  ")).toEqual([]);
});
