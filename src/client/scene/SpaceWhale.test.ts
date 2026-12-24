import { describe, expect, it } from "vitest";
import { CAMERA_OFFSET, LOT_TOP } from "./board-layout.js";
import {
  SPACE_WHALE_ORBIT_SPEED,
  SPACE_WHALE_STATIC_SWIM_TIME,
  SPACE_WHALE_SWAY_AMPLITUDE,
  SPACE_WHALE_SWIM_PARAMS,
  SPACE_WHALE_TARGET_LENGTH,
  type SpaceWhaleSwimBounds,
  spaceWhaleOrbitRadius,
  spaceWhalePose,
  spaceWhaleSwimOffset,
  writeSpaceWhalePose,
} from "./SpaceWhale.js";

function projectToCamera(p: readonly [number, number, number]) {
  const sub = (a: readonly number[], b: readonly number[]) => [
    a[0] - b[0],
    a[1] - b[1],
    a[2] - b[2],
  ];
  const dot = (a: readonly number[], b: readonly number[]) =>
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a: readonly number[]) => {
    const l = Math.hypot(a[0], a[1], a[2]);
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const cross = (a: readonly number[], b: readonly number[]) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const target = [0, LOT_TOP, 0];
  const fwd = norm(sub(target, CAMERA_OFFSET));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const d = sub(p, target);
  return [dot(d, right), dot(d, up)] as const;
}

describe("SpaceWhale orbit geometry", () => {
  it("clears board corners across 32, 40, and 48-tile board sizes", () => {
    const halfWingspan = SPACE_WHALE_TARGET_LENGTH * 0.35;
    for (const boardHalf of [5.05, 6.05, 7.05]) {
      const cornerDist = Math.hypot(boardHalf, boardHalf);
      const radius = spaceWhaleOrbitRadius(boardHalf);
      expect(radius - halfWingspan).toBeGreaterThan(cornerDist + 1.0);
    }
  });

  it("stays outside the orthographic board diamond for a full orbit", () => {
    for (const boardHalf of [5.05, 6.05, 7.05]) {
      const rx = boardHalf * Math.SQRT2;
      const ry = (boardHalf * Math.SQRT2) / Math.sqrt(3);
      for (let i = 0; i < 32; i++) {
        const theta = (i * Math.PI * 2) / 32;
        const time = theta / SPACE_WHALE_ORBIT_SPEED;
        const pose = spaceWhalePose(time, boardHalf);
        const [cx, cy] = projectToCamera(pose.position);
        const diamondRatio = Math.abs(cx) / rx + Math.abs(cy) / ry;
        expect(diamondRatio).toBeGreaterThan(1.15);
      }
    }
  });

  it("swims nose-first (+Z) along the counter-clockwise orbital tangent", () => {
    for (let i = 0; i < 16; i++) {
      const theta = (i * Math.PI * 2) / 16;
      const time = theta / SPACE_WHALE_ORBIT_SPEED;
      const pose = spaceWhalePose(time, 5.05);
      const [, yaw] = pose.rotation;
      // Local +Z rotated by Y-yaw maps to (sin(yaw), 0, cos(yaw))
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);
      // Tangent for (cos(theta), sin(theta)) is (-sin(theta), cos(theta))
      const tanX = -Math.sin(theta);
      const tanZ = Math.cos(theta);
      const alignment = fwdX * tanX + fwdZ * tanZ;
      expect(alignment).toBeGreaterThan(
        Math.cos(SPACE_WHALE_SWAY_AMPLITUDE) - 0.001,
      );
    }
  });
});

