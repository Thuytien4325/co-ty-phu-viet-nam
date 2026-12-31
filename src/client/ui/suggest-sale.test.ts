import { expect, it } from "vitest";
import { suggestSale } from "./suggest-sale.js";

it("minimizes excess first, then the number of lots, never reusing a lot", () => {
  const lots = [60, 60, 80, 140, 170].map((amount, tile) => ({ tile, amount }));
  expect(suggestSale(lots, 110)).toEqual([0, 1]);
  expect(suggestSale(lots, 140)).toEqual([3]);
  expect(suggestSale(lots, 0)).toEqual([]);
  expect(suggestSale(lots, 900)).toEqual([]);
});
