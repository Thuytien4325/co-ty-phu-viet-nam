import {
  Component,
  createContext,
  lazy,
  type ReactNode,
  Suspense,
  useContext,
  useId,
  useState,
  useSyncExternalStore,
} from "react";
import type { Seat } from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import {
  findGlbCharacter,
  getGlbBadgeText,
  getGlbDisplayName,
  useCustomGlbInfo,
  useCustomPortrait,
  useGlbCatalog,
  useSeatGlbId,
} from "../scene/glb-registry.js";
import { PLAYER_COLORS } from "./board-display.js";
import "./PlayerAvatar.css";

const faceKey = "polytour.facePhoto.v1";
let facePhotos: (string | null)[] = [null, null, null, null];
try {
  const storedFace = localStorage.getItem(faceKey);
  if (storedFace) {
    const parsed = JSON.parse(storedFace);
    if (Array.isArray(parsed) && parsed.length === 4) {
      facePhotos = parsed.map((v) => (typeof v === "string" ? v : null));
    }
  }
} catch {}
const faceListeners = new Set<() => void>();
function subscribeFace(fn: () => void) {
  faceListeners.add(fn);
  return () => {
    faceListeners.delete(fn);
  };
}
export function useFacePhoto(seat: Seat): string | null {
  return useSyncExternalStore(
    subscribeFace,
    () => facePhotos[seat] ?? null,
    () => null,
  );
}
export function setFacePhoto(seat: Seat, dataUrl: string | null) {
  facePhotos = facePhotos.map((v, i) => (i === seat ? dataUrl : v));
  try {
    localStorage.setItem(faceKey, JSON.stringify(facePhotos));
  } catch {}
  for (const fn of faceListeners) fn();
}

const key = "polytour.style.v2";
let styles = [4, 1, 10, 15];
try {
  const stored = localStorage.getItem(key);
  const old = localStorage.getItem("polytour.characters.v1");
  if (stored) {
    const parsed = JSON.parse(stored);
    if (
      Array.isArray(parsed) &&
      parsed.length === 4 &&
      parsed.every((v) => Number.isInteger(v) && v >= 0 && v < 74844)
    )
      styles = parsed;
  } else if (old && /^[0-3]{4}$/.test(old)) styles = old.split("").map(Number);
} catch {}
export function initialLooks() {
  return styles.slice();
}
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function useCharacter(seat: Seat, synced?: number) {
  const local = useSyncExternalStore(
    subscribe,
    () => styles[seat] ?? seat,
    () => 0,
  );
  const value = synced ?? local;
  return {
    kind: value % 11,
    hat: Math.floor(value / 11) % 6,
    mood: Math.floor(value / 66) % 3,
    outfit: Math.floor(value / 198) % 9,
    tone: Math.floor(value / 1782) % 6,
    hair: Math.floor(value / 10692) % 7,
    value,
  };
}
export const skin = [
  "#ffd199",
  "#ffa649",
  "#fffbf0",
  "#ba7546",
  "#6ee7b7",
  "#bae6fd",
  "#ffe0bd",
  "#fff1f2",
  "#fff5eb",
  "#fef3e2",
  "#fff5ec",
];
export const skinTones = [
  null,
  "#fff5eb",
  "#ffd199",
  "#e6a86e",
  "#ba7546",
  "#6ee7b7",
] as const;
export function resolveSkin(kind: number, tone = 0): string {
  return skinTones[tone] ?? skin[kind] ?? skin[0];
}
const DEFAULT_OUTFITS: Partial<Record<number, number>> = {
  5: 5, // Cyber Bot -> Cyber Armor
  6: 1, // Boy -> Shonen Jacket
  7: 2, // Girl -> Sailor
  8: 6, // Gojo -> Jujutsu
  9: 7, // Muichiro -> Demon Slayer
  10: 8, // Frieren -> Mage
};
export function resolveOutfit(kind: number, outfit = 0): number {
  return outfit === 0 ? (DEFAULT_OUTFITS[kind] ?? 0) : outfit;
}
export function resolveHair(kind: number, hair = 0): number {
  if (hair > 0) return hair;
  if (kind === 0) return 1;
  if (kind === 8) return 2;
  if (kind === 6) return 3;
  if (kind === 7) return 4;
  if (kind === 9) return 5;
  if (kind === 10) return 6;
  return 0;
}

