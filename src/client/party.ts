import type { Reaction } from "../shared/protocol/index.js";
export const partyIcon: Partial<Record<Reaction, string>> = {
  ufo: "🛸",
  buffalo: "🐃",
  bees: "🐝",
  pit: "🪤",
  magnet: "🧲",
  rocket: "🚀",
  slipper: "🩴",
  stink: "💩",
  frog: "🐸",
  bolt: "⚡",
  chickens: "🐔",
  ice: "🧊",
  dance: "🪩",
  shield: "🛡️",
};
export function partyDuration(k: Reaction) {
  return k === "frog"
    ? 10000
    : k === "shield"
      ? 5000
      : k === "dance"
        ? 4000
        : partyIcon[k]
          ? 2600
          : 1750;
}

export const impacts = {
  ufo: ["🛸", "#80ffe1", "#875bff"],
  buffalo: ["🐃", "#b37643", "#ffdb89"],
  bees: ["🐝", "#ffba23", "#ffef92"],
  pit: ["🪤", "#bf733a", "#fdda98"],
  magnet: ["🧲", "#ee3944", "#ffd153"],
  rocket: ["🚀", "#ff592d", "#ffec61"],
  bomb: ["💥", "#ff6827", "#ffe164"],
  egg: ["🍳", "#ffbf12", "#fffdee"],
  tomato: ["🍅", "#f72e35", "#ff8050"],
  water: ["💦", "#29bafa", "#bcfaff"],
  beer: ["🍻", "#ffb61e", "#fff4d0"],
  flowers: ["💐", "#ff4fa2", "#ffd3ec"],
  kiss: ["💋", "#ff386c", "#ff91be"],
  brick: ["🧱", "#ad3f21", "#ff9862"],
  frog: ["🐸", "#8edd39", "#fcff7a"],
  dance: ["🪩", "#ae49ff", "#2dfaff"],
  chickens: ["🐔", "#ffcb48", "#fff4e0"],
  slipper: ["🩴", "#ffb52d", "#fff8bd"],
  bolt: ["⚡", "#fff352", "#daf5ff"],
  stink: ["💩", "#74b819", "#cefa5c"],
  ice: ["🧊", "#37d8ff", "#edffff"],
  shield: ["🛡️", "#00cef5", "#a3fffc"],
} satisfies Record<Reaction, [string, string, string]>;
export type PartyImpact = { kind: Reaction; reduced: boolean; at: number };

export function impactArt(k: Reaction) {
  switch (k) {
    case "bomb":
    case "brick":
    case "slipper":
      return "stars";
    case "kiss":
      return "heart";
    case "bolt":
      return "lightning";
    case "ice":
      return "hail";
    default:
      return k;
  }
}