describe("SpaceWhale swim deformation", () => {
  const whaleBounds: SpaceWhaleSwimBounds = {
    minZ: -1,
    maxZ: 1,
    maxAbsX: 0.666585,
  };

  it("keeps the nose and upper head completely stationary across the cycle", () => {
    const times = [0, 0.7, 1.5, 2.4, 3.8, 5.2];
    for (const t of times) {
      expect(spaceWhaleSwimOffset(0, 0, 1, t, whaleBounds)).toEqual([0, 0, 0]);
      expect(spaceWhaleSwimOffset(0, 0.2, 0.78, t, whaleBounds)).toEqual([
        0, 0, 0,
      ]);
    }
  });

  it("drives strong vertical tail undulation and modest lateral sway with dz = 0", () => {
    let minDy = Number.POSITIVE_INFINITY;
    let maxDy = Number.NEGATIVE_INFINITY;
    let maxAbsDx = 0;

    const cycle = (Math.PI * 2) / SPACE_WHALE_SWIM_PARAMS.swayFreq;
    for (let i = 0; i < 64; i++) {
      const t = (i * cycle) / 64;
      const [dx, dy, dz] = spaceWhaleSwimOffset(0, 0.12, -1, t, whaleBounds);
      expect(dz).toBe(0);
      minDy = Math.min(minDy, dy);
      maxDy = Math.max(maxDy, dy);
      maxAbsDx = Math.max(maxAbsDx, Math.abs(dx));
    }

    const peakToPeakY = maxDy - minDy;
    const peakAbsY = Math.max(Math.abs(minDy), Math.abs(maxDy));
    expect(peakToPeakY).toBeGreaterThan(0.3);
    expect(maxAbsDx).toBeGreaterThan(0);
    expect(maxAbsDx).toBeLessThan(peakAbsY);
  });

  it("flaps pectoral fin tips symmetrically while isolating torso cheeks", () => {
    let minFinY = Number.POSITIVE_INFINITY;
    let maxFinY = Number.NEGATIVE_INFINITY;

    const cycle = (Math.PI * 2) / SPACE_WHALE_SWIM_PARAMS.tailFreq;
    for (let i = 0; i < 48; i++) {
      const t = (i * cycle) / 48;
      const leftTip = spaceWhaleSwimOffset(
        -0.666585,
        -0.28,
        0.35,
        t,
        whaleBounds,
      );
      const rightTip = spaceWhaleSwimOffset(
        0.666585,
        -0.28,
        0.35,
        t,
        whaleBounds,
      );
      expect(leftTip[1]).toBe(rightTip[1]);
      minFinY = Math.min(minFinY, leftTip[1]);
      maxFinY = Math.max(maxFinY, leftTip[1]);

      const centerline = spaceWhaleSwimOffset(0, -0.28, 0.35, t, whaleBounds);
      for (const cheekX of [-0.25, -0.12, 0.12, 0.25]) {
        expect(
          spaceWhaleSwimOffset(cheekX, -0.28, 0.35, t, whaleBounds),
        ).toEqual(centerline);
      }
    }

    expect(maxFinY - minFinY).toBeGreaterThan(0.2);
  });

  it("does not leak pectoral fin mask onto tail fluke vertices", () => {
    for (const t of [0, 0.8, 1.6, 2.7]) {
      const centerTail = spaceWhaleSwimOffset(0, 0.12, -0.85, t, whaleBounds);
      expect(spaceWhaleSwimOffset(-0.49, 0.12, -0.85, t, whaleBounds)).toEqual(
        centerTail,
      );
      expect(spaceWhaleSwimOffset(0.49, 0.12, -0.85, t, whaleBounds)).toEqual(
        centerTail,
      );
    }
  });

  it("produces a graceful non-flat swimming curve at SPACE_WHALE_STATIC_SWIM_TIME", () => {
    const tailOffset = spaceWhaleSwimOffset(
      0,
      0.12,
      -1,
      SPACE_WHALE_STATIC_SWIM_TIME,
      whaleBounds,
    );
    const finTipOffset = spaceWhaleSwimOffset(
      0.666585,
      -0.28,
      0.35,
      SPACE_WHALE_STATIC_SWIM_TIME,
      whaleBounds,
    );
    const torsoOffset = spaceWhaleSwimOffset(
      0,
      -0.28,
      0.35,
      SPACE_WHALE_STATIC_SWIM_TIME,
      whaleBounds,
    );

    expect(Math.abs(tailOffset[1])).toBeGreaterThan(0.05);
    expect(Math.abs(finTipOffset[1] - torsoOffset[1])).toBeGreaterThan(0.05);
  });

  it("is scale-invariant when coordinates and bounds share the WhaleBody node scale", () => {
    const nodeScale = 4.474017;
    const scaledBounds: SpaceWhaleSwimBounds = {
      minZ: whaleBounds.minZ * nodeScale,
      maxZ: whaleBounds.maxZ * nodeScale,
      maxAbsX: whaleBounds.maxAbsX * nodeScale,
    };

    const samplePoints: ReadonlyArray<readonly [number, number, number]> = [
      [0, 0.12, -1],
      [0.666585, -0.28, 0.35],
      [-0.49, 0.12, -0.85],
    ];

    for (const [x, y, z] of samplePoints) {
      const base = spaceWhaleSwimOffset(x, y, z, 1.4, whaleBounds);
      const scaled = spaceWhaleSwimOffset(
        x * nodeScale,
        y * nodeScale,
        z * nodeScale,
        1.4,
        scaledBounds,
      );
      expect(scaled[0]).toBeCloseTo(base[0] * nodeScale, 10);
      expect(scaled[1]).toBeCloseTo(base[1] * nodeScale, 10);
      expect(scaled[2]).toBe(0);
    }
  });

  it("writes poses in place without reallocating position or rotation arrays", () => {
    const out = {
      position: [0, 0, 0] as [number, number, number],
      rotation: [0, 0, 0] as [number, number, number],
      radius: 0,
      theta: 0,
    };
    const posRef = out.position;
    const rotRef = out.rotation;

    for (const time of [0, 1.25, 4.5]) {
      const expected = spaceWhalePose(time, 6.05);
      const returned = writeSpaceWhalePose(time, 6.05, out);
      expect(returned).toBe(out);
      expect(out.position).toBe(posRef);
      expect(out.rotation).toBe(rotRef);
      expect(out).toEqual(expected);
    }
  });
});
