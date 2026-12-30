import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { type BoardTheme, themes } from "../board-themes.js";
import { BOARD_BOTTOM, BOARD_HALF } from "./board-layout.js";
import { bake } from "./Landmarks.js";

// Work in local coordinates along one edge. Keep the playing surface clear.
function edge(
  theme: Exclude<BoardTheme, "miniature">,
  snow: boolean,
  half: number,
) {
  const parts: Array<Parameters<typeof bake>[0][number]> = [];
  const palette = themes[theme];
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
  ) {
    parts.push({
      geometry: new THREE.BoxGeometry(w, h, d),
      position: [x, y, z],
      color,
    });
  }
  function oval(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    angle = 0,
  ) {
    parts.push({
      geometry: new THREE.SphereGeometry(1, 10, 6),
      position: [x, y, z],
      scale: [w, h, d],
      rotation: [0, angle, 0],
      color,
    });
  }
  function pole(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    color: string,
  ) {
    parts.push({
      geometry: new THREE.CylinderGeometry(r, r * 1.15, h, 8),
      position: [x, y, z],
      color,
    });
  }
  box(0, 0, 0, 2 * half + 0.26, 0.1, 0.23, palette.accent);
  box(0, -0.19, 0, 2 * half, 0.3, 0.16, palette.base);
  const trimCount = parts.length;
  for (const ratio of [-0.65, 0.65]) {
    const x = ratio * half;
    if (theme === "island") {
      oval(x, -0.51, 0.52, 1.23, 0.47, 0.92, "#208e93");
      oval(x, -0.36, 0.52, 1.12, 0.38, 0.85, snow ? "#eefaff" : "#ffdb92");
      for (const dx of [-0.37, 0.22]) {
        const h = dx < 0 ? 0.65 : 1;
        pole(x + dx, h / 2, 0.64, 0.066, h, "#a66437");
        for (let i = 0; i < 7; i++) {
          const a = (i * Math.PI * 2) / 7;
          oval(
            x + dx + 0.28 * Math.cos(a),
            h + 0.05 * (i % 2),
            0.64 - 0.28 * Math.sin(a),
            0.37,
            0.11,
            0.15,
            snow ? "#d3f2ff" : i % 2 ? "#69cd46" : "#179e66",
            a,
          );
        }
        oval(x + dx, h - 0.11, 0.76, 0.1, 0.11, 0.09, "#b75a22");
      }
      for (let i = 0; i < 4; i++)
        oval(x + 0.55 - i * 0.32, -0.2, 1.32, 0.16, 0.07, 0.1, "#c7fffa");
    } else if (theme === "lantern") {
      box(x, -0.21, 0.36, 1.85, 0.2, 0.79, "#833b29");
      for (const dx of [-0.76, 0.76])
        pole(x + dx, 0.37, 0.56, 0.048, 1.1, "#802d25");
      box(x, 0.93, 0.56, 1.84, 0.09, 0.12, snow ? "#eefaff" : "#ffbd54");
      for (const dx of [-0.48, 0, 0.48]) {
        pole(x + dx, 0.73, 0.56, 0.022, 0.38, "#ffc34c");
        oval(
          x + dx,
          0.51,
          0.56,
          0.195,
          0.24,
          0.195,
          dx ? "#ff4528" : "#ff9829",
        );
        pole(x + dx, 0.51, 0.56, 0.199, 0.07, "#ffd679");
        pole(x + dx, 0.23, 0.56, 0.041, 0.18, "#ffbd41");
      }
      for (const dx of [-0.68, 0.18, 0.77]) {
        box(x + dx, -0.48, 1.3 + dx * 0.43, 0.29, 0.11, 0.29, "#d34432");
        box(x + dx, -0.35, 1.3 + dx * 0.43, 0.19, 0.19, 0.19, "#ffdf7c");
      }
    } else if (theme === "neon") {
      for (let i = 0; i < 3; i++) {
        const dx = x + (i - 1) * 0.52,
          h = [0.95, 1.78, 1.22][i],
          trim = i === 1 ? "#ff49db" : "#46f6ff";
        box(
          dx,
          h / 2 - 0.7,
          0.55,
          0.48,
          h,
          0.52,
          i === 1 ? "#321b67" : "#254792",
        );
        box(dx, h - 0.7, 0.55, 0.49, 0.06, 0.54, snow ? "#ffffff" : trim);
        for (let j = 1; j < h * 5; j++) {
          box(dx, h - 0.7 - j * 0.19, 0.82, 0.34, 0.044, 0.02, trim);
        }
        box(dx + 0.24, h / 2 - 0.7, 0.55, 0.02, h, 0.05, trim);
      }
      pole(x, 1.29, 0.55, 0.022, 0.44, "#ffdf65");
    } else {
      for (let i = 0; i < 5; i++)
        oval(
          x + (i - 2) * 0.5,
          -0.32,
          0.49,
          0.69,
          i === 2 ? 0.63 : 0.41,
          0.67,
          i % 2 ? "#ffdeeb" : "#fff6fe",
        );
      if (ratio < 0) {
        for (let i = 0; i < 5; i++)
          box(
            x + (i - 2) * 0.13,
            -0.83,
            1.08,
            0.135,
            1.48,
            0.13,
            i % 2 ? "#7fdbff" : "#b6faff",
          );
        oval(x, -1.55, 1.11, 0.59, 0.2, 0.33, "#fff5fc");
      } else {
        box(x, 0.37, 0.87, 0.27, 0.2, 0.24, "#ad6649");
        for (const dx of [-0.11, 0.11])
          pole(x + dx, 0.61, 0.87, 0.014, 0.35, "#bc713b");
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          oval(
            x + 0.2 * Math.cos(a),
            1.04,
            0.87 + 0.2 * Math.sin(a),
            0.21,
            0.48,
            0.21,
            i % 2 ? "#fff0bd" : "#f56795",
          );
        }
      }
    }
  }
  // Leave the middle of each edge free for cash reserves. Sink the scenery
  // below tile height so the front row never obscures the price strips.
  const drop = { island: 0.72, lantern: 0.52, cloud: 1.06, neon: 1.04 }[theme];
  for (const part of parts.slice(trimCount)) {
    const [x, y, z] = part.position ?? [0, 0, 0];
    part.position = [x, y - drop, z + 0.24];
  }
  return bake(parts);
}

export function Scenery({
  theme,
  snow,
}: {
  theme: Exclude<BoardTheme, "miniature">;
  snow: boolean;
}) {
  // BoardScene is remounted for each board size.
  const half = BOARD_HALF;
  const geometry = useMemo(() => edge(theme, snow, half), [theme, snow]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group name={theme}>
      {[0, 1, 2, 3].map((i) => (
        <group key={i} rotation={[0, (i * Math.PI) / 2, 0]}>
          <mesh
            geometry={geometry}
            position={[0, BOARD_BOTTOM, half]}
            raycast={() => {}}
          >
            <meshStandardMaterial
              vertexColors
              roughness={0.85}
              flatShading
              emissive={themes[theme].base}
              emissiveIntensity={0.13}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}
