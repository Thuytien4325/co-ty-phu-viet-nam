import { describe, expect, it } from "vitest";
import { isBoardTheme, sceneFor } from "./board-themes.js";

describe("Miniature Vietnam preview", () => {
  it("only renders on the 32-tile Vietnam board", () => {
    expect(isBoardTheme("miniature")).toBe(true);
    for (const tiles of [32, 40, 48]) {
      expect(sceneFor("miniature", false, tiles)).toBeUndefined();
      expect(sceneFor("miniature", true, tiles)).toBe(
        tiles === 32 ? "miniature" : undefined,
      );
    }
  });
  it("does not override an existing landscape", () => {
    for (const tiles of [32, 40, 48]) {
      for (const vietnam of [true, false]) {
        for (const theme of [
          undefined,
          "island",
          "lantern",
          "cloud",
          "neon",
        ] as const)
          expect(sceneFor(theme, vietnam, tiles)).toBe(theme);
      }
    }
  });
});
