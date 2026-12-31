import { Group } from "three";
import { expect, it } from "vitest";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  toPublic,
} from "../../shared/engine/index.js";
import { cashTransfer } from "../event-effects.js";
import { setBoardLength } from "./board-layout.js";
import { sideLots } from "./LineMoment.js";
import { miniature, prankMotion } from "./PrankProp.js";
import { streetPath } from "./StreetLife.js";

it("keeps all miniature vertices finite", () => {
  for (const kind of [
    "taxi",
    "bike",
    "visitor",
    "lion",
    "buffalo",
    "bees",
    "rocket",
    "pit",
    "ufo",
    "case",
    "croc",
  ]) {
    const model = miniature(kind);
    expect(model).not.toBeNull();
    expect(model?.getAttribute("position").array.every(Number.isFinite)).toBe(
      true,
    );
    model?.dispose();
  }
});
it("resets prank offsets and size at the end without changing the pawn anchor", () => {
  for (const kind of ["ufo", "rocket", "pit", "bees", "buffalo"]) {
    const actor = new Group();
    prankMotion(actor, kind, 1);
    expect(actor.position.length()).toBeGreaterThan(0.01);
    prankMotion(actor, kind, 2.6);
    expect(actor.position.length()).toBeLessThan(0.001);
    expect(actor.scale.x).toBeCloseTo(1);
  }
});
it("keeps the parade on a closed loop through the four corners", () => {
  for (let i = -4; i <= 4; i++) {
    const a = streetPath(i - 0.00001, 3),
      b = streetPath(i, 3);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.001);
  }
});
it("tracks the actual payer, landlord and amount", () => {
  expect(
    cashTransfer({
      type: "RentPaid",
      seat: 1,
      owner: 2,
      tile: 6,
      amount: 1150000,
    }),
  ).toEqual({ from: 1, to: 2, tile: 6, amount: 1150000 });
});
it("selects only purchasable lots along the winning edge on each board", () => {
  try {
    for (const [boardRule, length] of [
      ["country", 32],
      ["six", 40],
      ["eight", 48],
    ] as const) {
      setBoardLength(length);
      const state = toPublic(
        createGame(
          { ...DEFAULT_GAME_CONFIG, boardRule },
          [0, 1].map((i) => ({
            name: `P${i}`,
            playerId: `user${i}`,
            control: "human" as const,
          })),
          7,
          { now: 0 },
        ).state,
      );
      const rows = [0, 1, 2, 3].map((i) => sideLots(state, (i * length) / 4));
      expect(rows.flat()).toEqual(state.properties);
      expect(rows.every((row) => row.length > 1)).toBe(true);
    }
  } finally {
    setBoardLength(32);
  }
});
