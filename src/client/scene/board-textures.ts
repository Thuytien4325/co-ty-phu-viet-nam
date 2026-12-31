import * as THREE from "three";
import { type BoardRule, ECONOMY, getBoard } from "../../shared/board/index.js";
import type { KeepCard, Seat } from "../../shared/engine/index.js";
import { type Palette, themes } from "../board-themes.js";
import type { Locale } from "../i18n.js";
import { PLAYER_COLORS, tileColor, tileName } from "../ui/board-display.js";
import type { Season, Sky } from "../weather.js";
import {
  BUILDING_BAND,
  INNER_HALF,
  LOT_DEPTH,
  LOT_WIDTH,
  PRICE_BAND,
  ROAD_WIDTH,
  START_BANK_PRINT,
  screenTop,
  TOWN_HALF,
} from "./board-layout.js";
import {
  AVENUE_HALF_WIDTH,
  AVENUE_START,
  avenuePoint,
  CAROUSEL,
  cornerDirection,
  FERRIS_WHEEL,
  HELIPAD,
  lawnPoint,
  PLAZA_RADIUS,
  PLOT_DEPTH,
  PLOT_WIDTH,
  POND,
  plotInset,
  RING_HALF_WIDTH,
  RING_RADIUS,
  TURNING_CIRCLE,
  TURNING_CIRCLE_PAVED,
  townPlots,
} from "./town-layout.js";
import { vietnamPlaza } from "./vietnam-plaza.js";

// Printed board art, painted once per change into canvas textures. Every
// canvas keeps one density on both axes so letters are never stretched.

const PIXELS_PER_UNIT = 300;
export const INK = "#1d3a46";
export const PAPER = "#fdfaf3";
const DISPLAY_FONT =
  "'Segoe UI Black', 'Arial Black', 'Segoe UI', system-ui, sans-serif";
const LABEL_FONT = "'Segoe UI', 'Trebuchet MS', system-ui, sans-serif";
const WHEEL_COLORS = [
  "#ef5b74",
  "#f6b93b",
  "#5bbf74",
  "#41a9d8",
  "#9a6bd0",
  "#f5874a",
];

type Context = CanvasRenderingContext2D;

