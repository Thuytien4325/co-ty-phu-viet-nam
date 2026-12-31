import * as THREE from "three";
import { bake } from "./Landmarks.js";

// Four pitched faces with a short ridge, swept corners and a stepped tile edge.
// Unit dimensions let town houses and larger inns share this silhouette.
export function tiledRoof() {
  const vertices: number[] = [];
  type Point = [number, number, number];
  const tri = (a: Point, b: Point, c: Point) => vertices.push(...a, ...b, ...c);
  const ring = (w: number, d: number, y: number, lift: number): Point[] => {
    const points: Point[] = [];
    for (const [x, z] of [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      for (const t of [0, 0.15, 0.5, 0.85]) {
        const a = x * (1 - t) + z * t,
          b = z * (1 - t) - x * t;
        points.push([w * a, y + lift * Math.abs(a * b) ** 5, d * b]);
      }
    }
    return points;
  };
  let previous = ring(0.49, 0.49, -0.08, 0.23);
  const bottom: Point = [0, -0.08, 0];
  for (let i = 0; i < 16; i++) tri(bottom, previous[(i + 1) % 16], previous[i]);
  for (const [w, d, h, lift] of [
    [0.5, 0.5, 0.065, 0.24],
    [0.435, 0.392, 0.16, 0.12],
    [0.372, 0.27, 0.36, 0.06],
    [0.295, 0.13, 0.69, 0.02],
    [0.25, 0.035, 1, 0.06],
  ]) {
    const next = ring(w, d, h, lift);
    for (let i = 0; i < 16; i++) {
      const j = (i + 1) % 16;
      tri(previous[i], previous[j], next[i]);
      tri(previous[j], next[j], next[i]);
    }
    previous = next;
  }
  for (let i = 0; i < 16; i++)
    tri([0, 1, 0], previous[i], previous[(i + 1) % 16]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.computeVertexNormals();
  return geometry;
}

export function hoiAnHouse(night = false, tet = false) {
  type Piece = Parameters<typeof bake>[0][number];
  const fixed: Piece[] = [],
    paint: Piece[] = [];
  function block(
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    parts = fixed,
  ) {
    parts.push({
      geometry: new THREE.BoxGeometry(w, h, d),
      color,
      position: [x, y, z],
    });
  }
  const wood = "#643322",
    ochre = "#ffcb55",
    teal = night ? "#fff991" : "#174e4a";
  block("#ffffff", 0, 0.022, 0, 0.25, 0.044, 0.28, paint);
  block(ochre, 0, 0.135, 0, 0.218, 0.19, 0.233);
  // A painted dado below the windows keeps the ochre facade visible.
  block("#ffffff", 0, 0.064, 0, 0.221, 0.04, 0.236, paint);
  block(wood, 0, 0.202, 0, 0.237, 0.022, 0.255);
  for (const side of [-1, 1]) {
    if (tet) {
      for (const x of [-0.055, 0.055]) {
        block("#d41724", x, 0.122, side * 0.136, 0.019, 0.129, 0.008);
        for (const y of [0.09, 0.123, 0.156])
          block("#ffd359", x, y, side * 0.142, 0.009, 0.014, 0.005);
      }
      block("#d41724", 0, 0.203, side * 0.145, 0.132, 0.028, 0.009);
      block("#ffdb52", 0, 0.203, side * 0.152, 0.074, 0.01, 0.006);
    }
    block(wood, 0, 0.112, side * 0.119, 0.087, 0.14, 0.012);
    block("#f2b54a", 0, 0.112, side * 0.126, 0.006, 0.134, 0.004);
    for (const x of [-0.082, 0.082]) {
      block(teal, x, 0.124, side * 0.12, 0.043, 0.075, 0.009);
      block(wood, x, 0.119, side * 0.14, 0.012, 0.17, 0.012);
      block(teal, side * 0.11, 0.124, x * 0.69, 0.009, 0.081, 0.056);
    }
    block("#ffffff", side * 0.116, 0.078, 0, 0.015, 0.032, 0.244, paint);
  }
  paint.push({
    geometry: tiledRoof(),
    position: [0, 0.221, 0],
    scale: [0.292, 0.117, 0.345],
    color: "#ffffff",
  });
  for (const s of [-1, 1]) {
    block("#f6d795", 0, 0.055, s * 0.144, 0.137, 0.019, 0.039);
    block("#fff4ce", 0, 0.037, s * 0.163, 0.16, 0.015, 0.036);
    block("#3b2b26", 0, 0.195, s * 0.148, 0.183, 0.023, 0.013);
    block("#ffcd59", 0, 0.196, s * 0.156, 0.072, 0.01, 0.004);
    for (const x of [-0.082, 0.082]) {
      block("#ffdf96", x, 0.128, s * 0.126, 0.04, 0.006, 0.004);
      block("#ffdf96", x, 0.128, s * 0.126, 0.005, 0.065, 0.004);
      block("#f8e1ab", s * 0.116, 0.129, x * 0.69, 0.006, 0.006, 0.058);
      block("#e89b47", s * 0.116, 0.076, x * 0.69, 0.021, 0.015, 0.08);
      for (const offset of [-0.018, 0.018])
        fixed.push({
          geometry: new THREE.IcosahedronGeometry(0.019, 0),
          color: offset < 0 ? "#438447" : "#84af47",
          position: [s * 0.125, 0.092, x * 0.69 + offset],
        });
    }
    for (let j = -2; j <= 2; j++) {
      const rail = new THREE.CatmullRomCurve3([
        new THREE.Vector3(j * 0.026, 0.338, 0),
        new THREE.Vector3(j * 0.038, 0.266, s * 0.093),
        new THREE.Vector3(j * 0.046, 0.232, s * 0.168),
      ]);
      paint.push({
        geometry: new THREE.TubeGeometry(rail, 5, 0.0036, 4),
        color: "#c6ccd6",
      });
    }
  }
  block("#ffae49", 0, 0.341, 0, 0.185, 0.016, 0.019);
  for (const x of [-0.091, 0.091]) {
    block(wood, x, 0.354, 0, 0.014, 0.035, 0.02);
    fixed.push({
      geometry: new THREE.SphereGeometry(tet ? 0.029 : 0.022, 8, 6),
      position: [x, 0.169, 0.155],
      scale: [1, 1.3, 1],
      color: tet && night ? "#ff9036" : "#f52916",
    });
    if (tet) {
      block("#ffdb5d", x, 0.17, 0.155, 0.061, 0.008, 0.061);
      block("#ffcf42", x, 0.119, 0.155, 0.013, 0.035, 0.013);
    }
    block("#ffce52", x, 0.134, 0.155, 0.009, 0.025, 0.009);
  }
  block("#ffffff", 0, 0.217, 0.153, 0.245, 0.021, 0.02, paint);
  block("#ffffff", 0, 0.217, -0.153, 0.245, 0.021, 0.02, paint);
  return { body: bake(fixed), trim: bake(paint) };
}

/** Two-story Hanoi Old Quarter tube house with balcony, shutters and shop awning. */
export function oldQuarterTubeHouse(night = false) {
  type Piece = Parameters<typeof bake>[0][number];
  const parts: Piece[] = [];
  const box = (
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) =>
    parts.push({
      geometry: new THREE.BoxGeometry(w, h, d),
      color,
      position: [x, y, z],
    });
  const wall = "#f5dfa0";
  const wood = "#5c2e1c";
  const win = night ? "#fff688" : "#1e5652";
  // Stone base plinth
  box("#cfc6b4", 0, 0.015, 0, 0.22, 0.03, 0.24);
  // Ground floor shop + dark wood awning
  box(wall, 0, 0.1, 0, 0.19, 0.14, 0.2);
  box(wood, 0, 0.09, 0.104, 0.1, 0.11, 0.01);
  box("#c4422c", 0, 0.172, 0.118, 0.21, 0.022, 0.05);
  // Second floor + balcony + shuttered windows
  box("#fae8b4", 0, 0.235, -0.01, 0.18, 0.13, 0.18);
  box(wood, 0, 0.202, 0.102, 0.19, 0.028, 0.036);
  for (const sx of [-1, 1]) {
    box(win, sx * 0.045, 0.24, 0.082, 0.042, 0.065, 0.01);
    box("#2d6e4e", sx * 0.075, 0.24, 0.084, 0.018, 0.065, 0.01);
    box(win, sx * 0.098, 0.235, 0, 0.01, 0.06, 0.055);
  }
  // Curved terracotta roof
  parts.push({
    geometry: tiledRoof(),
    position: [0, 0.305, -0.01],
    scale: [0.24, 0.095, 0.25],
    color: "#b9482e",
  });
  box("#f4c24f", 0, 0.398, -0.01, 0.14, 0.014, 0.016);
  return bake(parts);
}

/** Open-pillar crimson & gold Old Quarter pavilion / tea house. */
export function villagePavilionGeo(night = false) {
  type Piece = Parameters<typeof bake>[0][number];
  const parts: Piece[] = [];
  const box = (
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) =>
    parts.push({
      geometry: new THREE.BoxGeometry(w, h, d),
      color,
      position: [x, y, z],
    });
  const lacquer = "#8c2a1f";
  const gold = "#f4c24f";
  box("#cfc6b4", 0, 0.018, 0, 0.24, 0.036, 0.24);
  for (const sx of [-0.085, 0.085]) {
    for (const sz of [-0.085, 0.085]) {
      box(lacquer, sx, 0.1, sz, 0.02, 0.14, 0.02);
    }
  }
  // Central altar/tea table and warm lantern
  box("#6d4a30", 0, 0.055, 0, 0.08, 0.04, 0.08);
  parts.push({
    geometry: new THREE.SphereGeometry(0.022, 8, 6),
    position: [0, 0.145, 0],
    color: night ? "#fff688" : "#ff9f33",
  });
  parts.push({
    geometry: tiledRoof(),
    position: [0, 0.17, 0],
    scale: [0.28, 0.105, 0.28],
    color: "#a63a28",
  });
  parts.push({
    geometry: tiledRoof(),
    position: [0, 0.245, 0],
    scale: [0.17, 0.075, 0.17],
    color: "#c4422c",
  });
  box(gold, 0, 0.32, 0, 0.03, 0.03, 0.03);
  return bake(parts);
}

/** Elevated Vietnamese wooden stilt house (Nha san) with steep roof and ladder. */
export function nhaSanGeo() {
  type Piece = Parameters<typeof bake>[0][number];
  const parts: Piece[] = [];
  const box = (
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) =>
    parts.push({
      geometry: new THREE.BoxGeometry(w, h, d),
      color,
      position: [x, y, z],
    });
  const wood = "#6e4226";
  const thatch = "#cfa658";
  // Four wooden stilts
  for (const sx of [-0.075, 0.075]) {
    for (const sz of [-0.075, 0.075]) {
      box(wood, sx, 0.055, sz, 0.018, 0.11, 0.018);
    }
  }
  // Wooden floor deck & bamboo walls
  box("#8c5632", 0, 0.115, 0, 0.22, 0.018, 0.24);
  box("#b5844e", 0, 0.17, -0.01, 0.17, 0.095, 0.17);
  box("#3d2516", 0, 0.165, 0.078, 0.055, 0.075, 0.01);
  // Front wooden ladder
  box(wood, 0, 0.058, 0.135, 0.045, 0.12, 0.012);
  // Steep thatched roof
  parts.push({
    geometry: tiledRoof(),
    position: [0, 0.225, -0.005],
    scale: [0.25, 0.14, 0.27],
    color: thatch,
  });
  box("#7b5234", 0, 0.36, -0.005, 0.15, 0.016, 0.016);
  return bake(parts);
}

/** Traditional 3-bay Northern Vietnamese brick-yard house (Nha ba gian). */
export function nhaBaGianGeo(night = false) {
  type Piece = Parameters<typeof bake>[0][number];
  const parts: Piece[] = [];
  const box = (
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) =>
    parts.push({
      geometry: new THREE.BoxGeometry(w, h, d),
      color,
      position: [x, y, z],
    });
  const wood = "#5e301d";
  const win = night ? "#fff688" : "#2e1a10";
  // Red brick courtyard base
  box("#b8553b", 0, 0.014, 0.01, 0.34, 0.028, 0.26);
  // Main 3-bay whitewashed/ochre body
  box("#f5e3b8", 0, 0.095, -0.015, 0.3, 0.135, 0.17);
  // Veranda pillars + 3 wooden bay doors
  for (const sx of [-0.12, -0.04, 0.04, 0.12]) {
    box(wood, sx, 0.095, 0.088, 0.014, 0.135, 0.014);
  }
  for (const dx of [-0.08, 0, 0.08]) {
    box(dx === 0 ? wood : win, dx, 0.085, 0.072, 0.046, 0.095, 0.01);
  }
  // Wide curved terracotta roof
  parts.push({
    geometry: tiledRoof(),
    position: [0, 0.165, -0.005],
    scale: [0.35, 0.115, 0.24],
    color: "#c4422c",
  });
  box("#f4c24f", 0, 0.278, -0.005, 0.22, 0.014, 0.016);
  return bake(parts);
}

/** Three-tiered Vietnamese pagoda tower (Thap Chua) with golden spire. */
export function chuaThapGeo(night = false) {
  type Piece = Parameters<typeof bake>[0][number];
  const parts: Piece[] = [];
  const box = (
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) =>
    parts.push({
      geometry: new THREE.BoxGeometry(w, h, d),
      color,
      position: [x, y, z],
    });
  const wall = night ? "#ffe48f" : "#d9ab62";
  const roof = "#a63a28";
  box("#cfc6b4", 0, 0.016, 0, 0.22, 0.032, 0.22);
  const tiers = [
    { y: 0.032, w: 0.15, h: 0.08, rScale: 0.24, rH: 0.065 },
    { y: 0.135, w: 0.115, h: 0.075, rScale: 0.19, rH: 0.058 },
    { y: 0.23, w: 0.085, h: 0.065, rScale: 0.14, rH: 0.052 },
  ];
  for (const t of tiers) {
    box(wall, 0, t.y + t.h / 2, 0, t.w, t.h, t.w);
    box(
      "#5c2e1c",
      0,
      t.y + t.h / 2,
      t.w / 2 + 0.004,
      t.w * 0.36,
      t.h * 0.65,
      0.008,
    );
    parts.push({
      geometry: tiledRoof(),
      position: [0, t.y + t.h, 0],
      scale: [t.rScale, t.rH, t.rScale],
      color: roof,
    });
  }
  parts.push({
    geometry: new THREE.ConeGeometry(0.018, 0.065, 6),
    position: [0, 0.37, 0],
    color: "#f4c24f",
  });
  return bake(parts);
}

// The entire courtyard stays inside the 1 x 0.56 building band.
// The tree is instanced separately so it can give way to the third house.
export function courtyard(tet: boolean, night: boolean) {
  type Part = Parameters<typeof bake>[0][number];
  const paving: Part[] = [],
    tree: Part[] = [];
  function slab(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
  ) {
    paving.push({
      geometry: new THREE.BoxGeometry(w, h, d),
      position: [x, y, z],
      color,
    });
  }
  slab(0, 0.008, 0, 0.928, 0.016, 0.515, "#d8bd90");
  slab(0, 0.018, 0, 0.902, 0.01, 0.49, "#96bc68");
  slab(0, 0.025, 0, 0.427, 0.009, 0.472, "#f2d8ac");
  for (const side of [-1, 1]) {
    slab(0, 0.032, side * 0.203, 0.152, 0.01, 0.054, "#fff2d0");
    for (const x of [-0.313, 0.313]) {
      slab(x, 0.042, side * 0.202, 0.224, 0.041, 0.065, "#b96d48");
      slab(x, 0.068, side * 0.202, 0.229, 0.042, 0.073, "#44833d");
      for (const offset of [-0.072, 0, 0.072]) {
        paving.push({
          geometry: new THREE.IcosahedronGeometry(0.028, 0),
          position: [x + offset, 0.094, side * 0.201],
          color: offset === 0 ? "#ffe357" : tet ? "#ff6478" : "#fff3c8",
        });
      }
    }
  }
  tree.push({
    geometry: new THREE.CylinderGeometry(0.013, 0.026, 0.17, 6),
    position: [0.319, 0.107, 0],
    color: "#76472b",
  });
  for (const [dx, y, z, r, color] of [
    [0, 0.204, 0, 0.112, tet ? "#fda126" : "#54993c"],
    [-0.044, 0.247, 0.01, 0.073, tet ? "#ffce37" : "#8ac443"],
    [0.045, 0.178, 0.039, 0.067, tet ? "#ffbe28" : "#69ae45"],
  ] as const) {
    tree.push({
      geometry: new THREE.DodecahedronGeometry(r, 0),
      position: [0.319 + dx, y, z],
      color,
    });
  }
  for (const [x, y] of [
    [0.254, 0.218],
    [0.359, 0.246],
    [0.324, 0.172],
  ]) {
    tree.push({
      geometry: new THREE.IcosahedronGeometry(0.028, 0),
      position: [x, y, 0.09],
      color: tet ? (night ? "#fff391" : "#fff0ad") : "#ff9623",
    });
  }
  return { paving: bake(paving), tree: bake(tree) };
}
