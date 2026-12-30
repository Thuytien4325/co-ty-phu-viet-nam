import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as T from "three";
import type { Season } from "../weather.js";
import { BayFish } from "./BayFish.js";
import { BayWhales } from "./BayWhales.js";
import { islandScale, islands, shoreX, shoreZ } from "./bay-islands.js";
import { bayFleet, bayPoint } from "./bay-route.js";
import { canvasTexture } from "./board-textures.js";
import { bake } from "./Landmarks.js";
import { hoiAnHouse } from "./vietnam-houses.js";

type Point = [number, number, number];
type Part = Parameters<typeof bake>[0][number];
const sea = -0.86;
const tau = 2 * Math.PI;

function randomSource() {
  let seed = 728;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}
function water(night: boolean) {
  return canvasTexture(1536, 1536, (c) => {
    const rand = randomSource();
    c.translate(768, 768);
    c.scale(48, 48);
    const depth = c.createLinearGradient(0, -10, 0, 10);
    depth.addColorStop(0, night ? "#102645" : "#328b9b");
    depth.addColorStop(0.48, night ? "#12516a" : "#45c5bf");
    depth.addColorStop(1, night ? "#132844" : "#167f9c");
    c.fillStyle = depth;
    c.fillRect(-16, -16, 32, 32);
    for (const [x, z, w, d] of islands) {
      c.save();
      c.translate(shoreX(x), shoreZ(z));
      c.scale(w * islandScale, d * islandScale);
      const surf = c.createRadialGradient(0, 0, 0.6, 0, 0, 1.56);
      surf.addColorStop(0, "#123b48");
      surf.addColorStop(0.25, "#12616e");
      surf.addColorStop(0.48, night ? "#318ba6" : "#a8f5da");
      surf.addColorStop(1, "#51d0c000");
      c.fillStyle = surf;
      c.fillRect(-2, -2, 4, 4);
      for (let i = 0; i < 18; i++) {
        const a = rand() * tau;
        c.beginPath();
        c.arc(0, 0, 1.01 + rand() * 0.22, a, a + 0.16 + rand() * 0.32);
        c.strokeStyle = "#e0fffb88";
        c.lineWidth = 0.012 + rand() * 0.026;
        c.stroke();
      }
      c.restore();
    }
    c.save();
    c.rotate(Math.PI / 4);
    for (let i = 26; i > 0; i--) {
      const r = 5.18 + i * 0.047;
      c.fillStyle = "rgba(0,55,61,0.071)";
      c.beginPath();
      c.roundRect(-r, -r + 0.15, 2 * r, 2 * r, 0.65);
      c.fill();
    }
    c.restore();
    for (let i = 0; i < 3800; i++) {
      const x = rand() * 27 - 13.5,
        z = rand() * 22 - 11;
      c.fillStyle = i % 7 ? "#d7fff427" : "#11445917";
      c.beginPath();
      c.ellipse(
        x,
        z,
        0.04 + rand() ** 3 * 0.48,
        0.009 + rand() * 0.026,
        0,
        0,
        tau,
      );
      c.fill();
      if (i % 13 === 0) {
        c.fillStyle = "#fff9c8aa";
        c.fillRect(x, z, 0.085, 0.018);
        c.fillRect(x + 0.033, z - 0.03, 0.015, 0.075);
      }
    }
    if (night)
      for (const [x, z] of [
        [6, 4.8],
        [-6, 4.8],
        [5, -3.4],
      ]) {
        for (let i = 0; i < 130; i++) {
          c.fillStyle = i % 3 ? "#ffc45e77" : "#ff77273b";
          c.fillRect(
            shoreX(x) + (rand() - 0.5) * 2.5,
            shoreZ(z) + rand() ** 2 * 2.2,
            rand() * 0.26,
            0.035,
          );
        }
      }
  });
}