export function canvasTexture(
  width: number,
  height: number,
  paint: (context: Context) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context) {
    context.textAlign = "center";
    context.textBaseline = "middle";
    paint(context);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const mixA = new THREE.Color();
const mixB = new THREE.Color();
export function mix(color: string, other: string, amount: number) {
  return `#${mixA.set(color).lerp(mixB.set(other), amount).getHexString()}`;
}
/** Road markings stay close to the asphalt so they never compete with the tiles. */
const ASPHALT = "#86929a";
const ROAD_PAINT = mix(ASPHALT, "#eef1ea", 0.9);
const ROAD_CURB = mix(ASPHALT, "#dfe4dc", 0.55);

/** Board prints use the compact amounts of a printed board: 350K, 1,2M. */
export function boardAmount(value: number, locale: Locale) {
  const format = (amount: number, digits: number) =>
    new Intl.NumberFormat(
      locale === "vi" ? "vi-VN" : locale === "fr" ? "fr-CH" : "en-GB",
      {
        maximumFractionDigits: digits,
      },
    ).format(amount);
  if (Math.abs(value) >= 1_000_000) return `${format(value / 1_000_000, 2)}M`;
  if (Math.abs(value) >= 1000) return `${format(value / 1000, 1)}K`;
  return format(value, 0);
}

/** Largest font size up to `size` that fits `text` within `maxWidth`. */
function fitText(
  context: Context,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  weight: number,
  family: string,
  minimum = size * 0.55,
  stroke?: { readonly color: string; readonly width: number },
) {
  let current = size;
  context.font = `${weight} ${current}px ${family}`;
  while (current > minimum && context.measureText(text).width > maxWidth) {
    current -= 2;
    context.font = `${weight} ${current}px ${family}`;
  }
  if (stroke) {
    context.save();
    context.lineJoin = "round";
    context.strokeStyle = stroke.color;
    context.lineWidth = stroke.width;
    context.strokeText(text, x, y, maxWidth);
    context.restore();
  }
  context.fillText(text, x, y, maxWidth);
}

function wheel(context: Context, x: number, y: number, radius: number) {
  context.save();
  context.fillStyle = "#00000014";
  context.beginPath();
  context.arc(x + 4, y + 6, radius, 0, Math.PI * 2);
  context.fill();
  for (let wedge = 0; wedge < 6; wedge++) {
    context.fillStyle = WHEEL_COLORS[wedge];
    context.beginPath();
    context.moveTo(x, y);
    context.arc(
      x,
      y,
      radius,
      (wedge * Math.PI) / 3 - Math.PI / 2,
      ((wedge + 1) * Math.PI) / 3 - Math.PI / 2,
    );
    context.closePath();
    context.fill();
  }
  context.lineWidth = radius * 0.08;
  context.strokeStyle = "#fffaf0";
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = "#fffaf0";
  context.beginPath();
  context.arc(x, y, radius * 0.3, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = INK;
  context.font = `900 ${Math.round(radius * 0.42)}px ${DISPLAY_FONT}`;
  context.fillText("?", x, y + radius * 0.02);
  context.restore();
}

function umbrella(context: Context, x: number, y: number, size: number) {
  context.save();
  context.strokeStyle = "#7b5a3c";
  context.lineWidth = size * 0.07;
  context.beginPath();
  context.moveTo(x, y - size * 0.15);
  context.lineTo(x + size * 0.12, y + size * 0.62);
  context.stroke();
  for (let panel = 0; panel < 4; panel++) {
    context.fillStyle = panel % 2 ? "#fffaf0" : "#ef6a55";
    context.beginPath();
    context.moveTo(x, y - size * 0.15);
    context.arc(
      x,
      y - size * 0.15,
      size * 0.5,
      Math.PI + (panel * Math.PI) / 4,
      Math.PI + ((panel + 1) * Math.PI) / 4,
    );
    context.closePath();
    context.fill();
  }
  context.restore();
}

/** Vivid pennant colors for festival garlands. */
export const FESTIVAL_COLORS = [
  "#ff4a3d",
  "#ffcf26",
  "#1fa8ff",
  "#6fd13a",
  "#ff5fc4",
  "#ff8f1f",
] as const;

/** Seeded noise, so a lot repaints identically whenever its print changes. */
function noise(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fine grain over a smooth surface: concrete, stucco, sand or plaster. */
function speckle(
  context: Context,
  seed: number,
  width: number,
  height: number,
  light: string,
  dark: string,
  y = 0,
) {
  const next = noise(seed);
  const count = Math.round(width * height * 0.005);
  for (let grain = 0; grain < count; grain++) {
    context.fillStyle = next() < 0.5 ? light : dark;
    const size = 1 + next() * 2.4;
    context.fillRect(next() * width, y + next() * height, size, size);
  }
}

/** Light smooth concrete: the price strips and the special squares. */
const CONCRETE = "#eeecf0";

function paintConcrete(
  context: Context,
  seed: number,
  width: number,
  height: number,
  y = 0,
  base = CONCRETE,
) {
  context.fillStyle = base;
  context.fillRect(0, y, width, height);
  speckle(context, seed, width, height, "#fbfafc", "#dedae3", y);
}

type Point = readonly [number, number];

/** A raised paving stone: lit along its top edge, shaded along its lower one. */
function stone(context: Context, path: () => void, face: string) {
  context.save();
  context.fillStyle = mix(face, INK, 0.09);
  context.translate(1.5, 2);
  path();
  context.fill();
  context.fillStyle = mix(face, "#ffffff", 0.32);
  context.translate(-2.5, -3);
  path();
  context.fill();
  context.restore();
  context.fillStyle = face;
  path();
  context.fill();
}

function rect(
  context: Context,
  x: number,
  y: number,
  width: number,
  height: number,
  radius = 3,
) {
  return () => {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
  };
}

function polygon(context: Context, points: readonly Point[]) {
  return () => {
    context.beginPath();
    for (const [x, y] of points) context.lineTo(x, y);
    context.closePath();
  };
}

/**
 * The joints between stones: only a little deeper than the stones, so the
 * pattern stays a texture and never competes with names and prices. Pavements
 * in the lightest colors (orange, yellow, teal, pink) pass a `depth` so their
 * joints read as clearly as the others.
 */
function joint(color: string, depth = 0) {
  return mix(mix(PAPER, color, 0.64 + depth), INK, 0.05 + depth / 2);
}

/** One stone's face in the country's color, varied from stone to stone. */
function face(color: string, next: () => number, light = 0.44, spread = 0.05) {
  return mix(PAPER, color, light + next() * spread);
}

type Pavement = (
  context: Context,
  color: string,
  width: number,
  height: number,
  next: () => number,
) => void;

/**
 * Smooth concrete slabs: flat faces with a fine grain and thin saw-cut joints,
 * offset by `stagger` from one row to the next.
 */
function concreteSlabs(
  slabWidth: number,
  slabHeight: number,
  stagger: number,
): Pavement {
  return (context, color, width, height, next) => {
    const base = mix(PAPER, color, 0.52);
    context.fillStyle = base;
    context.fillRect(0, 0, width, height);
    speckle(
      context,
      Math.floor(next() * 0xffffffff),
      width,
      height,
      mix(base, "#ffffff", 0.24),
      mix(base, INK, 0.08),
    );
    const cut = mix(base, INK, 0.2);
    const lip = mix(base, "#ffffff", 0.45);
    for (let row = 0; row * slabHeight < height; row++) {
      const y = row * slabHeight;
      for (let x = row % 2 ? -stagger : 0; x < width; x += slabWidth) {
        // Each slab is poured a shade apart, as real concrete is.
        context.fillStyle = next() < 0.5 ? "#ffffff12" : "#1d3a460c";
        context.fillRect(x, y, slabWidth, slabHeight);
        context.fillStyle = cut;
        context.fillRect(x - 1, y, 2.5, slabHeight);
        context.fillStyle = lip;
        context.fillRect(x + 1.5, y, 1.5, slabHeight);
      }
      context.fillStyle = cut;
      context.fillRect(0, y - 1, width, 2.5);
      context.fillStyle = lip;
      context.fillRect(0, y + 1.5, width, 1.5);
    }
  };
}

const lawn: Pavement = (context, color, width, height, next) => {
  const base = mix(PAPER, color, 0.56);
  context.fillStyle = base;
  context.fillRect(0, 0, width, height);
  context.fillStyle = mix(base, "#ffffff", 0.08);
  for (let y = 0; y < height; y += 64) context.fillRect(0, y, width, 32);
  context.lineWidth = 2;
  context.lineCap = "round";
  const blades = Math.round((width * height) / 240);
  for (let blade = 0; blade < blades; blade++) {
    const [x, y, length] = [next() * width, next() * height, 4 + next() * 5];
    context.strokeStyle =
      next() < 0.6 ? mix(base, INK, 0.085) : mix(base, "#ffffff", 0.22);
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + (next() - 0.5) * 4, y - length);
    context.stroke();
  }
};

const flagstones: Pavement = (context, color, width, height, next) => {
  context.fillStyle = joint(color, 0.12);
  context.fillRect(0, 0, width, height);
  for (let y = 0; y < height; ) {
    const row = 44 + Math.round(next() * 22);
    for (let x = -Math.round(next() * 50); x < width; ) {
      const length = 56 + Math.round(next() * 60);
      stone(
        context,
        rect(context, x + 2.5, y + 2.5, length - 5, row - 5, 5),
        face(color, next),
      );
      x += length;
    }
    y += row;
  }
};

const mosaic: Pavement = (context, color, width, height) => {
  context.fillStyle = joint(color);
  context.fillRect(0, 0, width, height);
  const [light, dark] = [mix(PAPER, color, 0.4), mix(PAPER, color, 0.62)];
  for (let y = 0; y < height; y += 16)
    for (let x = 0; x < width; x += 16) {
      const wave = (y + 208 + Math.sin((x + 8) / 34) * 20) % 80;
      context.fillStyle = wave < 22 ? dark : light;
      context.fillRect(x + 1.5, y + 1.5, 13, 13);
    }
};

const crazyPaving: Pavement = (context, color, width, height, next) => {
  context.fillStyle = joint(color, 0.12);
  context.fillRect(0, 0, width, height);
  const cell = 74;
  const corners: Point[][] = [];
  for (let row = 0; row * cell <= height + cell; row++)
    corners.push(
      Array.from({ length: Math.ceil(width / cell) + 2 }, (_, column) => [
        (column - 0.5) * cell + (next() - 0.5) * 36,
        (row - 0.5) * cell + (next() - 0.5) * 36,
      ]),
    );
  for (let row = 0; row + 1 < corners.length; row++)
    for (let column = 0; column + 1 < corners[row].length; column++) {
      const quad = [
        corners[row][column],
        corners[row][column + 1],
        corners[row + 1][column + 1],
        corners[row + 1][column],
      ];
      const cx = quad.reduce((sum, [x]) => sum + x, 0) / 4;
      const cy = quad.reduce((sum, [, y]) => sum + y, 0) / 4;
      // Each stone shrinks toward its middle, leaving an even joint.
      const inset = quad.map(([x, y]): Point => {
        const distance = Math.hypot(cx - x, cy - y) || 1;
        return [x + ((cx - x) * 4) / distance, y + ((cy - y) * 4) / distance];
      });
      stone(context, polygon(context, inset), face(color, next));
    }
};

const slate: Pavement = (context, color, width, height, next) => {
  context.fillStyle = joint(color, 0.12);
  context.fillRect(0, 0, width, height);
  for (let row = 0; row * 70 < height; row++)
    for (let x = row % 2 ? -52 : 0; x < width; x += 104)
      stone(
        context,
        rect(context, x + 2.5, row * 70 + 2.5, 99, 65, 4),
        face(color, next, 0.46, 0.04),
      );
};

const deck: Pavement = (context, color, width, height, next) => {
  context.fillStyle = joint(color, 0.12);
  context.fillRect(0, 0, width, height);
  context.lineWidth = 1.2;
  for (let row = 0; row * 40 < height; row++) {
    const butt = 60 + next() * (width - 120);
    for (const [from, to] of [
      [0, butt],
      [butt, width],
    ]) {
      const plank = face(color, next, 0.44);
      stone(
        context,
        rect(context, from + 2.5, row * 40 + 3, to - from - 5, 34, 3),
        plank,
      );
      context.strokeStyle = mix(plank, INK, 0.055);
      for (const offset of [12, 25]) {
        const y = row * 40 + offset + next() * 3;
        context.beginPath();
        context.moveTo(from + 6, y);
        context.bezierCurveTo(
          from + (to - from) * 0.35,
          y - 2,
          from + (to - from) * 0.65,
          y + 2,
          to - 6,
          y,
        );
        context.stroke();
      }
    }
  }
};

// Each country paves its cities its own way, in its own color, as on the
// reference boards: a lawn, flagstones, a wave mosaic, square concrete slabs
// for Germany, long concrete slabs for Switzerland, crazy paving,
// slate and a timber deck.
const COUNTRY_PAVEMENTS: readonly Pavement[] = [
  lawn,
  flagstones,
  mosaic,
  concreteSlabs(100, 100, 0),
  concreteSlabs(150, 74, 75),
  crazyPaving,
  slate,
  deck,
];

/** A tax form with a red stamp, lying on the concrete of the tax office. */
function taxForm(context: Context, x: number, y: number, size: number) {
  const [width, height, fold] = [size * 0.72, size * 0.92, size * 0.17];
  context.save();
  context.translate(x, y);
  context.rotate(-0.14);
  context.fillStyle = "#1d3a4624";
  context.fillRect(-width / 2 + 7, -height / 2 + 9, width, height);
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.moveTo(-width / 2, -height / 2);
  context.lineTo(width / 2 - fold, -height / 2);
  context.lineTo(width / 2, -height / 2 + fold);
  context.lineTo(width / 2, height / 2);
  context.lineTo(-width / 2, height / 2);
  context.closePath();
  context.fill();
  context.fillStyle = "#d9d4de";
  context.beginPath();
  context.moveTo(width / 2 - fold, -height / 2);
  context.lineTo(width / 2 - fold, -height / 2 + fold);
  context.lineTo(width / 2, -height / 2 + fold);
  context.closePath();
  context.fill();
  context.fillStyle = "#c4ccd2";
  for (let line = 0; line < 4; line++)
    context.fillRect(
      -width / 2 + size * 0.08,
      -height / 2 + size * (0.22 + line * 0.13),
      width * (line === 3 ? 0.42 : 0.7),
      size * 0.045,
    );
  context.strokeStyle = "#d8473a";
  context.fillStyle = "#d8473a";
  context.lineWidth = size * 0.045;
  context.beginPath();
  context.arc(width * 0.14, height * 0.24, size * 0.16, 0, Math.PI * 2);
  context.stroke();
  context.font = `900 ${Math.round(size * 0.19)}px ${DISPLAY_FONT}`;
  context.fillText("%", width * 0.14, height * 0.24 + 1);
  context.restore();
}

/**
 * A whole beach, the one lot printed in a single piece: sea at the screen-top
 * end, a foamy shoreline, then grainy sand all the way to the edge.
 */
function paintBeach(
  context: Context,
  index: number,
  width: number,
  height: number,
  band: number,
) {
  const next = noise(index + 7);
  const shore = band * 0.62;
  const sea = context.createLinearGradient(0, 0, 0, shore);
  sea.addColorStop(0, "#41b9d6");
  sea.addColorStop(1, "#8ee0ec");
  context.fillStyle = sea;
  context.fillRect(0, 0, width, shore + 16);
  context.strokeStyle = "#e6fbff";
  context.lineWidth = 5;
  for (const y of [band * 0.18, band * 0.38]) {
    context.beginPath();
    for (let x = 0; x <= width; x += 30)
      context.quadraticCurveTo(x + 15, y - 8, x + 30, y);
    context.stroke();
  }
  // Foam, wet sand and dry sand follow the same wavy shoreline.
  const coast = (offset: number) => {
    context.beginPath();
    context.moveTo(0, height);
    context.lineTo(0, shore + offset);
    for (let x = 0; x < width; x += 30)
      context.quadraticCurveTo(
        x + 15,
        shore + offset + ((x / 30) % 2 ? 7 : -7),
        x + 30,
        shore + offset,
      );
    context.lineTo(width, height);
    context.closePath();
  };
  for (const [offset, fill] of [
    [-4, "#ffffff"],
    [3, "#e3c88b"],
    [15, "#f2dda8"],
  ] as const) {
    coast(offset);
    context.fillStyle = fill;
    context.fill();
  }
  const sand = shore + 22;
  speckle(context, index, width, height - sand, "#fcf0d0", "#dcc187", sand);
  context.strokeStyle = "#e3c991";
  context.lineWidth = 3;
  for (let ripple = 0; ripple < 7; ripple++) {
    const [x, y] = [next() * width, sand + 20 + next() * (height - sand - 30)];
    context.beginPath();
    context.arc(x, y, 14 + next() * 10, Math.PI * 1.15, Math.PI * 1.85);
    context.stroke();
  }
  umbrella(context, width * 0.68, band * 0.58, band * 0.62);
}

/**
 * The city ground at the screen-top end of a lot: its country's pavement or
 * the tax office's concrete. Buildings stand on its top `band` and the name
 * below them. No label repeats ownership or development: the houses already
 * show both, in the owner's color.
 */
function paintGround(
  context: Context,
  index: number,
  width: number,
  height: number,
  band: number,
  boardRule: BoardRule,
) {
  const tile = getBoard(boardRule)[index];
  if (tile.kind === "city") {
    COUNTRY_PAVEMENTS["ABCDEFGH".indexOf(tile.country)](
      context,
      tileColor(index, { boardRule }),
      width,
      height,
      noise(index + 1),
    );
    return;
  }
  if (tile.kind === "tax") {
    paintConcrete(context, index, width, height);
    taxForm(context, width / 2, band * 0.52, band * 0.92);
  }
}

export type LotStripStyle = {
  readonly stripFill: string | null;
  readonly topEdgeColor: string | null;
  readonly topEdgeWidth: number;
  readonly badgeFill: string | null;
  readonly badgeBorder: string | null;
  readonly badgeText: string | null;
  readonly figureColor: string;
  readonly figureStroke: string | null;
  readonly forSaleBorder: string | null;
};

export function lotStripStyle({
  owner,
  forSale = false,
  isResort,
}: {
  owner: Seat | null;
  forSale?: boolean;
  isResort: boolean;
}): LotStripStyle {
  if (owner == null) {
    return {
      stripFill: isResort ? null : CONCRETE,
      topEdgeColor: null,
      topEdgeWidth: 0,
      badgeFill: null,
      badgeBorder: null,
      badgeText: null,
      figureColor: INK,
      figureStroke: null,
      forSaleBorder: null,
    };
  }
  const ownerColor = PLAYER_COLORS[owner];
  if (forSale) {
    return {
      stripFill: "#ffffff",
      topEdgeColor: isResort ? "#ffd043" : null,
      topEdgeWidth: isResort ? 3 : 0,
      badgeFill: ownerColor,
      badgeBorder: null,
      badgeText: "#ffffff",
      figureColor: INK,
      figureStroke: null,
      forSaleBorder: "#ffd043",
    };
  }
  return {
    stripFill: ownerColor,
    topEdgeColor: isResort ? "#ffffff" : null,
    topEdgeWidth: isResort ? 3 : 0,
    badgeFill: "#ffffff",
    badgeBorder: "#0d223033",
    badgeText: ownerColor,
    figureColor: "#ffffff",
    figureStroke: "#0d223055",
    forSaleBorder: null,
  };
}

export type LotPrint = {
  readonly boardMap?: "world" | "vietnam";
  /** Purchase price, or the current rent once someone owns the lot. */
  readonly amount: number | null;
  readonly owner: Seat | null;
  readonly ownerNumber?: number;
  readonly mine?: boolean;
  readonly locale: Locale;
  /** Eligible sale lots print their strip white, in the owner's ink. */
  readonly forSale?: boolean;
  readonly boardRule?: BoardRule;
  readonly taiXiuTile?: boolean;
};

export function lotTexture(index: number, print: LotPrint) {
  const width = LOT_WIDTH * PIXELS_PER_UNIT;
  const height = LOT_DEPTH * PIXELS_PER_UNIT;
  const band = Math.round((BUILDING_BAND / LOT_DEPTH) * height);
  const strip = Math.round((PRICE_BAND / LOT_DEPTH) * height);
  const ground = height - strip;
  const {
    amount,
    owner,
    locale,
    forSale,
    boardRule = "country",
    taiXiuTile,
  } = print;
  return canvasTexture(width, height, (context) => {
    const tile = getBoard({ boardRule, taiXiuTile })[index];
    const name = tileName(
      index,
      { boardRule, taiXiuTile },
      print.boardMap,
    ).toLocaleUpperCase(locale);
    if (tile.kind === "chance" || tile.kind === "tai-xiu") {
      paintConcrete(context, index, width, height);
      if (tile.kind === "tai-xiu") {
        context.fillStyle = "#b91c1c";
        context.beginPath();
        context.arc(width / 2, height * 0.38, width * 0.32, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = "#fde047";
        context.lineWidth = 6;
        context.stroke();
        context.fillStyle = "#fef08a";
        fitText(
          context,
          "T / X",
          width / 2,
          height * 0.41,
          width * 0.5,
          56,
          900,
          LABEL_FONT,
        );
      } else {
        wheel(context, width / 2, height * 0.38, width * 0.36);
      }
      context.fillStyle = INK;
      fitText(
        context,
        name,
        width / 2,
        height * 0.79,
        width - 34,
        50,
        900,
        LABEL_FONT,
      );
      return;
    }
    // Beaches are one piece of sand; every other lot has a city ground with
    // its buildings and name, then a separate concrete price strip.
    const beach = tile.kind === "resort";
    const stripStyle = lotStripStyle({ owner, forSale, isResort: beach });
    if (beach) paintBeach(context, index, width, height, band);
    else paintGround(context, index, width, ground, band, boardRule);
    if (print.mine && owner != null && !forSale) {
      // Bake a soft pool of light into the building band, clear of labels.
      context.save();
      context.translate(width / 2, band / 2);
      context.scale(width / 2, band / 2);
      const glow = context.createRadialGradient(0, 0, 0, 0, 0, 1);
      glow.addColorStop(0, "#fffde8");
      glow.addColorStop(0.45, "#fffbe7df");
      glow.addColorStop(0.74, PLAYER_COLORS[owner] + "99");
      glow.addColorStop(1, "transparent");
      context.fillStyle = glow;
      context.fillRect(-1, -1, 2, 2);
      context.restore();
    }
    context.fillStyle = INK;
    fitText(
      context,
      name,
      width / 2,
      ground - 46,
      width - 30,
      42,
      800,
      LABEL_FONT,
    );
    if (!beach) {
      // Keep the dark/light seam at y = ground while painting owned strips in the owner's color.
      if (owner == null || forSale) {
        paintConcrete(
          context,
          index + 101,
          width,
          strip,
          ground,
          stripStyle.stripFill ?? CONCRETE,
        );
      } else if (stripStyle.stripFill) {
        context.fillStyle = stripStyle.stripFill;
        context.fillRect(0, ground, width, strip);
      }
      context.fillStyle = "#1d3a4666";
      context.fillRect(0, ground - 2, width, 4);
      context.fillStyle = "#ffffffd9";
      context.fillRect(0, ground + 2, width, 4);
      context.fillStyle = "#1d3a461a";
      context.fillRect(0, height - 6, width, 6);
    } else if (stripStyle.stripFill) {
      const footerTop = ground + 12;
      context.fillStyle = stripStyle.stripFill;
      context.fillRect(0, footerTop, width, height - footerTop);
      if (stripStyle.topEdgeColor && stripStyle.topEdgeWidth > 0) {
        context.fillStyle = stripStyle.topEdgeColor;
        context.fillRect(0, footerTop, width, stripStyle.topEdgeWidth);
      }
    }
    const figure =
      tile.kind === "tax"
        ? `${ECONOMY.taxPercent} %`
        : amount === null
          ? ""
          : boardAmount(amount, locale);
    const stripTop = beach && stripStyle.stripFill ? ground + 12 : ground;
    const stripHeight = height - stripTop;
    const stripCenterY = stripTop + stripHeight * 0.5;
    if (owner != null && stripStyle.badgeFill && stripStyle.badgeText) {
      const radius = Math.min(width * 0.108, stripHeight * 0.38);
      context.fillStyle = stripStyle.badgeFill;
      context.beginPath();
      context.arc(width * 0.145, stripCenterY, radius, 0, Math.PI * 2);
      context.fill();
      if (stripStyle.badgeBorder) {
        context.strokeStyle = stripStyle.badgeBorder;
        context.lineWidth = 3;
        context.stroke();
      }
      context.fillStyle = stripStyle.badgeText;
      fitText(
        context,
        String(print.ownerNumber || owner + 1),
        width * 0.145,
        stripCenterY + 2,
        width * 0.145,
        54,
        900,
        DISPLAY_FONT,
      );
      context.fillStyle = stripStyle.figureColor;
      fitText(
        context,
        figure,
        width * 0.625,
        stripCenterY + 3,
        width * 0.69,
        83,
        900,
        DISPLAY_FONT,
        83 * 0.55,
        stripStyle.figureStroke
          ? { color: stripStyle.figureStroke, width: 6 }
          : undefined,
      );
      if (stripStyle.forSaleBorder) {
        context.strokeStyle = stripStyle.forSaleBorder;
        context.lineWidth = 12;
        context.strokeRect(6, 6, width - 12, height - 12);
      }
    } else {
      context.fillStyle = stripStyle.figureColor;
      fitText(
        context,
        figure,
        width / 2,
        ground + strip / 2 + 3,
        width - 26,
        96,
        900,
        DISPLAY_FONT,
      );
    }
  });
}

/**
 * A small classical bank printed on Start: where salaries come from and where
 * purchases and taxes go. `width` is the facade's full width in pixels.
 */
function drawBank(
  context: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  width: number,
) {
  const unit = width / 100;
  const left = centerX - 50 * unit;
  const top = centerY - 44 * unit;
  const at = (x: number, y: number): [number, number] => [
    left + x * unit,
    top + y * unit,
  ];
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(...at(x, y), w * unit, h * unit, 1.5 * unit);
    context.fill();
    context.stroke();
  };
  context.save();
  context.lineJoin = "round";
  context.lineWidth = 2.4 * unit;
  context.strokeStyle = INK;
  // A soft print shadow keeps the drawing grounded on the paper.
  context.fillStyle = "rgba(29, 58, 70, 0.12)";
  context.beginPath();
  context.ellipse(
    centerX + 3 * unit,
    top + 86 * unit,
    52 * unit,
    7 * unit,
    0,
    0,
    Math.PI * 2,
  );
  context.fill();
  // Steps, body, door and columns.
  box(2, 76, 96, 9, "#e3d3b2");
  box(8, 69, 84, 8, "#efe3c6");
  box(12, 40, 76, 30, "#fff4dd");
  box(43, 50, 14, 20, "#5b4636");
  for (const x of [16, 29, 62, 75]) box(x, 40, 9, 30, "#fffaf0");
  box(8, 33, 84, 8, "#e3d3b2");
  // The pediment, in Start's green, carries a gold coin.
  context.fillStyle = "#2f8a4c";
  context.beginPath();
  context.moveTo(...at(4, 33));
  context.lineTo(...at(50, 4));
  context.lineTo(...at(96, 33));
  context.closePath();
  context.fill();
  context.stroke();
  context.fillStyle = "#ffcf59";
  context.beginPath();
  context.arc(...at(50, 22), 7.5 * unit, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.strokeStyle = "#c98f1c";
  context.lineWidth = 1.6 * unit;
  context.beginPath();
  context.arc(...at(50, 22), 4 * unit, 0, Math.PI * 2);
  context.stroke();
  context.restore();
}

/** Corner art; its inner quarter stays plain for the pawns standing there. */
export function cornerTexture(
  index: number,
  locale: Locale,
  salary: number,
  boardRule: BoardRule = "country",
  vietnam = false,
) {
  const size = Math.round(LOT_DEPTH * PIXELS_PER_UNIT);
  // Front corners show their inner quarter top-left, back corners bottom-right.
  const front = screenTop(index) === 1;
  const outer = front ? size * 0.66 : size * 0.34;
  return canvasTexture(size, size, (context) => {
    const kind = getBoard(boardRule)[index].kind;
    if (kind === "start") {
      context.fillStyle = PAPER;
      context.fillRect(0, 0, size, size);
      // The checkered line marks the departure toward the first lot (left).
      const square = size / 14;
      for (let row = 0; row < 14; row++)
        for (let column = 0; column < 2; column++) {
          context.fillStyle = (row + column) % 2 ? "#fffaf0" : INK;
          context.fillRect(column * square, row * square, square, square);
        }
      context.fillStyle = mix(PAPER, "#3a9a57", 0.1);
      context.fillRect(square * 2, 0, size - square * 2, size);
      // Arrow pointing in the direction of play.
      const y = size * 0.76;
      context.fillStyle = "#2f8a4c";
      context.beginPath();
      context.moveTo(size * 0.34, y - size * 0.2);
      context.lineTo(size * 0.34, y - size * 0.095);
      context.lineTo(size * 0.94, y - size * 0.095);
      context.lineTo(size * 0.94, y + size * 0.095);
      context.lineTo(size * 0.34, y + size * 0.095);
      context.lineTo(size * 0.34, y + size * 0.2);
      context.lineTo(size * 0.16, y);
      context.closePath();
      context.fill();
      context.fillStyle = "#fffaf0";
      fitText(
        context,
        tileName(index, { boardRule }).toLocaleUpperCase(locale),
        size * 0.65,
        y + 2,
        size * 0.56,
        58,
        900,
        DISPLAY_FONT,
      );
      drawBank(
        context,
        size * START_BANK_PRINT[0],
        size * START_BANK_PRINT[1],
        size * 0.36,
      );
      // The salary is printed just below the bank it comes from.
      context.fillStyle = "#2f8a4c";
      fitText(
        context,
        `+${boardAmount(salary, locale)}`,
        size * 0.74,
        size * 0.5,
        size * 0.44,
        52,
        900,
        DISPLAY_FONT,
      );
      return;
    }
    if (vietnam && (kind === "island" || kind === "championship")) {
      const concert = kind === "championship";
      context.fillStyle = concert ? "#5d4296" : "#d6b182";
      context.fillRect(0, 0, size, size);
      context.lineWidth = 5;
      context.strokeStyle = concert ? "#ffc6fa" : "#ac7954";
      context.strokeRect(13, 13, size - 26, size - 26);
      if (concert) {
        for (let j = 0; j < 3; j++) {
          context.beginPath();
          context.arc(
            size * 0.5,
            size * 0.5,
            size * (0.18 + 0.09 * j),
            0,
            Math.PI * 2,
          );
          context.stroke();
        }
      } else {
        for (let j = 1; j < 8; j++) {
          context.fillStyle = "#fff3dd44";
          context.fillRect(0, (size * j) / 8, size, 3);
          context.fillRect((size * j) / 8, 0, 3, size);
        }
      }
      return;
    }
    if (kind === "island") {
      const sea = context.createRadialGradient(
        size / 2,
        size / 2,
        size * 0.2,
        size / 2,
        size / 2,
        size * 0.75,
      );
      sea.addColorStop(0, "#7fdcee");
      sea.addColorStop(1, "#2fb0d0");
      context.fillStyle = sea;
      context.fillRect(0, 0, size, size);
      context.fillStyle = "#c7f1f8";
      context.beginPath();
      context.ellipse(
        size * 0.52,
        size * 0.52,
        size * 0.4,
        size * 0.36,
        0.4,
        0,
        Math.PI * 2,
      );
      context.fill();
      context.fillStyle = "#f4dea6";
      context.beginPath();
      context.ellipse(
        size * 0.52,
        size * 0.52,
        size * 0.35,
        size * 0.31,
        0.4,
        0,
        Math.PI * 2,
      );
      context.fill();
      context.fillStyle = "#e8cd86";
      context.beginPath();
      context.ellipse(
        outer,
        outer,
        size * 0.15,
        size * 0.11,
        0.4,
        0,
        Math.PI * 2,
      );
      context.fill();
      context.strokeStyle = "#e6fbff";
      context.lineWidth = 6;
      for (const [x, y] of [
        [0.14, 0.12],
        [0.82, 0.2],
        [0.2, 0.86],
        [0.86, 0.88],
      ]) {
        context.beginPath();
        context.arc(
          size * x,
          size * y,
          size * 0.05,
          Math.PI * 1.1,
          Math.PI * 1.9,
        );
        context.stroke();
      }
      return;
    }
    if (kind === "championship") {
      context.fillStyle = "#7fbf4c";
      context.fillRect(0, 0, size, size);
      for (let stripe = 0; stripe < 7; stripe += 2) {
        context.fillStyle = "#8acb55";
        context.fillRect((stripe * size) / 7, 0, size / 7, size);
      }
      context.strokeStyle = "#f4fbe8";
      context.lineWidth = 7;
      context.strokeRect(size * 0.08, size * 0.08, size * 0.84, size * 0.84);
      context.beginPath();
      context.moveTo(size * 0.08, size * 0.92);
      context.lineTo(size * 0.92, size * 0.08);
      context.stroke();
      context.beginPath();
      context.arc(size / 2, size / 2, size * 0.14, 0, Math.PI * 2);
      context.stroke();
      return;
    }
    // World tour: an apron and a runway leading off the board.
    context.fillStyle = "#a9b3b8";
    context.fillRect(0, 0, size, size);
    context.fillStyle = "#99a4aa";
    for (let row = 0; row < 6; row++)
      context.fillRect(0, (row * size) / 6, size, 3);
    // Laid along the screen's horizontal, so the airliner shows in profile.
    context.save();
    context.translate(outer, outer);
    context.rotate(Math.PI / 4);
    context.fillStyle = "#5c676d";
    context.fillRect(-size, -size * 0.13, size * 2, size * 0.26);
    context.fillStyle = "#f6f7f2";
    for (let dash = -6; dash <= 6; dash++)
      context.fillRect(dash * size * 0.16, -5, size * 0.08, 10);
    context.restore();
  });
}

/** Mown stripes and a chalk circle where the dice land. */
/**
 * The town ground under the middle of the board, painted in world units: a
 * mown park, a paved plaza for the dice, the roundabout and its avenues, and
 * one street of plots per side, each edged in its city's country color.
 */
export function lawnTexture(
  boardRule: BoardRule = "country",
  vietnam = false,
  season: Season = "spring",
  palette?: Palette,
) {
  const plots = townPlots(boardRule);
  const size = 1024;
  const unit = size / (TOWN_HALF * 2);
  return canvasTexture(size, size, (context) => {
    const grass =
      palette && season !== "winter"
        ? palette.grass
        : {
            spring: ["#a4d880", "#afe188"],
            summer: ["#75c967", "#82d471"],
            autumn: ["#e7ad59", "#f4bd69"],
            winter: ["#d8eef9", "#edf9ff"],
          }[season];
    context.fillStyle = grass[0];
    context.fillRect(0, 0, size, size);
    const stripes = 12;
    for (let stripe = 0; stripe < stripes; stripe += 2) {
      context.fillStyle = grass[1];
      context.fillRect((stripe * size) / stripes, 0, size / stripes, size);
    }
    // Scatter blossoms, fallen leaves and snow beneath the streets.
    if (season !== "summer") {
      const colors =
        season === "spring"
          ? ["#ffe5ef", "#ff9abb"]
          : season === "autumn"
            ? ["#b94b1e", "#fff095"]
            : ["#ffffff", "#abcfe4"];
      for (let i = 0; i < 340; i++) {
        const x = ((i * 0.75487766) % 1) * size,
          y = ((i * 0.56984029) % 1) * size;
        context.fillStyle = colors[i % 2];
        context.beginPath();
        context.ellipse(
          x,
          y,
          3 + (i % 5),
          2 + (i % 3),
          i * 2.31,
          0,
          Math.PI * 2,
        );
        context.fill();
      }
    }
    // Canvas x is world x and canvas y is world z, both in board units.
    context.setTransform(unit, 0, 0, unit, size / 2, size / 2);
    if (vietnam) {
      // Old Quarter brick-paved outer promenade, corner plazas, and roundabout walkway.
      context.strokeStyle = palette?.paving ?? "#dfd0b4";
      context.lineWidth = 0.54;
      context.strokeRect(
        -TOWN_HALF + 0.27,
        -TOWN_HALF + 0.27,
        (TOWN_HALF - 0.27) * 2,
        (TOWN_HALF - 0.27) * 2,
      );
      context.strokeStyle = palette?.accent ?? "#cbb58e";
      context.lineWidth = 0.04;
      context.strokeRect(
        -TOWN_HALF + 0.54,
        -TOWN_HALF + 0.54,
        (TOWN_HALF - 0.54) * 2,
        (TOWN_HALF - 0.54) * 2,
      );
      for (let corner = 0; corner < 4; corner++) {
        const [cx, cz] = avenuePoint(corner, 2.75, 0);
        context.fillStyle = palette?.paving ?? "#e5d5b8";
        context.beginPath();
        context.arc(cx, cz, 0.88, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = palette?.accent ?? "#cbb58e";
        context.lineWidth = 0.04;
        context.stroke();
      }
      context.strokeStyle = palette?.paving ?? "#e5d5b8";
      context.lineWidth = 0.28;
      context.beginPath();
      context.arc(0, 0, RING_RADIUS + 0.26, 0, Math.PI * 2);
      context.stroke();
    }
    const disc = (x: number, z: number, radius: number, fill: string) => {
      context.fillStyle = fill;
      context.beginPath();
      context.arc(x, z, radius, 0, Math.PI * 2);
      context.fill();
    };
    const ring = (radius: number, width: number, stroke: string) => {
      context.strokeStyle = stroke;
      context.lineWidth = width;
      context.beginPath();
      context.arc(0, 0, radius, 0, Math.PI * 2);
      context.stroke();
    };
    const avenue = (
      corner: number,
      from: number,
      to: number,
      halfWidth: number,
      fill: string,
    ) => {
      const [x, z] = cornerDirection(corner);
      context.save();
      context.rotate(Math.atan2(z, x));
      context.fillStyle = fill;
      context.fillRect(from, -halfWidth, to - from, halfWidth * 2);
      context.restore();
    };
    // Footpaths from the board road to the roundabout, between the plots.
    for (let side = 0; side < 4; side++) {
      // A seven-property street has a middle plot instead of a footpath gap.
      if (plots.filter((plot) => plot.side === side).length % 2 !== 0) continue;
      const [ax, az] = lawnPoint(side, 0, 0);
      const [bx, bz] = lawnPoint(side, 0, TOWN_HALF - RING_RADIUS);
      context.strokeStyle = "#eee6d4";
      context.lineWidth = 0.09;
      context.beginPath();
      context.moveTo(ax, az);
      context.lineTo(bx, bz);
      context.stroke();
    }
    if (TOWN_HALF > 3) {
      // Connect each boulevard to the park at the corner of the lawn.
      for (let corner = 0; corner < 4; corner++) {
        avenue(
          corner,
          TURNING_CIRCLE,
          TOWN_HALF * Math.SQRT2,
          0.065,
          "#eee6d4",
        );
      }
    }
    // Avenues with pale sidewalks and a dashed center line.
    for (let corner = 0; corner < 4; corner++) {
      avenue(
        corner,
        1.3,
        TURNING_CIRCLE,
        AVENUE_HALF_WIDTH + 0.05,
        palette?.paving ?? "#ece4d2",
      );
      avenue(
        corner,
        1.3,
        TURNING_CIRCLE,
        AVENUE_HALF_WIDTH,
        palette?.road ?? "#88939b",
      );
      disc(
        ...avenuePoint(corner, TURNING_CIRCLE, 0),
        TURNING_CIRCLE_PAVED + 0.05,
        palette?.paving ?? "#ece4d2",
      );
      disc(
        ...avenuePoint(corner, TURNING_CIRCLE, 0),
        TURNING_CIRCLE_PAVED,
        palette?.road ?? "#88939b",
      );
      disc(...avenuePoint(corner, TURNING_CIRCLE, 0), 0.1, "#d9ceb6");
      const [x, z] = cornerDirection(corner);
      context.save();
      context.rotate(Math.atan2(z, x));
      context.strokeStyle = ROAD_PAINT;
      context.lineWidth = 0.012;
      context.setLineDash([0.07, 0.06]);
      context.beginPath();
      context.moveTo(AVENUE_START + 0.05, 0);
      context.lineTo(TURNING_CIRCLE - TURNING_CIRCLE_PAVED, 0);
      context.stroke();
      context.setLineDash([]);
      context.restore();
    }
    // The roundabout, then the plaza where the dice land.
    disc(
      0,
      0,
      RING_RADIUS + RING_HALF_WIDTH + 0.05,
      palette?.paving ?? "#ece4d2",
    );
    disc(0, 0, RING_RADIUS + RING_HALF_WIDTH, palette?.road ?? "#88939b");
    context.setLineDash([0.07, 0.06]);
    ring(RING_RADIUS, 0.012, ROAD_PAINT);
    context.setLineDash([]);
    disc(0, 0, PLAZA_RADIUS, "#efe5cf");
    ring(PLAZA_RADIUS - 0.03, 0.035, "#dccdb0");
    ring(1.0, 0.018, "#e3d6bc");
    ring(0.55, 0.018, "#e3d6bc");
    // A faint compass rose, low contrast so the dice stay the subject.
    context.fillStyle = "#e6d8bd";
    for (let point = 0; point < 8; point++) {
      const angle = (point * Math.PI) / 4;
      const length = point % 2 ? 0.42 : 0.9;
      context.beginPath();
      context.moveTo(Math.cos(angle) * length, Math.sin(angle) * length);
      context.lineTo(
        Math.cos(angle + 0.32) * 0.16,
        Math.sin(angle + 0.32) * 0.16,
      );
      context.lineTo(
        Math.cos(angle - 0.32) * 0.16,
        Math.sin(angle - 0.32) * 0.16,
      );
      context.closePath();
      context.fill();
    }
    disc(0, 0, 0.12, "#e3d6bc");
    if (palette) {
      disc(0, 0, 1.31, palette.accent);
      disc(0, 0, 1.26, palette.water);
      for (let i = 0; i < 32; i++) {
        const a = (i * Math.PI) / 16;
        disc(Math.cos(a) * 1.16, Math.sin(a) * 1.16, 0.027, palette.accent);
      }
    }
    if (vietnam) vietnamPlaza(context, palette);
    // One paved street of plots facing each side.
    const rounded = (
      x: number,
      z: number,
      halfX: number,
      halfZ: number,
      radius: number,
    ) => {
      context.beginPath();
      context.roundRect(x - halfX, z - halfZ, halfX * 2, halfZ * 2, radius);
    };
    for (let side = 0; side < 4; side++) {
      const [x, z] = lawnPoint(side, 0, plotInset());
      const alongX = side % 2 === 0;
      const halfAlong = Math.max(
        1.38,
        ...plots
          .filter((p) => p.side === side)
          .map((p) => Math.abs(p.position[alongX ? 0 : 1]) + 0.24),
      );
      const halfDepth = PLOT_DEPTH / 2 + 0.07;
      rounded(
        x,
        z,
        alongX ? halfAlong : halfDepth,
        alongX ? halfDepth : halfAlong,
        0.06,
      );
      context.fillStyle = palette?.paving ?? "#e9e0cc";
      context.fill();
    }
    for (const plot of plots) {
      const alongX = plot.side % 2 === 0;
      const halfAlong = PLOT_WIDTH / 2;
      const halfDepth = PLOT_DEPTH / 2;
      rounded(
        plot.position[0],
        plot.position[1],
        alongX ? halfAlong : halfDepth,
        alongX ? halfDepth : halfAlong,
        0.035,
      );
      const village = palette === themes.miniature;
      context.fillStyle = village
        ? season === "winter"
          ? "#f5fbff"
          : plot.tile % 2
            ? "#b7d983"
            : "#a1cf76"
        : "#f7f1e3";
      context.fill();
      if (village) {
        context.save();
        context.translate(...plot.position);
        context.rotate(-plot.rotation);
        context.fillStyle = "#ffe6af";
        context.fillRect(-0.041, -0.185, 0.082, 0.37);
        for (const side of [-1, 1]) {
          disc(side * 0.119, 0.123, 0.04, "#508954");
          disc(
            side * 0.112,
            0.11,
            0.033,
            season === "spring" ? "#ffad94" : "#75b64c",
          );
          disc(side * 0.127, -0.123, 0.031, "#578f52");
        }
        context.restore();
      }
      context.strokeStyle = tileColor(plot.tile, { boardRule });
      context.lineWidth = village ? 0.014 : 0.03;
      context.stroke();
    }
    // Fairground, pond and helipad.
    disc(...FERRIS_WHEEL.position, 0.3, "#eedfbd");
    disc(...CAROUSEL.position, 0.27, "#eedfbd");
    disc(...POND.position, POND.radius - 0.01, "#e5d7b8");
    disc(...POND.position, POND.radius - 0.04, "#62c3dc");
    context.strokeStyle = "#9fe0ef";
    context.lineWidth = 0.012;
    for (const radius of [0.09, 0.17]) {
      context.beginPath();
      context.arc(...POND.position, radius, 0.4, 1.6);
      context.stroke();
    }
    disc(...HELIPAD.position, HELIPAD.radius - 0.02, "#8e999f");
    context.strokeStyle = "#fffaf0";
    context.lineWidth = 0.018;
    context.beginPath();
    context.arc(...HELIPAD.position, HELIPAD.radius - 0.06, 0, Math.PI * 2);
    context.stroke();
    context.save();
    context.translate(...HELIPAD.position);
    context.rotate(Math.PI / 4);
    context.fillStyle = "#fffaf0";
    context.fillRect(-0.06, -0.07, 0.025, 0.14);
    context.fillRect(0.035, -0.07, 0.025, 0.14);
    context.fillRect(-0.06, -0.0125, 0.12, 0.025);
    context.restore();
    // Flower beds at the inner corners of the plot streets.
    const flowers = ["#f2a5b8", "#ffd166", "#fffaf0", "#f59f7a"];
    for (let corner = 0; corner < 4; corner++)
      for (const across of [-1, 1])
        for (let petal = 0; petal < 7; petal++) {
          const [x, z] = avenuePoint(
            corner,
            1.78 + (petal % 3) * 0.05,
            across * (0.24 + Math.floor(petal / 3) * 0.045),
          );
          disc(x, z, 0.022, flowers[(petal + corner) % flowers.length]);
        }
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.strokeStyle = "#5f8f3a40";
    context.lineWidth = 14;
    context.strokeRect(7, 7, size - 14, size - 14);
  });
}

/** Asphalt ring with curbs and a dashed center line; the lawn covers its middle. */
// Keep all deposits on the margins of the printed lot, away from names and rents.
export function weatherEdges(
  texture: THREE.CanvasTexture,
  season: Season,
  sky: Sky,
  seed: number,
  owner: Seat | null = null,
) {
  const canvas = texture.image as HTMLCanvasElement;
  const ctx = canvas.getContext("2d");
  if (!ctx) return texture;
  const wet = sky === "rain" || sky === "storm";
  const snow = season === "winter";
  const width = canvas.width,
    height = canvas.height;
  ctx.save();
  ctx.resetTransform();
  if ((wet && !snow) || sky === "cloudy") {
    ctx.fillStyle = wet ? "#336ea421" : "#7194b214";
    ctx.fillRect(0, 0, width, height);
  }
  for (let edge = 0; edge < 4; edge++) {
    const len = edge % 2 ? height : width;
    if (snow) {
      ctx.fillStyle = "#eefaffec";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let j = 0; j <= 36; j++) {
        const depth =
          0.035 +
          0.014 * Math.sin(seed + edge * 5 + j * 0.7) +
          0.007 * Math.sin(j * 2.6);
        ctx.lineTo((j * len) / 36, width * depth);
      }
      ctx.lineTo(len, 0);
      ctx.fill();
    } else {
      for (let i = 0; i < 6; i++) {
        const a = i + seed * 7 + edge * 11;
        const x = ((a * 0.618034) % 1) * len,
          y = width * (0.018 + ((a * 0.37) % 1) * 0.035);
        ctx.fillStyle = wet
          ? "#e4f8ffcd"
          : season === "spring"
            ? "#f572a478"
            : season === "autumn"
              ? "#da671a95"
              : "#fff2aeab";
        ctx.beginPath();
        ctx.ellipse(
          x,
          y,
          width * (wet ? 0.029 : 0.016),
          width * 0.007,
          wet ? 0 : a,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    ctx.translate(len, 0);
    ctx.rotate(Math.PI / 2);
  }
  // Print the owner border last, above the snowy lot edges.
  if (snow && owner != null) {
    const line = Math.round(width * 0.036);
    ctx.strokeStyle = PLAYER_COLORS[owner];
    ctx.lineWidth = line;
    ctx.strokeRect(
      line / 2 + 2,
      line / 2 + 2,
      width - line - 4,
      height - line - 4,
    );
  }
  ctx.restore();
  texture.needsUpdate = true;
  return texture;
}

export function roadTexture(
  season: Season = "spring",
  sky: Sky = "clear",
  palette?: Palette,
  flood = false,
) {
  const size = 1024;
  const unit = size / (INNER_HALF * 2);
  const road = ROAD_WIDTH * unit;
  return canvasTexture(size, size, (context) => {
    if (flood) {
      // Paint only once per event. The water replaces the road under the pawns.
      context.fillStyle = "#259cc4";
      context.fillRect(0, 0, size, size);
      for (let side = 0; side < 4; side++) {
        const channel = context.createLinearGradient(0, 0, 0, road);
        channel.addColorStop(0, "#97f6ef");
        channel.addColorStop(0.08, "#41d3dc");
        channel.addColorStop(0.46, "#208cc3");
        channel.addColorStop(0.86, "#38bdd7");
        channel.addColorStop(1, "#bffdf0");
        context.fillStyle = channel;
        context.beginPath();
        context.moveTo(0, 0);
        context.lineTo(size, 0);
        context.lineTo(size - road, road);
        context.lineTo(road, road);
        context.closePath();
        context.fill();
        context.strokeStyle = "#ceffff";
        context.lineWidth = 3;
        context.lineCap = "round";
        for (let i = 0; i < 52; i++) {
          const x =
            road * 0.4 + (size - road) * ((i * 0.618034 + side * 0.21) % 1);
          const y = road * (0.1 + 0.78 * ((i * 0.371 + side * 0.13) % 1));
          context.globalAlpha = 0.32 + 0.56 * ((i * 0.73) % 1);
          context.beginPath();
          context.moveTo(x, y);
          context.quadraticCurveTo(x + 7, y + 6, x + 14, y);
          context.quadraticCurveTo(x + 21, y + 6, x + 28, y);
          context.stroke();
        }
        context.globalAlpha = 1;
        context.translate(size, 0);
        context.rotate(Math.PI / 2);
      }
      return;
    }
    const snowy = season === "winter";
    const wet = !snowy && (sky === "rain" || sky === "storm");
    context.fillStyle = snowy
      ? "#8eaabc"
      : wet
        ? "#48647a"
        : (palette?.road ?? ASPHALT);
    context.fillRect(0, 0, size, size);
    for (let side = 0; side < 4; side++) {
      if (snowy) {
        for (const y of [0, road]) {
          context.fillStyle = "#eefaff";
          context.fillRect(0, y - road * 0.13, size, road * 0.26);
          for (let i = 0; i < 100; i++) {
            context.beginPath();
            context.ellipse(
              (i * size) / 98,
              y,
              16,
              road * (0.13 + 0.08 * Math.sin(i * 1.7 + side)),
              0,
              0,
              Math.PI * 2,
            );
            context.fill();
          }
        }
        context.fillStyle = "#ecfaff77";
        for (const offset of [0.26, 0.72])
          context.fillRect(0, road * offset, size, road * 0.04);
      } else {
        for (let i = 0; i < 65; i++) {
          const a = i + side * 31;
          const x = ((a * 0.618034) % 1) * size,
            y = road * (0.1 + 0.8 * ((a * 0.347) % 1));
          context.fillStyle = wet
            ? "#b6e6ff78"
            : season === "spring"
              ? "#ffc9dc"
              : season === "autumn"
                ? "#ffaf41"
                : "#fff6c437";
          context.beginPath();
          context.ellipse(
            x,
            y,
            wet ? 14 : 4,
            wet ? 2.2 : 2,
            wet ? 0 : a,
            0,
            Math.PI * 2,
          );
          context.fill();
        }
      }
      context.translate(size, 0);
      context.rotate(Math.PI / 2);
    }
    context.strokeStyle = ROAD_PAINT;
    context.lineWidth = 4;
    context.setLineDash([22, 18]);
    context.strokeRect(road / 2, road / 2, size - road, size - road);
    context.setLineDash([]);
    context.strokeStyle = ROAD_CURB;
    context.lineWidth = 5;
    context.strokeRect(
      road - 3,
      road - 3,
      size - road * 2 + 6,
      size - road * 2 + 6,
    );
  });
}

/** A sign label: bold white letters with a dark outline, like a printed sticker. */
export function labelTexture(text: string) {
  return canvasTexture(640, 150, (context) => {
    context.lineJoin = "round";
    let size = 76;
    context.font = `900 ${size}px ${DISPLAY_FONT}`;
    while (size > 40 && context.measureText(text).width > 590) {
      size -= 2;
      context.font = `900 ${size}px ${DISPLAY_FONT}`;
    }
    context.strokeStyle = INK;
    context.lineWidth = 16;
    context.strokeText(text, 320, 78, 600);
    context.fillStyle = "#fffaf0";
    context.fillText(text, 320, 78, 600);
  });
}

/** The dice total, shown on a small scoreboard above the dice. */
export function scoreTexture(total: number, double: boolean) {
  return canvasTexture(160, 160, (context) => {
    context.fillStyle = "#173b4533";
    context.beginPath();
    context.roundRect(14, 20, 136, 132, 26);
    context.fill();
    context.fillStyle = double ? "#ffcf59" : "#fffaf0";
    context.strokeStyle = double ? "#b17d12" : "#2b6f9e";
    context.lineWidth = 9;
    context.beginPath();
    context.roundRect(10, 10, 136, 132, 26);
    context.fill();
    context.stroke();
    context.fillStyle = INK;
    context.font = `900 92px ${DISPLAY_FONT}`;
    context.fillText(String(total), 78, 82);
  });
}

/** A floating "+400K" for money gained on a tile, readable on any lot. */
export function gainTexture(text: string) {
  return canvasTexture(384, 128, (context) => {
    context.font = `900 88px ${DISPLAY_FONT}`;
    context.lineJoin = "round";
    context.lineWidth = 16;
    context.strokeStyle = "#8a5a00";
    context.strokeText(text, 192, 68);
    context.fillStyle = "#fff2a6";
    context.fillText(text, 192, 68);
  });
}

/** The little shield that floats over a protected property. */
export function shieldTexture() {
  return canvasTexture(128, 144, (context) => {
    const outer = new Path2D(
      "M64 8 118 27v43c0 37-23 61-54 68-31-7-54-31-54-68V27Z",
    );
    context.fillStyle = "#2f6fd0";
    context.fill(outer);
    context.lineWidth = 8;
    context.strokeStyle = "#fffdf6";
    context.stroke(outer);
    context.fillStyle = "#bfe3f7";
    context.fill(
      new Path2D("M64 26 100 39v31c0 25-15 43-36 50-21-7-36-25-36-50V39Z"),
    );
    context.lineWidth = 13;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#2f6fd0";
    context.beginPath();
    context.moveTo(44, 74);
    context.lineTo(58, 88);
    context.lineTo(86, 58);
    context.stroke();
  });
}

/** Localized short countdown label for a power-cut marker pill. */
export function powerCutCountdownLabel(
  remaining: number,
  unit: "round" | "lap" = "lap",
  locale: Locale = "en",
): string {
  if (unit === "round") {
    const suffix = locale === "vi" ? "V" : locale === "fr" ? "m" : "R";
    return `${remaining}${suffix}`;
  }
  const suffix = locale === "fr" ? "p" : "L";
  return `${remaining}${suffix}`;
}

/** High-contrast countdown pill shown over a power-cut city. */
export function powerCutTexture(
  remaining: number,
  unit: "round" | "lap" = "lap",
  locale: Locale = "en",
) {
  return canvasTexture(192, 96, (context) => {
    context.fillStyle = "#0d223088";
    context.beginPath();
    context.roundRect(10, 14, 172, 76, 38);
    context.fill();
    context.fillStyle = "#132638";
    context.strokeStyle = "#ffd043";
    context.lineWidth = 7;
    context.beginPath();
    context.roundRect(10, 8, 172, 76, 38);
    context.fill();
    context.stroke();

    // Lightning bolt icon on the left of the pill.
    const bolt = new Path2D("M60 22 34 50h16l-6 22 28-30H56Z");
    context.lineJoin = "round";
    context.lineWidth = 6;
    context.strokeStyle = "#0d2230";
    context.stroke(bolt);
    context.fillStyle = "#ffd043";
    context.fill(bolt);

    // Bold remaining countdown on the right, outlined for mobile legibility.
    const label = powerCutCountdownLabel(remaining, unit, locale);
    context.fillStyle = "#fffdf6";
    fitText(context, label, 126, 48, 84, 44, 900, DISPLAY_FONT, 24, {
      color: "#0d2230",
      width: 10,
    });
  });
}

export function markerTexture(
  text: string,
  background: string,
  foreground: string,
) {
  return canvasTexture(128, 96, (context) => {
    context.fillStyle = background;
    context.fillRect(0, 0, 128, 96);
    context.fillStyle = foreground;
    context.font = `900 62px ${LABEL_FONT}`;
    context.fillText(text, 64, 50);
  });
}

export function noteTexture() {
  return canvasTexture(256, 128, (context) => {
    context.fillStyle = "#b9d98f";
    context.fillRect(0, 0, 256, 128);
    context.strokeStyle = "#689056";
    context.lineWidth = 7;
    context.strokeRect(9, 9, 238, 110);
    context.strokeStyle = "#8db470";
    context.lineWidth = 3;
    context.strokeRect(19, 19, 218, 90);
    for (const x of [42, 214]) {
      context.fillStyle = "#749955";
      context.beginPath();
      context.ellipse(x, 64, 18, 29, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#e4eec7";
      context.fillRect(x - 6, 51, 12, 26);
    }
    context.fillStyle = "#91b66a";
    context.beginPath();
    context.ellipse(128, 64, 39, 34, 0, 0, Math.PI * 2);
    context.fill();
  });
}

/** The face of a kept Chance card lying beside its holder's cash. */
export function heldCardTexture(card: KeepCard) {
  const angel = card === "Guardian Angel";
  const escapeCard = card === "Escape";
  const frame = angel ? "#e0a21c" : escapeCard ? "#2b6f9e" : "#1f8f84";
  return canvasTexture(200, 280, (context) => {
    context.fillStyle = frame;
    context.fillRect(0, 0, 200, 280);
    context.fillStyle = PAPER;
    context.beginPath();
    context.roundRect(16, 16, 168, 248, 12);
    context.fill();
    context.fillStyle = angel ? "#ffd965" : escapeCard ? "#b7edfa" : "#7fd6c8";
    context.beginPath();
    context.roundRect(28, 28, 144, 146, 8);
    context.fill();
    context.strokeStyle = INK;
    context.lineWidth = 5;
    if (angel) {
      context.fillStyle = "#ffffff";
      for (const side of [-1, 1]) {
        context.beginPath();
        context.ellipse(
          100 + side * 34,
          108,
          34,
          18,
          side * -0.5,
          0,
          Math.PI * 2,
        );
        context.fill();
        context.stroke();
      }
      context.fillStyle = "#f6d68a";
      context.beginPath();
      context.arc(100, 104, 18, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.strokeStyle = "#e3a422";
      context.lineWidth = 7;
      context.beginPath();
      context.ellipse(100, 68, 26, 8, 0, 0, Math.PI * 2);
      context.stroke();
    } else if (escapeCard) {
      // An open door marks the retained Island escape card.
      context.strokeRect(68, 54, 64, 100);
      context.beginPath();
      context.moveTo(68, 54);
      context.lineTo(110, 70);
      context.lineTo(110, 150);
      context.lineTo(68, 154);
      context.closePath();
      context.stroke();
      context.fillStyle = INK;
      context.beginPath();
      context.arc(98, 110, 4, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillStyle = INK;
      context.font = `900 104px ${DISPLAY_FONT}`;
      context.fillText("%", 100, 104);
    }
    // Printed lines stand in for the card text.
    context.fillStyle = frame;
    for (const [y, width] of [
      [198, 130],
      [222, 112],
      [246, 76],
    ]) {
      context.fillRect(100 - width / 2, y, width, 9);
    }
  });
}
