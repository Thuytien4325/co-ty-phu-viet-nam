import { expect, it } from "vitest";
import type { WorldEvent } from "../shared/engine/types.js";
import { playerEffect, siteColor } from "./event-effects.js";

const lot = { tile: 3, level: 1, owner: 0 } as const;
function event(kind: WorldEvent["kind"]): WorldEvent {
  return { kind, tiles: [3], transfers: [] };
}
it("marks just affected lots and clears the border at event end", () => {
  for (const kind of [
    "boom",
    "blackout",
    "lightning",
    "quake",
    "storm",
    "tourism",
    "flood",
    "hail",
    "danang",
    "golden_hour",
    "free_parking",
  ] as const) {
    expect(siteColor(event(kind), lot)).toBeTruthy();
    expect(siteColor(event(kind), { ...lot, tile: 2 })).toBeUndefined();
  }
  expect(siteColor(null, lot)).toBeUndefined();
  for (const kind of ["crisis", "inflation"] as const) {
    expect(siteColor(event(kind), lot)).toBeUndefined();
    expect(siteColor(event(kind), { ...lot, owner: null })).toBeTruthy();
  }
});
it("separates recipients, payers, bystanders and cleared penalties", () => {
  const change = {
    type: "WorldEventChanged",
    event: {
      ...event("charity_day"),
      transfers: [
        { seat: 2, amount: 50000 },
        { seat: 1, amount: -50000 },
      ],
    },
    nextEventRound: 10,
  } as const;
  expect([0, 1, 2, 3].map((s) => playerEffect(change, s))).toEqual([
    "",
    "fine",
    "bonus",
    "",
  ]);
  expect(
    playerEffect({ type: "PlayerDebuffed", seat: 1, rollPenalty: 0 }, 1),
  ).toBe("");
  expect(
    playerEffect({ type: "PlayerDebuffed", seat: 1, skipNextTurn: true }, 1),
  ).toBe("fine");
  expect(playerEffect({ type: "PositionsSwapped", a: 0, b: 1 }, 2)).toBe("");
});