function landscape(season: Season, night: boolean) {
  const rand = randomSource();
  const parts: Part[] = [],
    lights: Part[] = [];
  const snow = season === "winter";
  const leaf = snow ? "#c2e8ed" : season === "autumn" ? "#eca347" : "#79b948";
  const straw = snow ? "#f6fbfb" : season === "summer" ? "#c8dd52" : "#ecce5c";
  function add(
    geometry: T.BufferGeometry,
    color: string,
    position: Point,
    scale: Point = [1, 1, 1],
    yaw = 0,
  ) {
    parts.push({ geometry, color, position, scale, rotation: [0, yaw, 0] });
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    yaw = 0,
  ) {
    add(new T.BoxGeometry(w, h, d), color, [x, y, z], [1, 1, 1], yaw);
  }
  function rock(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
  ) {
    add(
      new T.DodecahedronGeometry(1, 0),
      color,
      [x, y, z],
      [w, h, d],
      rand() * 0.5,
    );
  }
  function layer(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    top = 0.94,
  ) {
    const geo = new T.CylinderGeometry(top, 1, h, 18, 2);
    const pos = geo.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const a = Math.atan2(pos.getX(i), pos.getZ(i));
      const erosion =
        1 +
        0.075 * Math.cos(3 * a + x) +
        0.054 * Math.sin(5 * a + z) +
        0.029 * Math.cos(7 * a + pos.getY(i) * 4);
      pos.setX(i, pos.getX(i) * erosion);
      pos.setZ(i, pos.getZ(i) * erosion);
    }
    geo.computeVertexNormals();
    add(geo, color, [x, y, z], [w, 1, d]);
  }
  function lamp(x: number, y: number, z: number, r = 0.086) {
    lights.push({
      geometry: new T.SphereGeometry(r, 8, 5),
      position: [x, y, z],
      scale: [1, 1.26, 1],
      color: night ? "#ffcb56" : "#fb4124",
    });
    box(x, y - r * 1.5, z, 0.029, r, 0.029, "#ffb029");
  }
  function tree(x: number, y: number, z: number, s: number, blossom = false) {
    box(x, y + 0.23 * s, z, 0.083 * s, 0.57 * s, 0.083 * s, "#733e24");
    rock(
      x,
      y + 0.58 * s,
      z,
      0.32 * s,
      0.37 * s,
      0.32 * s,
      blossom ? "#ef8791" : "#17654f",
    );
    rock(
      x - 0.12 * s,
      y + 0.72 * s,
      z,
      0.28 * s,
      0.29 * s,
      0.27 * s,
      blossom ? "#ffb7b6" : leaf,
    );
    rock(
      x + 0.16 * s,
      y + 0.57 * s,
      z + 0.1 * s,
      0.21 * s,
      0.23 * s,
      0.21 * s,
      blossom ? "#ffcabe" : "#48a65c",
    );
  }
  // The tile platform sits on stone embankments, with a lacquered rail.
  for (const [y, w, h, c] of [
    [-0.61, 10.02, 0.66, "#405e5c"],
    [-0.31, 10.22, 0.24, "#93462a"],
    [-0.23, 10.28, 0.06, "#f6b744"],
  ] as const)
    box(0, y, 0, w, h, w, c, Math.PI / 4);
  for (let side = 0; side < 4; side++) {
    const a = Math.PI / 4 + (side * Math.PI) / 2;
    for (let i = -12; i <= 12; i++) {
      const x = Math.sin(a) * 5.07 + i * 0.4 * Math.cos(a),
        z = Math.cos(a) * 5.07 - i * 0.4 * Math.sin(a);
      box(x, -0.62, z, 0.384, 0.4, 0.11, i % 3 ? "#607b72" : "#526764", a);
      if (i % 4 === 0) lamp(x, -0.44, z, 0.075);
      if (i % 2 === 0) rock(x, -0.89, z, 0.27, 0.23, 0.3, "#345856");
    }
  }
  const platformCount = parts.length,
    railCount = lights.length;
  for (const [x, z, w, d] of islands) {
    layer(x, -0.86, z, w, 0.32, d, "#c18e5c");
    layer(x, -0.71, z, w * 0.94, 0.15, d * 0.94, "#ffde94");
    layer(x, -0.55, z, w * 0.84, 0.18, d * 0.84, snow ? "#edf7f6" : "#83b958");
    for (let i = 0; i < 14; i++) {
      const a = rand() * tau;
      rock(
        x + Math.cos(a) * w * 0.93,
        -0.78,
        z + Math.sin(a) * d * 0.93,
        0.14 + rand() * 0.18,
        0.1 + rand() * 0.16,
        0.16,
        "#597c70",
      );
    }
  }
  // Low shrubs break up the sand line without hiding the property labels.
  for (const [x, z, w, d] of islands) {
    for (let i = 0; i < 20; i++) {
      const a = (tau * (i + rand())) / 20;
      if (x > 4 && z > 3 && Math.sin(a) > 0.2) continue;
      const u = x + Math.cos(a) * w * 0.74,
        v = z + Math.sin(a) * d * 0.73;
      const r = 0.085 + rand() * 0.155;
      rock(u, -0.5, v, r * 1.23, r * 0.96, r, i % 3 ? leaf : "#278255");
      if (i % 4 === 0)
        rock(u, -0.36, v, 0.09, 0.074, 0.09, snow ? "#ffffff" : "#ffb844");
    }
  }
  // Karst outcrops have fluted stone sides and overhanging patches of forest.
  for (const [x, z, r, h] of [
    [-6.4, -4.5, 0.87, 2.46],
    [-5.32, -4.4, 0.61, 1.42],
    [-7.31, -4.11, 0.54, 1.14],
    [-8.7, -2.59, 0.82, 1.79],
    [-3.88, -6.4, 0.68, 1.39],
    [-3.1, -6.58, 0.39, 0.74],
    [8.68, -2.5, 0.72, 1.83],
    [3.49, -6.54, 0.51, 0.94],
    [-8.82, 2.56, 0.64, 0.98],
    [8.9, 1.99, 0.53, 0.97],
  ]) {
    for (let i = 0; i < 9; i++) {
      const a = (i * tau) / 9,
        dx = Math.cos(a) * r * 0.52,
        dz = Math.sin(a) * r * 0.52;
      const height = h * (0.63 + rand() * 0.35);
      layer(
        x + dx,
        -0.5 + height / 2,
        z + dz,
        r * 0.5,
        height,
        r * 0.42,
        i % 3 ? "#93a58d" : "#628b7e",
        0.56,
      );
      rock(
        x + dx,
        height - 0.54,
        z + dz,
        r * 0.51,
        0.31,
        r * 0.48,
        i % 2 ? "#19684f" : leaf,
      );
    }
    for (let i = 0; i < 17; i++) {
      const a = rand() * tau;
      const y = rand() ** 2 * h * 0.69;
      const u = x + r * Math.cos(a) * (0.92 - (0.26 * y) / h),
        v = z + r * Math.sin(a) * (0.92 - (0.26 * y) / h);
      rock(
        u,
        y - 0.43,
        v,
        r * 0.253,
        0.18 + rand() * 0.34,
        r * 0.224,
        i % 3 ? "#859689" : "#386957",
      );
      if (i % 2) rock(u, y - 0.16, v, 0.16, 0.14, 0.16, leaf);
    }
    rock(x, h - 0.68, z, r * 0.75, 0.53, r * 0.72, "#276a4b");
    rock(x, h - 0.41, z, r * 0.57, 0.3, r * 0.56, leaf);
  }
  // A cascade splits into bright strands and foam at the waterline.
  for (let i = 0; i < 7; i++) {
    const x = -6.46 + i * 0.067;
    const path = new T.CatmullRomCurve3([
      new T.Vector3(x, 0.91, -4.1),
      new T.Vector3(x, 0.75, -3.68),
      new T.Vector3(x, -0.31, -3.46),
      new T.Vector3(x, -0.45, -3.22),
      new T.Vector3(x, -0.57, -3.08),
      new T.Vector3(x, -0.84, -2.91),
    ]);
    add(
      new T.TubeGeometry(path, 14, 0.059, 5).translate(6.46, 0, 4.1),
      i % 2 ? "#abf4ff" : "#4adcf4",
      [-6.46, 0, -4.1],
    );
    rock(x, -0.798, -2.87 + rand() * 0.16, 0.147, 0.112, 0.16, "#ecffff");
  }
  // Terraced paddies wrapping the village hill.
  for (let i = 0; i < 6; i++) {
    const w = 2.26 - 0.28 * i,
      d = 1.26 - 0.145 * i,
      y = -0.41 + 0.181 * i;
    layer(5.66 + i * 0.077, y, -4.35 - i * 0.064, w, 0.19, d, "#9c7539");
    layer(
      5.66 + i * 0.077,
      y + 0.086,
      -4.35 - i * 0.064,
      w,
      0.076,
      d,
      i % 2 ? straw : leaf,
    );
  }
  for (const [x, z] of [
    [4.45, -4.5],
    [7.08, -4.73],
    [7.52, -4.11],
    [5.19, -5.12],
    [6.93, -3.7],
    [-5.2, 4.06],
    [-7.54, 3.97],
    [7.75, 4.22],
    [4.8, 3.88],
  ]) {
    tree(
      x,
      z < 0 ? 0.015 : -0.45,
      z,
      0.8 + rand() * 0.48,
      season === "spring" && rand() > 0.48,
    );
  }
  // Red tiled, upturned roof tiers on a hilltop pavilion.
  for (let i = 0; i < 3; i++) {
    const y = 0.66 + i * 0.53,
      r = 0.97 - i * 0.19;
    box(6.13, y, -4.68, r * 0.75, 0.49, r * 0.75, "#ffc05a");
    for (const dx of [-0.225, 0, 0.225]) {
      box(
        6.13 + r * dx,
        y - 0.04,
        -4.68 + r * 0.38,
        r * 0.15,
        0.254,
        0.045,
        "#622619",
      );
      lights.push({
        geometry: new T.BoxGeometry(r * 0.094, 0.16, 0.04),
        position: [6.13 + r * dx, y - 0.04, -4.68 + r * 0.38 + 0.022],
        color: night ? "#ffdc64" : "#174848",
      });
    }
    box(6.13, y + 0.131, -4.68, r * 1.36, 0.043, r * 1.36, "#ffbc36");
    for (const dx of [-1, 1])
      for (const dz of [-1, 1])
        box(
          6.13 + dx * r * 0.366,
          y,
          -4.68 + dz * r * 0.366,
          0.068,
          0.42,
          0.068,
          "#9b2e1e",
        );
    add(
      new T.CylinderGeometry(0.22 * r, r, 0.29, 4),
      snow ? "#f8fffa" : "#b73421",
      [6.13, y + 0.29, -4.68],
      [1, 1, 1],
      Math.PI / 4,
    );
    for (const dx of [-1, 1])
      for (const dz of [-1, 1]) {
        const x = 6.13 + dx * r * 0.66,
          z = -4.68 + dz * r * 0.66;
        add(new T.ConeGeometry(0.075, 0.24, 5), "#ffd35f", [x, y + 0.234, z]);
        lamp(x, y + 0.052, z, 0.052);
      }
  }
  add(new T.ConeGeometry(0.095, 0.48, 8), "#ffbf39", [6.13, 2.34, -4.68]);
  // Hội An waterfront. Use the same local house mesh as property upgrades.
  for (let i = 0; i < 5; i++) {
    const house = hoiAnHouse(night);
    const x = 5.17 + i * 0.625,
      s = 1.97 + rand() * 0.61;
    const position: Point = [x, -0.47, 3.82 + 0.083 * Math.abs(i - 2)];
    const scale: Point = [2.19, s, 2.19];
    parts.push({ geometry: house.body, position, scale });
    add(house.trim, ["#bb362b", "#2c8272", "#e89d32"][i % 3], position, scale);
    lamp(x, 0.01, 4.3);
  }
  for (let i = 0; i < 19; i++) {
    const t = i / 18;
    const x = 4.88 + 3.08 * t,
      y = 0.73 - 0.24 * Math.sin(t * Math.PI);
    box(x, y, 4.33, 0.183, 0.016, 0.015, "#634129");
    if (i % 2 === 0) lamp(x, y - 0.08, 4.33, 0.054);
  }
  for (const x of [4.88, 7.96]) box(x, 0.12, 4.33, 0.04, 1.29, 0.04, "#6b3427");
  // Wooden pier and curved vermilion bridge on the opposite bank.
  for (let i = 0; i < 17; i++) {
    const x = -7.6 + i * 0.164,
      y = -0.38 + Math.sin((i * Math.PI) / 16) * 0.43;
    box(x, y, 4.02, 0.17, 0.122, 0.66, "#b35a29");
    for (const side of [-1, 1]) {
      box(x, y + 0.24, 4.02 + side * 0.3, 0.18, 0.058, 0.064, "#ee3a22");
      if (i % 4 === 0) {
        box(x, y - 0.044, 4.02 + side * 0.3, 0.074, 0.73, 0.074, "#932817");
        lamp(x, y + 0.39, 4.02 + side * 0.3, 0.078);
      }
    }
  }
  for (let i = 0; i < 19; i++)
    box(4.95 + i * 0.156, -0.54, 4.65, 0.144, 0.094, 0.54, "#c27842");
  for (let i = 0; i < 5; i++)
    box(5 + i * 0.69, -0.59, 4.86, 0.089, 0.76, 0.091, "#733d27");
  // Keep the board fixed while opening a continuous channel around it.
  for (const part of [
    ...parts.slice(platformCount),
    ...lights.slice(railCount),
  ]) {
    const [x, y, z] = part.position ?? [0, 0, 0];
    const [w, h, d] = part.scale ?? [1, 1, 1];
    part.position = [shoreX(x), y, shoreZ(z)];
    part.scale = [w * islandScale, h, d * islandScale];
  }
  return [bake(parts), bake(lights)];
}

