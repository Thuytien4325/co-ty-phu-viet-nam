import { useEffect, useSyncExternalStore } from "react";
import type { Seat } from "../../shared/engine/index.js";

export type GlbLocalizedName = {
  vi: string;
  en: string;
  fr: string;
};

export type GlbCharacterEntry = {
  id: string;
  name: GlbLocalizedName;
  file: string;
  targetHeight?: number;
  rotationY?: number;
  offsetY?: number;
  anchorBone?: string;
  idleClip?: string;
  accent?: string;
  tags?: string[];
  badge?: string;
};

export type GlbManifest = {
  version: 1;
  characters: GlbCharacterEntry[];
};

export type CustomGlbEntry = {
  url: string;
  name: string;
  size: number;
};

export type CustomGlbValidation =
  | { ok: true }
  | { ok: false; reason: "extension" | "size" };

export type GlbObjectUrlApi = {
  createObjectURL: (blob: Blob) => string;
  revokeObjectURL: (url: string) => void;
};

export const GLB_MANIFEST_URL = "/models/characters/manifest.json";
export const GLB_STORAGE_KEY = "polytour.glbIds.v1";
export const GLB_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const GLB_FILE_PREFIX = "/models/characters/";
export const MAX_CUSTOM_GLB_BYTES = 25 * 1024 * 1024;

const DEFAULT_SEAT_COUNT = 4;
const MAX_SEAT_COUNT = 8;
const EMPTY_CATALOG: GlbCharacterEntry[] = [];

const KNOWN_BADGES: Record<string, string> = {
  anya: "AN",
  beemo: "BM",
  frieren: "FR",
  gojo: "GJ",
  goku: "GK",
  luffy: "LF",
  muichiro: "MC",
  yasuo: "YS",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isValidGlbId(value: unknown): value is string {
  return typeof value === "string" && GLB_ID_PATTERN.test(value);
}

export function validateGlbEntry(raw: unknown): GlbCharacterEntry | null {
  if (!isRecord(raw)) return null;
  if (!isValidGlbId(raw.id)) return null;
  if (!isRecord(raw.name)) return null;
  const { vi, en, fr } = raw.name;
  if (!isNonEmptyString(vi) || !isNonEmptyString(en) || !isNonEmptyString(fr)) {
    return null;
  }
  if (
    typeof raw.file !== "string" ||
    !raw.file.startsWith(GLB_FILE_PREFIX) ||
    raw.file.length <= GLB_FILE_PREFIX.length
  ) {
    return null;
  }

  const entry: GlbCharacterEntry = {
    id: raw.id,
    name: { vi: vi.trim(), en: en.trim(), fr: fr.trim() },
    file: raw.file,
  };

  if (raw.targetHeight !== undefined) {
    if (
      typeof raw.targetHeight !== "number" ||
      !Number.isFinite(raw.targetHeight) ||
      raw.targetHeight <= 0
    ) {
      return null;
    }
    entry.targetHeight = raw.targetHeight;
  }
  if (raw.rotationY !== undefined) {
    if (typeof raw.rotationY !== "number" || !Number.isFinite(raw.rotationY)) {
      return null;
    }
    entry.rotationY = raw.rotationY;
  }
  if (raw.offsetY !== undefined) {
    if (typeof raw.offsetY !== "number" || !Number.isFinite(raw.offsetY)) {
      return null;
    }
    entry.offsetY = raw.offsetY;
  }
  if (raw.anchorBone !== undefined) {
    if (!isNonEmptyString(raw.anchorBone)) return null;
    entry.anchorBone = raw.anchorBone;
  }
  if (raw.idleClip !== undefined) {
    if (!isNonEmptyString(raw.idleClip)) return null;
    entry.idleClip = raw.idleClip;
  }
  if (raw.accent !== undefined) {
    if (!isNonEmptyString(raw.accent)) return null;
    entry.accent = raw.accent;
  }
  if (raw.tags !== undefined) {
    if (
      !Array.isArray(raw.tags) ||
      !raw.tags.every((tag) => typeof tag === "string")
    ) {
      return null;
    }
    entry.tags = raw.tags.slice();
  }
  if (raw.badge !== undefined) {
    if (!isNonEmptyString(raw.badge)) return null;
    entry.badge = raw.badge.trim().slice(0, 3).toUpperCase();
  }

  return entry;
}

export function validateGlbManifest(raw: unknown): GlbManifest | null {
  if (!isRecord(raw) || raw.version !== 1 || !Array.isArray(raw.characters)) {
    return null;
  }
  const seen = new Set<string>();
  const characters: GlbCharacterEntry[] = [];
  for (const item of raw.characters) {
    const entry = validateGlbEntry(item);
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    characters.push(entry);
  }
  return { version: 1, characters };
}

export function parseGlbManifest(raw: unknown): GlbCharacterEntry[] {
  return validateGlbManifest(raw)?.characters ?? EMPTY_CATALOG;
}

let catalogCache: GlbCharacterEntry[] = EMPTY_CATALOG;
let catalogLoaded = false;
let catalogPromise: Promise<GlbCharacterEntry[]> | null = null;
const catalogListeners = new Set<() => void>();

function subscribeCatalog(fn: () => void) {
  catalogListeners.add(fn);
  return () => {
    catalogListeners.delete(fn);
  };
}

function notifyCatalog() {
  for (const fn of catalogListeners) fn();
}

export function getGlbCatalogSnapshot(): GlbCharacterEntry[] {
  return catalogCache;
}

export function loadGlbCatalog(
  fetcher?: typeof fetch,
): Promise<GlbCharacterEntry[]> {
  if (catalogLoaded) {
    return Promise.resolve(catalogCache);
  }
  if (catalogPromise) {
    return catalogPromise;
  }
  const doFetch =
    fetcher ??
    (typeof globalThis.fetch === "function" ? globalThis.fetch : null);
  if (!doFetch) {
    catalogLoaded = true;
    catalogCache = EMPTY_CATALOG;
    return Promise.resolve(catalogCache);
  }

  catalogPromise = (async () => {
    try {
      const response = await doFetch(GLB_MANIFEST_URL);
      if (!response.ok) {
        catalogCache = EMPTY_CATALOG;
        return catalogCache;
      }
      const json: unknown = await response.json();
      catalogCache = parseGlbManifest(json);
      catalogLoaded = true;
      notifyCatalog();
      return catalogCache;
    } catch {
      catalogCache = EMPTY_CATALOG;
      notifyCatalog();
      return catalogCache;
    } finally {
      catalogPromise = null;
    }
  })();

  return catalogPromise;
}

export function useGlbCatalog(): GlbCharacterEntry[] {
  useEffect(() => {
    void loadGlbCatalog();
  }, []);
  return useSyncExternalStore(
    subscribeCatalog,
    getGlbCatalogSnapshot,
    () => EMPTY_CATALOG,
  );
}

export function findGlbCharacter(
  catalog: readonly GlbCharacterEntry[],
  id: string | null | undefined,
): GlbCharacterEntry | null {
  if (!id) return null;
  return catalog.find((entry) => entry.id === id) ?? null;
}

export function getGlbDisplayName(
  entry: GlbCharacterEntry,
  locale: "fr" | "en" | "vi",
): string {
  return entry.name[locale] || entry.name.en || entry.id;
}

export function getGlbBadgeText(entry: GlbCharacterEntry): string {
  if (entry.badge) return entry.badge;
  const known = KNOWN_BADGES[entry.id];
  if (known) return known;
  const words = entry.name.en
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  const single = words[0] ?? entry.id;
  return single.slice(0, 2).toUpperCase();
}

function readStoredGlbIds(): (string | null)[] {
  const defaults: (string | null)[] = Array(DEFAULT_SEAT_COUNT).fill(null);
  try {
    if (typeof globalThis.localStorage === "undefined") return defaults;
    const stored = globalThis.localStorage.getItem(GLB_STORAGE_KEY);
    if (!stored) return defaults;
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed) || parsed.length < DEFAULT_SEAT_COUNT) {
      return defaults;
    }
    return parsed
      .slice(0, MAX_SEAT_COUNT)
      .map((item) => (isValidGlbId(item) ? item : null));
  } catch {
    return defaults;
  }
}

