import { AnimatePresence, animate, motion } from "motion/react";
import type {
  ComponentProps,
  CSSProperties,
  ErrorInfo,
  ReactNode,
} from "react";
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ECONOMY,
  getBoard,
  getTile,
  ruleEconomy,
} from "../shared/board/index.js";
import type {
  GameConfig,
  GameEvent,
  PlayerState,
  PublicState,
  Seat,
  WinKind,
} from "../shared/engine/index.js";
import {
  decisionWindow,
  economyRule,
  getProperty,
  legalActions,
  netWorth,
  propertyRefund,
  propertyRent,
  resortFestivals,
} from "../shared/engine/index.js";
import type {
  RandomnessStatus,
  RoomConfig,
  RoomCredentials,
} from "../shared/protocol/index.js";
import {
  MAX_SPECTATORS,
  RoomCodeSchema,
  RoomConfigSchema,
} from "../shared/protocol/index.js";
import { BOARD_ZOOM, clampBoardZoom } from "./board-view.js";
import { director, useDirector } from "./director/director.js";
import { disasterIcon } from "./disaster.js";
import { siteColor } from "./event-effects.js";
import { isVietnamBoard, translate as t, useLocale } from "./i18n.js";
import {
  enterRoom,
  forgetCredentials,
  readCredentials,
  spectatorCredentials,
  useRoom,
} from "./net/room.js";
import {
  type PingState,
  useCloudflarePing,
} from "./net/use-cloudflare-ping.js";
import type { PrisonMoment } from "./scene/BoardScene.js";
import { clearAllCustomGlbs, initialGlbIds } from "./scene/glb-registry.js";
import { updateSettings, useSettings } from "./settings/store.js";
import { playYourTurnChime, speakGreeting, unlockSound } from "./sound.js";
import ActionButton from "./ui/ActionButton.js";
import {
  fullMoney,
  isDisplayedPowerCut,
  levelName,
  money,
  PLAYER_COLORS,
  TILE_ICONS,
  tileColor,
  tileName,
  tilePrice,
} from "./ui/board-display.js";
import {
  boardPickActions,
  boardPickKey,
  isBoardPick,
} from "./ui/board-pick.js";
import { botDifficultyName } from "./ui/bot-display.js";
import { WantedPanel } from "./ui/Wanted.js";

const HelpDialog = lazy(() => import("./ui/HelpDialog.js"));
const HeldCardHand = lazy(() => import("./ui/HeldCardHand.js"));
const PauseMenu = lazy(() => import("./ui/PauseMenu.js"));
const CardMoment = lazy(() => import("./ui/CardMoment.js"));

import Changelog from "./ui/Changelog.js";
import {
  initialLooks,
  MatchLooks,
  useSeatCharacterLabel,
} from "./ui/Characters.js";
import { cardName } from "./ui/card-names.js";
import { EventArt } from "./ui/EventArt.js";
import FlatDice from "./ui/FlatDice.js";
import { FlatHit } from "./ui/FlatHit.js";
import Icon from "./ui/Icon.js";
import InvitationEntry from "./ui/InvitationEntry.js";
import { lineFinishTiles } from "./ui/line-finish.js";
import { eventCopy, Weather, WorldNotice } from "./ui/Market.js";
import { PartyShow } from "./ui/PartyShow.js";
import type { SettingsTab } from "./ui/PauseMenu.js";
import { PlayerStatuses } from "./ui/PlayerStatuses.js";
import { ReactionFlight, ReactionPicker } from "./ui/Reactions.js";
import { PlayerSpeech, RoomChat } from "./ui/RoomChat.js";
import {
  deviceSeats,
  LobbySeats,
  PlayerAvatar,
  ReturnToLobby,
  RoomLeaderPicker,
  RoomLock,
  WaitingNotice,
  WaitingRoom,
} from "./ui/RoomPeople.js";
import { QuickSettings, WeatherSetting } from "./ui/RoomSettings.js";
import { reserveChatSpace } from "./ui/reserve-chat-space.js";
import SignatureMoment from "./ui/SignatureMoment.js";
import { SkillMoment } from "./ui/SkillMoment.js";
import { SkillSlot } from "./ui/SkillSlot.js";
import StartOrderMoment from "./ui/StartOrderMoment.js";
import StreamerToggle from "./ui/StreamerToggle.js";
import { TetAwards } from "./ui/TetAwards.js";
import {
  EditorLoadErrorText,
  handleDialogCancel,
  useModalDialog,
} from "./ui/useModalDialog.js";
import {
  AudienceChat,
  SpectatorControls,
  WatchBanner,
  WatchGate,
} from "./ui/WatchBanner.js";
import "./App.css";
import "./phone.css";
import "./themes.css";
import { sceneFor } from "./board-themes.js";
import { HouseChoice } from "./ui/HouseChoice.js";
import { ThemeChoice } from "./ui/ThemeChoice.js";
import "./tet.css";

const CityCard = lazy(() => import("./ui/CityCard.js"));
const DecisionPanel = lazy(() => import("./ui/DecisionPanel.js"));
const loadBoard = () => import("./scene/BoardScene.js");
const LazyBoard = lazy(async () => {
  try {
    return await loadBoard();
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return loadBoard();
  }
});
const WelcomeCharacterDialog = lazy(
  () => import("./ui/WelcomeCharacterDialog.js"),
);
// Viewer cheers load only when a cheer arrives or a viewer opens a room.
const CheerBurst = lazy(() =>
  import("./ui/CheerBurst.js").then((m) => ({ default: m.CheerBurst })),
);
const SpectatorBar = lazy(() =>
  import("./ui/SpectatorBar.js").then((m) => ({ default: m.SpectatorBar })),
);
const PrisonMomentOverlay = lazy(() =>
  import("./ui/PrisonOverlay.js").then((m) => ({
    default: m.PrisonMomentOverlay,
  })),
);
const PrisonSpeech = lazy(() =>
  import("./ui/PrisonOverlay.js").then((m) => ({ default: m.PrisonSpeech })),
);
const DEFAULT_CONFIG = RoomConfigSchema.parse({});
const EMPTY_GLB_IDS: Partial<Record<Seat, string | null>> = {
  0: null,
  1: null,
  2: null,
  3: null,
  4: null,
  5: null,
  6: null,
  7: null,
};
type SceneFailure = "webgl" | "download" | "other";
function sceneFailure(error: Error): SceneFailure {
  if (/webgl.*context|context.*webgl/i.test(error.message)) return "webgl";
  if (/dynamic.*import|import.*module|preload css/i.test(error.message))
    return "download";
  return "other";
}

class SceneBoundary extends Component<
  {
    children: ReactNode;
    fallback:
      | ReactNode
      | ((reason: SceneFailure, retry: () => void) => ReactNode);
    onError?: () => void;
    retryContextOnly?: boolean;
  },
  { failure: Error | null }
> {
  state: { failure: Error | null } = { failure: null };
  static getDerivedStateFromError(error: Error) {
    return { failure: error };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {
    this.props.onError?.();
  }
  render() {
    const { failure } = this.state;
    if (!failure) return this.props.children;
    const reason = sceneFailure(failure);
    if (this.props.retryContextOnly && reason !== "webgl") throw failure;
    const { fallback } = this.props;
    return typeof fallback === "function"
      ? fallback(reason, () => this.setState({ failure: null }))
      : fallback;
  }
}

// Retry context creation once with a smaller buffer and no MSAA. A second
// failure reaches the outer boundary, which keeps the playable board available.
function BoardScene(props: ComponentProps<typeof LazyBoard>) {
  const [light, setLight] = useState(false);
  if (light || props.lowGraphics) return <LazyBoard {...props} lowGraphics />;
  return (
    <SceneBoundary
      onError={() => setLight(true)}
      fallback={null}
      retryContextOnly
    >
      <LazyBoard {...props} />
    </SceneBoundary>
  );
}
function WelcomeCharacterErrorFallback({ onClose }: { onClose: () => void }) {
  useLocale();
  const ref = useModalDialog(true, onClose);
  return (
    <dialog
      ref={ref}
      className="welcome-character-dialog"
      aria-labelledby="welcome-character-error-heading"
      onCancel={handleDialogCancel(onClose)}
    >
      <div className="welcome-character-top">
        <h2 id="welcome-character-error-heading">
          {t("Choisir un personnage", "Choose a character", "Chọn nhân vật")}
        </h2>
        <button
          type="button"
          className="icon-button"
          aria-label={t("Fermer", "Close", "Đóng")}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="welcome-character-body">
        <EditorLoadErrorText />
      </div>
      <div className="welcome-character-footer">
        <button type="button" className="button primary" onClick={onClose}>
          {t("Fermer", "Close", "Đóng")}
        </button>
      </div>
    </dialog>
  );
}
function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={`brand ${small ? "brand-small" : ""}`}>
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      polytour<span className="brand-dot">.</span>
    </span>
  );
}

function useTurnStatus(game: PublicState, own: number | null) {
  const { busy } = useDirector();
  const [motionEvent, setMotionEvent] = useState<Extract<
    GameEvent,
    { type: "DiceRolled" | "PlayerMoved" | "CardDrawn" }
  > | null>(null);
  useEffect(
    () =>
      director.registerPresenter({
        async animate(event) {
          setMotionEvent(
            event.type === "DiceRolled" ||
              event.type === "PlayerMoved" ||
              event.type === "CardDrawn"
              ? event
              : null,
          );
        },
        cancel() {
          setMotionEvent(null);
        },
        snap() {
          setMotionEvent(null);
        },
      }),
    [],
  );
  const event = busy ? motionEvent : null;
  const actor = event?.seat ?? game.pending?.seat ?? game.activeSeat;
  const kind = game.pending?.kind;
  const actions = {
    buy: "🏠 Chọn mua nhà",
    build: "🏠 Nâng cấp",
    buyout: "🏠 Mua lại",
    auction: "Đấu giá",
    island: "Chọn cách ra tù",
    travel: "✈️ Chọn điểm đến",
    host: "🎤 Chọn nơi diễn",
    "card-target": "Chọn mục tiêu",
    "rent-card": "Chọn thẻ thuê",
    "tai-xiu": "🎲 Chơi Tài Xỉu",
    sell: "Chọn đất bán",
    roll: actor === own ? "🎲 Đến lượt bạn" : "🎲 Chờ gieo",
  };
  const vi =
    game.pause?.kind === "paused"
      ? "⏸ Tạm dừng"
      : event?.type === "PlayerMoved"
        ? "🚶 Di chuyển"
        : event?.type === "CardDrawn"
          ? "🎴 Rút thẻ"
          : event?.type === "DiceRolled"
            ? "🎲 Đang gieo"
            : busy || !kind
              ? "Đang xử lý"
              : actions[kind];
  const start = game.startingTurnOrder.indexOf(game.activeSeat);
  const order = [
    ...game.startingTurnOrder.slice(start),
    ...game.startingTurnOrder.slice(0, start),
  ];
  const list = order
    .map((seat) => game.players.find((p) => p.seat === seat))
    .filter((p) => p && !p.bankrupt);
  const remaining = list.filter(
    (p) =>
      p &&
      p.seat !== game.activeSeat &&
      game.roundSeatsRemaining.includes(p.seat),
  );
  const lastRound =
    game.config.timeLimitMinutes !== null &&
    game.round >= game.config.roundLimit;
  const skips = game.config.trollSkills || game.config.trollChance;
  const upcoming = [
    ...remaining,
    ...(lastRound ? [] : list.filter((p) => !remaining.includes(p))),
  ].find((p) => p && p.seat !== game.activeSeat && !(skips && p.skipNextTurn));
  return { actor, label: t("En jeu", "Playing", vi), next: upcoming?.seat };
}
function YourTurnChime({
  isOwnTurn,
  turnKey,
}: {
  isOwnTurn: boolean;
  turnKey: string;
}) {
  const lastKey = useRef("");
  useEffect(() => {
    if (!isOwnTurn || lastKey.current === turnKey) return;
    lastKey.current = turnKey;
    playYourTurnChime();
  }, [isOwnTurn, turnKey]);
  return null;
}

function RegionalGreeting() {
  const { reducedMotion } = useDirector();
  const [greeting, setGreeting] = useState<{ id: number; text: string } | null>(
    null,
  );
  const seq = useRef(0);
  useEffect(() => {
    let timer = 0;
    const unregister = director.registerPresenter({
      async animate(event, context) {
        if (event.type !== "PlayerMoved" || !isVietnamBoard()) return;
        const board = getBoard(context.next.config);
        const tile = getTile(event.position, context.next.config);
        if (!tile || tile.kind !== "city") return;
        const name = tileName(tile.index, context.next.config);
        const third = board.length / 3;
        const region: "north" | "central" | "south" =
          tile.index < third
            ? "north"
            : tile.index < third * 2
              ? "central"
              : "south";
        const localGreetings: Record<string, string> = {
          "Hà Nội": "Hà Nội chào bác nhé!",
          "Hải Phòng": "Hải Phòng không lòng vòng, mời vào!",
          "Hạ Long": "Hạ Long đón bạn ra khơi!",
          "Sa Pa": "Sa Pa sương mù chào bạn!",
          Huế: "Huế thương mời bạn ghé chơi!",
          "Đà Nẵng": "Đà Nẵng mến chào quý khách!",
          "Hội An": "Phố cổ Hội An chào bạn!",
          "Nha Trang": "Nha Trang biển xanh đón bạn!",
          "Đà Lạt": "Đà Lạt se lạnh chào bạn!",
          "Vũng Tàu": "Vũng Tàu gió biển chào nha!",
          "TP.HCM": "Sài Gòn mến chào nha!",
          "Cần Thơ": "Cần Thơ gạo trắng nước trong đón bạn!",
          "Phú Quốc": "Đảo ngọc Phú Quốc chào bạn!",
        };
        const text =
          localGreetings[name] ??
          (region === "north"
            ? `${name} xin chào bạn nhé!`
            : region === "central"
              ? `Thương mời bạn ghé ${name}!`
              : `Bà con ${name} mến chào nha!`);
        seq.current += 1;
        setGreeting({ id: seq.current, text });
        if (!context.reducedMotion) speakGreeting(text, region);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => setGreeting(null), 1700);
      },
      snap() {
        window.clearTimeout(timer);
        setGreeting(null);
      },
      cancel() {
        window.clearTimeout(timer);
        setGreeting(null);
      },
    });
    return () => {
      window.clearTimeout(timer);
      unregister();
    };
  }, []);
  if (!greeting) return null;
  return (
    <motion.div
      key={greeting.id}
      className="regional-greeting"
      initial={reducedMotion ? false : { opacity: 0, y: 10, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.22 }}
      aria-live="polite"
    >
      <span aria-hidden="true">🗣️</span>
      <span>{greeting.text}</span>
    </motion.div>
  );
}

function BoardAlertFlash() {
  const { reducedMotion } = useDirector();
  const [flash, setFlash] = useState<{
    id: number;
    kind: "big-rent" | "siren" | "bankrupt";
  } | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    let timer = 0;
    const unregister = director.registerPresenter({
      async animate(event, context) {
        if (context.reducedMotion) return;
        let kind: "big-rent" | "siren" | "bankrupt" | null = null;
        if (event.type === "RentPaid" && event.amount >= 250_000)
          kind = "big-rent";
        else if (
          event.type === "SentToIsland" &&
          event.reason === "triple-double"
        )
          kind = "siren";
        else if (event.type === "PlayerBankrupt") kind = "bankrupt";
        if (!kind) return;
        seq.current += 1;
        setFlash({ id: seq.current, kind });
        window.clearTimeout(timer);
        timer = window.setTimeout(() => setFlash(null), 950);
      },
      snap() {
        window.clearTimeout(timer);
        setFlash(null);
      },
      cancel() {
        window.clearTimeout(timer);
        setFlash(null);
      },
    });
    return () => {
      window.clearTimeout(timer);
      unregister();
    };
  }, []);
  if (!flash || reducedMotion) return null;
  return (
    <div
      key={flash.id}
      className="board-alert-flash"
      data-kind={flash.kind}
      aria-hidden="true"
    />
  );
}

