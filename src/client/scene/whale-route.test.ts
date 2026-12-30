import { expect, it } from "vitest";
import { islandScale, islands, shoreX, shoreZ } from "./bay-islands.js";
import { calfDelay, swimWhale, whaleLap, whalePose } from "./whale-route.js";

it("keeps both whales in the channel as the calf traces the mother's trail", () => {
  const mother = whalePose(),
    calf = whalePose();
  let shore = Infinity,
    quay = Infinity,
    gap = Infinity,
    deviation = 0;
  for (let i = 0; i < 4500; i++) {
    const t = (i * whaleLap) / 4500;
    const { x, z } = swimWhale(mother, t, false).position;
    const baby = swimWhale(calf, t, true).position;
    gap = Math.min(gap, Math.hypot(x - baby.x, z - baby.z));
    quay = Math.min(quay, (Math.abs(x) + Math.abs(z)) / Math.SQRT2 - 5.14);
    for (const [u, v, w, d] of islands) {
      const radius = Math.hypot((x - shoreX(u)) / w, (z - shoreZ(v)) / d);
      shore = Math.min(shore, (radius - islandScale) * Math.min(w, d));
    }
    const previous = swimWhale(mother, t - calfDelay, false).position;
    deviation = Math.max(
      deviation,
      Math.hypot(previous.x - baby.x, previous.z - baby.z),
    );
  }
  expect(shore).toBeGreaterThan(0.55);
  expect(quay).toBeGreaterThan(0.55);
  expect(gap).toBeGreaterThan(1.9);
  expect(deviation).toBeLessThan(0.001);
});
it("completes a continuous 45 second circuit and suppresses dives and spray in still mode", () => {
  const pose = whalePose();
  for (const baby of [true, false]) {
    const start = swimWhale(pose, 0, baby).position.clone();
    expect(swimWhale(pose, 45, baby).position.distanceTo(start)).toBeLessThan(
      0.0001,
    );
    const delay = baby ? calfDelay : 0;
    expect(swimWhale(pose, 1.3 + delay, baby).spray).toBeGreaterThan(0);
    expect(swimWhale(pose, 5.9 + delay, baby).position.y).toBeLessThan(-0.32);
    expect(swimWhale(pose, 8 + delay, baby).position.y).toBeGreaterThan(0);
    expect(swimWhale(pose, 1.3 + delay, baby, false).spray).toBeLessThan(0);
    expect(
      swimWhale(pose, 5.9 + delay, baby, false).position.y,
    ).toBeGreaterThan(0);
  }
});