function junk() {
  const parts: Part[] = [];
  function piece(
    geometry: T.BufferGeometry,
    color: string,
    position: Point,
    scale: Point = [1, 1, 1],
  ) {
    parts.push({ geometry, position, color, scale });
  }
  piece(
    new T.CylinderGeometry(0.77, 0.53, 0.25, 10),
    "#8e3d1e",
    [0, 0.08, 0],
    [1, 1, 0.36],
  );
  piece(
    new T.CylinderGeometry(0.8, 0.8, 0.055, 10),
    "#ffc269",
    [0, 0.21, 0],
    [1, 1, 0.36],
  );
  for (const [x, h] of [
    [-0.25, 0.94],
    [0.18, 1.44],
  ]) {
    piece(new T.CylinderGeometry(0.019, 0.023, h, 6), "#683828", [
      x,
      0.22 + h / 2,
      0,
    ]);
    const sail = new T.Shape();
    sail.moveTo(0, 0);
    sail.lineTo(0, h * 0.94);
    sail.quadraticCurveTo(-0.64 * h, 0.71 * h, -0.34 * h, 0);
    sail.closePath();
    piece(
      new T.ExtrudeGeometry(sail, {
        depth: 0.024,
        bevelEnabled: false,
        curveSegments: 6,
      }),
      x > 0 ? "#fa6932" : "#ffd150",
      [x, 0.29, 0],
    );
    for (let j = 1; j <= 4; j++) {
      const w = h * [0, 0.39, 0.38, 0.32, 0.2][j];
      piece(new T.BoxGeometry(w, 0.023, 0.043), "#a6401e", [
        x - w / 2,
        0.29 + j * h * 0.19,
        0.013,
      ]);
    }
  }
  piece(new T.BoxGeometry(0.29, 0.16, 0.035), "#e62117", [0.33, 1.66, 0]);
  piece(new T.CircleGeometry(0.041, 5), "#ffda26", [0.33, 1.66, 0.021]);
  piece(
    new T.CylinderGeometry(0.92, 0.92, 0.009, 16),
    "#1a7278",
    [0, 0.014, 0.03],
    [1, 1, 0.35],
  );
  for (const side of [-1, 1])
    for (let i = 0; i < 7; i++) {
      piece(
        new T.SphereGeometry(1, 6, 4),
        "#c9fff9",
        [-0.89 + i * 0.224, 0.03, side * (0.37 - i * 0.03)],
        [0.098, 0.014, 0.032],
      );
    }
  return bake(parts);
}