export class PreviewErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode; resetKey?: unknown },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(prevProps: { resetKey?: unknown }) {
    if (this.state.failed && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export const MatchLooks = createContext<{
  ids: Partial<Record<Seat, string | null>>;
  local: readonly Seat[];
} | null>(null);
export function Portrait({
  seat,
  previewColor,
  glbId,
  allowCustom,
  kind,
  hat,
  mood,
  outfit = 0,
  tone = 0,
  hair = 0,
}: {
  seat: Seat;
  kind: number;
  hat: number;
  mood: number;
  outfit?: number;
  tone?: number;
  hair?: number;
  previewColor?: string;
  glbId?: string | null;
  allowCustom?: boolean;
}) {
  const clipId = useId();
  const facePhoto = useFacePhoto(seat);
  const catalog = useGlbCatalog();
  const match = useContext(MatchLooks);
  const resolvedGlbId = useSeatGlbId(
    seat,
    glbId === undefined && match ? (match.ids[seat] ?? null) : glbId,
  );
  const storedCustomGlb = useCustomGlbInfo(seat);
  const effectiveAllowCustom =
    allowCustom ?? (match ? match.local.includes(seat) : glbId === undefined);
  const customGlb =
    effectiveAllowCustom && !resolvedGlbId ? storedCustomGlb : null;
  const c = previewColor ?? PLAYER_COLORS[seat],
    fur = resolveSkin(kind, tone),
    worn = resolveOutfit(kind, outfit),
    hairStyle = resolveHair(kind, hair);
  const glbEntry = customGlb ? null : findGlbCharacter(catalog, resolvedGlbId);
  const customImage = useCustomPortrait(customGlb?.url);
  const image = glbEntry ? `/art/avatars/${glbEntry.id}.webp` : customImage;
  const [failed, setFailed] = useState<string | null>(null);
  if (image && image !== failed)
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 100 104"
        width="100%"
        height="100%"
        data-character={glbEntry?.id ?? "custom"}
      >
        <circle cx="50" cy="54" r="48" fill={c} opacity=".12" />
        <image
          href={image}
          x="0"
          y="2"
          width="100"
          height="100"
          onError={() => setFailed(image)}
        />
      </svg>
    );
  const glbBadge = customGlb
    ? { label: "3D", accent: "#10b981" }
    : glbEntry
      ? { label: getGlbBadgeText(glbEntry), accent: glbEntry.accent ?? c }
      : null;
  return (
    <svg aria-hidden="true" viewBox="0 0 100 104" width="100%" height="100%">
      <path fill={c} d="M10 104Q12 70 50 70T90 104Z" />
      {worn === 1 ? (
        <>
          <path fill="#1e293b" d="M10 104Q12 72 37 71L45 104Z" />
          <path fill="#1e293b" d="M90 104Q88 72 63 71L55 104Z" />
          <path
            fill="none"
            stroke="#facc15"
            strokeWidth="2.5"
            d="M36 72L45 104M64 72L55 104"
          />
          <path fill="#0f172a" d="M31 73L38 64 46 76Z" />
          <path fill="#0f172a" d="M69 73L62 64 54 76Z" />
        </>
      ) : worn === 2 ? (
        <>
          <path fill="#fffaf0" d="M24 73L50 96 76 73 68 68 50 82 32 68Z" />
          <path
            fill="none"
            stroke={c}
            strokeWidth="2.5"
            d="M27 73L50 92 73 73"
          />
          <path fill="#e11d48" d="M40 81L50 88 40 94Z" />
          <path fill="#e11d48" d="M60 81L50 88 60 94Z" />
          <circle cx="50" cy="88" r="3.5" fill="#fde047" />
        </>
      ) : worn === 3 ? (
        <>
          <path
            fill="#173b45"
            d="M12 104Q14 70 44 71L50 96 56 71Q86 70 88 104Z"
          />
          <path fill="#fffaf0" d="M41 72L50 96 59 72Z" />
          <path fill="#c74024" d="M47 76L53 76 52 96 48 96Z" />
        </>
      ) : worn === 4 ? (
        <>
          <path fill="#c74024" d="M14 104Q16 70 50 70T86 104Z" />
          <path fill="#fde047" d="M46 72H54V104H46Z" />
          <circle
            cx="50"
            cy="83"
            r="5"
            fill="#b91c1c"
            stroke="#fde047"
            strokeWidth="1.5"
          />
        </>
      ) : worn === 5 ? (
        <>
          <path fill="#334155" d="M22 74L78 74 74 104 26 104Z" />
          <circle
            cx="50"
            cy="89"
            r="7"
            fill="#38bdf8"
            stroke="#e0f2fe"
            strokeWidth="2"
          />
        </>
      ) : worn === 6 ? (
        <>
          <path fill="#0f172a" d="M12 104Q14 70 50 70T88 104Z" />
          <path fill="#1e293b" d="M37 70H63V80H37Z" />
          <circle cx="50" cy="76" r="3" fill="#eab308" />
        </>
      ) : worn === 7 ? (
        <>
          <path fill="#162a31" d="M10 104Q12 70 50 70T90 104Z" />
          <path fill="#e2e8f0" d="M22 94H78V101H22Z" />
          <rect x="45" y="93" width="10" height="9" rx="2" fill="#cbd5e1" />
          <path
            fill="#162a31"
            d="M39 70H61V77H39Z"
            stroke="#cbd5e1"
            strokeWidth="1.2"
          />
          <circle cx="50" cy="79" r="2.2" fill="#eab308" />
          <circle cx="50" cy="87" r="2.2" fill="#eab308" />
          <path
            d="M28 78L44 96"
            stroke="#0f172a"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <circle cx="44" cy="96" r="3.2" fill="#eab308" />
        </>
      ) : worn === 8 ? (
        <>
          <path fill="#f8fafc" d="M12 104Q14 70 50 70T88 104Z" />
          <path fill="#1e293b" d="M40 70H60V84H40Z" />
          <path fill="#f8fafc" d="M40 74H60V77H40ZM40 80H60V83H40Z" />
          <path
            fill="#f8fafc"
            stroke="#eab308"
            strokeWidth="1.8"
            d="M16 88Q32 72 50 72Q68 72 84 88Q68 94 50 86Q32 94 16 88Z"
          />
          <path fill="#1e293b" d="M24 94H76V100H24Z" />
          <rect x="46" y="93" width="8" height="8" rx="1.5" fill="#cbd5e1" />
          <path
            d="M16 74L32 98"
            stroke="#991b1b"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <circle
            cx="15"
            cy="72"
            r="4.5"
            fill="none"
            stroke="#eab308"
            strokeWidth="2"
          />
          <circle cx="15" cy="72" r="2.2" fill="#dc2626" />
        </>
      ) : (
        <path fill="#ffdf88" d="M34 77L50 94 66 77Z" />
      )}
      {hairStyle === 5 && (
        <>
          <path
            d="M12 52Q10 14 50 14Q90 14 88 52L76 34 65 44 55 31 45 45 35 32 24 44Z"
            fill="#16262e"
          />
          <path fill="#5eead4" d="M14 54L12 72 20 72 22 48Z" />
          <path fill="#5eead4" d="M86 54L88 72 80 72 78 48Z" />
        </>
      )}
      {hairStyle === 6 && (
        <>
          <path fill="#e2e8f0" d="M18 40Q2 56 10 92Q20 88 22 58Z" />
          <path fill="#e2e8f0" d="M82 40Q98 56 90 92Q80 88 78 58Z" />
          <circle cx="18" cy="40" r="4" fill="#3b82f6" />
          <circle cx="82" cy="40" r="4" fill="#3b82f6" />
        </>
      )}
      {hairStyle === 5 && (
        <>
          <path fill="#16262e" d="M15 44L8 102 26 98 28 52Z" />
          <path fill="#16262e" d="M85 44L92 102 74 98 72 52Z" />
          <path fill="#5eead4" d="M10 86L8 102 24 98 22 86Z" />
          <path fill="#5eead4" d="M90 86L92 102 76 98 78 86Z" />
        </>
      )}
      {hairStyle === 4 && (
        <>
          <path fill="#ec4899" d="M18 46Q4 62 12 96Q22 92 24 64Z" />
          <path fill="#ec4899" d="M82 46Q96 62 88 96Q78 92 76 64Z" />
          <circle cx="19" cy="47" r="4.5" fill="#fde047" />
          <circle cx="81" cy="47" r="4.5" fill="#fde047" />
        </>
      )}
      {[-1, 1].map((s) => (
        <g key={s} transform={`translate(${50 + 26 * s} 35) rotate(${s * 14})`}>
          {kind === 1 ? (
            <>
              <path fill={fur} d="M-15 5L0 -26Q5 -29 15 10Z" />
              <path fill="#f38a81" d="M-7 1L1 -17 8 3Z" />
            </>
          ) : kind === 2 ? (
            <>
              <ellipse cy="-9" rx="11" ry="24" fill={fur} />
              <ellipse cy="-10" rx="5" ry="17" fill="#ffb8b7" />
            </>
          ) : kind === 4 ? (
            <path fill="#f59e0b" d="M-8 6L2 -18 12 8Z" />
          ) : kind === 5 ? (
            <>
              <rect
                x="-7"
                y="-8"
                width="14"
                height="16"
                rx="4"
                fill="#64748b"
              />
              <circle cx="0" cy="-1" r="4" fill="#38bdf8" />
            </>
          ) : kind === 10 ? (
            <>
              <path fill={fur} d="M-8 -4L24 -12 0 10Z" />
              <ellipse cx="0" cy="11" rx="2.5" ry="4" fill="#dc2626" />
            </>
          ) : kind === 6 || kind === 7 || kind === 8 || kind === 9 ? (
            <>
              <circle r="8" fill={fur} />
              <circle r="4.5" fill="#f7aa85" />
            </>
          ) : (
            <>
              <circle r={kind ? 15 : 10} fill={kind ? fur : "#492e29"} />
              <circle r="8" fill="#f7aa85" />
            </>
          )}
        </g>
      ))}
      <rect x="13" y="24" width="74" height="59" rx="28" fill={fur} />
      {hairStyle === 1 && (
        <path
          d="M12 50Q7 15 47 15Q85 12 88 47L72 34 64 40 53 32Q40 46 12 50"
          fill="#492e29"
        />
      )}
      {kind === 4 && <path d="M40 24L50 9 60 24Z" fill="#f59e0b" />}
      {kind === 5 && (
        <>
          <line
            x1="50"
            y1="24"
            x2="50"
            y2="10"
            stroke="#475569"
            strokeWidth="4"
          />
          <circle cx="50" cy="9" r="5" fill="#facc15" />
          <rect
            x="22"
            y="43"
            width="56"
            height="20"
            rx="9"
            fill="#0f172a"
            opacity="0.88"
          />
        </>
      )}
      {hairStyle === 3 && (
        <path
          d="M12 48L8 20 26 28 36 8 50 24 66 7 74 28 92 20 88 48L74 34 62 41 50 31 38 41 26 34Z"
          fill="#f97316"
        />
      )}
      {hairStyle === 4 && (
        <path
          d="M12 52Q10 14 50 14Q90 14 88 52L76 34 64 42 50 30 36 42 24 34Z"
          fill="#ec4899"
        />
      )}
      {hairStyle === 2 && (
        <path
          d="M11 49L2 24 20 26 14 7 34 19 46 3 56 18 72 4 74 20 96 14 86 30 96 44 84 49L78 36 70 46 62 34 52 47 42 35 32 47 22 36Z"
          fill="#f1f5f9"
          stroke="#cbd5e1"
          strokeWidth="1.5"
        />
      )}
      {hairStyle === 5 && (
        <>
          <path
            d="M12 52Q10 14 50 14Q90 14 88 52L76 34 65 44 55 31 45 45 35 32 24 44Z"
            fill="#16262e"
          />
          <path fill="#5eead4" d="M14 54L12 72 20 72 22 48Z" />
          <path fill="#5eead4" d="M86 54L88 72 80 72 78 48Z" />
        </>
      )}
      {hairStyle === 6 && (
        <path
          d="M12 50Q10 14 50 14Q90 14 88 50L75 36 62 42 50 28 38 42 25 36Z"
          fill="#f1f5f9"
        />
      )}
      {kind === 8 && (
        <>
          <circle
            cx="34"
            cy="55"
            r="11"
            fill="#0f172a"
            stroke="#cbd5e1"
            strokeWidth="1.8"
          />
          <circle
            cx="66"
            cy="55"
            r="11"
            fill="#0f172a"
            stroke="#cbd5e1"
            strokeWidth="1.8"
          />
          <line
            x1="45"
            y1="54"
            x2="55"
            y2="54"
            stroke="#cbd5e1"
            strokeWidth="2"
          />
        </>
      )}
      {kind > 0 && kind < 4 && (
        <ellipse cx="50" cy="67" rx="18" ry="13" fill="#ffe6bc" />
      )}
      {kind === 4 && <ellipse cx="50" cy="67" rx="19" ry="13" fill="#d1fae5" />}
      {[-1, 1].map((s) => (
        <g key={s} transform={`translate(${50 + s * 16} 54)`}>
          <ellipse cy="10" cx={s * 7} rx="6" ry="3" fill="#fa8077" />
          {mood === 2 || (mood === 1 && s === 1) ? (
            <path
              d="M-5 1Q0 -6 5 1"
              stroke="#272131"
              strokeWidth="3.5"
              strokeLinecap="round"
              fill="none"
            />
          ) : kind >= 6 ? (
            <>
              <ellipse
                rx="5.2"
                ry="6.6"
                fill={
                  kind === 6
                    ? "#ea580c"
                    : kind === 9
                      ? "#2dd4bf"
                      : kind === 10
                        ? "#10b981"
                        : "#db2777"
                }
              />
              <ellipse cy="-1" rx="3.4" ry="4.2" fill="#1e1b4b" />
              <circle cx="1.8" cy="-2.6" r="2" fill="white" />
              <circle cx="-1.5" cy="2.4" r="1.1" fill="white" />
              <path
                d="M-6 -4Q0 -8 6 -4"
                stroke="#1e1b4b"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
              />
            </>
          ) : (
            <>
              <ellipse rx="4.3" ry="5.5" fill="#26212e" />
              <circle cx="1" cy="-2" r="1.7" fill="white" />
            </>
          )}
        </g>
      ))}
      {kind > 0 && kind < 5 && (
        <path d="M45 61Q50 58 55 61L50 66Z" fill="#522c24" />
      )}
      <path
        d="M43 68Q50 76 57 68"
        fill={mood === 2 ? "#c3483e" : "none"}
        stroke="#63342c"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {facePhoto && (
        <>
          <defs>
            <clipPath id={clipId}>
              <circle cx="50" cy="54" r="35" />
            </clipPath>
          </defs>
          <image
            href={facePhoto}
            x="15"
            y="19"
            width="70"
            height="70"
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${clipId})`}
          />
          <circle
            cx="50"
            cy="54"
            r="35"
            fill="none"
            stroke={c}
            strokeWidth="2.5"
          />
        </>
      )}
      {hat === 1 && (
        <>
          <path
            fill="#ffcf67"
            stroke="#aa571f"
            strokeWidth="2"
            d="M3 34L50 5 97 34Q52 42 3 34Z"
          />
          <path
            fill="none"
            stroke="#cf8437"
            strokeWidth="2"
            d="M19 32L50 6 81 32M36 32L50 6 63 32"
          />
        </>
      )}
      {hat === 2 && (
        <path
          fill="#ffc730"
          stroke="#ba6d16"
          strokeWidth="2"
          d="M29 31L24 9 40 19 50 3 61 19 76 9 71 31Z"
        />
      )}
      {hat === 3 && (
        <>
          <path d="M17 35Q19 6 51 10Q80 10 84 35Z" fill={c} />
          <rect x="15" y="29" width="70" height="11" rx="5" fill={c} />
          <circle cx="50" cy="10" r="7" fill="#fff5ce" />
        </>
      )}
      {hat === 4 && (
        <>
          <rect x="12" y="27" width="76" height="12" rx="6" fill="#dc2626" />
          <path d="M84 32L98 24 94 38Z" fill="#b91c1c" />
          <circle cx="50" cy="33" r="4" fill="#fde047" />
        </>
      )}
      {hat === 5 && (
        <>
          <rect x="22" y="44" width="24" height="15" rx="5" fill="#1e293b" />
          <rect x="54" y="44" width="24" height="15" rx="5" fill="#1e293b" />
          <line
            x1="46"
            y1="50"
            x2="54"
            y2="50"
            stroke="#eab308"
            strokeWidth="3"
          />
          <path d="M18 33Q20 12 50 12Q80 12 82 33Z" fill="#334155" />
          <path d="M16 32H88L82 38H18Z" fill="#eab308" />
        </>
      )}
      {glbBadge && (
        <g>
          <rect
            x="50"
            y="72"
            width="46"
            height="28"
            rx="10"
            fill={glbBadge.accent}
            stroke="#fffaf0"
            strokeWidth="3"
          />
          <text
            x="73"
            y="91"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="16"
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
          >
            {glbBadge.label}
          </text>
        </g>
      )}
    </svg>
  );
}
export function proceduralCharacterNames(
  t: (fr: string, en: string, vi?: string) => string,
) {
  return [
    t("Voyageur", "Traveller", "Du khách"),
    t("Chat", "Cat", "Mèo"),
    t("Lapin", "Rabbit", "Thỏ"),
    t("Ours", "Bear", "Gấu"),
    t("Dragon", "Dino", "Khủng long"),
    t("Robot", "Cyber Bot", "Người máy"),
    t("Héros", "Boy", "Nam"),
    t("Idole", "Girl", "Nữ"),
    t("Gojo", "Gojo", "Gojo"),
    t("Muichiro", "Muichiro", "Muichiro"),
    t("Frieren", "Frieren", "Frieren"),
  ] as const;
}

function formatGlbFallbackLabel(id: string, fallback: string): string {
  const words = id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  return words.length > 0 ? words.join(" ") : fallback;
}

export function useSeatCharacterLabel(
  seat: Seat,
  syncedLook?: number,
  syncedGlbId?: string | null,
  allowCustom?: boolean,
): string {
  const { locale, t } = useLocale();
  const look = useCharacter(seat, syncedLook);
  const glbId = useSeatGlbId(seat, syncedGlbId);
  const storedCustomGlb = useCustomGlbInfo(seat);
  const effectiveAllowCustom = allowCustom ?? syncedGlbId === undefined;
  const customGlb = effectiveAllowCustom && !glbId ? storedCustomGlb : null;
  const catalog = useGlbCatalog();
  if (customGlb) return customGlb.name;
  const entry = findGlbCharacter(catalog, glbId);
  if (entry) return getGlbDisplayName(entry, locale);
  if (glbId !== null) {
    return formatGlbFallbackLabel(
      glbId,
      t("Personnage 3D", "3D character", "Nhân vật 3D"),
    );
  }
  const names = proceduralCharacterNames(t);
  return names[look.kind] ?? names[0];
}

const LazyWardrobeEditor = lazy(() => import("./WardrobeEditor.js"));

export function WardrobeEditor(props: {
  seat: Seat;
  value: number;
  onChange: (value: number) => void;
  previewColor?: string;
  glbId?: string | null;
  onGlbChange?: (glbId: string | null) => void;
  allowCustom?: boolean;
  stagedCustomGlb?: { url: string; name: string; size: number } | null;
  hideStoredCustomGlb?: boolean;
  onStageCustomGlb?: (file: File) => void;
  onClearCustomGlb?: () => void;
}) {
  const look = useCharacter(props.seat, props.value);
  const fallback = (
    <Portrait
      seat={props.seat}
      glbId={props.glbId}
      allowCustom={props.allowCustom}
      previewColor={props.previewColor}
      {...look}
    />
  );
  return (
    <PreviewErrorBoundary
      resetKey={`${props.seat}:${props.glbId ?? ""}:${props.stagedCustomGlb?.url ?? ""}`}
      fallback={fallback}
    >
      <Suspense fallback={fallback}>
        <LazyWardrobeEditor {...props} />
      </Suspense>
    </PreviewErrorBoundary>
  );
}

export function CharacterPicker() {
  const { t } = useLocale();
  const [seat, setSeat] = useState<Seat>(0);
  const look = useCharacter(seat);
  function save(value: number) {
    styles[seat] = value;
    try {
      localStorage.setItem(key, JSON.stringify(styles));
    } catch {}
    for (const fn of listeners) fn();
  }
  return (
    <fieldset className="stylist">
      <legend>
        {t(
          "Personnages sur ce PC",
          "Characters on this PC",
          "Nhân vật trên máy này",
        )}
      </legend>
      <div className="seat-looks">
        {([0, 1, 2, 3] as const).map((i) => (
          <SeatChoice
            key={i}
            seat={i}
            selected={seat === i}
            pick={() => setSeat(i)}
          />
        ))}
      </div>
      <WardrobeEditor seat={seat} value={look.value} onChange={save} />
    </fieldset>
  );
}
function SeatChoice({
  seat,
  selected,
  pick,
}: {
  seat: Seat;
  selected: boolean;
  pick: () => void;
}) {
  const { t } = useLocale();
  const look = useCharacter(seat);
  const color = PLAYER_COLORS[seat];
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={pick}
      style={{
        borderColor: color,
        background: selected ? color : "white",
        color: selected ? "white" : color,
      }}
    >
      <span>
        <Portrait seat={seat} {...look} />
      </span>
      {t("Place", "Seat", "Ghế")} {seat + 1}
    </button>
  );
}
