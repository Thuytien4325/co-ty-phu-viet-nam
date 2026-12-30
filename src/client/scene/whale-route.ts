import { CatmullRomCurve3, MathUtils, Vector3 } from "three";

// A rounded diamond follows the stone quay inside the sailing channel.
const channel = new CatmullRomCurve3(
  [
    [3.5, 5.1],
    [1.5, 7.1],
    [0, 8.14],
    [-1.5, 7.1],
    [-6.9, 1.7],
    [-8.19, 0],
    [-7.1, -2.08],
    [-2.08, -7.1],
    [0, -8.84],
    [2.08, -7.1],
    [7.1, -2.08],
    [8.19, 0],
    [6.9, 1.7],
  ].map(([x, z]) => new Vector3(x, 0, z)),
  true,
);
channel.arcLengthDivisions = 640;
export const whaleLap = 45;
export const calfDelay = 2.42;
const cycle = whaleLap / 4;

export function whalePose() {
  return {
    position: new Vector3(),
    forward: new Vector3(),
    pitch: 0,
    roll: 0,
    spray: -1,
    wake: 0,
  };
}
function point(time: number, out: Vector3) {
  return channel.getPointAt(
    MathUtils.euclideanModulo(time, whaleLap) / whaleLap,
    out,
  );
}

export function swimWhale(
  out: ReturnType<typeof whalePose>,
  seconds: number,
  calf: boolean,
  animated = true,
) {
  const time = seconds - (calf ? calfDelay : 0);
  const phase = MathUtils.euclideanModulo(time, cycle);
  const wave = (2 * Math.PI * time * 12) / whaleLap;
  const dive = animated
    ? MathUtils.smoothstep(phase, 4.4, 5.64) *
      (1 - MathUtils.smoothstep(phase, 6.12, 7.63))
    : 0;
  const rise = animated
    ? MathUtils.smoothstep(phase, 0.1, 0.9) *
      (1 - MathUtils.smoothstep(phase, 1.75, 2.8))
    : 0;
  const size = calf ? 0.47 : 0.81;
  point(time, out.position);
  point(time + 0.09, out.forward)
    .sub(out.position)
    .normalize();
  out.position.y =
    size *
    (0.16 +
      0.21 * MathUtils.smoothstep(-out.position.z, 0.5, 2.5) +
      0.069 * Math.sin(wave) +
      0.24 * rise -
      1.08 * dive);
  out.pitch =
    0.42 * Math.sin(Math.PI * dive) * (phase < 6 ? 1 : -1) -
    0.09 * Math.cos(wave);
  out.roll = 0.088 * Math.sin(wave);
  out.wake =
    (1 - MathUtils.smoothstep(dive, 0.08, 0.55)) * (1 + 0.12 * Math.sin(wave));
  out.spray = animated && phase >= 0.88 && phase < 2.63 ? phase - 0.88 : -1;
  return out;
}
