import { Vector3 } from "three";
import { expect, it } from "vitest";
import { bayFleet, bayLapSeconds, bayPoint } from "./bay-route.js";

it("sails a closed route outside the 32-tile board, with space between vessels", () => {
  const p = new Vector3(),
    q = new Vector3();
  let closest = Infinity;
  let clearance = Infinity;
  for (let i = 0; i < 880; i++) {
    const t = i / 10;
    bayPoint(t, 0, p);
    clearance = Math.min(
      clearance,
      (Math.abs(p.x) + Math.abs(p.z)) / Math.SQRT2,
    );
    for (let j = 0; j < bayFleet.length; j++)
      for (const phase of bayFleet.slice(j + 1)) {
        closest = Math.min(
          closest,
          bayPoint(t, bayFleet[j], p).distanceTo(bayPoint(t, phase, q)),
        );
      }
  }
  expect(clearance).toBeGreaterThan(5.6);
  expect(closest).toBeGreaterThan(3);
  expect(
    bayPoint(0, 0, p).distanceTo(bayPoint(bayLapSeconds, 0, q)),
  ).toBeLessThan(0.0001);
});
