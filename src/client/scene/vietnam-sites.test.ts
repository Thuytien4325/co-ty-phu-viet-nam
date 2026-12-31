import { expect, it } from "vitest";
import { getBoard } from "../../shared/board/index.js";
import { tileColor, tileName } from "../ui/board-display.js";
import { sites } from "../ui/vietnam-sites.js";
import {
  BUILDING_BAND,
  buildingBandZ,
  LOT_DEPTH,
  LOT_GAP,
  LOT_WIDTH,
  screenTop,
  setBoardLength,
  visibleFaces,
} from "./board-layout.js";
import { monumentFlagSpot } from "./town-layout.js";
import { courtyard } from "./vietnam-houses.js";
import { siteGeometry } from "./vietnam-sites.js";

it("builds a named miniature for every Vietnamese property on all layouts", () => {
  for (const boardRule of ["legacy", "country", "six", "eight"] as const) {
    const places = getBoard(boardRule)
      .filter((t) => t.kind === "city" || t.kind === "resort")
      .map((t) => tileName(t.index, { boardRule }, "vietnam"));
    expect(new Set(places).size).toBe(getBoard(boardRule).length - 8);
    for (const name of places) {
      expect(sites[name]).toBeTruthy();
      const mesh = siteGeometry(name);
      mesh.computeBoundingBox();
      expect(mesh.boundingBox?.max.y).toBeGreaterThan(0.1);
      expect(mesh.boundingBox?.max.x).toBeLessThan(0.5);
      expect(mesh.boundingBox?.min.x).toBeGreaterThan(-0.5);
      expect(mesh.getAttribute("color").count).toBe(
        mesh.getAttribute("position").count,
      );
      mesh.dispose();
    }
  }
});
it("uses a distinct shared color for each of the eight city groups", () => {
  for (const boardRule of ["legacy", "country"] as const) {
    const colors = new Map<string, string>();
    for (const tile of getBoard(boardRule)) {
      if (tile.kind !== "city") continue;
      const color = tileColor(tile.index, { boardRule });
      if (colors.has(tile.country))
        expect(color).toBe(colors.get(tile.country));
      colors.set(tile.country, color);
    }
    expect(new Set(colors.values()).size).toBe(8);
  }
});
it("keeps the Concert miniature within the corner footprint", () => {
  const stage = siteGeometry("Concert");
  stage.computeBoundingBox();
  const box = stage.boundingBox;
  expect(box?.min.x).toBeGreaterThan(-0.5);
  expect(box?.max.x).toBeLessThan(0.5);
  expect(box?.max.y).toBeGreaterThan(0.6);
  expect(box?.min.y).toBeCloseTo(0);
  expect(stage.getAttribute("position").count).toBe(
    stage.getAttribute("color").count,
  );
  stage.dispose();
});

it("places monumentFlagSpot inside every lot without overlapping BeachUmbrella or Concert marquee", () => {
  const halfWidth = (LOT_WIDTH - LOT_GAP) / 2;
  const halfDepth = (LOT_DEPTH - LOT_GAP) / 2;
  const flagHalfFoot = 0.06;
  for (const length of [32, 40, 48]) {
    setBoardLength(length);
    try {
      for (let tile = 0; tile < length; tile++) {
        for (const isResort of [false, true]) {
          for (const hosting of [false, true]) {
            const { localX, localZ } = monumentFlagSpot(
              tile,
              isResort,
              hosting,
            );
            expect(Math.abs(localX) + flagHalfFoot).toBeLessThanOrEqual(
              halfWidth,
            );
            expect(Math.abs(localZ) + flagHalfFoot).toBeLessThanOrEqual(
              halfDepth,
            );

            if (isResort) {
              const umbrellaX = -0.28;
              const umbrellaZ = buildingBandZ(tile) + screenTop(tile) * 0.04;
              const distance = Math.hypot(
                localX - umbrellaX,
                localZ - umbrellaZ,
              );
              expect(distance).toBeGreaterThan(0.22);
            }

            if (hosting) {
              const [, faceZ] = visibleFaces(tile);
              const marqueeZ = buildingBandZ(tile) + faceZ * 0.092;
              const clearX = Math.abs(localX) > 0.165 + flagHalfFoot;
              const clearZ = Math.abs(localZ - marqueeZ) > 0.08;
              expect(clearX && clearZ).toBe(true);
            }
          }
        }
      }
    } finally {
      setBoardLength(32);
    }
  }
});
it("keeps each courtyard inside the building band, clear of names and prices", () => {
  for (const tet of [true, false])
    for (const night of [true, false]) {
      const garden = courtyard(tet, night);
      for (const mesh of [garden.paving, garden.tree]) {
        mesh.computeBoundingBox();
        const bounds = mesh.boundingBox;
        if (!bounds) throw new Error("Empty garden");
        expect(Math.max(Math.abs(bounds.min.x), bounds.max.x)).toBeLessThan(
          (LOT_WIDTH - LOT_GAP) / 2,
        );
        expect(Math.max(Math.abs(bounds.min.z), bounds.max.z)).toBeLessThan(
          BUILDING_BAND / 2,
        );
        expect(bounds.min.y).toBeGreaterThanOrEqual(-0.00001);
        mesh.dispose();
      }
    }
});
