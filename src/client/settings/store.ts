import { useSyncExternalStore } from "react";
import { type BoardTheme, isBoardTheme } from "../board-themes.js";
import { BOARD_ZOOM, clampBoardZoom } from "../board-view.js";
export type ClientSettings = {
  boardTheme?: BoardTheme;
  version: 1;
  tetTheme?: boolean;
  lighting?: "auto" | "day" | "night";
  sound?: boolean;
  music?: boolean;
  sfxVolume?: number;
  musicVolume?: number;
  boardMap?: "world" | "vietnam";
  graphics: "high" | "low";
  boardZoom: number;
  /** Keeps the board still: no orbit, pan or zoom while it is on. */
  boardViewLocked: boolean;
  reducedMotion: "system" | "on" | "off";
  locale: "fr" | "en" | "vi";
};

export const SETTINGS_KEY = "polytour.settings.v1";
const listeners = new Set<() => void>();
const motionListeners = new Set<() => void>();

function browserLocale(): ClientSettings["locale"] {
  if (typeof window === "undefined" || typeof navigator === "undefined")
    return "fr";
  for (const language of [...(navigator.languages ?? []), navigator.language]) {
    const supported = language?.toLowerCase().split("-")[0];
    if (supported === "fr" || supported === "en" || supported === "vi")
      return supported;
  }
  return "fr";
}

function defaults(): ClientSettings {
  return {
    version: 1,
    graphics: "high",
    boardZoom: BOARD_ZOOM.default,
    boardViewLocked: false,
    reducedMotion: "system",
    locale:
      import.meta.env.VITE_VIETNAM_EDITION === "1" ? "vi" : browserLocale(),
    ...(import.meta.env.VITE_VIETNAM_EDITION === "1" || browserLocale() === "vi"
      ? { boardMap: "vietnam" as const }
      : {}),
  };
}

function validate(value: unknown, fallback: ClientSettings): ClientSettings {
  if (!value || typeof value !== "object" || !("version" in value))
    return fallback;
  if (value.version !== 1) return fallback;
  const record = value as Record<string, unknown>;
  return {
    version: 1,
    ...(typeof record.tetTheme === "boolean"
      ? { tetTheme: record.tetTheme }
      : {}),
    ...(record.lighting === "auto" ||
    record.lighting === "day" ||
    record.lighting === "night"
      ? { lighting: record.lighting }
      : {}),
    ...(typeof record.sound === "boolean" ? { sound: record.sound } : {}),
    ...(typeof record.music === "boolean" ? { music: record.music } : {}),
    ...(typeof record.sfxVolume === "number" &&
    Number.isFinite(record.sfxVolume)
      ? { sfxVolume: Math.min(1, Math.max(0, record.sfxVolume)) }
      : {}),
    ...(typeof record.musicVolume === "number" &&
    Number.isFinite(record.musicVolume)
      ? { musicVolume: Math.min(1, Math.max(0, record.musicVolume)) }
      : {}),
    ...(isBoardTheme(record.boardTheme)
      ? { boardTheme: record.boardTheme }
      : {}),
    ...(record.boardMap === "vietnam" || record.boardMap === "world"
      ? { boardMap: record.boardMap }
      : {}),
    graphics:
      record.graphics === "high" || record.graphics === "low"
        ? record.graphics
        : fallback.graphics,
    boardZoom:
      typeof record.boardZoom === "number" && Number.isFinite(record.boardZoom)
        ? clampBoardZoom(record.boardZoom)
        : fallback.boardZoom,
    boardViewLocked:
      typeof record.boardViewLocked === "boolean"
        ? record.boardViewLocked
        : fallback.boardViewLocked,
    reducedMotion:
      record.reducedMotion === "system" ||
      record.reducedMotion === "on" ||
      record.reducedMotion === "off"
        ? record.reducedMotion
        : fallback.reducedMotion,
    locale:
      record.locale === "fr" || record.locale === "en" || record.locale === "vi"
        ? record.locale
        : fallback.locale,
  };
}

function save(settings: ClientSettings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Preferences still apply to this page when browser storage is unavailable.
  }
}

function read(): ClientSettings {
  const fallback = defaults();
  if (typeof window === "undefined") return fallback;
  try {
    const saved = window.localStorage.getItem(SETTINGS_KEY);
    if (saved !== null) return validate(JSON.parse(saved) as unknown, fallback);
    const graphics = window.localStorage.getItem("polytour.lowGraphics");
    const motion = window.localStorage.getItem("polytour.reducedMotion");
    const locale = window.localStorage.getItem("polytour.locale");
    const migrated: ClientSettings = {
      ...fallback,
      graphics: graphics === "true" ? "low" : "high",
      reducedMotion:
        motion === "true" ? "on" : motion === "false" ? "off" : "system",
      locale:
        locale === "fr" || locale === "en" || locale === "vi"
          ? locale
          : fallback.locale,
    };
    save(migrated);
    return migrated;
  } catch {
    return fallback;
  }
}

let settings = read();
const systemMotion =
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
let systemReducedMotion = systemMotion?.matches ?? false;

export function nightAt(
  lighting: ClientSettings["lighting"],
  round = 1,
  midnight = false,
) {
  return (
    lighting === "night" ||
    (lighting !== "day" &&
      (midnight || Math.floor((Math.max(1, round) - 1) / 3) % 2 === 1))
  );
}
export function getSettings(): ClientSettings {
  return settings;
}

export function getReducedMotion(): boolean {
  return (
    settings.reducedMotion === "on" ||
    (settings.reducedMotion === "system" && systemReducedMotion)
  );
}

function notifyMotion(previous: boolean) {
  const reducedMotion = getReducedMotion();
  if (typeof document !== "undefined")
    document.documentElement.dataset.reducedMotion = String(reducedMotion);
  if (previous === reducedMotion) return;
  for (const listener of motionListeners) listener();
}

function apply(next: ClientSettings) {
  if (
    next.tetTheme === settings.tetTheme &&
    next.lighting === settings.lighting &&
    next.sound === settings.sound &&
    next.boardTheme === settings.boardTheme &&
    next.boardMap === settings.boardMap &&
    next.graphics === settings.graphics &&
    next.boardZoom === settings.boardZoom &&
    next.boardViewLocked === settings.boardViewLocked &&
    next.reducedMotion === settings.reducedMotion &&
    next.locale === settings.locale
  )
    return;
  const previousMotion = getReducedMotion();
  settings = next;
  notifyMotion(previousMotion);
  for (const listener of listeners) listener();
}

export function updateSettings(
  patch: Partial<Omit<ClientSettings, "version">>,
) {
  const next = validate({ ...settings, ...patch, version: 1 }, settings);
  save(next);
  apply(next);
}

export function subscribeSettings(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function subscribeReducedMotion(listener: () => void) {
  motionListeners.add(listener);
  return () => motionListeners.delete(listener);
}

export function useSettings() {
  return useSyncExternalStore(subscribeSettings, getSettings, getSettings);
}

export function useResolvedReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    () => false,
  );
}

notifyMotion(getReducedMotion());
systemMotion?.addEventListener("change", (event) => {
  const previous = getReducedMotion();
  systemReducedMotion = event.matches;
  notifyMotion(previous);
});

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === SETTINGS_KEY || event.key === null) apply(read());
  });
}
