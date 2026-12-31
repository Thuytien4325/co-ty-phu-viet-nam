import type { PublicState } from "../shared/engine/index.js";

const seasons = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof seasons)[number];
export function seasonFor(round = 1): Season {
  return seasons[Math.floor(Math.max(0, round - 1) / 4) % 4];
}
/** Fraction of roof height reached by snow, measured down from the ridge. */
export function roofSnow(round = 1, season = seasonFor(round)) {
  return season === "winter" ? [0.65, 0.8, 0.95, 1][(round - 1) % 4] : 0;
}
export const foliage = {
  spring: ["#ff85b3", "#ffb5c8", "#87cb58", "#ffdae6"],
  summer: ["#359f62", "#75c84a", "#278559", "#8fd343"],
  autumn: ["#f98024", "#db4930", "#ffc634", "#ba3922"],
  winter: ["#badceb", "#effaff", "#89b8cc", "#d8efff"],
} as const;
export type Sky = "clear" | "cloudy" | "rain" | "storm";
type WeatherState = Pick<PublicState, "round" | "worldEvent"> & {
  config?: Pick<PublicState["config"], "weather">;
};
function eventSky(state?: WeatherState | null): Sky | undefined {
  if (state?.worldEvent?.kind === "hail") return "rain";
  if (
    state?.worldEvent?.kind === "lightning" ||
    state?.worldEvent?.kind === "storm"
  )
    return "storm";
  if (state?.worldEvent?.kind === "flood") return "rain";
}
function selectedWeather(state?: WeatherState | null) {
  const enabled = state?.config?.weather;
  const event = eventSky(state);
  if (!enabled || enabled.length === 5) return undefined;
  if (event && enabled.includes(event)) return event;
  if (!enabled.length) return "off";
  return enabled[
    Math.floor(Math.max(0, (state?.round ?? 1) - 1) / 2) % enabled.length
  ];
}
export function boardSeason(state?: WeatherState | null): Season {
  const season = seasonFor(state?.round);
  const weather = selectedWeather(state);
  if (!weather) return season;
  if (weather === "snow") return "winter";
  if (weather === "off") return "summer";
  return season === "winter" ? "summer" : season;
}
export function skyFor(state?: WeatherState | null): Sky {
  const preset = selectedWeather(state);
  if (preset === "snow") return "cloudy";
  if (preset === "off") return "clear";
  if (preset) return preset;
  const override = eventSky(state);
  if (override) return override;
  const cycle = ["clear", "cloudy", "rain"] as const;
  return cycle[Math.floor(Math.max(0, (state?.round ?? 1) - 1) / 2) % 3];
}
