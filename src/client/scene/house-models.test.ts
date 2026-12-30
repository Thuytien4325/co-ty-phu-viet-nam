import { expect, it } from "vitest";
import { makeHouse, models } from "./house-models.js";

it.each(models)(
  "fits the %s house on a small plot with independently tintable trim",
  (style) => {
    for (const night of [true, false]) {
      const house = makeHouse(style, night);
      for (const geo of [house.body, house.trim]) {
        geo.computeBoundingBox();
        const box = geo.boundingBox;
        if (!box) throw Error("Empty house geometry");
        expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x))).toBeLessThan(
          0.18,
        );
        expect(Math.max(Math.abs(box.min.z), Math.abs(box.max.z))).toBeLessThan(
          0.2,
        );
        expect(box.min.y).toBeGreaterThanOrEqual(-0.001);
        expect(box.max.y).toBeLessThan(0.5);
        expect(geo.getAttribute("color").count).toBe(
          geo.getAttribute("position").count,
        );
        geo.dispose();
      }
    }
  },
);

it.each(models)(
  "expands the footprint of %s before yielding to the site",
  (model) => {
    let width = 0;
    for (const level of [1, 2, 3]) {
      const house = makeHouse(model, false, level);
      let extent = 0;
      for (const geo of [house.body, house.trim]) {
        geo.computeBoundingBox();
        const b = geo.boundingBox;
        if (!b) throw Error("no bounds");
        extent = Math.max(extent, b.max.x - b.min.x);
        expect(Math.max(-b.min.z, b.max.z)).toBeLessThan(0.2);
        expect(
          Math.max(-b.min.x, b.max.x) * [0, 0.89, 0.74, 0.57][level],
        ).toBeLessThan(0.19);
        expect(b.min.y).toBeGreaterThanOrEqual(-0.001);
        geo.dispose();
      }
      expect(extent).toBeGreaterThan(width + 0.05);
      width = extent;
    }
    expect(() => makeHouse(model, false, 4)).toThrow();
  },
);
