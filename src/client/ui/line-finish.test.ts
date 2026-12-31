import { expect, it } from "vitest";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  toPublic,
} from "../../shared/engine/index.js";
import { lineFinishTiles } from "./line-finish.js";

const base = toPublic(
  createGame(
    { ...DEFAULT_GAME_CONFIG, boardRule: "country", lineMonopoly: true },
    ["An", "Bao"].map((name) => ({
      name,
      playerId: name,
      control: "human" as const,
    })),
    35,
    { now: 0 },
  ).state,
);
const close = {
  ...base,
  properties: base.properties.map((p) =>
    [18, 19, 21, 22, 23].includes(p.tile) ? { ...p, owner: 0 as const } : p,
  ),
};
it("highlights the last city including one held by another player", () => {
  expect([...lineFinishTiles(close)]).toEqual([17]);
  expect([
    ...lineFinishTiles({
      ...close,
      properties: close.properties.map((p) =>
        p.tile === 17 ? { ...p, owner: 1 } : p,
      ),
    }),
  ]).toEqual([17]);
});
it("clears the hint for disabled, finished and incomplete rows", () => {
  for (const state of [
    base,
    { ...close, config: { ...close.config, lineMonopoly: false } },
    { ...close, status: "finished" as const },
    {
      ...close,
      properties: close.properties.map((p) =>
        p.tile === 18 ? { ...p, owner: null } : p,
      ),
    },
  ])
    expect(lineFinishTiles(state).size).toBe(0);
});
