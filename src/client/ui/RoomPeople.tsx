import { AnimatePresence, motion } from "motion/react";
import type { CSSProperties, FormEvent } from "react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { BotDifficulty, Seat } from "../../shared/engine/index.js";
import type { LobbySeat, LobbyState } from "../../shared/protocol/index.js";
import { useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import {
  type CustomGlbEntry,
  clearCustomGlb,
  type GlbObjectUrlApi,
  getCustomGlbInfo,
  setCustomGlbFile,
} from "../scene/glb-registry.js";
import ActionButton from "./ActionButton.js";
import { PLAYER_COLORS } from "./board-display.js";
import { botDifficultyName, nextBotDifficulty } from "./bot-display.js";
import { PreviewErrorBoundary, useSeatCharacterLabel } from "./Characters.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import {
  EditorLoadErrorText,
  handleDialogCancel,
  useModalDialog,
} from "./useModalDialog.js";
import "./RoomPeople.css";

const LazyChooseLookDialog = lazy(() =>
  import("./WardrobeEditor.js").then((m) => ({
    default: m.ChooseLookDialog,
  })),
);

const ALL_SEATS: readonly Seat[] = [0, 1, 2, 3, 4, 5, 6, 7];

const NOOP_GLB_URL_API: GlbObjectUrlApi = {
  createObjectURL: () => "",
  revokeObjectURL: () => {},
};

function moveCustomGlbEntryToSeat(seat: Seat, entry: CustomGlbEntry): void {
  // Reuse the surviving blob URL without revoking the previous occupant's URL
  // while shifting slots down.
  const file = new File([], entry.name);
  Object.defineProperty(file, "size", { value: entry.size });
  setCustomGlbFile(seat, file, {
    createObjectURL: () => entry.url,
    revokeObjectURL: () => {},
  });
}

function applyCustomGlbSlotMapping(
  sourceByTarget: ReadonlyMap<Seat, Seat>,
): void {
  const snapshot = ALL_SEATS.map((seat) => getCustomGlbInfo(seat));
  const nextSlots: (CustomGlbEntry | null)[] = Array(ALL_SEATS.length).fill(
    null,
  );
  for (const [targetSeat, sourceSeat] of sourceByTarget) {
    nextSlots[targetSeat] = snapshot[sourceSeat] ?? null;
  }

  const survivingUrls = new Set<string>();
  for (const entry of nextSlots) {
    if (entry) survivingUrls.add(entry.url);
  }

  for (const seat of ALL_SEATS) {
    const prev = snapshot[seat];
    if (prev && !survivingUrls.has(prev.url)) {
      clearCustomGlb(seat);
    }
  }

  for (const seat of ALL_SEATS) {
    const next = nextSlots[seat];
    const current = getCustomGlbInfo(seat);
    if (current?.url === next?.url) continue;
    if (next) {
      moveCustomGlbEntryToSeat(seat, next);
    } else if (current) {
      clearCustomGlb(seat, NOOP_GLB_URL_API);
    }
  }
}

function pruneCustomGlbSlotsToSeats(allowedSeats: readonly Seat[]): void {
  const allowed = new Set<Seat>(allowedSeats);
  for (const seat of ALL_SEATS) {
    if (!allowed.has(seat) && getCustomGlbInfo(seat)) {
      clearCustomGlb(seat);
    }
  }
}

function matchLocalSeatsAscending(
  prevLocals: readonly LobbySeat[],
  nextLocals: readonly LobbySeat[],
  requireColor: boolean,
): { mapping: Map<Seat, Seat>; matchedCount: number } {
  const mapping = new Map<Seat, Seat>();
  let prevIndex = 0;
  for (const nextSeat of nextLocals) {
    for (let i = prevIndex; i < prevLocals.length; i++) {
      const candidate = prevLocals[i];
      const colorMatches =
        !requireColor ||
        candidate.color === undefined ||
        nextSeat.color === undefined ||
        candidate.color === nextSeat.color;
      if (
        candidate.control === nextSeat.control &&
        candidate.name === nextSeat.name &&
        colorMatches
      ) {
        mapping.set(nextSeat.seat, candidate.seat);
        prevIndex = i + 1;
        break;
      }
    }
  }
  return { mapping, matchedCount: mapping.size };
}

