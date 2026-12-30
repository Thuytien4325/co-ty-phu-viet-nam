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
