import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { PartyImpact } from "../party.js";
import { Charm } from "./FestivalArt.js";
import { bake } from "./Landmarks.js";

const clamp = (x: number) => Math.max(0, Math.min(1, x));
function lift(t: number) {
  return Math.sin(Math.PI * clamp((t - 0.22) / 1.93));
}
export function prankMotion(g: THREE.Group, k: string, t: number) {
  const f = lift(t);
  if (k === "ufo") {
    g.position.y = f * 1.12;
    g.scale.setScalar(1 - 0.54 * f);
  }
  if (k === "rocket") g.position.y = 1.65 * f;
  if (k === "pit") {
    const drop = clamp((t - 0.26) * 4) * clamp((2.35 - t) * 1.28);
    g.scale.setScalar(1 - 0.94 * drop);
    g.position.y = -0.12 * drop;
    g.position.x = 0.12 * drop * Math.sin(13 * t);
  }
  if (k === "buffalo" || k === "bees") {
    const a = t * (k === "bees" ? 10 : 6),
      r = f * (k === "bees" ? 0.31 : 0.44);
    g.position.set(
      Math.cos(a) * r,
      0.13 * Math.abs(Math.sin(t * 14)) * f,
      Math.sin(a) * r,
    );
  }
}
export function miniature(kind: string) {
  const parts: Parameters<typeof bake>[0][number][] = [];
  function box(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    round = false,
  ) {
    parts.push({
      color: c,
      geometry: round
        ? new THREE.SphereGeometry(1, 10, 6)
        : new THREE.BoxGeometry(2, 2, 2),
      scale: [w, h, d],
      position: [x, y, z],
    });
  }
  const gold = "#ffbe25",
    white = "#fff9dc",
    dark = "#362137",
    red = "#e53731";
  switch (kind) {
    case "ufo":
      box("#6452b0", 0, 0, 0, 0.54, 0.13, 0.54, true);
      box("#66f6ff", 0, 0.1, 0, 0.32, 0.26, 0.32, true);
      for (let i = 0; i < 10; i++)
        box(
          i % 2 ? gold : white,
          0.49 * Math.cos(i * 0.628),
          0,
          0.49 * Math.sin(i * 0.628),
          0.055,
          0.045,
          0.055,
          true,
        );
      break;
    case "buffalo":
      box("#634338", 0, 0.22, 0, 0.29, 0.17, 0.16, true);
      box("#412f36", 0.24, 0.3, 0, 0.15, 0.16, 0.17, true);
      box("#dd926a", 0.36, 0.25, 0, 0.08, 0.07, 0.13, true);
      for (const s of [-1, 1]) {
        box(white, 0.21, 0.36, 0.19 * s, 0.04, 0.04, 0.105);
        box(white, 0.2, 0.41, s * 0.27, 0.035, 0.08, 0.03);
        box(white, 0.35, 0.345, s * 0.096, 0.03, 0.03, 0.03, true);
        for (const x of [-0.17, 0.16])
          box(dark, x, 0.09, s * 0.08, 0.04, 0.09, 0.04);
      }
      break;
    case "bees":
      box(gold, 0, 0, 0, 0.105, 0.075, 0.075, true);
      box(dark, 0, 0, 0, 0.029, 0.077, 0.077, true);
      for (const s of [-1, 1])
        box("#d7faff", 0, 0.065, s * 0.066, 0.058, 0.028, 0.064, true);
      break;
    case "rocket":
      parts.push(
        {
          geometry: new THREE.CylinderGeometry(0.1, 0.11, 0.48, 10),
          color: white,
        },
        {
          geometry: new THREE.ConeGeometry(0.117, 0.22, 10),
          color: red,
          position: [0, 0.35, 0],
        },
      );
      for (const s of [-1, 1]) box(red, s * 0.11, -0.2, 0, 0.06, 0.09, 0.04);
      box(gold, 0, -0.36, 0, 0.08, 0.19, 0.08, true);
      box("#50bdff", 0, 0.07, 0.095, 0.054, 0.054, 0.02, true);
      break;
    case "pit":
      box("#97572a", 0, 0, 0, 0.47, 0.04, 0.4, true);
      box("#241731", 0, 0.02, 0, 0.395, 0.046, 0.33, true);
      break;
    case "croc":
      box("#359552", 0, 0, 0, 0.15, 0.09, 0.37, true);
      box("#6cb546", 0, 0.02, 0.33, 0.145, 0.065, 0.17);
      box("#fcdf87", 0, -0.026, 0.35, 0.147, 0.02, 0.16);
      for (const s of [-1, 1]) {
        box(white, 0.085 * s, 0.106, 0.21, 0.045, 0.05, 0.043, true);
        box(dark, 0.085 * s, 0.127, 0.237, 0.02, 0.024, 0.024, true);
      }
      for (let i = 0; i < 5; i++)
        box("#175d4b", 0, 0.075, -i * 0.078, 0.045, 0.04, 0.036);
      break;
    case "taxi":
    case "bike": {
      const taxi = kind === "taxi";
      box(taxi ? gold : red, 0, 0.09, 0, 0.23, 0.058, taxi ? 0.105 : 0.044);
      box("#284463", 0, 0.16, 0, 0.13, 0.057, taxi ? 0.095 : 0.038);
      box(
        taxi ? gold : "#20b387",
        0,
        0.22,
        0,
        taxi ? 0.14 : 0.06,
        taxi ? 0.018 : 0.07,
        taxi ? 0.1 : 0.06,
      );
      box(white, 0, 0.264, 0, 0.046, 0.025, 0.046, !taxi);
      for (const x of [-0.154, 0.154])
        for (const z of taxi ? [-0.095, 0.095] : [0])
          box(dark, x, 0.063, z, 0.066, 0.066, 0.031, true);
      break;
    }
    case "lion":
      box(red, 0, 0.15, 0, 0.22, 0.14, 0.122, true);
      box(gold, 0.15, 0.25, 0, 0.16, 0.15, 0.15, true);
      box(red, 0.28, 0.18, 0, 0.075, 0.035, 0.118);
      box(white, 0.29, 0.223, 0, 0.06, 0.023, 0.1);
      for (const s of [-1, 1]) {
        box(white, 0.245, 0.31, s * 0.09, 0.071, 0.075, 0.067, true);
        box(dark, 0.286, 0.323, s * 0.1, 0.042, 0.043, 0.045, true);
        box(red, 0.124, 0.38, s * 0.12, 0.065, 0.055, 0.05, true);
      }
      break;
    case "visitor":
      box(red, 0, 0.125, 0, 0.069, 0.122, 0.064);
      box("#f6b580", 0, 0.29, 0, 0.082, 0.086, 0.082, true);
      parts.push({
        geometry: new THREE.ConeGeometry(0.14, 0.1, 10),
        color: gold,
        position: [0, 0.395, 0],
      });
      break;
    case "case":
      box("#913e26", 0, 0, 0, 0.165, 0.12, 0.072);
      box(gold, 0, 0.125, 0, 0.06, 0.036, 0.025);
      for (const x of [-0.1, 0.1]) box("#ffd87a", x, 0, 0, 0.014, 0.122, 0.075);
      break;
    default:
      return null;
  }
  return bake(parts);
}
export function Mini({ kind }: { kind: string }) {
  const geo = useMemo(() => miniature(kind), [kind]);
  useEffect(() => () => geo?.dispose(), [geo]);
  return geo ? (
    <mesh geometry={geo}>
      <meshStandardMaterial vertexColors roughness={0.76} />
    </mesh>
  ) : null;
}
export function PrankProp({
  hit,
  height,
}: {
  hit: PartyImpact;
  height: number;
}) {
  const root = useRef<THREE.Group>(null),
    k = hit.kind;
  useFrame(({ invalidate }) => {
    const g = root.current;
    if (!g) return;
    const t = (performance.now() - hit.at) / 1000,
      f = lift(t);
    g.scale.setScalar(clamp(Math.min(t * 7, (2.6 - t) * 5)));
    if (k === "ufo") {
      g.position.y = height + 0.94 + 0.12 * Math.sin(t * 5);
      g.rotation.y = t * 4;
    }
    if (k === "rocket") {
      g.position.set(0.19, 0.26 + 1.65 * f, 0.14);
      g.rotation.z = 0.15 * Math.sin(17 * t);
    }
    if (k === "buffalo") {
      const a = t * 6 - 1.55;
      g.position.set(Math.cos(a) * 0.49, 0, Math.sin(a) * 0.49);
      g.rotation.y = -a - Math.PI / 2;
    }
    if (k === "bees")
      g.children.forEach((b, i) => {
        const a = t * 8 + i * 1.57;
        b.position.set(
          0.37 * Math.sin(a),
          height + 0.16 * Math.cos(2 * a),
          0.37 * Math.cos(a),
        );
      });
    if (k === "magnet") {
      g.position.y = height + 0.26;
      g.position.x = 0.24 * Math.sin(9 * t);
    }
    if (t < 2.6) invalidate();
  });
  if (!["ufo", "bees", "rocket", "buffalo", "pit", "magnet"].includes(k))
    return null;
  return (
    <group ref={root}>
      {k === "bees" ? (
        [0, 1, 2, 3].map((i) => (
          <group key={i}>
            <Mini kind="bees" />
          </group>
        ))
      ) : k === "magnet" ? (
        <Charm art="magnet" size={0.57} />
      ) : (
        <Mini kind={k} />
      )}
      {k === "ufo" && (
        <mesh position-y={-(height + 0.94) / 2}>
          <cylinderGeometry args={[0.115, 0.48, height + 0.94, 12, 1, true]} />
          <meshBasicMaterial
            color="#72fff9"
            transparent
            opacity={0.36}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
}