let seatGlbIds: (string | null)[] = readStoredGlbIds();
const glbIdListeners = new Set<() => void>();

function subscribeGlbIds(fn: () => void) {
  glbIdListeners.add(fn);
  return () => {
    glbIdListeners.delete(fn);
  };
}

export function initialGlbIds(): (string | null)[] {
  const copy = seatGlbIds.slice(0, DEFAULT_SEAT_COUNT);
  while (copy.length < DEFAULT_SEAT_COUNT) copy.push(null);
  return copy;
}

export function getSeatGlbId(seat: Seat): string | null {
  return seatGlbIds[seat] ?? null;
}

export function resolveSeatGlbId(
  localId: string | null,
  synced?: string | null,
): string | null {
  if (synced === undefined) return localId;
  if (synced === null) return null;
  return isValidGlbId(synced) ? synced : null;
}

export function setSeatGlbId(seat: Seat, glbId: string | null): void {
  const nextValue = glbId !== null && isValidGlbId(glbId) ? glbId : null;
  const targetLen = Math.max(seatGlbIds.length, seat + 1, DEFAULT_SEAT_COUNT);
  const next = Array.from({ length: targetLen }, (_, idx) =>
    idx === seat ? nextValue : (seatGlbIds[idx] ?? null),
  );
  seatGlbIds = next;
  try {
    if (typeof globalThis.localStorage !== "undefined") {
      globalThis.localStorage.setItem(
        GLB_STORAGE_KEY,
        JSON.stringify(seatGlbIds),
      );
    }
  } catch {}
  for (const fn of glbIdListeners) fn();
}