function resolveLocalSeatMapping(
  prevLocals: readonly LobbySeat[],
  nextLocals: readonly LobbySeat[],
  removedHint: Seat | null,
): Map<Seat, Seat> {
  if (nextLocals.length === 0) return new Map();
  if (
    prevLocals.length === nextLocals.length &&
    prevLocals.every(
      (prevSeat, i) =>
        prevSeat.control === nextLocals[i].control &&
        prevSeat.name === nextLocals[i].name,
    )
  ) {
    return new Map(
      nextLocals.map((nextSeat, i) => [nextSeat.seat, prevLocals[i].seat]),
    );
  }
  if (
    removedHint !== null &&
    nextLocals.length < prevLocals.length &&
    prevLocals.some((seat) => seat.seat === removedHint)
  ) {
    const withoutHint = prevLocals.filter((seat) => seat.seat !== removedHint);
    const hintedWithColor = matchLocalSeatsAscending(
      withoutHint,
      nextLocals,
      true,
    );
    if (hintedWithColor.matchedCount === nextLocals.length) {
      return hintedWithColor.mapping;
    }
    const hintedByName = matchLocalSeatsAscending(
      withoutHint,
      nextLocals,
      false,
    );
    if (hintedByName.matchedCount === nextLocals.length) {
      return hintedByName.mapping;
    }
  }
  const byColor = matchLocalSeatsAscending(prevLocals, nextLocals, true);
  if (byColor.matchedCount === nextLocals.length) {
    return byColor.mapping;
  }
  const byName = matchLocalSeatsAscending(prevLocals, nextLocals, false);
  return byName.matchedCount > byColor.matchedCount
    ? byName.mapping
    : byColor.mapping;
}

