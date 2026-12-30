import { expect, it } from "vitest";
import { fishCount, fishPose, perSchool, swim } from "./bay-fish.js";

it("keeps every school off the playing surface throughout a lap", () => {
  const pose = fishPose();
  let nearest = Infinity;
  for (let i = 0; i < fishCount; i++)
    for (let step = 0; step < 360; step++) {
      swim(pose, i, step / 20, true);
      nearest = Math.min(
        nearest,
        (Math.abs(pose.x) + Math.abs(pose.z)) / Math.SQRT2,
      );
    }
  expect(nearest).toBeGreaterThan(5.25);
});
it("staggers jumps and settles the fish when motion is disabled", () => {
  const pose = fishPose();
  expect(swim(pose, 0, 1, true).y).toBeGreaterThan(0.4);
  expect(swim(pose, 1, 1, true).y).toBeLessThan(0.1);
  expect(swim(pose, perSchool, 1, true).y).toBeLessThan(0.1);
  expect(swim(pose, 0, 1.5, true).splash).toBeGreaterThan(0);
  expect(swim(pose, 0, 1, false).y).toBeLessThan(0.1);
  expect(swim(pose, 0, 1.5, false).splash).toBe(0);
});