function formatDelta(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount > 0 ? "+" : "-";
  if (abs >= 1_000_000) {
    const m = (abs / 1_000_000).toFixed(2).replace(/\.?0+$/, "");
    return `${sign}${m}M`;
  }
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${sign}${abs}`;
}

function MoneyCounter({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);
  const [delta, setDelta] = useState<{ id: number; amount: number } | null>(
    null,
  );
  const previous = useRef(value);
  const seq = useRef(0);
  const { reducedMotion } = useDirector();
  useEffect(() => {
    const diff = value - previous.current;
    if (diff !== 0 && !reducedMotion) {
      seq.current += 1;
      setDelta({ id: seq.current, amount: diff });
    }
    if (reducedMotion) {
      setDisplay(value);
      previous.current = value;
      return;
    }
    const controls = animate(previous.current, value, {
      duration: 0.45,
      ease: "easeOut",
      onUpdate: (amount) => setDisplay(Math.round(amount)),
    });
    previous.current = value;
    return () => controls.stop();
  }, [value, reducedMotion]);
  useEffect(() => {
    if (!delta) return;
    const timer = window.setTimeout(() => setDelta(null), 1350);
    return () => window.clearTimeout(timer);
  }, [delta]);
  return (
    <span className="money-counter">
      {fullMoney(display)}
      {delta && (
        <span
          key={delta.id}
          className="cash-delta"
          data-sign={delta.amount > 0 ? "plus" : "minus"}
          aria-hidden="true"
        >
          {formatDelta(delta.amount)}
        </span>
      )}
    </span>
  );
}

function victoryReason(kind: WinKind) {
  const reasons: Record<WinKind, string> = {
    "last-standing": t(
      "Tous les autres joueurs ont fait faillite.",
      "All other players went bankrupt.",
      "Tất cả đối thủ đã phá sản.",
    ),
    "triple-monopoly": t(
      "Trois collections complètes.",
      "Three complete city groups.",
      "Hoàn thành ba nhóm thành phố.",
    ),
    "line-monopoly": t(
      "Une ligne entière du plateau à votre nom.",
      "You own every property on one side of the board.",
      "Bạn sở hữu toàn bộ một cạnh bàn cờ.",
    ),
    "resort-monopoly": t(
      "Toutes les destinations de vacances réunies.",
      "You own all four beaches.",
      "Bạn sở hữu cả bốn bãi biển.",
    ),
    "round-limit": t(
      "La plus grande fortune à la fin des manches.",
      "Highest net worth at the round limit.",
      "Tài sản cao nhất khi hết số vòng.",
    ),
    "time-limit": t(
      "La plus grande fortune à la fin du temps imparti.",
      "Highest net worth when time runs out.",
      "Tài sản cao nhất khi hết giờ.",
    ),
  };
  return reasons[kind];
}

function MatchResults({
  game,
  players,
  result,
  leader,
  leaderName,
  disabled,
  onLobby,
  onLeave,
  onJournal,
  leaving,
  winnerGlbId,
  winnerAllowCustom,
}: {
  game: PublicState;
  players: readonly PlayerState[];
  result: NonNullable<PublicState["result"]>;
  /** Only the room leader brings everyone back for another game. */
  leader: boolean;
  leaderName: string | undefined;
  disabled: boolean;
  onLobby: () => void;
  onLeave: () => void;
  onJournal: (button: HTMLButtonElement) => void;
  leaving: boolean;
  winnerGlbId?: string | null;
  winnerAllowCustom?: boolean;
}) {
  const winner = players.find((player) => player.seat === result.winner);
  const winnerWealth =
    result.standings.find((standing) => standing.seat === result.winner)
      ?.netWorth ?? 0;
  return (
    <>
      <div
        className="winner-portrait"
        style={
          { "--player-color": PLAYER_COLORS[result.winner] } as CSSProperties
        }
      >
        <PlayerAvatar
          seat={result.winner}
          look={winner?.character}
          glbId={winnerGlbId}
          allowCustom={winnerAllowCustom}
        />
        <span className="winner-trophy" aria-hidden="true">
          <Icon name="trophy" size={31} />
        </span>
      </div>
      <p className="victory-call">
        {t("Victoire !", "Victory!", "Chiến thắng!")}
      </p>
      <h2 id="winner-heading">
        {winner?.name}
        <span>
          {t("remporte la partie", "wins the game", "đã thắng ván này")}
        </span>
      </h2>
      <p className="victory-reason">{victoryReason(result.kind)}</p>
      <div className="winner-wealth">
        <span>
          {t("Fortune finale", "Final net worth", "Tổng tài sản cuối ván")}
        </span>
        <strong>{money(winnerWealth)}</strong>
      </div>
      <div className="standings-label">
        <span>{t("Classement final", "Final standings", "Bảng xếp hạng")}</span>
        <span>
          {t(
            "Argent + propriétés",
            "Cash + properties",
            "Tiền mặt + bất động sản",
          )}
        </span>
      </div>
      <ol className="results-podium" aria-hidden="true">
        {[1, 0, 2].map((pos) => {
          const entry = result.standings[pos];
          if (!entry) return null;
          const p = players.find((item) => item.seat === entry.seat);
          const isFirst = pos === 0;
          return (
            <li
              key={entry.seat}
              className="podium-step"
              data-place={pos + 1}
              style={
                {
                  "--player-color": PLAYER_COLORS[entry.seat],
                } as CSSProperties
              }
            >
              <span className="podium-emote">{isFirst ? "🏆" : "😢"}</span>
              <span className="podium-name">{p?.name}</span>
              <span className="podium-block">{pos + 1}</span>
            </li>
          );
        })}
      </ol>
      <ol className="standings">
        {result.standings.map((standing, index) => (
          <li
            key={standing.seat}
            data-winner={standing.seat === result.winner}
            style={
              {
                "--player-color": PLAYER_COLORS[standing.seat],
              } as CSSProperties
            }
          >
            <span className="standing-rank">{index + 1}</span>
            <span className="standing-color" aria-hidden="true" />
            <b>
              {players.find((player) => player.seat === standing.seat)?.name}
            </b>
            <strong>{money(standing.netWorth)}</strong>
          </li>
        ))}
      </ol>
      {game.config.tetGala && <TetAwards game={game} />}
      {leader ? (
        <ReturnToLobby
          finished
          disabled={disabled || leaving}
          onConfirm={onLobby}
        />
      ) : (
        <p className="results-leader-note">
          {t(
            `${leaderName ?? "Le chef de salle"} peut ramener tout le monde au salon pour une autre partie.`,
            `${leaderName ?? "The room leader"} can bring everyone back to the lobby for another game.`,
            `${leaderName ?? "The room leader"} có thể đưa mọi người về phòng chờ để chơi ván mới.`,
          )}
        </p>
      )}
      <ActionButton
        type="button"
        className="button secondary"
        onClick={onLeave}
        disabled={leaving}
        disabledReason={t(
          "Vous quittez la salle. Veuillez patienter.",
          "You are leaving the room. Please wait.",
          "Đang rời phòng. Vui lòng đợi.",
        )}
      >
        {t("Quitter la salle", "Leave the room", "Rời phòng")}
      </ActionButton>
      <button
        type="button"
        className="text-button"
        onClick={(event) => onJournal(event.currentTarget)}
      >
        {t("Voir le journal de la partie", "View game log", "Xem nhật ký")}
        <Icon name="journal" size={16} />
      </button>
    </>
  );
}

function BoardRecovery({
  reason,
  retry,
}: {
  reason: SceneFailure;
  retry: () => void;
}) {
  const reload = reason === "download";
  return (
    <div className="flat-board-note board-recovery">
      <span role="status">
        {reason === "webgl"
          ? t(
              "WebGL 2 indisponible. Vérifiez l’accélération graphique.",
              "WebGL 2 unavailable. Check graphics acceleration.",
              "Không mở được WebGL 2. Hãy kiểm tra tăng tốc đồ họa.",
            )
          : t(
              "Plateau 3D indisponible.",
              "3D board unavailable.",
              "Chưa tải được bàn cờ 3D.",
            )}
      </span>
      <button
        type="button"
        onClick={reload ? () => window.location.reload() : retry}
      >
        {reload
          ? t("Recharger la page", "Reload page", "Tải lại trang")
          : t("Réessayer en 3D", "Retry 3D", "Thử lại 3D")}
      </button>
    </div>
  );
}
function BoardFallback({
  recovery,
  state,
  onSelect,
  saleTargets,
  saleSelected,
  saleBlocked = false,
  targets,
  picked,
  config,
}: {
  recovery?: ReactNode;
  state: PublicState | null;
  onSelect: (tile: number) => void;
  saleTargets?: readonly number[];
  saleSelected?: readonly number[];
  saleBlocked?: boolean;
  targets?: readonly number[] | null;
  picked?: number | null;
  config?: GameConfig;
}) {
  const finishTiles = useMemo(() => lineFinishTiles(state), [state]);
  const choices = targets ?? saleTargets;
  const routeRef = useRef<HTMLElement>(null);
  const activeSeat = state?.activeSeat;
  const followTile =
    choices == null
      ? state?.players.find((player) => player.seat === activeSeat)?.position
      : undefined;
  useEffect(() => {
    const route = routeRef.current;
    if (
      !route ||
      followTile == null ||
      route.scrollHeight <= route.clientHeight
    )
      return;
    const cell = route.querySelector<HTMLElement>(
      `[data-route-tile="${followTile}"]`,
    );
    if (!cell) return;
    // Scroll only this list, never the browser viewport or the 3D camera.
    const top =
      cell.getBoundingClientRect().top - route.getBoundingClientRect().top;
    if (top < 0 || top + cell.offsetHeight > route.clientHeight) {
      route.scrollTop += top - (route.clientHeight - cell.offsetHeight) / 2;
    }
  }, [followTile]);

  const boardConfig = state?.config ?? config;
  const side = getBoard(boardConfig).length / 4;
  const large = side > 8;
  return (
    <section
      ref={routeRef}
      className="flat-board"
      data-route={large ? side : undefined}
      style={{ "--cells": side + 1 } as CSSProperties}
      data-sale-active={saleTargets !== undefined}
      data-pick-active={targets != null}
      aria-label={t(
        "Plateau accessible",
        "Accessible board",
        "Bàn cờ dễ tiếp cận",
      )}
    >
      {recovery}
      {state?.status === "active" && <FlatDice />}
      {large ? (
        <>
          <svg
            className="route-art"
            viewBox="0 0 800 500"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              fill="#497e8e"
              d="M0 350L90 196L150 295L272 178L398 360L530 239L580 302L686 164L800 309V500H0Z"
            />
            <path
              fill="#36766c"
              d="M0 260L142 373L260 293L416 430L566 340L650 375L800 234V500H0Z"
            />
            <path fill="#deefc7" d="M0 355Q185 420 360 390T800 365V500H0Z" />
            <path
              fill="#267493"
              d="M370 399Q720 362 680 407T800 460V500H180Q72 470 393 437T370 399Z"
            />
            <g stroke="white" strokeWidth="3" fill="none">
              <path strokeDasharray="7 9" d="M44 389Q68 90 285 159T730 69" />
              <circle cx="44" cy="389" r="9" />
              <circle cx="730" cy="69" r="9" />
            </g>
            <path
              fill="white"
              d="M533 155l21 -15 -24 -14 7 -4 32 9 20 -10q16 -6 9 4l-21 15 -6 29 -7 3 -3 -25 -22 13Z"
            />
          </svg>
          <div className="route-center">
            <strong>
              {isVietnamBoard()
                ? side === 10
                  ? "Dọc miền Việt Nam"
                  : "Xuyên Việt"
                : side === 10
                  ? "Hành trình sáu người"
                  : "Vòng quanh thế giới"}
            </strong>
            <small>
              {side * 4} {t("cases", "tiles", "ô")} ·{" "}
              {state
                ? `${t("Manche", "Round", "Vòng")} ${state.round}`
                : `${side - 4} ${t("places", "seats", "ghế")}`}
            </small>
            {state && (
              <span>
                {state.players.find((p) => p.seat === state.activeSeat)?.name} ·{" "}
                {tileName(
                  state.players.find((p) => p.seat === state.activeSeat)
                    ?.position ?? 0,
                  state.config,
                )}
              </span>
            )}
          </div>
        </>
      ) : (
        !recovery && (
          <p className="flat-board-note">
            {t("Vue légère du plateau", "Simple board view", "Bàn cờ đơn giản")}
          </p>
        )
      )}
      {getBoard(boardConfig).map((tile) => {
        const property = state ? getProperty(state, tile.index) : null;
        const impact =
          state?.status === "active" && state.config.partyEffects !== false
            ? siteColor(state.worldEvent, property)
            : undefined;
        const owner = property?.owner;
        const i = tile.index,
          edge = Math.floor(i / side),
          offset = i % side;
        const cut = state && property && isDisplayedPowerCut(state, property);
        const concert =
          state?.championshipHost?.tile === i ||
          (state?.worldEvent?.kind === "concert" &&
            state.worldEvent.tiles.includes(i));
        return (
          <ActionButton
            type="button"
            key={tile.index}
            data-route-tile={tile.index}
            style={
              {
                ...(large
                  ? {
                      "--route-column": [
                        1 + offset,
                        side + 1,
                        side + 1 - offset,
                        1,
                      ][edge],
                      "--route-row": [
                        side + 1,
                        side + 1 - offset,
                        1,
                        1 + offset,
                      ][edge],
                    }
                  : {}),
                "--tile-color": tileColor(tile.index, boardConfig),
                ...(impact ? { boxShadow: "inset 0 0 0 3px " + impact } : {}),
                "--owner-color":
                  owner != null ? PLAYER_COLORS[owner] : undefined,
              } as CSSProperties
            }
            data-raised={property?.roadblock}
            data-line-finish={
              finishTiles.has(i) || property?.roadblock || undefined
            }
            aria-description={
              property?.roadblock
                ? t("Route barrée", "Blocked road", "Đường bị nâng")
                : finishTiles.has(i)
                  ? t(
                      "Dernière case pour gagner la ligne",
                      "Last property for a line win",
                      "Ô cuối để thắng hàng",
                    )
                  : undefined
            }
            data-edge={edge}
            data-corner={offset === 0}
            data-sale={saleTargets?.includes(tile.index) || undefined}
            data-pick={targets?.includes(tile.index) || undefined}
            aria-pressed={
              choices?.includes(tile.index)
                ? targets != null
                  ? picked === tile.index
                  : saleSelected?.includes(tile.index)
                : undefined
            }
            aria-label={
              state && saleTargets?.includes(tile.index)
                ? t(
                    `Choisir ${tileName(tile.index, boardConfig)} à vendre · ${money(propertyRefund(state, tile.index))}`,
                    `Select ${tileName(tile.index, boardConfig)} to sell · ${money(propertyRefund(state, tile.index))}`,
                    `Chọn ${tileName(tile.index, boardConfig)} để bán · ${money(propertyRefund(state, tile.index))}`,
                  )
                : undefined
            }
            disabledReason={
              saleBlocked
                ? t(
                    "Attendez la fin de l’action en cours.",
                    "Wait for the current action to finish.",
                    "Đợi hành động hiện tại hoàn tất.",
                  )
                : t(
                    "Choisissez une propriété en surbrillance disponible pour cette action.",
                    "Choose a highlighted property available for this action.",
                    "Chọn một bất động sản đang sáng.",
                  )
            }
            disabled={
              choices !== undefined &&
              (saleBlocked || !choices.includes(tile.index))
            }
            onClick={() => onSelect(tile.index)}
          >
            {owner != null && (
              <svg
                className="flat-house"
                width="20"
                height="17"
                viewBox="0 0 20 17"
                aria-hidden="true"
              >
                <path
                  fill="currentColor"
                  d="M1 8 10 1l9 7h-2v8h-5v-5H8v5H3V8Z"
                />
              </svg>
            )}
            <span>
              {state?.worldEvent?.kind !== "lightning" &&
                state?.worldEvent?.tiles.includes(i) &&
                disasterIcon(state.worldEvent.kind) && (
                  <EventArt kind={state.worldEvent.kind} />
                )}

              {state?.wanted?.checkpoint === i ? (
                <EventArt kind="gate" />
              ) : cut ? (
                <EventArt kind="lightning" />
              ) : concert ? (
                <EventArt kind="concert" />
              ) : state?.festivalTiles.includes(i) ? (
                "★"
              ) : (
                ""
              )}
              {tileName(tile.index, boardConfig)}
            </span>
            {state && (
              <div className="route-pawns">
                {state.players
                  .filter((p) => p.position === i && !p.bankrupt)
                  .map((p) => (
                    <i
                      key={p.seat}
                      title={p.name}
                      style={{ background: PLAYER_COLORS[p.seat] }}
                    >
                      {state.wanted?.seat === p.seat ? (
                        <EventArt kind="police" />
                      ) : state.worldEvent?.kind === "flood" &&
                        state.config.partyEffects !== false &&
                        state.config.vietnamEvents !== false ? (
                        <EventArt kind="boat" />
                      ) : (
                        p.seat + 1
                      )}
                      <FlatHit seat={p.seat} />
                    </i>
                  ))}
              </div>
            )}
            <b
              style={
                owner != null ? { color: PLAYER_COLORS[owner] } : undefined
              }
            >
              {state && saleTargets?.includes(tile.index)
                ? `+${money(propertyRefund(state, tile.index))}`
                : state && owner != null
                  ? money(propertyRent(state, tile.index)) +
                    (large && property?.level
                      ? ` · ${property.level === 4 ? "H" : property.level}`
                      : "")
                  : tilePrice(
                        tile.index,
                        state ?? (config ? { config } : null),
                      ) != null
                    ? money(
                        tilePrice(
                          tile.index,
                          state ?? (config ? { config } : null),
                        ) ?? 0,
                      )
                    : TILE_ICONS[tile.kind]}
            </b>
          </ActionButton>
        );
      })}
    </section>
  );
}

function eventText(event: GameEvent, state: PublicState): ReactNode | null {
  const name = (seat: PlayerState["seat"]) => (
    <strong
      className="journal-player"
      data-seat={seat}
      style={{ color: PLAYER_COLORS[seat] }}
    >
      {state.players.find((player) => player.seat === seat)?.name ??
        t("Un joueur", "A player", "Một người chơi")}
    </strong>
  );
  /** Card effects name the hit city's owner, so everyone sees who was affected. */
  const owner = (tile: number) => {
    const seat = getProperty(state, tile)?.owner;
    return seat == null ? t("la banque", "the bank", "ngân hàng") : name(seat);
  };
  const entry = (
    icon: Parameters<typeof Icon>[0]["name"],
    content: ReactNode,
  ) => (
    <>
      <Icon name={icon} size={16} />
      <span className="journal-event-text">{content}</span>
    </>
  );
  const seatEntry = (
    icon: Parameters<typeof Icon>[0]["name"],
    seat: PlayerState["seat"],
    fr: string,
    en: string,
    vi: string,
    tail?: ReactNode,
  ) =>
    entry(
      icon,
      <>
        {name(seat)} {t(fr, en, vi)}
        {tail}
      </>,
    );
  switch (event.type) {
    case "TaiXiuRolled": {
      const [a, b, c] = event.dice;
      const side =
        event.side === "tai"
          ? t("Grand", "Over", "Tài")
          : t("Petit", "Under", "Xỉu");
      return entry(
        "dice",
        <>
          {name(event.seat)} · {side} · {event.dice.join(" + ")} = {a + b + c}{" "}
          {a === b && b === c && t("Triple", "Triple", "Bão")} ·{" "}
          {event.won ? "+" : "-"}
          {money(event.amount)}
        </>,
      );
    }
    case "DiceRolled":
      return seatEntry(
        "dice",
        event.seat,
        `lance ${event.dice[0]} + ${event.dice[1]} = ${event.dice[0] + event.dice[1]}${event.isDouble ? " · Double !" : ""}`,
        `rolls ${event.dice[0]} + ${event.dice[1]} = ${event.dice[0] + event.dice[1]}${event.isDouble ? " · Doubles!" : ""}`,
        `gieo ${event.dice[0]} + ${event.dice[1]} = ${event.dice[0] + event.dice[1]}${event.isDouble ? " · Doubles!" : ""}`,
      );
    case "WantedChanged": {
      const r = event.result,
        w = event.wanted;
      return entry(
        "bank",
        r ? (
          <>
            {name(r.seat)} ·{" "}
            {r.method === "expired" || r.method === "bankrupt" ? (
              "Hết truy nã"
            ) : (
              <>
                Bị bắt · phạt {money(r.fine)}{" "}
                {r.hunter !== null && (
                  <>
                    · {name(r.hunter)} nhận {money(r.reward)}
                  </>
                )}
              </>
            )}
          </>
        ) : w ? (
          <>
            🚨 {name(w.seat)} · Truy nã {"★".repeat(w.stars)} · Chốt{" "}
            {tileName(w.checkpoint, state.config)}
          </>
        ) : null,
      );
    }
    case "WorldEventChanged":
      return event.event
        ? entry("bank", eventCopy(event.event, state).join(" · "))
        : null;
    case "PropertyBought":
      if (event.auction)
        return seatEntry(
          "buy",
          event.seat,
          "remporte",
          "won the auction for",
          "thắng đấu giá",
          <>
            {" "}
            {tileName(event.tile, state.config)} · {money(event.amount)}
          </>,
        );
      return seatEntry(
        "buy",
        event.seat,
        `achète ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
        `buys ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
        `mua ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
      );
    case "PropertyUpgraded":
      return seatEntry(
        "build",
        event.seat,
        `construit à ${tileName(event.tile, state.config)} · ${levelName(event.level)}`,
        `builds in ${tileName(event.tile, state.config)} · ${levelName(event.level)}`,
        `xây tại ${tileName(event.tile, state.config)} · ${levelName(event.level)}`,
      );
    case "BoughtOut":
      return seatEntry(
        "buy",
        event.seat,
        `rachète ${tileName(event.tile, state.config)} à`,
        `buys out ${tileName(event.tile, state.config)} from`,
        `mua lại ${tileName(event.tile, state.config)} từ`,
        <>
          {" "}
          {name(event.previousOwner)} · {money(event.amount)}
        </>,
      );
    case "PropertySold":
      return seatEntry(
        "sell",
        event.seat,
        `vend ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
        `sells ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
        `bán ${tileName(event.tile, state.config)} · ${money(event.amount)}`,
      );
    case "RentPaid":
      return seatEntry(
        "people",
        event.seat,
        `paie ${money(event.amount)} à`,
        `pays ${money(event.amount)} to`,
        `trả ${money(event.amount)} cho`,
        <> {name(event.owner)}</>,
      );
    case "SalaryPaid":
      return entry(
        "bank",
        <>
          {name(event.seat)}{" "}
          {t(
            `reçoit ${money(event.amount)} au départ`,
            `receives ${money(event.amount)} at Start`,
            `nhận ${money(event.amount)} ở ô Xuất phát`,
          )}
          {event.bonus
            ? ` · ${t("Talent", "Skill", "Kỹ năng")} +${money(event.bonus)}`
            : null}
        </>,
      );
    case "CardDrawn":
      return entry(
        "journal",
        <>
          {name(event.seat)}{" "}
          {t(
            `tire « ${cardName(event.card)} »`,
            `draws “${cardName(event.card)}”`,
            `rút “${cardName(event.card)}”`,
          )}
          {event.roll !== undefined &&
            t(
              ` · dé ${event.roll}`,
              ` · die ${event.roll}`,
              ` · xúc xắc ${event.roll}`,
            )}
        </>,
      );
    case "PropertyDowngraded":
      return entry(
        "build",
        <>
          {tileName(event.tile, state.config)} ({owner(event.tile)}){" "}
          {t("perd un bâtiment", "loses a building", "mất một công trình")}
        </>,
      );
    case "PowerCut":
      return entry(
        "build",
        <>
          {name(event.seat)}{" "}
          {t(
            `coupe le courant à ${tileName(event.tile, state.config)}`,
            `cuts the power in ${tileName(event.tile, state.config)}`,
            `cắt điện tại ${tileName(event.tile, state.config)}`,
          )}{" "}
          ({owner(event.tile)})
        </>,
      );
    case "RoadblockChanged":
      return entry(
        "shield",
        <>
          {name(event.seat)}{" "}
          {event.raised
            ? t(
                "installe une barrière à",
                "raised a barrier at",
                "nâng đường tại",
              )
            : t("est arrêté à", "was stopped at", "bị chặn tại")}{" "}
          {tileName(event.tile, state.config)}
        </>,
      );
    case "ShieldRaised":
      return entry(
        "shield",
        <>
          {name(event.seat)}{" "}
          {t(
            `protège ${tileName(event.tile, state.config)}`,
            `shields ${tileName(event.tile, state.config)}`,
            `bảo vệ ${tileName(event.tile, state.config)}`,
          )}
        </>,
      );
    case "ShieldBroken":
      return entry(
        "shield",
        <>
          {t(
            `Le bouclier de ${tileName(event.tile, state.config)}`,
            `The shield on ${tileName(event.tile, state.config)}`,
            `Lá chắn tại ${tileName(event.tile, state.config)}`,
          )}{" "}
          ({owner(event.tile)}){" "}
          {t("bloque l’attaque de", "blocks the attack from", "chặn đòn của")}{" "}
          {name(event.seat)}
        </>,
      );
    case "PropertyGiven":
      return entry(
        "people",
        <>
          {name(event.seat)}{" "}
          {t(
            `offre ${tileName(event.tile, state.config)} à`,
            `gives ${tileName(event.tile, state.config)} to`,
            `tặng ${tileName(event.tile, state.config)} cho`,
          )}{" "}
          {name(event.to)}
        </>,
      );
    case "PropertiesSwapped":
      return entry(
        "people",
        <>
          {name(event.seat)}{" "}
          {t(
            `échange ${tileName(event.tile, state.config)} contre ${tileName(event.otherTile, state.config)} avec`,
            `swaps ${tileName(event.tile, state.config)} for ${tileName(event.otherTile, state.config)} with`,
            `đổi ${tileName(event.tile, state.config)} lấy ${tileName(event.otherTile, state.config)} với`,
          )}{" "}
          {name(event.otherSeat)}
        </>,
      );
    case "CardUsed":
      return entry(
        "journal",
        <>
          {name(event.seat)}{" "}
          {t(
            `joue « ${cardName(event.card)} »`,
            `plays “${cardName(event.card)}”`,
            `dùng “${cardName(event.card)}”`,
          )}
        </>,
      );
    case "PlayerBankrupt":
      return entry(
        "bank",
        <>
          {name(event.seat)} {t("fait faillite", "goes bankrupt", "phá sản")}
        </>,
      );
    case "SentToIsland":
      return entry(
        "pin",
        <>
          {name(event.seat)}{" "}
          {t(
            "séjourne sur l’île",
            "arrives on the island",
            isVietnamBoard() ? "vào Nhà tù Hỏa Lò" : "đến đảo",
          )}
        </>,
      );
    case "LeftIsland":
      return entry(
        "exit",
        <>
          {name(event.seat)}{" "}
          {t(
            "quitte l’île",
            "leaves the island",
            isVietnamBoard() ? "ra tù" : "rời đảo",
          )}
        </>,
      );
    case "ChampionshipChanged":
      return event.host
        ? entry(
            "crown",
            t(
              `Championnat à ${tileName(event.host.tile, state.config)} · loyers ×${event.host.multiplier}`,
              `Championship in ${tileName(event.host.tile, state.config)} · rent ×${event.host.multiplier}`,
              isVietnamBoard()
                ? `Concert tại ${tileName(event.host.tile, state.config)} · tiền thuê ×${event.host.multiplier}`
                : `Giải đấu tại ${tileName(event.host.tile, state.config)} · tiền thuê ×${event.host.multiplier}`,
            ),
          )
        : null;
    case "MoneyTransferred":
      return entry(
        event.from === null || event.to === null ? "bank" : "people",
        <>
          {event.from === null
            ? t("La banque", "The bank", "Ngân hàng")
            : name(event.from)}{" "}
          {t(
            `verse ${money(event.amount)} à`,
            `pays ${money(event.amount)} to`,
            `trả ${money(event.amount)} cho`,
          )}{" "}
          {event.to === null
            ? t("la banque", "the bank", "ngân hàng")
            : name(event.to)}
        </>,
      );
    case "GameOver":
      return entry(
        "trophy",
        <>
          {name(event.winner)}{" "}
          {t("remporte la partie", "wins the game", "đã thắng ván này")}
        </>,
      );
    default:
      return null;
  }
}

