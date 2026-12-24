import { describe, expect, it } from "vitest";
import { getBoard } from "../../shared/board/index.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  propertyRent,
  toPublic,
} from "../../shared/engine/index.js";
import {
  displayedPowerCutRemaining,
  isDisplayedPowerCut,
} from "./board-display.js";

describe("power-cut display guards on non-city tiles", () => {
  it("hides power-cut and silenced indicators on resort tiles while engine rent stays unchanged", () => {
    const base = toPublic(
      createGame(
        { ...DEFAULT_GAME_CONFIG, roundPowerCut: true },
        [
          { playerId: "a", name: "Ada", control: "human" },
          { playerId: "b", name: "Bea", control: "human" },
        ],
        11,
        { now: 0 },
      ).state,
    );
    const board = getBoard(base.config);
    const resort = board.find((tile) => tile.kind === "resort");
    const city = board.find((tile) => tile.kind === "city");
    if (!resort || !city) throw new Error("Expected resort and city tiles");

    const state = {
      ...base,
      round: 2,
      properties: base.properties.map((prop) =>
        prop.tile === resort.index || prop.tile === city.index
          ? {
              ...prop,
              owner: 0 as const,
              silencedUntilRound: 3,
              powerCutUntilRound: 5,
              powerCutUntilLap: 4,
            }
          : prop,
      ),
    };
    const resortProp = state.properties.find((p) => p.tile === resort.index);
    const cityProp = state.properties.find((p) => p.tile === city.index);
    if (!resortProp || !cityProp) throw new Error("Missing properties");

    // Engine still collects rent on silenced resorts, zero on silenced cities.
    expect(propertyRent(state, resort.index)).toBeGreaterThan(0);
    expect(propertyRent(state, city.index)).toBe(0);

    // Display helpers hide power-cut/silenced state for resorts, show for cities.
    expect(isDisplayedPowerCut(state, resortProp)).toBe(false);
    expect(displayedPowerCutRemaining(state, resortProp)).toBeNull();
    expect(isDisplayedPowerCut(state, cityProp)).toBe(true);
    expect(displayedPowerCutRemaining(state, cityProp)).toEqual({
      unit: "round",
      remaining: 3,
      lapRemaining: 4,
      reason: "power-cut",
    });
  });
});
