import * as T from "three";
import type { HouseStyle } from "../../shared/protocol/index.js";
import { bake } from "./Landmarks.js";
import { hoiAnHouse, tiledRoof } from "./vietnam-houses.js";

export const models = ["hoian", "stilt", "garden", "villa"] as const;
export type Model = Exclude<HouseStyle, "auto">;

// All models fit the small town plot and face +Z. White trim receives the
// owner's colour per instance. Fixed materials keep the architecture readable.
export function makeHouse(model: Model, night: boolean, level = 1) {
  if (level < 1 || level > 3) throw Error("Only levels 1-3 use a house style");
  if (level > 1) return estate(model, night, level === 3);
  if (model === "hoian") return hoiAnHouse(night);
  type Part = Parameters<typeof bake>[0][number];
  const body: Part[] = [],
    trim: Part[] = [];
  const wood = "#754129",
    gold = "#edb44e",
    glass = night ? "#ffe095" : "#19595e",
    cream = "#fff0ce";
  function box(
    c: string | null,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const parts = c ? body : trim;
    parts.push({
      geometry: new T.BoxGeometry(w, h, d),
      position: [x, y, z],
      color: c ?? "#ffffff",
    });
  }
  function roof(y: number, w: number, h: number, d: number, c: string | null) {
    const parts = c ? body : trim;
    parts.push({
      geometry: tiledRoof(),
      position: [0, y, 0],
      scale: [w, h, d],
      color: c ?? "#ffffff",
    });
    box(gold, 0, y + h, 0, w * 0.56, 0.012, 0.015);
  }
  function shrub(x: number, z: number) {
    box("#b96237", x, 0.036, z, 0.037, 0.048, 0.038);
    body.push({
      geometry: new T.DodecahedronGeometry(0.038),
      color: "#589044",
      position: [x, 0.083, z],
      scale: [0.8, 1.16, 0.8],
    });
  }
  if (model !== "stilt") box(null, 0, 0.014, 0, 0.29, 0.028, 0.298);
  if (model === "stilt") {
    box(null, 0, 0.014, 0, 0.29, 0.028, 0.298);
    for (const x of [-0.106, 0, 0.106])
      for (const z of [-0.093, 0.098])
        box(wood, x, 0.08, z, 0.021, 0.14, 0.021);
    for (let i = 0; i < 5; i++)
      box(
        "#c78347",
        0,
        0.039 + i * 0.025,
        0.153 - i * 0.018,
        0.08,
        0.024,
        0.034,
      );
    // Timber longhouse on posts with front steps and a woven balcony.
    box("#b16a39", 0, 0.15, 0, 0.289, 0.028, 0.28);
    box("#dc9646", 0, 0.216, -0.019, 0.238, 0.117, 0.184);
    for (const x of [-0.078, 0, 0.078]) {
      box(wood, x, 0.213, 0.075, 0.054, 0.098, 0.009);
      box(glass, x, 0.222, 0.081, 0.037, 0.064, 0.008);
    }
    for (let k = -4; k <= 4; k++)
      if (Math.abs(k) > 1)
        box(wood, k * 0.032, 0.193, 0.13, 0.009, 0.063, 0.009);
    for (const sign of [-1, 1]) {
      box(null, sign * 0.096, 0.223, 0.13, 0.086, 0.014, 0.018);
      box(glass, sign * 0.12, 0.218, -0.016, 0.01, 0.061, 0.103);
    }
    // A steep pitched roof, bamboo ribs and crossed timber finials.
    const gable = new T.Shape();
    gable.moveTo(-0.117, 0);
    gable.lineTo(0, 0.132);
    gable.lineTo(0.117, 0);
    gable.closePath();
    body.push({
      geometry: new T.ExtrudeGeometry(gable, {
        depth: 0.236,
        bevelEnabled: false,
      }).rotateY(Math.PI / 2),
      position: [-0.118, 0.27, 0],
      color: "#af6529",
    });
    for (const side of [-1, 1]) {
      const tilt = side * 0.81;
      trim.push({
        geometry: new T.BoxGeometry(0.324, 0.021, 0.211),
        color: "#ffffff",
        position: [0, 0.343, side * 0.071],
        rotation: [tilt, 0, 0],
      });
      for (const x of [-0.152, -0.08, 0, 0.08, 0.152]) {
        body.push({
          geometry: new T.BoxGeometry(0.009, 0.012, 0.216),
          color: "#ffe1a3",
          position: [x, 0.354, side * 0.079],
          rotation: [tilt, 0, 0],
        });
      }
      for (const x of [-0.144, 0.144])
        body.push({
          geometry: new T.BoxGeometry(0.013, 0.096, 0.012),
          position: [x, 0.417, 0],
          rotation: [side * 0.66, 0, 0],
          color: wood,
        });
    }
    box(gold, 0, 0.426, 0, 0.33, 0.017, 0.021);
  } else if (model === "garden") {
    // Three bays, a tiled veranda, ridge ornaments and ceramic planters.
    box(cream, 0, 0.116, -0.025, 0.258, 0.175, 0.184);
    box("#b65e37", 0, 0.044, 0.083, 0.255, 0.032, 0.087);
    for (const x of [-0.081, 0, 0.081]) {
      box(wood, x, 0.13, 0.07, 0.07, 0.143, 0.016);
      box(glass, x, 0.15, 0.081, 0.053, 0.077, 0.01);
      box(gold, x, 0.15, 0.089, 0.006, 0.079, 0.005);
    }
    for (const x of [-0.121, -0.04, 0.04, 0.121])
      box("#923e22", x, 0.128, 0.119, 0.014, 0.148, 0.014);
    for (const side of [-1, 1]) {
      shrub(side * 0.13, 0.128);
      box(glass, side * 0.13, 0.127, -0.025, 0.01, 0.081, 0.105);
    }
    roof(0.202, 0.329, 0.105, 0.312, "#cf562b");
    roof(0.268, 0.243, 0.084, 0.196, null);
  } else {
    // Coastal villa with stone terraces, blue glass and an upper pergola.
    box(cream, 0, 0.113, 0, 0.257, 0.17, 0.225);
    box(glass, 0, 0.117, 0.113, 0.213, 0.132, 0.009);
    for (const s of [-1, 1]) {
      box(glass, s * 0.129, 0.119, 0, 0.008, 0.12, 0.171);
      box(cream, s * 0.05, 0.113, 0.12, 0.014, 0.147, 0.017);
      shrub(s * 0.12, 0.133);
    }
    box(null, 0, 0.195, 0, 0.305, 0.034, 0.287);
    box(cream, -0.032, 0.267, -0.032, 0.185, 0.133, 0.18);
    box(glass, -0.032, 0.27, 0.062, 0.16, 0.097, 0.01);
    box(glass, -0.126, 0.27, -0.032, 0.01, 0.098, 0.15);
    box("#a5dcd9", 0, 0.242, 0.13, 0.281, 0.059, 0.012);
    box(gold, 0, 0.273, 0.13, 0.294, 0.009, 0.019);
    box(null, -0.032, 0.34, -0.032, 0.231, 0.026, 0.215);
    for (let i = 0; i < 4; i++)
      box(wood, 0.074 + i * 0.021, 0.337, -0.02, 0.012, 0.015, 0.204);
    for (const z of [-0.115, 0.08])
      box(wood, 0.135, 0.27, z, 0.012, 0.132, 0.013);
  }
  return { body: bake(body), trim: bake(trim) };
}

