export const themes = {
  miniature: {
    paving: "#c9dda0",
    land: "#ef5035",
    base: "#85462d",
    rim: "#f6ca71",
    grass: ["#91c95a", "#abd964"],
    road: "#417b73",
    water: "#49c5c2",
    accent: "#fff0a2",
  },
  island: {
    paving: "#b6e8cb",
    land: "#dc3932",
    base: "#157d8a",
    rim: "#ffe3a1",
    grass: ["#63d7aa", "#82e3b7"],
    road: "#497f89",
    water: "#42d7dd",
    accent: "#fff5a9",
  },
  lantern: {
    paving: "#d89c69",
    land: "#dc3932",
    base: "#672835",
    rim: "#ffb854",
    grass: ["#41928b", "#52a296"],
    road: "#805451",
    water: "#147886",
    accent: "#ffbb49",
  },
  neon: {
    paving: "#584093",
    land: "#ffbf42",
    base: "#34165d",
    rim: "#40faff",
    grass: ["#463881", "#524690"],
    road: "#302557",
    water: "#292265",
    accent: "#53faff",
  },
  cloud: {
    paving: "#ffd7ea",
    land: "#dc3932",
    base: "#a282ca",
    rim: "#ffdbdf",
    grass: ["#f4b6cf", "#ffd0d9"],
    road: "#927eba",
    water: "#ada9f6",
    accent: "#fff2c9",
  },
};
export type BoardTheme = keyof typeof themes;
export function isBoardTheme(value: unknown): value is BoardTheme {
  return typeof value === "string" && Object.hasOwn(themes, value);
}
export function sceneFor(
  theme: BoardTheme | undefined,
  vietnam: boolean,
  tiles: number,
) {
  return theme === "miniature" && (!vietnam || tiles !== 32)
    ? undefined
    : theme;
}
export type Palette = (typeof themes)[BoardTheme];