export function MiniatureBay({
  season,
  night,
  wet,
  animated,
}: {
  season: Season;
  night: boolean;
  wet: boolean;
  animated: boolean;
}) {
  const ocean = useMemo(() => water(night), [night]);
  const [land, lamps] = useMemo(
    () => landscape(season, night),
    [season, night],
  );
  const ship = useMemo(junk, []);
  const boats = useRef<T.Group>(null);
  useEffect(() => () => ocean.dispose(), [ocean]);
  useEffect(
    () => () => {
      land.dispose();
      lamps.dispose();
    },
    [land, lamps],
  );
  useEffect(() => () => ship.dispose(), [ship]);

  const elapsed = useRef(0);
  const ahead = useMemo(() => new T.Vector3(), []);
  useFrame((_, delta) => {
    if (!boats.current) return;
    if (animated) elapsed.current += Math.min(0.1, delta);
    const t = elapsed.current;
    for (const [i, vessel] of boats.current.children.entries()) {
      const offset = bayFleet[i];
      bayPoint(t, offset, vessel.position);
      bayPoint(t + 0.23, offset, ahead).sub(vessel.position);
      const wave = t * 1.72 + i * 2.4;

      const yaw = Math.atan2(ahead.x, ahead.z);
      vessel.rotation.set(
        0.032 * Math.sin(wave),
        yaw - Math.PI / 2,
        0.021 * Math.cos(wave),
        "YXZ",
      );
      vessel.position.y = 0.014 * Math.sin(wave);
    }
  });
  return (
    <group rotation-y={Math.PI / 4} name="miniature-bay">
      <mesh
        rotation-x={-Math.PI / 2}
        position-y={sea}
        receiveShadow
        raycast={() => {}}
      >
        <planeGeometry args={[32, 32]} />
        <meshBasicMaterial
          map={ocean}
          color={wet ? "#abc6df" : "#ffffff"}
          toneMapped={false}
        />
      </mesh>
      <mesh geometry={land} receiveShadow castShadow raycast={() => {}}>
        <meshStandardMaterial
          vertexColors
          flatShading
          roughness={0.87}
          emissive={night ? "#10152c" : "#151305"}
        />
      </mesh>
      <mesh geometry={lamps} raycast={() => {}}>
        <meshBasicMaterial vertexColors toneMapped={false} />
      </mesh>
      <group position-y={sea}>
        <BayFish animated={animated} />
      </group>
      <group position-y={sea}>
        <BayWhales animated={animated} />
      </group>
      <group ref={boats} position-y={sea}>
        {bayFleet.map((phase, i) => (
          <mesh
            key={phase}
            geometry={ship}
            scale={[0.82, 0.91, 0.73, 0.87, 0.76][i]}
            raycast={() => {}}
          >
            <meshStandardMaterial vertexColors flatShading />
          </mesh>
        ))}
      </group>
    </group>
  );
}