function RandomnessPanel({
  value,
  mode,
  onHelp,
  expanded = false,
}: {
  value: RandomnessStatus | null;
  mode: RoomConfig["randomnessMode"];
  onHelp: () => void;
  expanded?: boolean;
}) {
  const proof = value?.proof;
  const commitment = value?.commitment ?? proof;
  function downloadProof() {
    if (!proof) return;
    const href = URL.createObjectURL(
      new Blob([JSON.stringify(proof, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = href;
    link.download = `polytour-dice-${proof.round ?? "crypto"}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  if (mode === "secure") {
    return (
      <details className="proof-panel" open={expanded}>
        <summary>
          <span className="proof-indicator" />
          {t(
            "Dés cryptographiques serveur",
            "Server-generated dice",
            "Xúc xắc do máy chủ tạo",
          )}
          <span>↗</span>
        </summary>
        <div className="proof-body">
          {proof ? (
            <p className="proof-result">
              {t(
                `Dernier lancer : ${proof.dice[0]} + ${proof.dice[1]}`,
                `Last roll: ${proof.dice[0]} + ${proof.dice[1]}`,
                `Lần gieo cuối · ${proof.dice[0]} + ${proof.dice[1]}`,
              )}
            </p>
          ) : (
            <p>
              {t(
                "Aucun lancer pour le moment.",
                "No rolls yet.",
                "Chưa gieo xúc xắc.",
              )}
            </p>
          )}
          <button type="button" className="text-button" onClick={onHelp}>
            {t(
              "Comment fonctionnent les dés ?",
              "How are the dice rolled?",
              "Xúc xắc hoạt động ra sao?",
            )}
          </button>
        </div>
      </details>
    );
  }
  return (
    <details className="proof-panel" open={expanded}>
      <summary>
        <span
          className={`proof-indicator ${proof?.verified ? "verified" : ""}`}
        />
        {proof?.verified
          ? t(
              "Dernier lancer vérifié",
              "Last roll verified",
              "Đã xác minh lần gieo cuối",
            )
          : t(
              "Dés vérifiables · drand",
              "Verifiable dice · drand",
              "Xúc xắc có thể xác minh · drand",
            )}
        <span>↗</span>
      </summary>
      <div className="proof-body">
        <p>
          {t(
            "Un signal public futur est choisi avant de connaître son résultat. Le serveur vérifie sa signature, puis transforme les octets en deux dés sans biais de modulo.",
            "A future public beacon round is chosen before its result is known. The server verifies the signature and derives two dice without modulo bias.",
            "Máy chủ chọn trước một vòng phát số công khai, xác minh chữ ký rồi tạo hai kết quả xúc xắc không thiên lệch.",
          )}
        </p>
        {commitment && (
          <dl>
            <div>
              <dt>{t("Tour fixé", "Committed round", "Vòng đã cam kết")}</dt>
              <dd>
                {commitment.round ??
                  t(
                    "Crypto serveur",
                    "Server randomness",
                    "Số ngẫu nhiên từ máy chủ",
                  )}
              </dd>
            </div>
            <div>
              <dt>{t("Contexte", "Context", "Bối cảnh")}</dt>
              <dd className="proof-value">{commitment.context}</dd>
            </div>
          </dl>
        )}
        {proof && (
          <>
            <p className="proof-result">
              {t(
                `Dés : ${proof.dice[0]} + ${proof.dice[1]}`,
                `Dice: ${proof.dice[0]} + ${proof.dice[1]}`,
                `Xúc xắc · ${proof.dice[0]} + ${proof.dice[1]}`,
              )}{" "}
              ·{" "}
              {proof.verified
                ? t(
                    "Signature vérifiée par le serveur",
                    "Signature verified by the server",
                    "Máy chủ đã xác minh chữ ký.",
                  )
                : t(
                    "Source cryptographique serveur",
                    "Server cryptographic source",
                    "Nguồn mật mã máy chủ",
                  )}
            </p>
            {proof.randomness && (
              <label>
                {t(
                  "Aléa public",
                  "Public randomness",
                  "Số ngẫu nhiên công khai",
                )}
                <input
                  readOnly
                  value={proof.randomness}
                  aria-label={t(
                    "Aléa public drand",
                    "Public drand randomness",
                    "Nguồn drand công khai",
                  )}
                />
              </label>
            )}
            {proof.signature && (
              <label>
                Signature
                <input
                  readOnly
                  value={proof.signature}
                  aria-label={t(
                    "Signature du signal drand",
                    "drand beacon signature",
                    "Chữ ký drand",
                  )}
                />
              </label>
            )}
            <button
              type="button"
              className="text-button"
              onClick={() =>
                void navigator.clipboard.writeText(
                  JSON.stringify(proof, null, 2),
                )
              }
            >
              {t("Copier la preuve", "Copy proof", "Sao chép bằng chứng")}
              <Icon name="copy" size={15} />
            </button>
            <button
              type="button"
              className="text-button proof-download"
              onClick={downloadProof}
            >
              {t(
                "Télécharger la preuve ↓",
                "Download proof ↓",
                "Tải bằng chứng ↓",
              )}
            </button>
          </>
        )}
        {!commitment && (
          <p className="field-note">
            {t(
              "La preuve apparaîtra après le premier lancer.",
              "The proof appears after the first roll.",
              "Bằng chứng sẽ hiện sau lần gieo đầu tiên.",
            )}
          </p>
        )}
        <a
          href="https://docs.drand.love/developer/clients/"
          target="_blank"
          rel="noreferrer"
        >
          {t("Comprendre drand ↗", "About drand ↗", "Về drand ↗")}
        </a>
      </div>
    </details>
  );
}
function MatchClock({
  deadline,
  finished,
  pausedAt,
}: {
  deadline: number | null;
  finished: boolean;
  pausedAt: number | null;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (finished || deadline === null || pausedAt !== null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline, finished, pausedAt]);
  if (deadline === null) return null;
  const seconds = finished
    ? 0
    : Math.max(0, Math.ceil((deadline - (pausedAt ?? now)) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const text = `${hours ? `${hours}:` : ""}${hours ? String(minutes).padStart(2, "0") : minutes}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <time
      className="match-clock"
      dateTime={`PT${seconds}S`}
      title={t(
        "Temps de partie restant",
        "Time remaining",
        "Thời gian còn lại",
      )}
    >
      {text}
    </time>
  );
}

// The deciding player's remaining time, as a bar under their name. The engine's
// deadline also holds the animations that open the decision, so the bar waits
// at full until the player's own window starts, then drains in real time.
// CSS runs the drain: no per-second re-render, and it stays smooth.
function TurnTimer({
  pending,
  config,
  pausedAt,
}: {
  pending: PublicState["pending"];
  config: GameConfig;
  pausedAt: number | null;
}) {
  const startedAt = useRef(pausedAt ?? Date.now());
  if (!pending) return <div className="player-timer" aria-hidden="true" />;
  const windowMs = decisionWindow(config, pending.kind);
  const delay = pending.deadline - windowMs - startedAt.current;
  return (
    <div className="player-timer" aria-hidden="true">
      <span
        className="player-timer-fill"
        style={
          {
            "--timer-window": `${windowMs}ms`,
            "--timer-delay": `${delay}ms`,
            animationPlayState: pausedAt !== null ? "paused" : "running",
          } as CSSProperties
        }
      />
    </div>
  );
}

type GameTool = "journal" | "proof" | "room" | null;

function NetworkStatus({
  ping,
  className,
  onClick,
}: {
  ping: PingState;
  className: string;
  onClick: () => void;
}) {
  const point =
    ping.status === "success"
      ? (ping.value.colo ?? (ping.value.runtime === "local" ? "Local" : "-"))
      : "-";
  const latency =
    ping.status === "success" ? `${ping.value.latencyMs} ms` : "- ms";
  return (
    <button
      type="button"
      className={`network-status ${className}`}
      aria-label={t("Débogage réseau", "Network debug", "Chẩn đoán mạng")}
      aria-haspopup="dialog"
      title={t(
        "Ouvrir le débogage réseau. Dernière mesure du ping Cloudflare.",
        "Open network debug. Last Cloudflare ping measurement.",
        "Mở chẩn đoán mạng và xem ping Cloudflare gần nhất.",
      )}
      onClick={onClick}
    >
      <span role="status" aria-live="off">
        {point} · {latency}
      </span>
    </button>
  );
}

// THESIS: The PC board fills the screen; the interface occupies its unused corners.
// OWN-WORLD: sky blue, ivory toy controls, four colored pawn identities, physical buttons.
// STORY: watch the board, make the current choice, open a tool only when needed.
// FIRST VIEWPORT: four corner players, discreet top controls, one context action at the bottom.
// FORM: the user's pinned isometric board-game reference; the scene remains the main surface.
function MatchView({
  game,
  credentials,
  room,
  config,
  selected,
  onSelect,
  viewResetKey,
  onViewReset,
  streamer,
  onStreamerChange,
  copied,
  copyRoom,
  copiedWatch,
  copyWatch,
  onLeave,
  onHelp,
  debug,
  cloudflarePing,
}: {
  game: PublicState;
  credentials: RoomCredentials;
  room: ReturnType<typeof useRoom>;
  config: RoomConfig;
  selected: number | null;
  onSelect: (tile: number) => void;
  /** Bumped to put the board back to its default framing. */
  viewResetKey: number;
  onViewReset: () => void;
  streamer: boolean;
  onStreamerChange: (enabled: boolean) => void;
  copied: boolean;
  copyRoom: () => Promise<void>;
  copiedWatch: boolean;
  copyWatch: () => Promise<void>;
  onLeave: () => void;
  onHelp: () => void;
  debug: boolean;
  cloudflarePing: PingState;
}) {
  const {
    boardZoom: zoom,
    boardViewLocked: viewLocked,
    graphics,
  } = useSettings();
  const lowGraphics = graphics === "low";
  const [boardZoomAvailable, setBoardZoomAvailable] = useState(false);
  const { serverState, busy, history, reducedMotion } = useDirector();
  const seatGlbIds = room.lobby
    ? (Object.fromEntries(
        room.lobby.seats.map((s) => [s.seat, s.glbId ?? null]),
      ) as Partial<Record<Seat, string | null>>)
    : EMPTY_GLB_IDS;
  const [pauseOpen, setPauseOpen] = useState(game.pause?.kind === "paused");
  const [pauseSettingsTab, setPauseSettingsTab] = useState<SettingsTab>();
  const soloMenuPause = useRef(game.pause?.kind === "paused");
  // Panels opened only to be read leave a solo game running.
  const menuShouldPause = useRef(true);
  const [menuPauses, setMenuPauses] = useState(true);
  const soloObservedPause = useRef(game.pause?.kind === "paused");
  const [tool, setTool] = useState<GameTool>(null);
  const [rollAnchor, setRollAnchor] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [saleSelection, setSaleSelection] = useState<{
    gameId: string;
    pending: PublicState["pending"];
    tiles: readonly number[];
  } | null>(null);
  const overlayTrigger = useRef<HTMLButtonElement | null>(null);
  const toolRef = useRef<HTMLElement | null>(null);
  const decidingSeat = game.pending?.seat ?? game.activeSeat;
  const authoritative = serverState ?? game;
  // This screen plays its own seat and any local players sharing it. Whoever
  // of them decides now is the seat it acts for; someone waiting acts for none.
  const own = room.you?.seat ?? null;
  const [cooling, setCooling] = useState(false);
  useEffect(() => {
    if (!cooling) return;
    const timer = setTimeout(
      () => setCooling(false),
      (game?.config.partyCooldown ?? 3) * 1000,
    );
    return () => clearTimeout(timer);
  }, [cooling, game?.config.partyCooldown]);
  const mySeats = deviceSeats(room.lobby, own);
  const humans = authoritative.players.filter(
    (player) => player.control === "human" && !player.bankrupt,
  );
  const pauseSeats = humans.filter((player) => mySeats.includes(player.seat));
  const pauseSeat = pauseSeats[0]?.seat ?? null;
  const solo = humans.length === 1;
  const pausedAt =
    authoritative.pause?.kind === "paused"
      ? authoritative.pause.startedAt
      : null;
  const pauseBlocked =
    room.pending ||
    room.leaving ||
    room.connection !== "online" ||
    (room.randomness !== null && room.randomness.status !== "resolved");
  const pauseAnnouncement = authoritative.pause
    ? `${authoritative.pause.kind}:${authoritative.pause.kind === "vote" ? authoritative.pause.deadline : authoritative.pause.startedAt}`
    : null;
  useEffect(() => {
    if (pauseAnnouncement && !solo) {
      setTool(null);
      setInspectorOpen(false);
      setPauseSettingsTab(undefined);
      setPauseOpen(true);
    }
  }, [pauseAnnouncement, solo]);
  // Only this tab's menu lifecycle can automatically resume its solo pause.
  // Another tab may keep its menu closed without undoing the shared pause.
  useEffect(() => {
    if (
      !solo ||
      pauseSeat === null ||
      pauseBlocked ||
      authoritative.status !== "active"
    )
      return;
    if (authoritative.pause?.kind === "paused") {
      if (!soloMenuPause.current) return;
      soloObservedPause.current = true;
      if (!pauseOpen) {
        soloMenuPause.current = false;
        room.act({ type: "ResumeGame" }, pauseSeat);
      }
    } else if (soloObservedPause.current && !authoritative.pause) {
      soloObservedPause.current = false;
      soloMenuPause.current = false;
      setPauseOpen(false);
    } else if (
      pauseOpen &&
      menuShouldPause.current &&
      !authoritative.pause &&
      authoritative.pending &&
      authoritative.pending.deadline > Date.now()
    ) {
      soloMenuPause.current = true;
      room.act({ type: "RequestPause" }, pauseSeat);
    }
  }, [solo, pauseSeat, pauseBlocked, pauseOpen, authoritative, room.act]);
  const openPauseMenu = (
    settingsTab?: SettingsTab,
    pauseGame = true,
    trigger?: HTMLButtonElement,
  ) => {
    overlayTrigger.current = trigger ?? null;
    menuShouldPause.current = pauseGame;
    setMenuPauses(pauseGame);
    soloMenuPause.current = solo && pauseGame;
    setPauseSettingsTab(settingsTab);
    setTool(null);
    setInspectorOpen(false);
    setPauseOpen(true);
  };
  const authoritativeSeat =
    authoritative.pending?.seat ?? authoritative.activeSeat;
  const controlSeat = mySeats.includes(authoritativeSeat)
    ? authoritativeSeat
    : own;
  const sharedScreen = mySeats.length > 1;
  const turn = useTurnStatus(game, sharedScreen ? null : own);
  const leader = own !== null && own === room.lobby?.hostSeat;
  const leaderName = room.lobby?.seats.find(
    (entry) => entry.seat === room.lobby?.hostSeat,
  )?.name;
  const askingToJoin = leader
    ? (room.lobby?.waiting.filter((member) => !member.approved).length ?? 0)
    : 0;
  const ownPlayer = game.players.find((player) => player.seat === controlSeat);
  const salePending =
    controlSeat !== null &&
    authoritative.status === "active" &&
    authoritative.pending?.kind === "sell" &&
    authoritative.pending.seat === controlSeat &&
    !authoritative.players.find((player) => player.seat === controlSeat)
      ?.bankrupt
      ? authoritative.pending
      : null;
  const saleTargets = salePending
    ? legalActions(authoritative, salePending.seat).flatMap((action) =>
        action.type === "Sell" ? [action.tile] : [],
      )
    : [];
  const saleBlocked =
    pausedAt !== null ||
    busy ||
    room.pending ||
    room.leaving ||
    room.connection !== "online" ||
    (room.randomness !== null && room.randomness.status !== "resolved");
  // A new decision or recovered snapshot requires a fresh, deliberate choice.
  const saleSelected =
    salePending &&
    !busy &&
    room.connection === "online" &&
    saleSelection?.gameId === authoritative.gameId &&
    saleSelection.pending === salePending &&
    saleSelection.tiles.every((tile) => saleTargets.includes(tile))
      ? saleSelection.tiles
      : [];
  const decisionSelected = salePending
    ? (saleSelected.at(-1) ?? null)
    : selected;
  function selectSales(tiles: readonly number[]) {
    if (!salePending || saleBlocked) return;
    setSaleSelection({
      gameId: authoritative.gameId,
      pending: salePending,
      tiles,
    });
  }
  // Travel, festival and card choices are answered by clicking the board.
  const decisionState = serverState ?? game;
  const picking =
    pausedAt === null &&
    !busy &&
    controlSeat !== null &&
    (room.randomness === null || room.randomness.status === "resolved") &&
    decisionState.status === "active" &&
    decisionState.pending?.seat === controlSeat &&
    !ownPlayer?.bankrupt &&
    isBoardPick(decisionState);
  const pickTargets = useMemo(
    () =>
      picking && controlSeat !== null
        ? boardPickActions(decisionState, controlSeat).map(
            (action) => action.tile,
          )
        : null,
    [picking, decisionState, controlSeat],
  );
  const [prisonMoment, setPrisonMoment] = useState<PrisonMoment | null>(null);
  const pickKey = boardPickKey(decisionState);
  const [pick, setPick] = useState<{
    key: string;
    tile: number;
    pending: PublicState["pending"];
  } | null>(null);
  const picked =
    pickTargets &&
    room.connection === "online" &&
    pick?.key === pickKey &&
    pick.pending === decisionState.pending &&
    pickTargets.includes(pick.tile)
      ? pick.tile
      : null;
  const diceToolLabel =
    config.randomnessMode === "drand"
      ? t("Dés et preuve", "Dice and proof", "Xúc xắc và bằng chứng")
      : t("À propos des dés", "About the dice", "Về xúc xắc");
  const toolsTitle =
    tool === "journal"
      ? t("Carnet de voyage", "Game log", "Nhật ký ván chơi")
      : tool === "proof"
        ? diceToolLabel
        : t("Votre salle", "Your room", "Phòng của bạn");
  const journalEntries = history
    .map((event, index) => ({ content: eventText(event, game), key: index }))
    .filter((item) => item.content !== null)
    .slice(-40)
    .reverse();
  function showTool(
    next: Exclude<GameTool, null>,
    trigger?: HTMLButtonElement,
  ) {
    overlayTrigger.current = trigger ?? null;
    setTool((current) => (current === next ? null : next));
    setInspectorOpen(false);
  }
  function closeTools() {
    setTool(null);
    setInspectorOpen(false);
    overlayTrigger.current?.focus();
  }
  function inspectTile(tile: number) {
    if (salePending) {
      if (saleBlocked || !saleTargets.includes(tile)) return;
      selectSales(
        saleSelected.includes(tile)
          ? saleSelected.filter((t) => t !== tile)
          : [...saleSelected, tile],
      );
      setInspectorOpen(false);
      setTool(null);
      return;
    }
    overlayTrigger.current = null;
    onSelect(tile);
    setInspectorOpen(true);
    setTool(null);
  }
  function choosePick(tile: number) {
    if (!saleBlocked && pickTargets?.includes(tile))
      setPick({ key: pickKey, tile, pending: decisionState.pending });
  }
  function selectOnBoard(tile: number) {
    // While choosing, other spaces are inert so a misclick never opens a panel.
    if (pickTargets) choosePick(tile);
    else inspectTile(tile);
  }
  useEffect(() => {
    setSaleSelection((previous) =>
      previous &&
      (previous.gameId !== authoritative.gameId ||
        previous.pending !== salePending ||
        room.connection !== "online" ||
        busy)
        ? null
        : previous,
    );
  }, [authoritative.gameId, salePending, room.connection, busy]);
  useEffect(() => {
    setPick((previous) =>
      previous &&
      (previous.key !== pickKey ||
        previous.pending !== decisionState.pending ||
        room.connection !== "online" ||
        busy)
        ? null
        : previous,
    );
  }, [pickKey, decisionState.pending, room.connection, busy]);
  useEffect(() => {
    if (salePending || picking) {
      setInspectorOpen(false);
      setTool(null);
    }
  }, [salePending, picking]);
  useEffect(() => {
    if (!tool) return;
    const frame = requestAnimationFrame(() => {
      toolRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [tool]);
  useEffect(() => {
    const closeOverlays = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setTool(null);
        setInspectorOpen(false);
        overlayTrigger.current?.focus();
      }
    };
    window.addEventListener("keydown", closeOverlays);
    return () => {
      window.removeEventListener("keydown", closeOverlays);
    };
  }, []);
  return (
    <MatchLooks.Provider value={{ ids: seatGlbIds, local: mySeats }}>
      <div className="board-stage">
        <SceneBoundary
          onError={() => setBoardZoomAvailable(false)}
          fallback={
            <BoardFallback
              state={game}
              onSelect={selectOnBoard}
              targets={pickTargets}
              picked={picked}
              saleTargets={salePending ? saleTargets : undefined}
              saleSelected={saleSelected}
              saleBlocked={saleBlocked}
            />
          }
        >
          <Suspense
            fallback={
              <div className="scene-loading">
                <span className="spinner" />
                {t(
                  "Votre plateau prend place…",
                  "Loading board…",
                  "Đang tải bàn cờ…",
                )}
              </div>
            }
          >
            <BoardScene
              key={game.config.boardRule}
              viewerSeat={sharedScreen ? null : own}
              state={game}
              houseSeats={room.lobby?.seats}
              glbIds={seatGlbIds}
              customGlbSeats={mySeats}
              selected={decisionSelected}
              onSelect={selectOnBoard}
              targets={pickTargets}
              picked={picked}
              pickKey={pickKey}
              pickSeat={controlSeat ?? undefined}
              zoom={zoom}
              onZoom={(next) => updateSettings({ boardZoom: next })}
              viewResetKey={viewResetKey}
              viewLocked={viewLocked}
              interactiveZoom
              onWebGlAvailableChange={setBoardZoomAvailable}
              lowGraphics={lowGraphics}
              onRollAnchor={setRollAnchor}
              saleSelected={saleSelected}
              saleSeat={salePending ? salePending.seat : undefined}
              saleBlocked={saleBlocked}
              onPrisonMoment={setPrisonMoment}
            />
          </Suspense>
        </SceneBoundary>
        <BoardAlertFlash />
        <RegionalGreeting />
        {prisonMoment && (
          <Suspense fallback={null}>
            <PrisonMomentOverlay
              moment={prisonMoment}
              players={game.players}
              reducedMotion={reducedMotion}
            />
          </Suspense>
        )}
        <YourTurnChime
          isOwnTurn={
            game.status === "active" &&
            own !== null &&
            decidingSeat === own &&
            game.pending?.kind === "roll"
          }
          turnKey={`${game.round}-${decidingSeat}-${game.doublesInTurn}`}
        />
      </div>

      {game.status === "active" && (
        <div className="phone-turn">
          {boardZoomAvailable && !viewLocked && (
            <button
              type="button"
              aria-label={t("Réduire", "Zoom out", "Thu nhỏ")}
              disabled={zoom <= BOARD_ZOOM.min}
              onClick={() =>
                updateSettings({ boardZoom: clampBoardZoom(zoom - 0.2) })
              }
            >
              -
            </button>
          )}
          <div>
            <small>
              {t("Manche", "Round", "Vòng")} {game.round} ·{" "}
              {t("Tour de", "Turn", "Lượt của")}
            </small>
            <strong>
              {game.players.find((p) => p.seat === decidingSeat)?.name}
            </strong>
          </div>
          {boardZoomAvailable && !viewLocked && (
            <button
              type="button"
              aria-label={t("Agrandir", "Zoom in", "Phóng to")}
              disabled={zoom >= BOARD_ZOOM.max}
              onClick={() =>
                updateSettings({ boardZoom: clampBoardZoom(zoom + 0.2) })
              }
            >
              +
            </button>
          )}
        </div>
      )}
      <Weather state={game} />
      <WorldNotice state={game} own={sharedScreen ? null : own} />
      <Suspense fallback={null}>
        <CardMoment obscured={pauseOpen} ownSeat={sharedScreen ? null : own} />
      </Suspense>
      <SignatureMoment />

      <SkillMoment />
      <WantedPanel
        state={game}
        seat={controlSeat}
        blocked={saleBlocked}
        act={(action) =>
          room.act(
            action,
            controlSeat !== null && controlSeat !== own
              ? controlSeat
              : undefined,
          )
        }
      />
      <header className="match-topbar">
        <Logo small />
        <div className="match-time">
          {game.config.timeLimitMinutes !== null &&
            game.config.roundLimit < 10_000 && (
              <span>
                {t(
                  `Manche ${game.round}/${game.config.roundLimit}`,
                  `Round ${game.round}/${game.config.roundLimit}`,
                  `Vòng ${game.round}/${game.config.roundLimit}`,
                )}
              </span>
            )}
          {game.config.timeLimitMinutes === null && (
            <span
              className="match-clock"
              role="img"
              aria-label={t(
                "Durée illimitée",
                "Unlimited duration",
                "Không giới hạn",
              )}
              title={t(
                "Durée illimitée",
                "Unlimited duration",
                "Không giới hạn",
              )}
            >
              ∞
            </span>
          )}
          <MatchClock
            deadline={authoritative.matchDeadline}
            finished={authoritative.status === "finished"}
            pausedAt={pausedAt}
          />
          {pausedAt !== null && (
            <button
              type="button"
              className="text-button"
              onClick={() => openPauseMenu()}
            >
              {t("Partie en pause", "Game paused", "Đã tạm dừng")}
            </button>
          )}
        </div>
        {/* Only a problem is worth reading: a healthy connection stays silent. */}
        <span
          className="match-connection"
          role="status"
          data-state={room.connection}
        >
          {room.connection !== "online" && (
            <>
              <span className="connection-dot" data-state={room.connection} />
              {room.connection === "offline"
                ? t("Hors ligne", "Offline", "Ngoại tuyến")
                : t("Reconnexion…", "Reconnecting…", "Đang kết nối lại…")}
            </>
          )}
        </span>
      </header>

      <nav
        className="game-tools"
        aria-label={t("Outils de la partie", "Game tools", "Công cụ")}
      >
        <StreamerToggle
          enabled={streamer}
          onChange={onStreamerChange}
          compact
        />
        <ActionButton
          type="button"
          className="game-tool-button"
          aria-label={t(
            "Recentrer le plateau",
            "Reset board view",
            "Đặt lại góc nhìn",
          )}
          data-help-title={t(
            "Recentrer le plateau",
            "Reset board view",
            "Đặt lại góc nhìn",
          )}
          data-help-message={t(
            "Revenir à la vue par défaut.",
            "Return to the default view.",
            "Trở về góc nhìn ban đầu.",
          )}
          data-help-pin="false"
          disabled={!boardZoomAvailable}
          disabledReason={t(
            "Le recentrage est disponible sur le plateau 3D.",
            "Reset view is available on the 3D board.",
            "Có thể đặt lại góc nhìn trên bàn cờ 3D.",
          )}
          onClick={onViewReset}
        >
          <Icon name="target" size={18} />
        </ActionButton>
        <button
          type="button"
          className="game-tool-button"
          aria-label={t("Carnet de voyage", "Game log", "Nhật ký ván chơi")}
          title={t("Carnet de voyage", "Game log", "Nhật ký ván chơi")}
          aria-expanded={tool === "journal"}
          aria-controls="game-tool-panel"
          onClick={(event) => showTool("journal", event.currentTarget)}
        >
          <Icon name="journal" size={18} />
        </button>
        <button
          type="button"
          className={`game-tool-button ${room.randomness?.proof?.verified ? "proof-verified" : ""}`}
          aria-label={diceToolLabel}
          title={diceToolLabel}
          aria-expanded={tool === "proof"}
          onClick={(event) => showTool("proof", event.currentTarget)}
        >
          <Icon
            name={config.randomnessMode === "drand" ? "shield" : "dice"}
            size={18}
          />
        </button>
        <button
          type="button"
          className="game-tool-button"
          aria-label={t("Règles de la partie", "Game rules", "Luật chơi")}
          title={t("Règles de la partie", "Game rules", "Luật chơi")}
          aria-haspopup="dialog"
          onClick={(event) =>
            openPauseMenu("rules", false, event.currentTarget)
          }
        >
          <Icon name="sliders" size={18} />
        </button>
        <button
          type="button"
          className="game-tool-button"
          aria-label={
            askingToJoin
              ? t(
                  `Inviter des joueurs · ${askingToJoin} demande${askingToJoin > 1 ? "s" : ""} d’entrée`,
                  `Invite players · ${askingToJoin} asking to join`,
                  `Mời người chơi · ${askingToJoin} người xin vào`,
                )
              : t("Inviter des joueurs", "Invite players", "Mời bạn bè")
          }
          title={t("Inviter des joueurs", "Invite players", "Mời bạn bè")}
          aria-expanded={tool === "room"}
          onClick={(event) => showTool("room", event.currentTarget)}
        >
          <Icon name="people" size={18} />
          {askingToJoin > 0 && (
            <span className="tool-badge" aria-hidden="true">
              {askingToJoin}
            </span>
          )}
        </button>
        <button
          type="button"
          className="game-tool-button"
          aria-label={t("Comment jouer", "How to play", "Cách chơi")}
          title={t("Comment jouer", "How to play", "Cách chơi")}
          onClick={onHelp}
        >
          <Icon name="book" size={18} />
        </button>
        <button
          type="button"
          className="game-tool-button"
          aria-label={t("Menu pause", "Pause menu", "Menu tạm dừng")}
          title={t("Menu pause", "Pause menu", "Menu tạm dừng")}
          aria-haspopup="dialog"
          aria-expanded={pauseOpen}
          onClick={() => openPauseMenu()}
        >
          <Icon name="pause" size={18} />
        </button>
      </nav>

      <section
        className="player-roster"
        aria-label={t("Joueurs de la partie", "Players", "Người chơi")}
      >
        {game.players.map((player) => {
          const active = turn.actor === player.seat && game.status === "active";
          const order = game.turnOrder.indexOf(player.seat) + 1;
          const next =
            game.status === "active" && !active && turn.next === player.seat;
          const activity = active
            ? turn.label
            : next
              ? t("À suivre", "Up next", "Sắp đến lượt")
              : null;
          const turnsLeft = Math.max(
            1,
            ruleEconomy(economyRule(game.config)).islandMaxFailedEscapes -
              player.islandTurns,
          );
          const speech = room.chat.findLast(
            (line) => line.seat === player.seat && line.name === player.name,
          );
          const presence = room.lobby?.seats.find(
            (entry) => entry.seat === player.seat,
          );
          return (
            <motion.article
              key={player.seat}
              data-seat={player.seat}
              className={`player-card ${active ? "active" : ""} ${player.bankrupt ? "bankrupt" : ""}`}
              style={
                {
                  "--player-color": PLAYER_COLORS[player.seat],
                } as CSSProperties
              }
              animate={{ opacity: player.bankrupt ? 0.7 : 1 }}
              transition={{ duration: reducedMotion ? 0 : 0.2 }}
            >
              {speech ? (
                <PlayerSpeech key={speech.id} line={speech} />
              ) : (
                player.onIsland &&
                game.status === "active" && (
                  <Suspense fallback={null}>
                    <PrisonSpeech seat={player.seat} round={game.round} />
                  </Suspense>
                )
              )}
              <div
                className={
                  player.onIsland
                    ? "turn-avatar avatar-prison-wrap"
                    : "turn-avatar"
                }
              >
                {game.status === "active" && order > 0 && !player.bankrupt && (
                  <span
                    className="roll-number"
                    title={
                      t("Ordre de jeu", "Roll order", "Thứ tự gieo") +
                      " · " +
                      order
                    }
                  >
                    {order}
                  </span>
                )}
                {own !== null &&
                game.config.partyThrows !== false &&
                game.status === "active" ? (
                  <ReactionPicker
                    self={own === player.seat}
                    look={player.character}
                    glbId={seatGlbIds?.[player.seat]}
                    allowCustom={mySeats.includes(player.seat)}
                    seat={player.seat}
                    name={player.name}
                    disabled={
                      cooling ||
                      room.chatLimited ||
                      room.connection !== "online"
                    }
                    send={(target, kind) => {
                      room.reactTo(target, kind);
                      setCooling(true);
                    }}
                  />
                ) : (
                  <PlayerAvatar
                    seat={player.seat}
                    look={player.character}
                    glbId={seatGlbIds?.[player.seat]}
                    allowCustom={mySeats.includes(player.seat)}
                  />
                )}
                {player.onIsland && (
                  <>
                    <span className="avatar-prison-bars" aria-hidden="true" />
                    <span className="prison-turns-badge">
                      <span className="prison-short" aria-hidden="true">
                        {turnsLeft}
                      </span>
                      <span className="prison-full">
                        {t(
                          `${turnsLeft} tours`,
                          `${turnsLeft} left`,
                          `Còn ${turnsLeft} lượt`,
                        )}
                      </span>
                    </span>
                  </>
                )}
              </div>
              <div
                className="player-card-body"
                ref={player.seat === 3 ? reserveChatSpace : undefined}
              >
                <div className="player-name-row">
                  <strong title={player.name}>{player.name}</strong>
                  {player.heldCards.length > 0 && (
                    <Suspense fallback={null}>
                      <HeldCardHand
                        cards={player.heldCards}
                        config={game.config}
                        below={player.seat === 1 || player.seat === 2}
                      />
                    </Suspense>
                  )}
                  {(mySeats.includes(player.seat) ||
                    player.bankrupt ||
                    player.control === "bot" ||
                    !presence?.online) && (
                    <span>
                      {player.seat === own
                        ? t("Vous", "You", "Bạn")
                        : player.bankrupt
                          ? t("Faillite", "Bankrupt", "Phá sản")
                          : mySeats.includes(player.seat)
                            ? t("Ce PC", "This PC", "Máy này")
                            : player.control === "bot"
                              ? `Bot · ${botDifficultyName(player.botDifficulty ?? game.config.botDifficulty)}`
                              : t("Absent", "Away", "Vắng mặt")}
                    </span>
                  )}
                </div>
                <TurnTimer
                  // A new decision restarts the bar, even for the same seat.
                  key={
                    decidingSeat === player.seat
                      ? game.pending?.deadline
                      : "idle"
                  }
                  pending={decidingSeat === player.seat ? game.pending : null}
                  config={game.config}
                  pausedAt={pausedAt}
                />
                <div
                  className="player-cash"
                  title={t(
                    `Fortune ${money(netWorth(game, player.seat))} · ${player.properties.length} propriété${player.properties.length > 1 ? "s" : ""}`,
                    `Net worth ${money(netWorth(game, player.seat))} · ${player.properties.length} ${player.properties.length === 1 ? "property" : "properties"}`,
                    `Tài sản ${money(netWorth(game, player.seat))} · ${player.properties.length} ${player.properties.length === 1 ? "property" : "properties"}`,
                  )}
                >
                  <span className="coin-symbol" aria-hidden="true">
                    ●
                  </span>
                  <MoneyCounter value={player.cash} />
                </div>
                {activity && (
                  <div className="seat-activity" data-next={next} role="status">
                    <span className="sr-only">{player.name} </span>
                    {activity}
                  </div>
                )}
                <PlayerStatuses state={game} player={player} />
              </div>
              {mySeats.includes(player.seat) && !player.bankrupt && (
                <SkillSlot state={game} player={player} />
              )}
              {player.heldCards.length > 0 && (
                <span
                  className="player-held-cards"
                  role="img"
                  title={player.heldCards.map(cardName).join(" · ")}
                  aria-label={t(
                    `${player.heldCards.length} carte${player.heldCards.length > 1 ? "s" : ""}`,
                    `${player.heldCards.length} card${player.heldCards.length === 1 ? "" : "s"}`,
                    `${player.heldCards.length} thẻ`,
                  )}
                >
                  ×{player.heldCards.length}
                </span>
              )}
            </motion.article>
          );
        })}
      </section>

      <AnimatePresence mode="wait">
        {game.status === "finished" && game.result && !busy ? (
          <motion.section
            key="finished"
            className="end-panel match-end-panel"
            aria-labelledby="winner-heading"
            initial={reducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.35 }}
          >
            <MatchResults
              game={game}
              players={game.players}
              result={game.result}
              leader={leader}
              leaderName={leaderName}
              disabled={room.connection !== "online"}
              onLobby={room.returnToLobby}
              onLeave={onLeave}
              onJournal={(button) => showTool("journal", button)}
              leaving={room.leaving}
              winnerGlbId={seatGlbIds?.[game.result.winner]}
              winnerAllowCustom={mySeats.includes(game.result.winner)}
            />
          </motion.section>
        ) : (
          <motion.div
            key="decision"
            className="contextual-action"
            style={
              rollAnchor
                ? ({
                    "--roll-x": `${rollAnchor.x}px`,
                    "--roll-y": `${rollAnchor.y}px`,
                  } as CSSProperties)
                : undefined
            }
            data-sale={Boolean(salePending && !busy)}
            initial={false}
            animate={{ opacity: 1 }}
          >
            {own === null && (
              <div className="spectator-note">
                {room.you?.spectator ? (
                  <WatchBanner
                    lobby={room.lobby}
                    name={room.you.spectator.name}
                  />
                ) : (
                  <WaitingNotice
                    lobby={room.lobby}
                    member={room.you?.member ?? null}
                  />
                )}
              </div>
            )}
            <Suspense fallback={null}>
              <DecisionPanel
                state={serverState ?? game}
                seat={controlSeat}
                playerName={
                  sharedScreen && controlSeat !== null
                    ? authoritative.players.find(
                        (player) => player.seat === controlSeat,
                      )?.name
                    : undefined
                }
                act={(action, power) =>
                  room.act(
                    action,
                    controlSeat !== null && controlSeat !== own
                      ? controlSeat
                      : undefined,
                    power,
                  )
                }
                blocked={saleBlocked}
                randomness={room.randomness}
                obscured={pauseOpen || pausedAt !== null}
                selected={decisionSelected}
                saleTiles={saleSelected}
                onSaleTiles={selectSales}
                onSelect={salePending ? inspectTile : onSelect}
                picked={picked}
                onPick={choosePick}
              />
            </Suspense>
          </motion.div>
        )}
      </AnimatePresence>

      {inspectorOpen && (
        <Suspense fallback={null}>
          <CityCard
            state={game}
            seat={controlSeat}
            selected={selected}
            onClose={closeTools}
          />
        </Suspense>
      )}
      <AnimatePresence>
        {tool && (
          <motion.section
            id="game-tool-panel"
            ref={toolRef}
            key={tool}
            className={`tool-drawer${tool === "journal" ? " tool-drawer--journal" : ""}`}
            aria-labelledby="tool-title"
            initial={reducedMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.2 }}
          >
            <div className="tool-drawer-head">
              <h2 id="tool-title">{toolsTitle}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label={t(
                  "Fermer les outils",
                  "Close tools",
                  "Đóng công cụ",
                )}
                onClick={closeTools}
              >
                <Icon name="close" size={17} />
              </button>
            </div>
            {tool === "journal" && (
              <div className="journal">
                <p className="held-cards-note">
                  {ownPlayer?.heldCards.length
                    ? t(
                        `Vos cartes : ${ownPlayer.heldCards.map(cardName).join(" · ")}`,
                        `Your cards: ${ownPlayer.heldCards.map(cardName).join(" · ")}`,
                        `Thẻ của bạn · ${ownPlayer.heldCards.map(cardName).join(" · ")}`,
                      )
                    : t(
                        "Toutes les actions récentes de la partie.",
                        "Recent game actions.",
                        "Hoạt động gần đây.",
                      )}
                </p>
                <ol>
                  {journalEntries.map((item) => (
                    <li key={item.key}>{item.content}</li>
                  ))}
                </ol>
                {journalEntries.length === 0 && (
                  <p>
                    {t(
                      "Lancez les dés pour commencer.",
                      "Roll the dice to start.",
                      "Gieo xúc xắc để bắt đầu.",
                    )}
                  </p>
                )}
              </div>
            )}
            {tool === "proof" && (
              <RandomnessPanel
                value={room.randomness}
                mode={config.randomnessMode}
                onHelp={() => {
                  closeTools();
                  onHelp();
                }}
                expanded
              />
            )}
            {tool === "room" && (
              <div className="room-tool">
                <span className="small-label">
                  {t("Code de votre salle", "Room code", "Mã phòng")}
                </span>
                <div className="room-tool-code">
                  <strong>
                    {streamer
                      ? t("Code masqué", "Code hidden", "Đã ẩn mã")
                      : credentials.roomCode}
                  </strong>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => void copyRoom()}
                  >
                    <Icon name={copied ? "check" : "copy"} size={16} />
                    {copied
                      ? t(
                          "Invitation copiée",
                          "Invite copied",
                          "Đã sao chép lời mời",
                        )
                      : t(
                          "Copier l’invitation",
                          "Copy invite",
                          "Sao chép lời mời",
                        )}
                  </button>
                </div>
                <SpectatorControls
                  lobby={room.lobby}
                  leader={own !== null && own === room.lobby?.hostSeat}
                  disabled={room.leaving || room.connection !== "online"}
                  copied={copiedWatch}
                  onToggle={room.allowSpectators}
                  onCopy={() => void copyWatch()}
                />
                <WaitingRoom
                  lobby={room.lobby}
                  // The match knows the real bots: a seat a bot only covers
                  // for an absent person stays theirs.
                  bots={
                    authoritative.status === "active"
                      ? authoritative.players.filter(
                          (player) =>
                            player.control === "bot" && !player.bankrupt,
                        )
                      : []
                  }
                  leader={leader}
                  disabled={room.connection !== "online"}
                  onAdmit={room.admit}
                  onDeny={room.deny}
                  onReplaceBot={room.replaceBot}
                />
                {leader ? (
                  <div className="leader-tools">
                    <h3>
                      {t(
                        "Vous menez la salle",
                        "You lead this room",
                        "Bạn là chủ phòng",
                      )}
                    </h3>
                    <RoomLock
                      locked={room.lobby?.locked ?? false}
                      pending={room.pending}
                      disabled={room.connection !== "online"}
                      onChange={room.lock}
                    />
                    <ReturnToLobby
                      finished={game.status === "finished"}
                      disabled={room.connection !== "online"}
                      onConfirm={() => {
                        closeTools();
                        room.returnToLobby();
                      }}
                    />
                  </div>
                ) : (
                  <p className="leader-note">
                    <Icon name="crown" size={14} />
                    {t(
                      `Chef de salle : ${leaderName ?? "-"}`,
                      `Room leader: ${leaderName ?? "-"}`,
                      `Chủ phòng · ${leaderName ?? "-"}`,
                    )}
                  </p>
                )}
                {room.lobby && (
                  <RoomLeaderPicker
                    lobby={room.lobby}
                    leader={leader}
                    disabled={
                      room.pending ||
                      room.leaving ||
                      room.connection !== "online"
                    }
                    onTransferHost={room.transferHost}
                  />
                )}
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {debug && (
        <NetworkStatus
          className="match-network"
          ping={cloudflarePing}
          onClick={() => openPauseMenu("debug")}
        />
      )}
      {pauseOpen && (
        <Suspense fallback={null}>
          <PauseMenu
            initialSettingsTab={pauseSettingsTab}
            rules={{ config, disabled: true, onChange: () => {} }}
            willPause={menuPauses}
            returnFocus={overlayTrigger}
            game={authoritative}
            mySeats={mySeats}
            blocked={pauseBlocked}
            solo={solo}
            error={room.error}
            onRequestPause={() => {
              if (pauseSeat !== null)
                room.act({ type: "RequestPause" }, pauseSeat);
            }}
            onVote={(seat, accept) =>
              room.act({ type: "VotePause", accept }, seat)
            }
            onResume={() => {
              if (pauseSeat !== null)
                room.act({ type: "ResumeGame" }, pauseSeat);
              setPauseOpen(false);
            }}
            onClose={() => {
              setPauseOpen(false);
            }}
            onLeave={() => {
              setPauseOpen(false);
              onLeave();
            }}
            onViewReset={onViewReset}
            zoomAvailable={boardZoomAvailable}
            streamer={streamer}
            onStreamerChange={onStreamerChange}
            debugAvailable={debug}
            connection={room.connection}
            ping={cloudflarePing}
            roomDebug={room.roomDebug}
            ownSeat={own}
            onDebugActiveChange={room.setDebugActive}
            bank={{
              received: authoritative.bankReceived,
              paidOut: authoritative.bankPaidOut,
              balance: authoritative.bankReceived - authoritative.bankPaidOut,
            }}
          />
        </Suspense>
      )}
      {debug && getBoard(game.config).length === 32 && (
        <div id="frame-monitor" className="frame-monitor">
          {t(
            "Scène au repos · rendu à la demande",
            "Scene idle · on-demand rendering",
            "Cảnh tĩnh · chỉ vẽ khi cần",
          )}
        </div>
      )}
    </MatchLooks.Provider>
  );
}

// Safari can magnify the document even when viewport zoom is disabled.
// Preserve Pointer Events for the 3D scene and native one-finger list scrolling.
function keepMatchInViewport(shell: HTMLElement | null) {
  if (!shell) return;
  const preventGesture = (event: Event) => {
    if (window.innerWidth <= 1050 && event.cancelable) event.preventDefault();
  };
  const preventPagePinch = (event: TouchEvent) => {
    if (event.touches.length > 1) preventGesture(event);
  };
  const options = { capture: true, passive: false };
  shell.addEventListener("gesturestart", preventGesture, options);
  shell.addEventListener("gesturechange", preventGesture, options);
  shell.addEventListener("touchmove", preventPagePinch, options);
  return () => {
    shell.removeEventListener("gesturestart", preventGesture, true);
    shell.removeEventListener("gesturechange", preventGesture, true);
    shell.removeEventListener("touchmove", preventPagePinch, true);
  };
}

function App() {
  const watch = new URLSearchParams(window.location.search).has("watch");
  useLocale();
  const [invitationCode, setInvitationCode] = useState<string | null>(
    () =>
      new URLSearchParams(window.location.search)
        .get("room")
        ?.trim()
        .toUpperCase() ?? null,
  );
  const invalidInvitation =
    invitationCode !== null &&
    !RoomCodeSchema.safeParse(invitationCode).success;
  const [watchCode, setWatchCode] = useState<string | null>(
    () =>
      (new URLSearchParams(window.location.search).get("watch") === "1"
        ? invitationCode
        : new URLSearchParams(window.location.search).get("watch")
      )
        ?.trim()
        .toUpperCase() ?? null,
  );
  const [watchError, setWatchError] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<RoomCredentials | null>(() => {
    // A watch link never reuses a saved seat; the page checks the room first.
    if (watchCode !== null) return null;
    const saved = readCredentials();
    return invitationCode !== null && saved?.roomCode !== invitationCode
      ? null
      : saved;
  });
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem("polytour-name") ?? "";
    } catch {
      return "";
    }
  });
  const [joinCode, setJoinCode] = useState("");
  const [streamer, setStreamer] = useState(() => {
    try {
      return localStorage.getItem("polytour.streamer") === "true";
    } catch {
      return false;
    }
  });
  const streamerRef = useRef(streamer);
  function changeStreamer(enabled: boolean) {
    streamerRef.current = enabled;
    setStreamer(enabled);
    try {
      localStorage.setItem("polytour.streamer", String(enabled));
    } catch {
      // Keep the preference working for this session without browser storage.
    }
  }
  useEffect(() => {
    if (!streamer) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("room");
    if (/^\/rooms\//.test(url.pathname)) url.pathname = "/";
    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, [streamer]);
  const [config, setConfig] = useState<RoomConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(false);
  const entering = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Null follows the active pawn; an explicit inspection stays pinned.
  const [selected, setSelected] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpLoaded, setHelpLoaded] = useState(false);
  const [welcomeCharacterOpen, setWelcomeCharacterOpen] = useState(false);
  const welcomeCharacterLabel = useSeatCharacterLabel(0);
  const [homeSettingsTab, setHomeSettingsTab] = useState<SettingsTab | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  const [copiedWatch, setCopiedWatch] = useState(false);
  const [audienceHidden, setAudienceHidden] = useState(false);
  const {
    boardTheme,
    boardMap,
    boardZoom: zoom,
    boardViewLocked: viewLocked,
    graphics,
    tetTheme = true,
  } = useSettings();
  const lowGraphics = graphics === "low";
  const [viewResetKey, setViewResetKey] = useState(0);
  const [previewZoomAvailable, setPreviewZoomAvailable] = useState(false);
  function resetBoardView() {
    updateSettings({ boardZoom: BOARD_ZOOM.default });
    setViewResetKey((key) => key + 1);
  }
  const debug =
    import.meta.env.DEV ||
    new URLSearchParams(window.location.search).has("debug");
  const { serverState, viewState, reducedMotion } = useDirector();
  const room = useRoom(credentials, (reason) => {
    clearAllCustomGlbs();
    forgetCredentials();
    setCredentials(null);
    setWatchCode(null);
    setWatchError(null);
    setInvitationCode(null);
    setJoinCode("");
    setHomeSettingsTab(null);
    setHelpOpen(false);
    setWelcomeCharacterOpen(false);
    setConfig((current) => ({ ...current, randomnessMode: "secure" }));
    director.reset(null);
    setSelected(null);
    window.history.replaceState(null, "", window.location.pathname);
    setFormError(reason);
  });
  const lobbyGlbIds = room.lobby
    ? (Object.fromEntries(
        room.lobby.seats.map((s) => [s.seat, s.glbId ?? null]),
      ) as Partial<Record<Seat, string | null>>)
    : EMPTY_GLB_IDS;
  const lobbyCustomGlbSeats = room.lobby
    ? deviceSeats(room.lobby, room.you?.seat ?? null)
    : [];
  useEffect(() => {
    if (watchCode === null || credentials) return;
    // Only a code that passes the room-code schema ever reaches the request.
    const parsedCode = RoomCodeSchema.safeParse(watchCode);
    if (!parsedCode.success) {
      setWatchError(
        t(
          "Ce code de partie n’est pas valide.",
          "This room code is not valid.",
          "Mã phòng không hợp lệ.",
        ),
      );
      return;
    }
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(
          `/api/rooms/${encodeURIComponent(parsedCode.data)}`,
          {
            signal: controller.signal,
          },
        );
        if (response.status === 404) {
          setWatchError(
            t(
              "Cette partie n’existe pas ou a expiré.",
              "This match does not exist or has expired.",
              "Trận này không tồn tại hoặc đã hết hạn.",
            ),
          );
          return;
        }
        if (!response.ok) throw new Error("Room unavailable");
        const body = (await response.json()) as {
          lobby?: { spectators?: { enabled: boolean; count: number } };
        };
        const spectators = body.lobby?.spectators;
        if (!spectators?.enabled) {
          setWatchError(
            t(
              "Le chef de salle n’a pas ouvert l’accès spectateur.",
              "The room leader has not opened this match for watching.",
              "Chủ phòng chưa bật chế độ xem trận.",
            ),
          );
          return;
        }
        if (spectators.count >= MAX_SPECTATORS) {
          setWatchError(
            t(
              "Trop de spectateurs regardent déjà cette partie.",
              "Too many people are already watching this match.",
              "Trận này đã đủ khán giả.",
            ),
          );
          return;
        }
        director.reset(null);
        setCredentials(spectatorCredentials(parsedCode.data));
      } catch {
        if (!controller.signal.aborted)
          setWatchError(
            t(
              "Impossible d’ouvrir la partie. Réessayez.",
              "Could not open the match. Try again.",
              "Không mở được trận. Hãy thử lại.",
            ),
          );
      }
    })();
    return () => controller.abort();
  }, [watchCode, credentials]);

  useEffect(() => {
    const resetViewport = () => window.scrollTo(0, 0);
    window.addEventListener("orientationchange", resetViewport);
    window.addEventListener("resize", resetViewport);
    return () => {
      window.removeEventListener("orientationchange", resetViewport);
      window.removeEventListener("resize", resetViewport);
    };
  }, []);
  const requestLandscape = async () => {
    try {
      if (!document.fullscreenElement)
        await document.documentElement.requestFullscreen?.();
    } catch {
      // Ignore fullscreen rejection on browsers that disallow it (e.g. iOS Safari).
    }
    try {
      const orientation = screen.orientation as
        | { lock?: (mode: string) => Promise<void> }
        | undefined;
      await orientation?.lock?.("landscape");
    } catch {
      // Ignore orientation lock rejection when unsupported.
    }
  };
  const cloudflarePing = useCloudflarePing(debug, room.connection);
  const serverConfigKey = room.lobby ? JSON.stringify(room.lobby.config) : null;
  const activePosition = viewState?.players.find(
    (player) => player.seat === viewState.activeSeat,
  )?.position;
  useEffect(() => {
    if (serverConfigKey)
      setConfig(RoomConfigSchema.parse(JSON.parse(serverConfigKey) as unknown));
  }, [serverConfigKey]);
  const settingsDirty =
    serverConfigKey !== null && JSON.stringify(config) !== serverConfigKey;
  // Play opens a lobby with three bots; a code joins a friend's room instead.
  async function enter(join = false) {
    if (entering.current) return;
    const cleanName = name.trim();
    const code = (invitationCode ?? joinCode).trim().toUpperCase();
    if (!cleanName) {
      setFormError(
        t(
          "Choisissez un nom pour prendre place sur le plateau.",
          "Enter a player name.",
          "Nhập tên người chơi.",
        ),
      );
      document.getElementById("player-name")?.focus();
      return;
    }
    if (join && !RoomCodeSchema.safeParse(code).success) {
      setFormError(
        t(
          "Le code de salle contient six lettres ou chiffres.",
          "Room codes contain six letters or digits.",
          "Mã phòng gồm 6 chữ cái hoặc chữ số.",
        ),
      );
      return;
    }
    entering.current = true;
    setLoading(true);
    setFormError(null);
    try {
      const entered = await enterRoom(
        cleanName,
        join ? config : { ...config, randomnessMode: "secure" },
        join ? code : undefined,
        join ? 0 : (config.capacity ?? 4) - 1,
        join && watch,
        join && watch ? undefined : initialLooks(),
        join && watch ? undefined : initialGlbIds(),
        houseStyle,
      );
      clearAllCustomGlbs();
      try {
        localStorage.setItem("polytour-name", cleanName);
      } catch {
        // Entering a room still works when browser storage is unavailable.
      }
      director.reset(null);
      setCredentials(entered);
      setWelcomeCharacterOpen(false);
      window.history.replaceState(
        null,
        "",
        watch
          ? window.location.href
          : streamerRef.current
            ? window.location.pathname
            : `${window.location.pathname}?room=${entered.roomCode}`,
      );
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : t(
              "Impossible d’ouvrir la partie. Réessayez.",
              "Could not open the game. Try again.",
              "Không mở được trò chơi. Hãy thử lại.",
            ),
      );
    } finally {
      entering.current = false;
      setLoading(false);
    }
  }
  async function leave(): Promise<boolean> {
    const watching = credentials?.token === "";
    if (!(await room.leave())) return false;
    clearAllCustomGlbs();
    // A viewer never held a seat, so a saved seat in this tab stays.
    if (!watching) forgetCredentials();
    setCredentials(null);
    setWatchCode(null);
    setWatchError(null);
    setInvitationCode(null);
    setJoinCode("");
    setFormError(null);
    setWelcomeCharacterOpen(false);
    setConfig((current) => ({ ...current, randomnessMode: "secure" }));
    director.reset(null);
    setSelected(null);
    window.history.replaceState(null, "", window.location.pathname);
    return true;
  }
  async function copyRoom() {
    if (!credentials) return;
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/?room=${credentials.roomCode}`,
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }
  async function copyWatch() {
    if (!credentials) return;
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/?watch=${credentials.roomCode}`,
      );
      setCopiedWatch(true);
      setTimeout(() => setCopiedWatch(false), 2500);
    } catch {
      setCopiedWatch(false);
    }
  }
  const game = viewState ?? serverState;
  const isGame = credentials && game;
  const [houseStyle, setHouseStyle] =
    useState<import("../shared/protocol/index.js").HouseStyle>("auto");
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [expanded]);
  useEffect(() => {
    if (isGame) setHomeSettingsTab(null);
  }, [isGame]);
  // Room controls stay steady while a quick change awaits its answer: the
  // room hook already drops a second command until the first is answered.
  const roomOffline = room.leaving || room.connection !== "online";
  const starting = room.pendingOp === "start";
  const previewConfig: GameConfig = {
    ...config,
    gameId: "preview",
    boardRule:
      room.lobby?.boardRule ??
      (config.capacity === 6
        ? "six"
        : config.capacity === 8
          ? "eight"
          : "country"),
    economyRule: room.lobby?.economyRule ?? "reference",
    hotelPurchaseRule: room.lobby?.hotelPurchaseRule ?? "staged-hotels",
    sellBackPercent: room.lobby?.sellBackPercent ?? 100,
    worldTourRule: room.lobby?.worldTourRule ?? "free-and-own",
    fourResortRent: room.lobby?.fourResortRent ?? true,
    buildAfterBuyout: room.lobby?.buildAfterBuyout ?? true,
    tetGala: room.lobby ? room.lobby.tetGala === true : true,
    housePranks: room.lobby ? room.lobby.housePranks === true : true,
    trollChance: room.lobby ? room.lobby.trollChance === true : true,
    marketEvents: room.lobby ? room.lobby.marketEvents === true : true,
    sellBeyondDebt: room.lobby ? room.lobby.sellBeyondDebt === true : true,
    taiXiuTile: room.lobby ? room.lobby.taiXiuTile === true : true,
    roundPowerCut: room.lobby ? room.lobby.roundPowerCut === true : true,
    skillCards: room.lobby ? room.lobby.skillCards === true : true,
    activeSkills: room.lobby ? room.lobby.activeSkills === true : true,
    trollSkills: room.lobby ? room.lobby.trollSkills === true : true,
    ...(room.lobby
      ? room.lobby.trollScaleRule
        ? { trollScaleRule: room.lobby.trollScaleRule }
        : {}
      : { trollScaleRule: "50-400" as const }),
    disasterRules: room.lobby ? room.lobby.disasterRules === true : true,
    huntRules: room.lobby ? room.lobby.huntRules === true : true,
    partyRules: room.lobby ? room.lobby.partyRules === true : true,
    copiedShields: room.lobby ? room.lobby.copiedShields === true : true,
    skillTargets: room.lobby ? room.lobby.skillTargets === true : true,
    auctionRule: room.lobby ? (room.lobby.auctionRule ?? "classic") : "quick",
    chanceRule: room.lobby?.chanceRule ?? "reworked",
    resortFestivals: room.lobby ? resortFestivals(room.lobby) : false,
    escapeCard: room.lobby ? room.lobby.escapeCard === true : true,
    startLandingBonus: room.lobby
      ? room.lobby.startLandingBonus === true
      : true,
  };
  const scenery = sceneFor(
    boardTheme,
    boardMap === "vietnam",
    getBoard(game?.config ?? previewConfig).length,
  );
  const you = room.you?.seat ?? null;
  const leader = you !== null && you === room.lobby?.hostSeat;
  const leaderName = room.lobby?.seats.find(
    (entry) => entry.seat === room.lobby?.hostSeat,
  )?.name;
  const seated =
    room.lobby?.seats.filter((seat) => seat.control !== null).length ?? 0;
  return (
    <main
      ref={isGame ? keepMatchInViewport : undefined}
      onPointerDownCapture={unlockSound}
      onKeyDownCapture={unlockSound}
      data-route={
        isGame && getBoard(game.config).length > 32
          ? getBoard(game.config).length
          : undefined
      }
      data-scenery={scenery}
      className={isGame ? "game-shell" : "lobby-shell"}
      data-tet-theme={tetTheme && (lowGraphics ? "still" : "festive")}
      data-reduced-motion={reducedMotion}
    >
      {tetTheme && !isGame && <div className="tet-trim" aria-hidden="true" />}
      <StartOrderMoment />
      {isGame && (
        <button
          type="button"
          className="mobile-landscape"
          aria-label={t(
            "Plein écran paysage",
            "Landscape fullscreen",
            "Xoay ngang toàn màn hình",
          )}
          onClick={() => void requestLandscape()}
        >
          <Icon name="fullscreen" size={20} />
        </button>
      )}
      {!isGame && (
        <header className="topbar">
          <span className="brand-button">
            <Logo small={Boolean(isGame)} />
            {tetTheme && <span className="tet-seal">Tết</span>}
          </span>
          <div className="topbar-right">
            <StreamerToggle enabled={streamer} onChange={changeStreamer} />
            <button
              type="button"
              className="text-button personal-settings-trigger"
              aria-label={t("Réglages", "Settings", "Cài đặt")}
              title={t("Réglages", "Settings", "Cài đặt")}
              aria-haspopup="dialog"
              aria-expanded={homeSettingsTab !== null}
              onClick={() => setHomeSettingsTab("video")}
            >
              <Icon name="settings" size={18} />
              <span>{t("Réglages", "Settings", "Cài đặt")}</span>
            </button>
            <button
              type="button"
              className="text-button help-button"
              aria-label={t("Comment jouer", "How to play", "Cách chơi")}
              onClick={() => {
                setHelpLoaded(true);
                setHelpOpen(true);
              }}
            >
              <Icon name="book" size={18} />
              <span>{t("Comment jouer", "How to play", "Cách chơi")}</span>
            </button>
            {(credentials || invitationCode !== null || watchCode !== null) && (
              <ActionButton
                type="button"
                className="text-button"
                disabled={loading || room.leaving}
                onClick={() => void leave()}
              >
                {room.leaving
                  ? t("Départ en cours…", "Leaving…", "Đang rời…")
                  : t("Quitter", "Leave", "Rời phòng")}
              </ActionButton>
            )}
          </div>
        </header>
      )}
      {watchCode !== null && !credentials ? (
        <WatchGate message={watchError} onHome={() => void leave()} />
      ) : !credentials ? (
        <section
          className={`welcome-grid${invitationCode !== null ? " invitation-entry" : ""}`}
        >
          {invitationCode !== null ? (
            <InvitationEntry
              watch={watch}
              characterOpen={welcomeCharacterOpen}
              name={name}
              onName={setName}
              onOpenCharacter={() => setWelcomeCharacterOpen(true)}
              onJoin={() => void enter(true)}
              loading={loading}
              error={formError}
              invalid={invalidInvitation}
            />
          ) : (
            <div className="welcome-copy">
              <span className="travel-stamp">
                <Icon name="people" size={17} />
                {t(
                  "4 / 6 / 8 places · amis ou bots",
                  "4 / 6 / 8 seats · friends or bots",
                  "4 / 6 / 8 ghế · bạn bè hoặc máy",
                )}
              </span>
              <h1>{t("Nouvelle partie", "New game", "Ván mới")}</h1>
              <p className="welcome-intro">
                {tetTheme
                  ? t(
                      "Lancez les dés du Têt !",
                      "Roll for good fortune this Tết!",
                      "Gieo xúc xắc, đón lộc đầu năm!",
                    )
                  : t(
                      "Achetez. Construisez. Améliorez. Encaissez.",
                      "Buy. Build. Upgrade. Collect.",
                      "Mua đất. Xây nhà. Nâng cấp. Thu tiền.",
                    )}
              </p>
              <div className="map-choice">
                {(["vietnam", "world"] as const).map((map) => (
                  <button
                    key={map}
                    type="button"
                    aria-pressed={isVietnamBoard() === (map === "vietnam")}
                    onClick={() => updateSettings({ boardMap: map })}
                  >
                    {map === "vietnam"
                      ? "🇻🇳 Việt Nam"
                      : t("Monde", "World", "🌐 Thế giới")}
                  </button>
                ))}
              </div>
              <fieldset
                className="map-choice"
                aria-label={t("Plateau", "Board", "Bản đồ")}
              >
                {([4, 6, 8] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={loading}
                    aria-pressed={(config.capacity ?? 4) === n}
                    onClick={() => setConfig({ ...config, capacity: n })}
                  >
                    {n} {t("places", "seats", "ghế")} · {16 + 4 * n}{" "}
                    {t("cases", "tiles", "ô")}
                  </button>
                ))}
              </fieldset>
              <ThemeChoice tiles={getBoard(previewConfig).length} />
              <HouseChoice
                value={houseStyle}
                onChange={setHouseStyle}
                disabled={loading}
              />
              <div className="welcome-form">
                <div className="welcome-player-row">
                  <div className="welcome-name-col">
                    <label htmlFor="player-name">
                      {t(
                        "Votre nom de joueur",
                        "Player name",
                        "Tên người chơi",
                      )}
                    </label>
                    <input
                      id="player-name"
                      value={name}
                      maxLength={24}
                      autoComplete="nickname"
                      placeholder={t(
                        "Votre pseudo",
                        "Your nickname",
                        "Biệt danh của bạn",
                      )}
                      onChange={(event) => setName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void enter();
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    className="welcome-character-btn"
                    aria-haspopup="dialog"
                    aria-expanded={welcomeCharacterOpen}
                    disabled={loading}
                    onClick={() => setWelcomeCharacterOpen(true)}
                  >
                    <PlayerAvatar seat={0} />
                    <span className="welcome-character-meta">
                      <strong>
                        {t("Personnage", "Character", "Nhân vật")}
                      </strong>
                      <small>{welcomeCharacterLabel}</small>
                    </span>
                  </button>
                </div>
                <ActionButton
                  type="button"
                  className="button primary welcome-play"
                  disabled={loading}
                  onClick={() => void enter()}
                >
                  {loading ? (
                    <span className="spinner" />
                  ) : (
                    <Icon name="dice" size={24} />
                  )}
                  {loading
                    ? t(
                        "Préparation du salon…",
                        "Preparing the lobby…",
                        "Đang tạo phòng…",
                      )
                    : t("Jouer", "Play", "Chơi")}
                  <Icon name="arrow" />
                </ActionButton>
                <div className="join-form">
                  <label htmlFor="room-code">
                    {t(
                      "Vous avez un code ?",
                      "Have a room code?",
                      "Bạn có mã phòng?",
                    )}
                  </label>
                  <div>
                    <input
                      id="room-code"
                      className="code-input"
                      type={streamer ? "password" : "text"}
                      value={joinCode}
                      maxLength={6}
                      placeholder={streamer ? "••••••" : "ABCD23"}
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      onChange={(event) =>
                        setJoinCode(event.target.value.toUpperCase())
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void enter(true);
                      }}
                    />
                    <ActionButton
                      type="button"
                      className="button ink"
                      disabled={loading}
                      onClick={() => void enter(true)}
                    >
                      {t("Rejoindre", "Join", "Tham gia")}
                      <Icon name="arrow" size={18} />
                    </ActionButton>
                  </div>
                </div>
                {formError && (
                  <p className="error-message" role="alert">
                    {formError}
                  </p>
                )}
              </div>
            </div>
          )}
          <div className="welcome-world">
            <div
              className="welcome-board-preview"
              data-expanded={scenery === "miniature" && expanded}
            >
              {scenery === "miniature" && (
                <button
                  type="button"
                  className="mini-expand"
                  aria-expanded={expanded}
                  onClick={() => setExpanded(!expanded)}
                >
                  {expanded
                    ? t("Fermer", "Close", "Thu nhỏ")
                    : t("Agrandir", "Expand", "Phóng to")}
                </button>
              )}
              <SceneBoundary
                onError={() => setPreviewZoomAvailable(false)}
                fallback={(reason, retry) => (
                  <BoardFallback
                    recovery={<BoardRecovery reason={reason} retry={retry} />}
                    state={null}
                    config={previewConfig}
                    onSelect={setSelected}
                  />
                )}
              >
                <Suspense
                  fallback={
                    <div className="scene-loading">
                      <span className="spinner" />
                      {t(
                        "Chargement du plateau…",
                        "Loading board…",
                        "Đang tải bàn cờ…",
                      )}
                    </div>
                  }
                >
                  <BoardScene
                    key={previewConfig.boardRule}
                    previewHouse={houseStyle}
                    state={null}
                    config={previewConfig}
                    selected={null}
                    onSelect={setSelected}
                    preview
                    zoom={
                      scenery === "miniature"
                        ? zoom * (expanded ? 0.83 : 0.9)
                        : zoom
                    }
                    viewResetKey={viewResetKey}
                    viewLocked={viewLocked}
                    onWebGlAvailableChange={setPreviewZoomAvailable}
                    lowGraphics={lowGraphics}
                  />
                </Suspense>
              </SceneBoundary>
            </div>
            {invitationCode === null && (
              <div className="welcome-quick-settings">
                <div className="welcome-setup-title">
                  {t("Réglages rapides", "Quick settings", "Cài đặt nhanh")}
                </div>
                <WeatherSetting config={config} onChange={setConfig} />
                <QuickSettings config={config} onChange={setConfig} />
              </div>
            )}
          </div>
        </section>
      ) : !game ? (
        <section className="room-lobby">
          <div className="room-lobby-main">
            <div className="room-heading">
              {" "}
              <span className="travel-stamp">
                <Icon name="people" size={17} />
                {t("Salle de jeu", "Game room", "Phòng chơi")}
              </span>
              <div className="lobby-connection" role="status">
                <span className="connection-dot" data-state={room.connection} />
                {room.connection === "online"
                  ? t("Salle connectée", "Room connected", "Đã kết nối phòng")
                  : t(
                      "Connexion à votre salle…",
                      "Connecting to your room…",
                      "Đang kết nối phòng…",
                    )}
              </div>
            </div>{" "}
            <h1>{t("Joueurs", "Players", "Người chơi")}</h1>
            <p className="welcome-intro">
              {t(
                "De 2 à 8 joueurs. Vos amis prennent la place d’un bot en entrant ce code ; un joueur assis à côté de vous peut jouer sur ce PC.",
                "2 to 8 players. Friends take a bot’s seat by entering this code; someone next to you can play on this PC.",
                "2 đến 8 người. Bạn bè nhập mã này để thay máy. Người ngồi cạnh có thể chơi chung máy tính.",
              )}
            </p>
            <div className="room-code-block">
              <div>
                <span>{t("Code de la salle", "Room code", "Mã phòng")}</span>
                <strong>
                  {streamer
                    ? t("Code masqué", "Code hidden", "Đã ẩn mã")
                    : credentials.roomCode}
                </strong>
              </div>
              <button
                type="button"
                className="button secondary"
                onClick={() => void copyRoom()}
              >
                <Icon name={copied ? "check" : "copy"} />
                {copied
                  ? t("Lien copié", "Link copied", "Đã sao chép liên kết")
                  : t("Copier l’invitation", "Copy invite", "Sao chép lời mời")}
              </button>
            </div>
            <SpectatorControls
              lobby={room.lobby}
              leader={leader}
              disabled={roomOffline}
              copied={copiedWatch}
              onToggle={room.allowSpectators}
              onCopy={() => void copyWatch()}
            />
            <div className="room-scenery">
              {" "}
              <ThemeChoice tiles={getBoard(previewConfig).length} />
              {lobbyCustomGlbSeats.map((seat) => {
                const person = room.lobby?.seats.find((s) => s.seat === seat);
                return (
                  <HouseChoice
                    key={seat}
                    label={
                      lobbyCustomGlbSeats.length > 1 ? person?.name : undefined
                    }
                    seat={seat}
                    value={person?.houseStyle ?? "auto"}
                    disabled={room.pending || roomOffline}
                    onChange={(style) => {
                      if (room.houseStyle(seat, style) && seat === you)
                        setHouseStyle(style);
                    }}
                  />
                );
              })}
            </div>{" "}
            <LobbySeats
              onCharacter={room.character}
              lobby={room.lobby}
              you={you}
              leader={leader}
              disabled={roomOffline}
              pending={room.pending}
              error={room.error}
              onAddBot={room.addBot}
              onRemoveBot={room.removeBot}
              onBotDifficulty={room.botDifficulty}
              onAddLocal={room.addLocal}
              onRemoveLocal={room.removeLocal}
              onTransferHost={room.transferHost}
              onKick={room.kick}
            />
            {room.kickNotice &&
              leader &&
              room.lobby &&
              room.lobby.status === "lobby" &&
              !room.lobby.locked && (
                <div className="kick-rejoin-notice" role="status">
                  <span>
                    {t(
                      "Ce joueur peut rejoindre tant que la salle est ouverte.",
                      "That player can rejoin while the room is unlocked.",
                      "Người vừa bị kích vẫn có thể vào lại khi phòng chưa khóa.",
                    )}
                  </span>
                  <div className="kick-rejoin-actions">
                    <ActionButton
                      type="button"
                      className="button secondary kick-lock-button"
                      disabled={roomOffline || room.pending}
                      onClick={() => {
                        room.lock(true);
                      }}
                    >
                      {t("Verrouiller", "Lock room", "Khóa phòng")}
                    </ActionButton>
                    <button
                      type="button"
                      className="kick-notice-dismiss"
                      aria-label={t(
                        "Fermer l'avis",
                        "Dismiss notice",
                        "Đóng thông báo",
                      )}
                      onClick={room.dismissKickNotice}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  </div>
                </div>
              )}
            <WaitingRoom
              lobby={room.lobby}
              leader={leader}
              disabled={roomOffline}
              onAdmit={room.admit}
              onDeny={room.deny}
              onReplaceBot={room.replaceBot}
            />
            {leader && (
              <RoomLock
                locked={room.lobby?.locked ?? false}
                pending={room.pending}
                disabled={roomOffline}
                onChange={room.lock}
              />
            )}
            {leader && (
              <p className="lobby-count" role="status">
                {seated < ECONOMY.minimumPlayers
                  ? t(
                      "Il faut au moins 2 joueurs : ajoutez un bot ou invitez un ami.",
                      "At least 2 players are needed: add a bot or invite a friend.",
                      "Cần ít nhất 2 người. Hãy thêm máy hoặc mời bạn bè.",
                    )
                  : seated < (config.capacity ?? 4)
                    ? t(
                        `Partie à ${seated} joueurs. Les places libres resteront vides.`,
                        `${seated}-player game. Open seats will stay empty.`,
                        `Ván ${seated} người. Ghế trống sẽ được giữ nguyên.`,
                      )
                    : t(
                        `Partie à ${seated} joueurs.`,
                        `${seated}-player game.`,
                        `Ván ${seated} người.`,
                      )}
              </p>
            )}
            {!leader && you !== null && (
              <p className="waiting-host">
                <span className="spinner" />
                {t(
                  `En attente du démarrage par ${leaderName ?? "le chef de salle"}.`,
                  `Waiting for ${leaderName ?? "the room leader"} to start.`,
                  `Đợi ${leaderName ?? "the room leader"} bắt đầu.`,
                )}
              </p>
            )}
            {you === null && room.you && room.you.spectator && (
              <WatchBanner lobby={room.lobby} name={room.you.spectator.name} />
            )}
            {you === null && room.you && !room.you.spectator && (
              <WaitingNotice lobby={room.lobby} member={room.you.member} />
            )}
            <div className="room-actions">
              {leader && (
                <ActionButton
                  type="button"
                  className="button primary welcome-play"
                  disabledReason={
                    starting
                      ? undefined
                      : roomOffline
                        ? t(
                            "Reconnectez-vous au serveur avant de démarrer.",
                            "Reconnect to the server before starting.",
                            "Kết nối lại trước khi bắt đầu.",
                          )
                        : settingsDirty
                          ? t(
                              "Les réglages s’enregistrent à la fermeture de leur fenêtre.",
                              "Settings save when their window closes.",
                              "Cài đặt được lưu khi đóng cửa sổ.",
                            )
                          : t(
                              "Ajoutez un bot ou invitez un ami : il faut au moins 2 joueurs.",
                              "Add a bot or invite a friend: at least 2 players are needed.",
                              "Thêm máy hoặc mời bạn bè để có ít nhất 2 người.",
                            )
                  }
                  disabled={
                    roomOffline ||
                    starting ||
                    settingsDirty ||
                    seated < ECONOMY.minimumPlayers
                  }
                  onClick={() => room.start(false)}
                >
                  <Icon name="dice" />
                  {starting
                    ? t(
                        "Le plateau se prépare…",
                        "Preparing board…",
                        "Đang chuẩn bị bàn cờ…",
                      )
                    : t("Démarrer la partie", "Start game", "Bắt đầu")}
                  <Icon name="arrow" />
                </ActionButton>
              )}{" "}
              <button
                type="button"
                className="settings-trigger"
                aria-haspopup="dialog"
                aria-expanded={homeSettingsTab === "rules"}
                onClick={() => setHomeSettingsTab("rules")}
              >
                <Icon name="sliders" size={21} />
                <span className="settings-trigger-title">
                  {t("Règles de la partie", "Game rules", "Luật chơi")}
                </span>
                <span className="settings-trigger-hint">
                  {leader
                    ? t("Personnaliser", "Customize", "Tùy chỉnh")
                    : t("Consulter", "View", "Xem")}
                </span>
                <Icon name="arrow" size={17} />
              </button>
            </div>
          </div>
          <div className="room-preview">
            <SceneBoundary
              onError={() => setPreviewZoomAvailable(false)}
              fallback={(reason, retry) => (
                <BoardFallback
                  recovery={<BoardRecovery reason={reason} retry={retry} />}
                  state={null}
                  config={previewConfig}
                  onSelect={setSelected}
                />
              )}
            >
              <Suspense
                fallback={
                  <div className="scene-loading">
                    {t(
                      "Préparation du plateau…",
                      "Preparing board…",
                      "Đang chuẩn bị bàn cờ…",
                    )}
                  </div>
                }
              >
                <BoardScene
                  key={previewConfig.boardRule}
                  state={null}
                  config={previewConfig}
                  previewHouse={
                    room.lobby?.seats.find((s) => s.seat === you)?.houseStyle
                  }
                  glbIds={lobbyGlbIds}
                  customGlbSeats={lobbyCustomGlbSeats}
                  selected={null}
                  onSelect={setSelected}
                  preview
                  zoom={zoom}
                  viewResetKey={viewResetKey}
                  viewLocked={viewLocked}
                  onWebGlAvailableChange={setPreviewZoomAvailable}
                  lowGraphics={lowGraphics}
                />
              </Suspense>
            </SceneBoundary>
          </div>
        </section>
      ) : (
        <MatchView
          game={game}
          credentials={credentials}
          room={room}
          config={config}
          selected={selected ?? activePosition ?? null}
          onSelect={setSelected}
          viewResetKey={viewResetKey}
          onViewReset={resetBoardView}
          streamer={streamer}
          onStreamerChange={changeStreamer}
          copied={copied}
          copyRoom={copyRoom}
          copiedWatch={copiedWatch}
          copyWatch={copyWatch}
          onLeave={() => void leave()}
          onHelp={() => {
            setHelpLoaded(true);
            setHelpOpen(true);
          }}
          debug={debug}
          cloudflarePing={cloudflarePing}
        />
      )}
      {game?.status === "active" &&
        game.worldEvent &&
        game.config.partyEffects !== false &&
        (!game.worldEvent.midnight || (tetTheme && !lowGraphics)) &&
        !reducedMotion &&
        (game.worldEvent.kind !== "flood" ||
          game.config.vietnamEvents !== false) && (
          <PartyShow
            key={`${game.round}-${game.worldEvent.kind}`}
            game={game}
            event={game.worldEvent}
          />
        )}
      {room.reactions.map((event) => (
        <ReactionFlight
          key={event.id}
          event={event}
          reduced={reducedMotion}
          finish={room.finishReaction}
        />
      ))}
      {credentials && (room.you?.seat != null || room.you?.spectator) && (
        <RoomChat
          key={credentials.roomCode}
          lines={room.chat}
          online={room.connection === "online" && !room.leaving}
          limited={room.chatLimited}
          send={room.sendChat}
          inGame={Boolean(isGame)}
          audienceHidden={audienceHidden}
          onToggleAudience={() => setAudienceHidden((hidden) => !hidden)}
        />
      )}
      {credentials && (
        <AudienceChat lines={room.chat} hidden={audienceHidden} />
      )}
      {credentials && (
        <Suspense fallback={null}>
          <CheerBurst
            hidden={audienceHidden}
            cheers={room.cheers}
            reducedMotion={reducedMotion}
          />
        </Suspense>
      )}
      {credentials && room.you?.spectator && (
        <Suspense fallback={null}>
          <SpectatorBar
            onCheer={room.cheer}
            online={room.connection === "online"}
          />
        </Suspense>
      )}
      {credentials &&
        !room.you?.spectator &&
        (room.lobby?.spectators?.count ?? 0) > 0 && (
          <div className="audience-count" role="status">
            {t("Spectateurs", "Viewers", "Khán giả")}:{" "}
            {room.lobby?.spectators?.count}
          </div>
        )}
      {room.error && (
        <div className="network-error" role="alert">
          <span>{room.error}</span>
          {room.connection !== "online" && (
            <ActionButton
              type="button"
              className="text-button"
              onClick={room.reconnect}
              disabled={room.leaving}
              disabledReason={t(
                "Vous quittez la salle. Veuillez patienter.",
                "You are leaving the room. Please wait.",
                "Đang rời phòng. Vui lòng đợi.",
              )}
            >
              {t("Reconnecter", "Reconnect", "Kết nối lại")}
            </ActionButton>
          )}
          <button
            type="button"
            className="icon-button"
            aria-label={t(
              "Fermer le message",
              "Dismiss message",
              "Đóng thông báo",
            )}
            onClick={room.clearError}
          >
            <Icon name="close" size={18} />
          </button>
        </div>
      )}
      {helpLoaded && (
        <Suspense fallback={null}>
          <HelpDialog
            open={helpOpen}
            onClose={() => setHelpOpen(false)}
            mode={config.randomnessMode}
            config={game?.config ?? previewConfig}
          />
        </Suspense>
      )}
      {!credentials && welcomeCharacterOpen && (
        <SceneBoundary
          fallback={
            <WelcomeCharacterErrorFallback
              onClose={() => setWelcomeCharacterOpen(false)}
            />
          }
        >
          <Suspense fallback={null}>
            <WelcomeCharacterDialog
              open={welcomeCharacterOpen}
              onClose={() => setWelcomeCharacterOpen(false)}
            />
          </Suspense>
        </SceneBoundary>
      )}
      {!isGame && homeSettingsTab !== null && (
        <PauseMenu
          game={null}
          initialSettingsTab={homeSettingsTab}
          mySeats={[]}
          blocked={false}
          solo={false}
          onRequestPause={() => {}}
          onVote={() => {}}
          onResume={() => {}}
          error={null}
          onClose={() => setHomeSettingsTab(null)}
          onLeave={() => {}}
          onViewReset={resetBoardView}
          zoomAvailable={previewZoomAvailable}
          streamer={streamer}
          onStreamerChange={changeStreamer}
          debugAvailable={debug}
          connection={room.connection}
          ping={cloudflarePing}
          roomDebug={credentials ? room.roomDebug : null}
          ownSeat={room.you?.seat ?? null}
          onDebugActiveChange={room.setDebugActive}
          bank={null}
          rules={
            room.lobby
              ? {
                  config,
                  disabled: !leader || roomOffline,
                  onChange: setConfig,
                  save: leader
                    ? {
                        dirty: settingsDirty,
                        onSave: () => room.settings(config),
                      }
                    : undefined,
                }
              : null
          }
        />
      )}
      {!isGame && (
        <footer className="lobby-footer">
          <span className="lobby-credit">
            <span>
              {t(
                "Crée par Poli & GJJS",
                "Made by Poli & GJJS",
                "Tác giả Poli & GJJS",
              )}
            </span>
            {debug && (
              <>
                <span aria-hidden="true">-</span>
                <NetworkStatus
                  className="lobby-network"
                  ping={cloudflarePing}
                  onClick={() => setHomeSettingsTab("debug")}
                />
              </>
            )}
          </span>
          <a
            href="https://github.com/Rusutsu-Studios/Polytour/"
            target="_blank"
            rel="noopener"
          >
            {t("Voir sur GitHub", "View on GitHub", "Xem trên GitHub")}
          </a>
          <Changelog />
        </footer>
      )}
    </main>
  );
}
export default App;