// Integer dimensions in thousandths of a tile, measured from ground level.
function estate(model: Model, night: boolean, grand: boolean) {
  type Part = Parameters<typeof bake>[0][number];
  const body: Part[] = [],
    trim: Part[] = [];
  const oak = "#663522",
    gold = "#ffc455",
    ivory = "#fff1d3",
    jade = "#126b62",
    tile = "#bc4727",
    glass = night ? "#ffe992" : "#174852";
  function add(
    c: string | null,
    geometry: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
  ) {
    (c ? body : trim).push({
      geometry,
      color: c ?? "#ffffff",
      position: [x, y, z],
    });
  }
  function block(
    c: string | null,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    add(c, new T.BoxGeometry(w, h, d), x, y + h / 2, z);
  }
  function dome(c: string, x: number, y: number, z: number, r: number) {
    add(c, new T.DodecahedronGeometry(r), x, y, z);
  }
  function hip(
    c: string | null,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    add(c, tiledRoof().scale(w, h, d), x, y, z);
    block(gold, x, y + h - 4, z, w * 0.6, 11, 14);
  }
  function hall(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    bays: number,
  ) {
    block(c, x, y, z, w, h, d);
    for (let i = 0; i < bays; i++) {
      const dx = x + w * ((i + 0.5) / bays - 0.5),
        dz = z + d / 2;
      block(oak, dx, y + 6, dz, (w / bays) * 0.78, h * 0.86, 10);
      block(glass, dx, y + h * 0.29, dz + 5, (w / bays) * 0.61, h * 0.52, 6);
      block(gold, dx, y + h * 0.29, dz + 9, 5, h * 0.52, 3);
    }
    for (const side of [-1, 1])
      block(glass, x + (side * w) / 2, y + h * 0.27, z, 6, h * 0.54, d * 0.56);
  }
  function tree(x: number, z: number, h: number) {
    block(oak, x, 22, z, 14, h, 14);
    dome("#337551", x - 13, h, z, 36);
    dome("#74a836", x + 12, h + 30, z, 35);
  }
  const w = grand ? 590 : 440;
  block(null, 0, 0, 0, w, 22, 330);
  block("#edcd98", 0, 22, 0, w - 8, 8, 321);
  if (model === "hoian") {
    // Twin shophouses become a lantern inn with a deep balcony.
    const x = grand ? -92 : -75,
      y = grand ? 344 : 247;
    hall("#ffb62d", x, 30, -18, grand ? 310 : 225, y - 30, 202, 3);
    hip(null, x, y, -12, grand ? 364 : 268, 110, 276);
    hall(
      grand ? "#faaa62" : "#74bcb1",
      grand ? 177 : 120,
      30,
      8,
      grand ? 186 : 145,
      151,
      208,
      2,
    );
    hip(tile, grand ? 177 : 120, 181, 8, grand ? 228 : 184, 80, 270);
    block(oak, x, grand ? 183 : 155, 110, grand ? 337 : 243, 15, 95);
    if (grand) {
      for (let i = -5; i <= 5; i++) block(oak, x + i * 32, 197, 150, 8, 63, 8);
      block(null, x, 251, 150, 340, 12, 14);
      for (const dx of [-143, 143]) block(oak, x + dx, 30, 132, 14, 315, 14);
      hip(tile, x, 339, 102, 355, 46, 112);
    } else hip(tile, x, 170, 107, 250, 43, 115);
    for (let i = -2; i <= 2; i++) {
      const px = x + i * (grand ? 63 : 47),
        py = (grand ? 134 : 113) + i * i * 5;
      block(oak, px, py, 149, 4, grand ? 53 : 42, 4);
      dome(i % 2 ? "#e53225" : "#ffab16", px, py, 149, 19);
      block(gold, px, py - 30, 149, 6, 14, 6);
    }
    tree(w / 2 - 38, 126, 86);
  } else if (model === "stilt") {
    // A raised deck links the steep gables of the mountain lodge.
    const deck = grand ? 172 : 134;
    block("#b9773d", 0, deck, 0, w, 23, 313);
    for (const x of [-w * 0.43, -w * 0.17, w * 0.17, w * 0.43])
      for (const z of [-110, 103]) block(oak, x, 30, z, 21, deck, 21);
    for (let i = 0; i < 6; i++)
      block("#de994b", 0, 30 + (i * deck) / 6, 166 - i * 17, 93, deck / 6, 30);
    function hut(x: number, width: number, height: number) {
      const y = deck + 149;
      hall("#de9147", x, deck + 22, -34, width - 48, 127, 188, 3);
      const shape = new T.Shape();
      shape.moveTo(-107, 0);
      shape.lineTo(0, height);
      shape.lineTo(107, 0);
      shape.closePath();
      add(
        oak,
        new T.ExtrudeGeometry(shape, {
          depth: width - 38,
          bevelEnabled: false,
        }).rotateY(Math.PI / 2),
        x - width / 2 + 19,
        y,
        -34,
      );
      for (const sign of [-1, 1]) {
        const tilt = sign * Math.atan2(height, 116),
          length = Math.hypot(height, 116);
        add(
          null,
          new T.BoxGeometry(width, 17, length + 12).rotateX(tilt),
          x,
          y + height / 2,
          -34 + sign * 58,
        );
        for (let i = -2; i <= 2; i++)
          add(
            "#f8cd7d",
            new T.BoxGeometry(8, 10, length + 8).rotateX(tilt),
            x + i * width * 0.219,
            y + height / 2 + 6,
            -34 + sign * 68,
          );
        for (const dx of [-1, 1])
          add(
            oak,
            new T.BoxGeometry(10, 85, 10).rotateX(sign * 0.7),
            x + dx * (width / 2 - 18),
            y + height,
            -34,
          );
      }
      block(gold, x, y + height, -34, width + 8, 14, 19);
    }
    if (grand) {
      hut(-113, 333, 235);
      hut(176, 224, 121);
    } else {
      hut(-38, 350, 164);
      tree(175, 0, 211);
    }
    for (const sign of [-1, 1]) {
      block(oak, sign * (w / 4 + 27), deck + 75, 144, w / 2 - 55, 11, 13);
      for (let i = 0; i < 5; i++)
        block(
          oak,
          sign * (61 + (i * (w / 2 - 70)) / 4),
          deck + 22,
          144,
          10,
          56,
          11,
        );
    }
  } else if (model === "garden") {
    // Walled garden, lotus pool and a separate entrance pavilion.
    const y = grand ? 269 : 223;
    hall(ivory, 0, 30, -55, w - 112, y - 30, 153, 5);
    for (let i = -2; i <= 2; i++)
      block("#983720", (i * (w - 110)) / 5, 30, 63, 15, y - 30, 15);
    hip(grand ? jade : null, 0, y, -40, w - 38, 116, 272);
    if (grand) {
      hip(null, 0, y + 83, -43, 360, 105, 208);
      block("#54cacc", -160, 30, 112, 227, 8, 80);
      for (let i = 0; i < 4; i++)
        dome("#68a43e", -183 + i * 34, 38, 116 + (i % 2) * 17, 12);
      dome("#ff85ac", -146, 48, 135, 10);
      for (const x of [32, 166]) block(tile, x, 30, 122, 21, 153, 22);
      hip(tile, 99, 180, 121, 208, 66, 125);
    } else {
      for (const sign of [-1, 1])
        block(ivory, sign * 135, 30, 150, 152, 47, 12);
    }
    for (const sign of [-1, 1])
      tree(sign * (w / 2 - 41), 85, sign === 1 ? 140 : 111);
  } else {
    // Offset glass wings surround a pool, with a timber pergola or sky terrace.
    const blue = night ? "#ffdf85" : "#2888a2";
    function wing(
      x: number,
      y: number,
      z: number,
      width: number,
      h: number,
      d: number,
    ) {
      block(blue, x, y, z, width, h, d);
      for (const side of [-1, 1])
        block(ivory, x + (side * width) / 2, y, z, 16, h, d + 10);
      for (let i = -1; i <= 1; i++)
        block(ivory, x + i * width * 0.25, y, z + d / 2, 7, h, 8);
      block(ivory, x, y + h, z, width + 47, 23, d + 41);
      block(null, x, y + h + 23, z, width + 48, 10, d + 43);
    }
    wing(0, 30, -54, w - 69, 148, 165);
    wing(grand ? 93 : -80, 211, -19, grand ? 323 : 188, 143, 204);
    block(ivory, 0, 30, 105, w - 42, 27, 108);
    block("#2ccdd5", 0, 57, 104, w - 72, 4, 87);
    for (let i = 0; i < 5; i++)
      block("#c5ffff", i * 37 - 77, 61, 85 + (i % 2) * 28, 25, 2, 4);
    if (grand) {
      wing(-125, 211, -51, 178, 233, 150);
      block("#67ae50", 95, 387, -23, 310, 12, 184);
      for (let i = 0; i < 4; i++) dome("#4a8d49", i * 67, 407, -71, 30);
      for (let i = 0; i < 5; i++)
        block(oak, -221 + i * 16, 211, 38, 9, 240, 16);
    } else {
      for (const z of [-130, 64]) block(oak, 177, 211, z, 13, 139, 13);
      for (let i = 0; i < 6; i++)
        block("#b06c3b", 42 + i * 28, 350, -32, 16, 16, 212);
    }
    tree(grand ? -251 : 172, 94, 155);
  }
  return {
    body: bake(body).scale(0.001, 0.001, 0.001),
    trim: bake(trim).scale(0.001, 0.001, 0.001),
  };
}
