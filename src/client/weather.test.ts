import { expect, it } from "vitest";
import { RoomConfigSchema } from "../shared/protocol/index.js";
import { boardSeason, roofSnow, seasonFor, skyFor } from "./weather.js";

it("cycles through four seasons every sixteen rounds", () => {
  expect([1, 4, 5, 8, 9, 12, 13, 16, 17].map((v) => seasonFor(v))).toEqual([
    "spring",
    "spring",
    "summer",
    "summer",
    "autumn",
    "autumn",
    "winter",
    "winter",
    "spring",
  ]);
});
it("cycles every two rounds and lets storms override the sky", () => {
  expect([1, 2, 3, 4, 5, 6, 7].map((round) => skyFor({ round }))).toEqual([
    "clear",
    "clear",
    "cloudy",
    "cloudy",
    "rain",
    "rain",
    "clear",
  ]);
  expect(
    skyFor({
      round: 1,
      worldEvent: { kind: "storm", tiles: [], transfers: [] },
    }),
  ).toBe("storm");
  expect(skyFor(null)).toBe("clear");
});

it("builds snow through winter and clears it each spring", () => {
  for (const cycle of [0, 16, 32]) {
    expect([12, 13, 14, 15, 16, 17].map((r) => roofSnow(r + cycle))).toEqual([
      0, 0.65, 0.8, 0.95, 1, 0,
    ]);
  }
});

it("validates the weather list", () => {
  for (const weather of [["bad"], ["clear", "clear"], "snow"])
    expect(RoomConfigSchema.safeParse({ weather }).success).toBe(false);
});
it("rotates only enabled types, including in winter and during storms", () => {
  const config = RoomConfigSchema.parse({ weather: ["clear", "rain"] });
  expect(
    [1, 2, 3, 4, 5, 13].map((round) =>
      skyFor({
        round,
        config,
        worldEvent: { kind: "storm", tiles: [], transfers: [] },
      }),
    ),
  ).toEqual(["clear", "clear", "rain", "rain", "clear", "clear"]);
  expect(boardSeason({ round: 13, config })).not.toBe("winter");
});
it("allows no weather or snow alone", () => {
  const config = RoomConfigSchema.parse({ weather: ["snow"] });
  expect(roofSnow(1, boardSeason({ round: 1, config }))).toBeGreaterThan(0);
  expect(boardSeason({ round: 13, config: { weather: [] } })).toBe("summer");
  expect(skyFor({ round: 5, config: { weather: [] } })).toBe("clear");
});
it("filters every subset across a full seasonal cycle", () => {
  const types = ["clear", "cloudy", "rain", "storm", "snow"] as const;
  for (let mask = 1; mask < 31; mask++) {
    const weather = types.filter((_, i) => mask & (1 << i));
    const seen = new Set<string>();
    for (let round = 1; round <= 16; round++) {
      const state = { round, config: { weather } };
      seen.add(boardSeason(state) === "winter" ? "snow" : skyFor(state));
    }
    expect(seen).toEqual(new Set(weather));
  }
});
