// Local coordinates match the water plane in MiniatureBay.
export const schools = [
  {
    x: -5.35,
    z: 6.89,
    width: 2.18,
    depth: 0.52,
    speed: 0.56,
    phase: 0.4,
    color: "#ff932c",
  },
  {
    x: 5.35,
    z: 6.95,
    width: 2.09,
    depth: 0.55,
    speed: -0.52,
    phase: 2.6,
    color: "#ffe057",
  },
  {
    x: -8.82,
    z: -0.05,
    width: 1.03,
    depth: 0.57,
    speed: 0.78,
    phase: 1.75,
    color: "#ffe05a",
  },
  {
    x: 8.86,
    z: -0.22,
    width: 1.05,
    depth: 0.46,
    speed: -0.87,
    phase: 4.2,
    color: "#ff8140",
  },
  {
    x: -4.93,
    z: -10.94,
    width: 1.81,
    depth: 0.53,
    speed: -0.59,
    phase: 3.22,
    color: "#ffbd46",
  },
  {
    x: 5.14,
    z: -10.87,
    width: 1.84,
    depth: 0.47,
    speed: 0.63,
    phase: 0.77,
    color: "#ff704a",
  },
];
export const perSchool = 5;
export const fishCount = schools.length * perSchool;
export function fishPose() {
  return { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, tail: 0, size: 0, splash: 0 };
}

export function swim(
  out: ReturnType<typeof fishPose>,
  id: number,
  t: number,
  animated: boolean,
) {
  const index = Math.floor(id / perSchool);
  const school = schools[index];
  const member = id % perSchool;
  const row = Math.ceil(member / 2);
  const lane = member === 0 ? 0 : member % 2 ? 1 : -1;
  const angle =
    school.phase + school.speed * t - row * 0.51 * Math.sign(school.speed);
  const w = school.width + lane * 0.17;
  const d = school.depth + lane * 0.165;
  const beat = Math.sin(t * 10 + id * 2);
  out.x = school.x + w * Math.cos(angle);
  out.z = school.z + d * Math.sin(angle);
  out.yaw =
    Math.atan2(
      -w * Math.sin(angle) * school.speed,
      d * Math.cos(angle) * school.speed,
    ) +
    beat * 0.1;
  out.tail = 0.55 * beat;
  out.size = (1 - row * 0.135) * (index < 2 ? 1 : 0.8);
  // Stagger short ballistic jumps. Only the lead fish breaks the surface.
  const phase = animated && !member ? (t + index * 1.31 + 7.35) % 8 : 2;
  const u = Math.min(1, phase / 0.68);
  out.y = 0.038 + 1.66 * u * (1 - u);
  out.pitch = phase < 0.68 ? (2 * u - 1) * 0.88 : 0;
  out.splash = phase >= 0.68 && phase < 1.23 ? (phase - 0.68) / 0.55 : 0;
  return out;
}