function seatsMatchForCompaction(
  prevSeats: LobbyState["seats"],
  nextSeats: LobbyState["seats"],
): boolean {
  if (prevSeats.length !== nextSeats.length) return false;
  for (let i = 0; i < prevSeats.length; i++) {
    const prev = prevSeats[i];
    const next = nextSeats[i];
    if (
      prev.seat !== next.seat ||
      prev.control !== next.control ||
      prev.controller !== next.controller ||
      prev.name !== next.name
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Keeps client-only custom `.glb` blob slots aligned with server seat
 * compaction, remote leaves, and seat promotions while in a lobby.
 */
function syncCustomGlbSlotsOnLobbyChange(
  prevSeats: LobbyState["seats"],
  prevYou: Seat | null,
  nextSeats: LobbyState["seats"],
  nextYou: Seat | null,
  removedHint: Seat | null,
): void {
  if (nextYou === null) {
    pruneCustomGlbSlotsToSeats([]);
    return;
  }
  const nextLocalSeats = nextSeats
    .filter((entry) => entry.control !== null && entry.controller === nextYou)
    .sort((a, b) => a.seat - b.seat);
  const nextAllowed = [nextYou, ...nextLocalSeats.map((entry) => entry.seat)];
  if (prevYou === null) {
    pruneCustomGlbSlotsToSeats(nextAllowed);
    return;
  }
  if (prevYou === nextYou && seatsMatchForCompaction(prevSeats, nextSeats)) {
    pruneCustomGlbSlotsToSeats(nextAllowed);
    return;
  }
  const prevLocalSeats = prevSeats
    .filter((entry) => entry.control !== null && entry.controller === prevYou)
    .sort((a, b) => a.seat - b.seat);
  const sourceByTarget = resolveLocalSeatMapping(
    prevLocalSeats,
    nextLocalSeats,
    removedHint,
  );
  sourceByTarget.set(nextYou, prevYou);
  applyCustomGlbSlotMapping(sourceByTarget);
}

function ChooseLookErrorFallback({ onClose }: { onClose: () => void }) {
  const { t } = useLocale();
  const ref = useModalDialog(true, onClose);
  return (
    <dialog
      ref={ref}
      className="look-dialog"
      aria-label={t("Personnage", "Character", "Nhân vật")}
      onCancel={handleDialogCancel(onClose)}
    >
      <EditorLoadErrorText />
      <footer>
        <button type="button" className="button primary" onClick={onClose}>
          {t("Fermer", "Close", "Đóng")}
        </button>
      </footer>
    </dialog>
  );
}

function ChooseLook({
  extended,
  seat,
  value,
  disabled,
  save,
  seats,
  isDeviceSeat,
}: {
  seats: LobbyState["seats"];
  seat: Seat;
  value: number;
  disabled: boolean;
  extended: boolean;
  isDeviceSeat?: boolean;
  save: (
    seat: Seat,
    value: number,
    color: number,
    skill: number,
    glbId?: string | null,
  ) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const currentSeat = seats.find((s) => s.seat === seat);
  const currentGlb = currentSeat?.glbId ?? null;
  const characterLabel = useSeatCharacterLabel(
    seat,
    value,
    currentGlb,
    isDeviceSeat,
  );
  return (
    <>
      <button
        className="seat-choice"
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {characterLabel} · {t("Couleur", "Color", "Màu")} ✎
      </button>
      {open && (
        <PreviewErrorBoundary
          fallback={<ChooseLookErrorFallback onClose={() => setOpen(false)} />}
        >
          <Suspense fallback={null}>
            <LazyChooseLookDialog
              extended={extended}
              seat={seat}
              value={value}
              disabled={disabled}
              seats={seats}
              isDeviceSeat={isDeviceSeat}
              save={save}
              onClose={() => setOpen(false)}
            />
          </Suspense>
        </PreviewErrorBoundary>
      )}
    </>
  );
}

export { PlayerAvatar };

/** The same avatar renderer is used in the lobby, HUD and leader choices. */
export function RoomLeaderPicker({
  lobby,
  leader,
  disabled,
  onTransferHost,
}: {
  lobby: LobbyState;
  leader: boolean;
  disabled: boolean;
  onTransferHost: (seat: Seat) => void;
}) {
  const { t } = useLocale();
  return (
    <section className="room-leader-picker" aria-labelledby="room-leader-title">
      <h3 id="room-leader-title">
        {leader
          ? t("Changer le chef de salle", "Change room leader", "Đổi chủ phòng")
          : t("Joueurs", "Players", "Người chơi")}
      </h3>
      <ul>
        {lobby.seats
          .filter((entry) => entry.control !== null)
          .map((entry) => {
            const current = entry.seat === lobby.hostSeat;
            const eligible =
              leader &&
              !current &&
              entry.control === "human" &&
              entry.controller === null;
            const status = current
              ? t("Chef de salle", "Room leader", "Chủ phòng")
              : entry.control === "bot"
                ? t("Bot", "Bot", "Máy")
                : entry.controller !== null
                  ? t("Joueur local", "Local player", "Người chơi cùng máy")
                  : !entry.online
                    ? t("Absent", "Away", "Vắng mặt")
                    : t("Joueur", "Player", "Người chơi");
            return (
              <li key={entry.seat}>
                <ActionButton
                  type="button"
                  className="room-leader-choice"
                  data-seat={entry.seat}
                  data-leader={current}
                  disabled={disabled || !eligible}
                  disabledReason={
                    disabled
                      ? t(
                          "En attente de la connexion au serveur.",
                          "Waiting for the server connection.",
                          "Đang chờ kết nối máy chủ.",
                        )
                      : !leader
                        ? t(
                            "Seul le chef de salle peut transmettre ce rôle.",
                            "Only the room leader can pass on this role.",
                            "Chỉ chủ phòng mới được chuyển quyền.",
                          )
                        : current
                          ? t(
                              "Ce joueur est déjà chef de salle.",
                              "This player is already the room leader.",
                              "Người này đã là chủ phòng.",
                            )
                          : t(
                              "Choisissez un joueur humain qui dispose de sa propre connexion.",
                              "Choose a human player with their own connection.",
                              "Chọn người chơi thật có kết nối riêng.",
                            )
                  }
                  aria-pressed={current}
                  aria-label={
                    eligible
                      ? t(
                          `Nommer ${entry.name} chef de salle`,
                          `Make ${entry.name} the room leader`,
                          `Đặt ${entry.name} làm chủ phòng`,
                        )
                      : entry.name
                  }
                  onClick={() => onTransferHost(entry.seat)}
                >
                  <PlayerAvatar
                    seat={entry.seat}
                    look={entry.character}
                    glbId={entry.glbId ?? null}
                  />
                  <strong className="room-leader-name" title={entry.name}>
                    {entry.name}
                  </strong>
                  <small className="room-leader-status">
                    {current && <Icon name="crown" size={12} />}
                    {status}
                  </small>
                </ActionButton>
              </li>
            );
          })}
      </ul>
    </section>
  );
}

/** The seats this screen plays: its own, then the local players sharing it. */
export function deviceSeats(lobby: LobbyState | null, seat: Seat | null) {
  if (seat === null) return [];
  return [
    seat,
    ...(lobby?.seats ?? [])
      .filter((entry) => entry.controller === seat && entry.control !== null)
      .map((entry) => entry.seat),
  ];
}

type PendingSeatRemoval = {
  seat: Seat;
  sawPending: boolean;
};

type LobbySeatSnapshot = {
  roomCode: string;
  seats: LobbyState["seats"];
  you: Seat | null;
};

// Four table places, like the cards of a tabletop lobby. The leader seats a
// bot in an open place or sends it away; any player can seat a friend who
// shares their screen, and every card shows who leads the room.
export function LobbySeats({
  lobby,
  you,
  leader,
  disabled,
  pending,
  error = null,
  onAddBot,
  onCharacter,
  onRemoveBot,
  onBotDifficulty,
  onAddLocal,
  onRemoveLocal,
  onTransferHost,
  onKick,
}: {
  lobby: LobbyState | null;
  you: Seat | null;
  leader: boolean;
  disabled: boolean;
  pending: boolean;
  error?: string | null;
  onCharacter: (
    seat: Seat,
    value: number,
    color: number,
    skill: number,
    glbId?: string | null,
  ) => void;
  onAddBot: (seat: Seat) => void;
  onRemoveBot: (seat: Seat) => unknown;
  onBotDifficulty: (seat: Seat, difficulty: BotDifficulty) => void;
  onAddLocal: (seat: Seat, name: string) => void;
  onRemoveLocal: (seat: Seat) => unknown;
  onTransferHost: (seat: Seat) => void;
  onKick?: (seat: Seat) => void;
}) {
  const { t } = useLocale();
  const { reducedMotion } = useDirector();
  const [naming, setNaming] = useState<Seat | null>(null);
  const [localName, setLocalName] = useState("");
  const pendingRemoveRef = useRef<PendingSeatRemoval | null>(null);
  const prevLobbyRef = useRef<LobbySeatSnapshot | null>(null);

  useEffect(() => {
    if (!lobby) {
      prevLobbyRef.current = null;
      pendingRemoveRef.current = null;
      return;
    }
    const prev = prevLobbyRef.current;
    prevLobbyRef.current = {
      roomCode: lobby.roomCode,
      seats: lobby.seats,
      you,
    };
    if (!prev || prev.roomCode !== lobby.roomCode) {
      if (prev && prev.roomCode !== lobby.roomCode) {
        pendingRemoveRef.current = null;
      }
      pruneCustomGlbSlotsToSeats(deviceSeats(lobby, you));
      return;
    }
    if (prev.seats === lobby.seats && prev.you === you) return;
    if (lobby.status !== "lobby") return;
    syncCustomGlbSlotsOnLobbyChange(
      prev.seats,
      prev.you,
      lobby.seats,
      you,
      pendingRemoveRef.current?.seat ?? null,
    );
  }, [lobby, you]);

  useEffect(() => {
    const req = pendingRemoveRef.current;
    if (!req) return;
    if (disabled || error) {
      pendingRemoveRef.current = null;
      return;
    }
    if (pending) {
      req.sawPending = true;
      return;
    }
    pendingRemoveRef.current = null;
  }, [disabled, error, pending]);
  const SEATS = lobby?.seats.map((s) => s.seat) ?? ([0, 1, 2, 3] as const);
  const firstOpen = SEATS.find(
    (seat) => !lobby?.seats.find((entry) => entry.seat === seat)?.control,
  );
  const orderReason = t(
    "Remplissez d’abord la première place libre.",
    "Fill the first open seat first.",
    "Hãy điền ghế trống đầu tiên.",
  );
  function addLocal(event: FormEvent, seat: Seat) {
    event.preventDefault();
    const name = localName.trim();
    if (!name || disabled || seat !== firstOpen) return;
    onAddLocal(seat, name);
    setNaming(null);
    setLocalName("");
  }
  return (
    <ul className="lobby-seats">
      {SEATS.map((seat) => {
        const player = lobby?.seats.find((item) => item.seat === seat);
        const style = {
          "--player-color": PLAYER_COLORS[seat],
        } as CSSProperties;
        if (
          !player?.control &&
          naming === seat &&
          seat === firstOpen &&
          you !== null
        )
          return (
            <li key={seat} className="lobby-seat empty" style={style}>
              <form
                className="seat-local-form"
                onSubmit={(event) => addLocal(event, seat)}
              >
                <label htmlFor={`local-player-${seat}`}>
                  {t(
                    "Joueur sur ce PC",
                    "Player on this PC",
                    "Người chơi trên máy này",
                  )}
                </label>
                <input
                  id={`local-player-${seat}`}
                  value={localName}
                  maxLength={24}
                  // biome-ignore lint/a11y/noAutofocus: the field is the only control of the form the player just opened.
                  autoFocus
                  autoComplete="off"
                  placeholder={t("Son pseudo", "Their nickname", "Biệt danh")}
                  onChange={(event) => setLocalName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setNaming(null);
                  }}
                />
                <div>
                  <ActionButton
                    type="submit"
                    className="button primary"
                    disabled={disabled || !localName.trim()}
                    disabledReason={
                      disabled
                        ? t(
                            "En attente de la connexion au serveur.",
                            "Waiting for the server connection.",
                            "Đang chờ kết nối máy chủ.",
                          )
                        : t(
                            "Saisissez le nom du joueur.",
                            "Enter the player’s name.",
                            "Nhập tên người chơi.",
                          )
                    }
                  >
                    {t("Ajouter", "Add", "Thêm")}
                  </ActionButton>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setNaming(null)}
                  >
                    {t("Annuler", "Cancel", "Hủy")}
                  </button>
                </div>
              </form>
            </li>
          );
        if (!player?.control)
          return (
            <li key={seat} className="lobby-seat empty" style={style}>
              <div className="seat-open">
                {you === null ? (
                  <span className="seat-plus seat-color" aria-hidden="true" />
                ) : (
                  <span className="seat-plus" aria-hidden="true">
                    +
                  </span>
                )}
                <strong>{t("Place libre", "Open seat", "Ghế trống")}</strong>
                {you === null ? (
                  <span>
                    {t(
                      "En attente d’un joueur",
                      "Waiting for a player",
                      "Đang chờ người chơi",
                    )}
                  </span>
                ) : (
                  <div className="seat-choices">
                    {leader && (
                      <ActionButton
                        type="button"
                        className="seat-choice"
                        disabled={disabled || seat !== firstOpen}
                        disabledReason={
                          seat !== firstOpen ? orderReason : undefined
                        }
                        aria-label={t(
                          `Ajouter un bot à la place ${seat + 1}`,
                          `Add a bot to seat ${seat + 1}`,
                          `Thêm máy vào ghế ${seat + 1}`,
                        )}
                        onClick={() => onAddBot(seat)}
                      >
                        <Icon name="bot" size={16} />
                        Bot
                      </ActionButton>
                    )}
                    <ActionButton
                      type="button"
                      className="seat-choice"
                      disabled={disabled || seat !== firstOpen}
                      disabledReason={
                        seat !== firstOpen ? orderReason : undefined
                      }
                      aria-label={t(
                        `Ajouter un joueur sur ce PC à la place ${seat + 1}`,
                        `Add a player on this PC to seat ${seat + 1}`,
                        `Thêm người chơi cùng máy vào ghế ${seat + 1}`,
                      )}
                      onClick={() => {
                        setLocalName("");
                        setNaming(seat);
                      }}
                    >
                      <Icon name="screen" size={16} />
                      {t("Sur ce PC", "On this PC", "Trên máy này")}
                    </ActionButton>
                  </div>
                )}
              </div>
            </li>
          );
        const local = player.controller !== null;
        const isDeviceSeat =
          seat === you || (local && player.controller === you);
        const controllerName = lobby?.seats.find(
          (entry) => entry.seat === player.controller,
        )?.name;
        const canKick =
          Boolean(onKick) &&
          leader &&
          lobby?.status === "lobby" &&
          player.control === "human" &&
          seat !== you &&
          !(local && player.controller === you);
        const removable =
          ((leader && player.control === "bot") ||
            (local && (leader || player.controller === you))) &&
          !canKick;
        const difficulty =
          player.botDifficulty ?? lobby?.config.botDifficulty ?? "medium";
        const nextDifficulty = nextBotDifficulty(difficulty);
        const currentLevel = botDifficultyName(difficulty);
        const nextLevel = botDifficultyName(nextDifficulty);
        return (
          <li
            key={seat}
            className={`lobby-seat filled ${player.control}`}
            data-local={local || undefined}
            data-seat={seat}
            style={style}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={`${player.control}-${player.name}`}
                style={{ display: "contents" }}
                initial={
                  reducedMotion ? false : { opacity: 0, scale: 0.88, y: 10 }
                }
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={
                  reducedMotion ? undefined : { opacity: 0, scale: 0.86, y: -6 }
                }
                transition={{ duration: 0.22 }}
              >
                <PlayerAvatar
                  seat={seat}
                  look={player.character}
                  glbId={player.glbId ?? null}
                  allowCustom={isDeviceSeat}
                />
                {player.character !== undefined &&
                  (isDeviceSeat || (leader && player.control === "bot")) && (
                    <ChooseLook
                      extended={lobby?.housePranks === true}
                      seat={seat}
                      value={player.character}
                      disabled={disabled || pending}
                      seats={lobby?.seats ?? []}
                      isDeviceSeat={isDeviceSeat}
                      save={onCharacter}
                    />
                  )}
                <strong>{player.name}</strong>
                {player.control === "bot" ? (
                  <ActionButton
                    type="button"
                    className="seat-status seat-bot-difficulty"
                    aria-label={t(
                      `${player.name} : Bot · ${currentLevel}. Passer à ${nextLevel}`,
                      `${player.name}: Bot · ${currentLevel}. Switch to ${nextLevel}`,
                      `${player.name}: Máy · ${currentLevel}. Đổi sang ${nextLevel}`,
                    )}
                    disabled={disabled || pending || !leader}
                    disabledReason={
                      !leader
                        ? t(
                            "Seul le chef de salle peut changer le niveau de ce bot.",
                            "Only the room leader can change this bot's level.",
                            "Chỉ chủ phòng được thay đổi cài đặt này.",
                          )
                        : pending
                          ? t(
                              "En attente de confirmation.",
                              "Waiting for confirmation.",
                              "Đang chờ xác nhận.",
                            )
                          : t(
                              "Reconnectez-vous pour changer le niveau de ce bot.",
                              "Reconnect to change this bot's level.",
                              "Kết nối lại để đổi độ khó của máy.",
                            )
                    }
                    onClick={() => onBotDifficulty(seat, nextDifficulty)}
                  >
                    {`Bot · ${currentLevel}`}
                    <Icon name="arrow" size={13} />
                  </ActionButton>
                ) : (
                  <span className="seat-status">
                    {local
                      ? player.controller === you
                        ? t("Sur votre PC", "On your PC", "Trên máy bạn")
                        : t(
                            `Sur le PC de ${controllerName}`,
                            `On ${controllerName}’s PC`,
                            `Trên máy của ${controllerName}`,
                          )
                      : !player.online
                        ? t("Connexion…", "Connecting…", "Đang kết nối…")
                        : seat === you
                          ? t("Vous", "You", "Bạn")
                          : t("En ligne", "Online", "Trực tuyến")}
                  </span>
                )}
                {seat === lobby?.hostSeat && (
                  <span className="host-label">
                    <Icon name="crown" size={13} />
                    {t("Chef", "Leader", "Chủ phòng")}
                  </span>
                )}
                {removable && (
                  <ActionButton
                    type="button"
                    className="seat-remove"
                    disabled={disabled || pending}
                    disabledReason={
                      pending
                        ? t(
                            "En attente de confirmation.",
                            "Waiting for confirmation.",
                            "Đang chờ xác nhận.",
                          )
                        : disabled
                          ? t(
                              "En attente de la connexion au serveur.",
                              "Waiting for the server connection.",
                              "Đang chờ kết nối máy chủ.",
                            )
                          : undefined
                    }
                    aria-label={
                      player.control === "bot"
                        ? t(
                            `Retirer le bot ${player.name}`,
                            `Remove bot ${player.name}`,
                            `Xóa máy ${player.name}`,
                          )
                        : t(
                            `Retirer ${player.name}`,
                            `Remove ${player.name}`,
                            `Xóa ${player.name}`,
                          )
                    }
                    onClick={() => {
                      if (
                        disabled ||
                        pending ||
                        !lobby?.seats ||
                        pendingRemoveRef.current !== null
                      ) {
                        return;
                      }
                      const req: PendingSeatRemoval = {
                        seat,
                        sawPending: false,
                      };
                      pendingRemoveRef.current = req;
                      const sent =
                        player.control === "bot"
                          ? onRemoveBot(seat)
                          : onRemoveLocal(seat);
                      if (sent === false && pendingRemoveRef.current === req) {
                        pendingRemoveRef.current = null;
                      }
                    }}
                  >
                    <Icon name="close" size={15} />
                  </ActionButton>
                )}
                {leader &&
                  player.control === "human" &&
                  !local &&
                  seat !== you && (
                    <ActionButton
                      type="button"
                      className="seat-promote"
                      disabled={disabled}
                      aria-label={t(
                        `Nommer ${player.name} chef de salle`,
                        `Make ${player.name} the room leader`,
                        `Đặt ${player.name} làm chủ phòng`,
                      )}
                      onClick={() => onTransferHost(seat)}
                    >
                      <Icon name="crown" size={13} />
                      {t("Nommer chef", "Make leader", "Trao quyền chủ phòng")}
                    </ActionButton>
                  )}
                {canKick && onKick && (
                  <ActionButton
                    type="button"
                    className="seat-kick"
                    disabled={disabled || pending}
                    aria-label={t(
                      `Exclure ${player.name}`,
                      `Kick ${player.name}`,
                      `Kích ${player.name}`,
                    )}
                    onClick={() => onKick(seat)}
                  >
                    <Icon name="close" size={13} />
                    {t("Exclure", "Kick", "Kích")}
                  </ActionButton>
                )}
              </motion.div>
            </AnimatePresence>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * People without a place: they asked to enter a locked room, joined during a
 * match or found every place taken. The leader admits or turns them away,
 * and during a match can hand one of them a bot's place.
 */
export function WaitingRoom({
  lobby,
  bots = [],
  leader,
  disabled,
  onAdmit,
  onDeny,
  onReplaceBot,
}: {
  lobby: LobbyState | null;
  /** Server bots still playing the match, whose place someone can take. */
  bots?: readonly { seat: Seat; name: string }[];
  leader: boolean;
  disabled: boolean;
  onAdmit: (member: string) => void;
  onDeny: (member: string) => void;
  onReplaceBot: (member: string, seat: Seat) => void;
}) {
  const { t } = useLocale();
  if (!lobby?.waiting.length) return null;
  return (
    <section className="waiting-room" aria-labelledby="waiting-room-heading">
      <h2 id="waiting-room-heading">
        {t("Salle d’attente", "Waiting room", "Phòng chờ")}
      </h2>
      <ul>
        {lobby.waiting.map((member) => (
          <li key={member.id} data-approved={member.approved}>
            <span className="waiting-name">
              <strong>{member.name}</strong>
              <small>
                {!member.approved
                  ? t("Demande à entrer", "Asks to join", "Xin tham gia")
                  : lobby.status === "lobby"
                    ? t(
                        "Attend une place libre",
                        "Waiting for an open seat",
                        "Chờ ghế trống",
                      )
                    : t(
                        "Attend la prochaine partie",
                        "Waiting for the next game",
                        "Chờ ván tiếp theo",
                      )}
                {!member.online && t(" · absent", " · away", " · vắng mặt")}
              </small>
            </span>
            {leader && (
              <span className="waiting-actions">
                {!member.approved ? (
                  <>
                    <ActionButton
                      type="button"
                      className="button primary"
                      disabled={disabled}
                      aria-label={t(
                        `Accepter ${member.name}`,
                        `Accept ${member.name}`,
                        `Chấp nhận ${member.name}`,
                      )}
                      onClick={() => onAdmit(member.id)}
                    >
                      {t("Accepter", "Accept", "Đồng ý")}
                    </ActionButton>
                    <ActionButton
                      type="button"
                      className="button secondary"
                      disabled={disabled}
                      aria-label={t(
                        `Refuser ${member.name}`,
                        `Decline ${member.name}`,
                        `Từ chối ${member.name}`,
                      )}
                      onClick={() => onDeny(member.id)}
                    >
                      {t("Refuser", "Decline", "Từ chối")}
                    </ActionButton>
                  </>
                ) : (
                  <>
                    {bots.map((bot) => (
                      <ActionButton
                        type="button"
                        key={bot.seat}
                        className="button secondary"
                        disabled={disabled}
                        aria-label={t(
                          `Donner la place de ${bot.name} à ${member.name}`,
                          `Give ${bot.name}’s seat to ${member.name}`,
                          `Nhường ghế của ${bot.name} cho ${member.name}`,
                        )}
                        onClick={() => onReplaceBot(member.id, bot.seat)}
                      >
                        <Icon name="bot" size={15} />
                        {t(
                          `Place de ${bot.name}`,
                          `${bot.name}’s seat`,
                          `Ghế của ${bot.name}`,
                        )}
                      </ActionButton>
                    ))}
                    <ActionButton
                      type="button"
                      className="icon-button"
                      disabled={disabled}
                      aria-label={t(
                        `Retirer ${member.name} de la salle d’attente`,
                        `Remove ${member.name} from the waiting room`,
                        `Xóa ${member.name} khỏi phòng chờ`,
                      )}
                      onClick={() => onDeny(member.id)}
                    >
                      <Icon name="close" size={15} />
                    </ActionButton>
                  </>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RoomLock({
  locked,
  pending,
  disabled,
  onChange,
}: {
  locked: boolean;
  /** A room command awaits its answer. */
  pending: boolean;
  disabled: boolean;
  onChange: (locked: boolean) => void;
}) {
  const { t } = useLocale();
  // The box follows the click at once. The room sends its new lobby before
  // its answer, so once answered the draft gives way to that value, or to the
  // old one if the request was refused.
  const [draft, setDraft] = useState<boolean | null>(null);
  useEffect(() => {
    if (!pending) setDraft(null);
  }, [pending]);
  return (
    <label
      className="checkbox-label room-lock"
      data-disabled-reason={t(
        "En attente de la connexion au serveur.",
        "Waiting for the server connection.",
        "Đang chờ kết nối máy chủ.",
      )}
    >
      <input
        type="checkbox"
        checked={draft ?? locked}
        disabled={disabled}
        onChange={(event) => {
          setDraft(event.target.checked);
          onChange(event.target.checked);
        }}
      />
      <span>
        <strong>
          <Icon name="lock" size={14} />
          {t("Verrouiller la salle", "Lock the room", "Khóa phòng")}
        </strong>
        <small>
          {t(
            "Vous acceptez ou refusez chaque nouvel arrivant.",
            "You accept or decline each newcomer.",
            "Bạn có thể chấp nhận hoặc từ chối từng người xin vào.",
          )}
        </small>
      </span>
    </label>
  );
}

/** What someone sees while they wait for a place instead of playing. */
export function WaitingNotice({
  lobby,
  member,
}: {
  lobby: LobbyState | null;
  member: string | null;
}) {
  const { t } = useLocale();
  const entry = lobby?.waiting.find((candidate) => candidate.id === member);
  const leaderName = lobby?.seats.find(
    (seat) => seat.seat === lobby.hostSeat,
  )?.name;
  return (
    <p className="waiting-notice" role="status">
      <span className="spinner" />
      {!entry?.approved
        ? t(
            `${leaderName ?? "Le chef de salle"} doit accepter votre entrée.`,
            `${leaderName ?? "The room leader"} needs to let you in.`,
            `Cần ${leaderName ?? "The room leader"} cho phép bạn vào.`,
          )
        : lobby?.status === "lobby"
          ? t(
              "Toutes les places sont prises. Vous prendrez la prochaine qui se libère.",
              "Every seat is taken. You will get the next one that opens.",
              "Đã hết ghế. Hãy chờ ghế trống tiếp theo.",
            )
          : t(
              "Vous regardez la partie. Le chef de salle peut vous donner la place d’un bot, sinon vous jouerez à la suivante.",
              "You are watching this game. The room leader can give you a bot’s seat; otherwise you play in the next one.",
              "Bạn đang xem ván chơi. Hãy đợi chủ phòng đưa mọi người về phòng chờ.",
            )}
    </p>
  );
}

/**
 * Ending a match for everyone takes two clicks; leaving finished results
 * takes one.
 */
export function ReturnToLobby({
  finished,
  disabled,
  onConfirm,
}: {
  finished: boolean;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const { t } = useLocale();
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  // The question opens below the fold of the room drawer: bring its answer
  // into view and under the keyboard.
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);
  if (finished)
    return (
      <ActionButton
        type="button"
        className="button primary"
        disabled={disabled}
        onClick={onConfirm}
      >
        {t("Retour au salon", "Back to the lobby", "Về phòng chờ")}
        <Icon name="arrow" />
      </ActionButton>
    );
  if (!confirming)
    return (
      <ActionButton
        type="button"
        className="button secondary"
        disabled={disabled}
        onClick={() => setConfirming(true)}
      >
        {t(
          "Ramener tout le monde au salon",
          "Bring everyone to the lobby",
          "Đưa tất cả về phòng chờ",
        )}
      </ActionButton>
    );
  return (
    <div className="return-confirm">
      <p>
        {t(
          "La partie en cours s’arrête pour tout le monde. Les places et les réglages restent.",
          "The current game ends for everyone. Seats and settings stay.",
          "Ván chơi sẽ kết thúc với tất cả mọi người. Mọi người trở về phòng chờ.",
        )}
      </p>
      <ActionButton
        ref={confirmRef}
        type="button"
        className="button primary"
        disabled={disabled}
        onClick={() => {
          setConfirming(false);
          onConfirm();
        }}
      >
        {t(
          "Terminer et revenir au salon",
          "End and return to the lobby",
          "Kết thúc và về phòng chờ",
        )}
      </ActionButton>
      <button
        type="button"
        className="text-button"
        onClick={() => setConfirming(false)}
      >
        {t("Continuer la partie", "Keep playing", "Chơi tiếp")}
      </button>
    </div>
  );
}