export function useSeatGlbId(
  seat: Seat,
  synced?: string | null,
): string | null {
  const local = useSyncExternalStore(
    subscribeGlbIds,
    () => seatGlbIds[seat] ?? null,
    () => null,
  );
  return resolveSeatGlbId(local, synced);
}

const customGlbSlots: (CustomGlbEntry | null)[] =
  Array(MAX_SEAT_COUNT).fill(null);
const customGlbListeners = new Set<() => void>();
// Only the local preview can supply a portrait. Blob URLs are never sent to the room.
const portraits = new Map<string, string>();
export function rememberPortrait(url: string, image: string) {
  if (!url.startsWith("blob:") || !image.startsWith("data:image/")) return;
  portraits.set(url, image);
  if (portraits.size > 16) portraits.delete(Array.from(portraits.keys())[0]);
  for (const notify of customGlbListeners) notify();
}
export function copyPortrait(from: string, to: string | null) {
  const image = portraits.get(from);
  if (to && image) rememberPortrait(to, image);
}
export function useCustomPortrait(url?: string) {
  return useSyncExternalStore(
    subscribeCustomGlb,
    () => (url ? portraits.get(url) : undefined),
    () => undefined,
  );
}

function subscribeCustomGlb(fn: () => void) {
  customGlbListeners.add(fn);
  return () => {
    customGlbListeners.delete(fn);
  };
}

function defaultUrlApi(): GlbObjectUrlApi | null {
  if (
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function" &&
    typeof URL.revokeObjectURL === "function"
  ) {
    return URL;
  }
  return null;
}

export function validateCustomGlbFile(
  file: Pick<File, "name" | "size">,
): CustomGlbValidation {
  if (!file.name.toLowerCase().endsWith(".glb")) {
    return { ok: false, reason: "extension" };
  }
  if (file.size <= 0 || file.size > MAX_CUSTOM_GLB_BYTES) {
    return { ok: false, reason: "size" };
  }
  return { ok: true };
}

export function getCustomGlbInfo(seat: Seat): CustomGlbEntry | null {
  return customGlbSlots[seat] ?? null;
}

export function getCustomGlbUrl(seat: Seat): string | null {
  return customGlbSlots[seat]?.url ?? null;
}

export function setCustomGlbFile(
  seat: Seat,
  file: File,
  urlApi?: GlbObjectUrlApi,
): string | null {
  const validation = validateCustomGlbFile(file);
  if (!validation.ok) return null;
  const api = urlApi ?? defaultUrlApi();
  if (!api) return null;

  const prev = customGlbSlots[seat];
  if (prev) {
    try {
      api.revokeObjectURL(prev.url);
    } catch {}
  }

  const url = api.createObjectURL(file);
  customGlbSlots[seat] = { url, name: file.name, size: file.size };
  for (const fn of customGlbListeners) fn();
  return url;
}

export function clearCustomGlb(seat: Seat, urlApi?: GlbObjectUrlApi): void {
  const prev = customGlbSlots[seat];
  if (!prev) return;
  const api = urlApi ?? defaultUrlApi();
  if (api) {
    try {
      api.revokeObjectURL(prev.url);
    } catch {}
  }
  customGlbSlots[seat] = null;
  for (const fn of customGlbListeners) fn();
}

export function clearAllCustomGlbs(urlApi?: GlbObjectUrlApi): void {
  portraits.clear();
  const api = urlApi ?? defaultUrlApi();
  let cleared = false;
  for (let i = 0; i < customGlbSlots.length; i++) {
    const prev = customGlbSlots[i];
    if (!prev) continue;
    if (api) {
      try {
        api.revokeObjectURL(prev.url);
      } catch {}
    }
    customGlbSlots[i] = null;
    cleared = true;
  }
  if (cleared) {
    for (const fn of customGlbListeners) fn();
  }
}

export function useCustomGlbUrl(seat: Seat): string | null {
  return useSyncExternalStore(
    subscribeCustomGlb,
    () => customGlbSlots[seat]?.url ?? null,
    () => null,
  );
}

export function useCustomGlbInfo(seat: Seat): CustomGlbEntry | null {
  return useSyncExternalStore(
    subscribeCustomGlb,
    () => customGlbSlots[seat] ?? null,
    () => null,
  );
}

export function resetGlbRegistryForTest(urlApi?: GlbObjectUrlApi): void {
  catalogCache = EMPTY_CATALOG;
  catalogLoaded = false;
  catalogPromise = null;
  seatGlbIds = readStoredGlbIds();
  const api = urlApi ?? defaultUrlApi();
  for (let i = 0; i < customGlbSlots.length; i++) {
    const entry = customGlbSlots[i];
    if (entry && api) {
      try {
        api.revokeObjectURL(entry.url);
      } catch {}
    }
    customGlbSlots[i] = null;
  }
}
