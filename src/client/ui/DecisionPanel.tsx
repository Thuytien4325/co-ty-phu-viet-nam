import { motion } from "motion/react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CHANCE_AMOUNTS,
  getBoard,
  ruleEconomy,
} from "../../shared/board/index.js";
import type { BuildLevel } from "../../shared/board/types.js";
import {
  type Action,
  actionCost,
  arrivalSalary,
  buyoutPriceAt,
  cashRankedOpponent,
  championshipCost,
  economyRule,
  type GameEvent,
  getProperty,
  legalActions,
  maxBuildLevel,
  nextChampionship,
  type PublicState,
  previewPropertyRent,
  propertyRefund,
  propertyRent,
  rentCardPayment,
  type Seat,
  skillCooldownRemaining,
  travelSalary,
} from "../../shared/engine/index.js";
import type { RandomnessStatus } from "../../shared/protocol/index.js";
import { director, useDirector } from "../director/director.js";
import { isVietnamBoard, translate as t, useLocale } from "../i18n.js";
import { soundTick } from "../sound.js";
import ActionButton from "./ActionButton.js";
import {
  levelName,
  money,
  PLAYER_COLORS,
  TILE_ICONS,
  tileColor,
  tileName,
  tilePrice,
} from "./board-display.js";
import {
  type BoardPickAction,
  boardPickActions,
  isBoardPick,
} from "./board-pick.js";
import CardArt from "./CardArt.js";
import CityIllustration from "./CityIllustration.js";
import { cardName, describeChanceCard } from "./chance-display.js";
import Icon from "./Icon.js";
import { BankOffer, WorldNotice } from "./Market.js";
import { NoticeArt } from "./Notice.js";
import RollButton from "./RollButton.js";
import { SkillButton } from "./SkillButton.js";
import "./DecisionPanel.css";

import { suggestSale } from "./suggest-sale.js";
export type DecisionPanelProps = {
  saleTiles?: readonly number[];
  onSaleTiles?: (tiles: readonly number[]) => void;
  state: PublicState;
  /** The seat this screen acts for now; null for someone watching. */
  seat: Seat | null;
  /** Names the deciding player when several people share this screen. */
  playerName?: string;
  act: (action: Action, power?: number) => void;
  blocked: boolean;
  randomness: RandomnessStatus | null;
  selected: number | null;
  onSelect: (tile: number) => void;
  obscured?: boolean;
  picked: number | null;
  onPick: (tile: number) => void;
};
type ConstructionAction = Extract<Action, { type: "Buy" | "Build" }>;
type DestinationAction = Extract<Action, { tile: number }>;
const COPY = {
  auction: ["Enchères", "", "Auction", ""],
  roll: ["À vous de jouer !", "", "Your turn", ""],
  buy: ["Acheter cette ville", "", "Buy this city", ""],
  build: ["Construire", "", "Build", ""],
  buyout: ["Racheter cette ville", "", "Buy out this city", ""],
  sell: [
    "Une dette à régler",
    "Choisissez une propriété à vendre pour payer votre dette.",
    "Settle your debt",
    "Choose a property to sell and raise cash for your debt.",
  ],
  island: ["Quitter l’île", "", "Leave the Island", ""],
  travel: [
    "Choisissez votre destination",
    "Cliquez une case en surbrillance ou utilisez la liste.",
    "Choose a destination",
    "Click a highlighted space or use the list.",
  ],
  host: [
    "Championnat",
    "Cliquez l’une de vos villes en surbrillance ou utilisez la liste.",
    "Championship",
    "Click one of your highlighted cities or use the list.",
  ],
  "card-target": [
    "Choisir une ville",
    "Choisissez la ville qui recevra l’effet de votre carte.",
    "Choose a city",
    "Choose the city to receive your card’s effect.",
  ],
  "rent-card": [
    "Régler le loyer",
    "Utilisez une carte de protection ou payez le loyer.",
    "Pay rent",
    "Use a protection card or pay the rent.",
  ],
  "tai-xiu": [
    "Tài Xỉu",
    "Choisissez Grand (11-17) ou Petit (4-10) pour tenter de doubler votre mise.",
    "Over / Under",
    "Pick Over (11-17) or Under (4-10) to double your bet (triples lose).",
  ],
} as const;
/** What the chosen city will receive, for each card that asks for one. */
function cardTargetCopy(
  state: PublicState,
  card: Extract<
    NonNullable<PublicState["pending"]>,
    { kind: "card-target" }
  >["card"],
  seat: Seat,
): string {
  const opponent = (most: boolean) =>
    state.players.find(
      (player) => player.seat === cashRankedOpponent(state, seat, most),
    )?.name ?? t("un adversaire", "an opponent", "một đối thủ");
  switch (card) {
    case "Dog Chase":
    case "Cash on Delivery":
    case "Raise Road":
    case "Land Tour":
    case "Film Crew":
      return describeChanceCard(card, state.config).short;
    case "Contractor":
      return t(
        "Choisissez votre ville qui recevra un niveau de construction offert.",
        "Choose one of your cities to receive a free building level.",
        "Chọn thành phố của bạn để nâng cấp.",
      );
    case "Patron":
      return t(
        `Choisissez votre ville qui gagnera un niveau, payé par ${opponent(true)}.`,
        `Choose your city to gain a level, paid for by ${opponent(true)}.`,
        `Chọn thành phố để nâng một cấp do ${opponent(true)} chi trả.`,
      );
    case "Power Cut":
      return state.config.roundPowerCut
        ? t(
            `Choisissez la ville adverse privée de loyer pendant ${CHANCE_AMOUNTS.powerCutLaps} manches ou ${CHANCE_AMOUNTS.powerCutLaps} passages de son propriétaire par le Départ (selon la première échéance).`,
            `Choose the opponent’s city that earns no rent for ${CHANCE_AMOUNTS.powerCutLaps} rounds or until its owner passes Start ${CHANCE_AMOUNTS.powerCutLaps} times (whichever comes first).`,
            `Chọn thành phố đối thủ để cúp điện tối đa ${CHANCE_AMOUNTS.powerCutLaps} vòng bàn hoặc đến khi chủ qua Xuất phát ${CHANCE_AMOUNTS.powerCutLaps} lần (tùy điều kiện nào đến trước).`,
          )
        : t(
            `Choisissez la ville adverse privée de loyer pendant ${CHANCE_AMOUNTS.powerCutLaps} tours de son propriétaire.`,
            `Choose the opponent’s city that earns no rent for its owner’s next ${CHANCE_AMOUNTS.powerCutLaps} laps.`,
            `Chọn thành phố đối thủ để ngừng thu tiền thuê trong ${CHANCE_AMOUNTS.powerCutLaps} vòng của chủ sở hữu.`,
          );
    case "Forced Sale":
      return t(
        "Choisissez la propriété adverse à vendre. Son propriétaire est remboursé ; un hôtel perd seulement un niveau.",
        "Choose the opponent’s property to sell. Its owner is refunded; a Hotel only loses one level.",
        "Chọn tài sản của đối thủ để bán.",
      );
    case "Shield":
      return t(
        "Choisissez la propriété que le bouclier protégera de la prochaine attaque.",
        "Choose the property the shield will guard against the next attack.",
        "Chọn tài sản cần bảo vệ bằng lá chắn.",
      );
    case "Gift":
      return t(
        `Choisissez la ville que vous offrez à ${opponent(false)}.`,
        `Choose the city you give to ${opponent(false)}.`,
        `Chọn thành phố tặng cho ${opponent(false)}.`,
      );
    case "Earthquake":
    case "Land Swap":
      return t(
        "Choisissez la ville adverse qui perdra un niveau de construction.",
        "Choose the opponent’s city that will lose a building level.",
        "Chọn thành phố của đối thủ để hạ cấp.",
      );
  }
}
function decisionCopy(kind: keyof typeof COPY): readonly [string, string] {
  if (kind === "tai-xiu")
    return [
      t("Grand ou petit", "Over / Under", "Tài Xỉu"),
      t(
        "Un triple fait perdre les deux camps.",
        "Triples lose on both sides.",
        "Chọn mức cược và cửa. Ba viên giống nhau thì cả hai cửa đều thua.",
      ),
    ];
  if (kind === "auction")
    return [t("Enchères", "Property auction", "Đấu giá đất"), ""];
  const [frTitle, frDescription, enTitle, enDescription] = COPY[kind];
  return [t(frTitle, enTitle), t(frDescription, enDescription)];
}
/**
 * A forced sale whose debt is already covered: the seller carries on by
 * choice, so they decide when the phase ends.
 */
function settledSale(state: PublicState): boolean {
  const pending = state.pending;
  return (
    state.config.sellBeyondDebt === true &&
    pending?.kind === "sell" &&
    (state.players.find((player) => player.seat === pending.seat)?.cash ?? 0) >=
      0
  );
}
function actionKey(action: Action): string {
  return `${action.type}:${"level" in action ? action.level : "tile" in action ? action.tile : "card" in action ? action.card : action.type === "UseSkill" ? (action.target ?? "") : "side" in action ? `${action.side}:${action.amount}` : ""}`;
}
function actionLabel(action: Action, state: PublicState): string {
  switch (action.type) {
    case "Buy":
    case "Build":
      return `${levelName(action.level)} · ${money(actionCost(state, action))}`;
    case "Hunt":
      return "Truy nã";
    case "Deposit":
      return t("Épargner", "Save", "Gửi tiết kiệm");
    case "Borrow":
      return t("Emprunter", "Borrow", "Vay nhanh");
    case "UseSkill":
      return t("Utiliser la carte", "Use skill card", "Dùng thẻ kỹ năng");
    case "Bid":
      return t("Enchérir", "Bid", "Trả giá");
    case "Roll":
      return t("Lancer les dés", "Roll the dice", "Gieo xúc xắc");
    case "PlayTaiXiu":
      return `${
        action.side === "tai"
          ? t("Grand (11-17)", "Over (11-17)", "Tài (11-17)")
          : t("Petit (4-10)", "Under (4-10)", "Xỉu (4-10)")
      } · ${money(action.amount)}`;
    case "RequestPause":
      return t("Demander une pause", "Request pause", "Xin tạm dừng");
    case "VotePause":
      return action.accept
        ? t("Accepter la pause", "Accept pause", "Đồng ý tạm dừng")
        : t("Refuser la pause", "Decline pause", "Từ chối tạm dừng");
    case "ResumeGame":
      return t("Reprendre la partie", "Resume game", "Chơi tiếp");
    case "PayIsland":
      return t(
        `Payer la traversée · ${money(actionCost(state, action))}`,
        `Pay the fare · ${money(actionCost(state, action))}`,
        isVietnamBoard()
          ? `Bảo lãnh · ${money(actionCost(state, action))}`
          : `Trả vé · ${money(actionCost(state, action))}`,
      );
    case "UseEscapeCard":
      return t(
        "Utiliser la carte d’évasion",
        "Use the escape card",
        isVietnamBoard() ? "Dùng thẻ ra tù" : "Dùng thẻ thoát đảo",
      );
    case "Buyout":
      return t(
        `Racheter · ${money(actionCost(state, action))}`,
        `Buy out · ${money(actionCost(state, action))}`,
        `Mua lại · ${money(actionCost(state, action))}`,
      );
    case "Travel":
      return t("Voyager ici", "Travel here", "Đến đây");
    case "ChooseHost": {
      const cost = actionCost(state, action);
      return state.championshipHost?.tile === action.tile
        ? t(
            "Renouveler le championnat",
            "Renew the championship",
            isVietnamBoard() ? "Gia hạn Concert" : "Gia hạn giải đấu",
          )
        : cost > 0
          ? t(
              `Organiser le championnat · ${money(cost)}`,
              `Host the championship · ${money(cost)}`,
              isVietnamBoard()
                ? `Tổ chức Concert · ${money(cost)}`
                : `Đăng cai giải đấu · ${money(cost)}`,
            )
          : t(
              "Organiser le championnat",
              "Host the championship",
              isVietnamBoard() ? "Tổ chức Concert" : "Đăng cai giải đấu",
            );
    }
    case "ChooseTarget":
      if (state.pending?.kind === "card-target") {
        const pending = state.pending;
        if (pending.card === "Land Swap" && pending.sourceTile !== undefined)
          return t(
            `Échanger ${tileName(pending.sourceTile, state.config)} contre ${tileName(action.tile, state.config)}`,
            `Swap ${tileName(pending.sourceTile, state.config)} for ${tileName(action.tile, state.config)}`,
            `Đổi ${tileName(pending.sourceTile, state.config)} lấy ${tileName(action.tile, state.config)}`,
          );
        const city = tileName(action.tile, state.config);
        if (
          pending.card === "Dog Chase" ||
          pending.card === "Cash on Delivery"
        ) {
          if (getProperty(state, action.tile)?.shielded)
            return (
              t("Briser le bouclier", "Break shield", "Phá khiên") +
              " · " +
              city
            );
          return (
            (pending.card === "Dog Chase"
              ? t("Lâcher le chien", "Release dog", "Thả chó")
              : t("Envoyer le colis", "Send parcel", "Gửi đơn COD")) +
            " · " +
            city
          );
        }
        if (pending.card === "Raise Road")
          return t(
            `Barrer la route à ${city}`,
            `Block ${city}`,
            `Nâng đường tại ${city}`,
          );
        if (pending.card === "Land Tour")
          return t(`Aller à ${city}`, `Visit ${city}`, `Đến ${city}`);
        if (pending.card === "Film Crew")
          return (
            city +
            " · +" +
            money(50000 + 30000 * (getProperty(state, action.tile)?.level ?? 0))
          );
        if (pending.card === "Forced Sale")
          return t(
            `Forcer la vente de ${city}`,
            `Force the sale of ${city}`,
            `Buộc bán ${city}`,
          );
        if (pending.card === "Shield")
          return t(`Protéger ${city}`, `Protect ${city}`, `Bảo vệ ${city}`);
        if (pending.card === "Gift")
          return t(`Offrir ${city}`, `Give ${city}`, `Tặng ${city}`);
        if (pending.card === "Contractor" || pending.card === "Patron")
          return t(
            `Offrir un niveau à ${tileName(action.tile, state.config)}`,
            `Add a level to ${tileName(action.tile, state.config)}`,
            `Nâng cấp ${tileName(action.tile, state.config)}`,
          );
        if (pending.card === "Earthquake")
          return t(
            `Retirer un niveau à ${tileName(action.tile, state.config)}`,
            `Remove a level from ${tileName(action.tile, state.config)}`,
            `Hạ cấp ${tileName(action.tile, state.config)}`,
          );
        if (pending.card === "Power Cut")
          return t(
            `Couper le courant à ${tileName(action.tile, state.config)}`,
            `Cut the power in ${tileName(action.tile, state.config)}`,
            `Cắt điện tại ${tileName(action.tile, state.config)}`,
          );
      }
      return t("Choisir cette ville", "Choose this city", "Chọn thành phố này");
    case "Sell":
      return t(
        "Vendre cette propriété",
        "Sell this property",
        "Bán bất động sản này",
      );
    case "UseRentCard":
      return cardName(action.card);
    case "DeclareBankruptcy":
      return t("Déclarer faillite", "Declare bankruptcy", "Tuyên bố phá sản");
    case "Decline":
      return state.pending?.kind === "sell"
        ? settledSale(state)
          ? t("Terminer les ventes", "Finish selling", "Bán xong")
          : t("Déclarer faillite", "Declare bankruptcy", "Tuyên bố phá sản")
        : state.pending?.kind === "rent-card"
          ? t(
              `Payer le loyer · ${money(rentCardPayment(state.pending.amount, null))}`,
              `Pay rent · ${money(rentCardPayment(state.pending.amount, null))}`,
              `Trả tiền thuê · ${money(rentCardPayment(state.pending.amount, null))}`,
            )
          : t("Passer", "Pass", "Bỏ qua");
  }
}
function pickConfirmLabel(action: BoardPickAction, state: PublicState): string {
  switch (action.type) {
    case "Travel":
      return t(
        `Voyager à ${tileName(action.tile, state.config)} · ${money(actionCost(state, action))}`,
        `Travel to ${tileName(action.tile, state.config)} · ${money(actionCost(state, action))}`,
        `Đến ${tileName(action.tile, state.config)} · ${money(actionCost(state, action))}`,
      );
    case "ChooseHost": {
      const fee = championshipCost(state, action.tile);
      const verb =
        state.championshipHost?.tile === action.tile
          ? t(
              "Renouveler le championnat",
              "Renew the Championship",
              isVietnamBoard() ? "Gia hạn Concert" : "Gia hạn giải đấu",
            )
          : t(
              "Organiser le championnat",
              "Host the Championship",
              isVietnamBoard() ? "Tổ chức Concert" : "Đăng cai giải đấu",
            );
      return `${verb} · ${fee > 0 ? money(fee) : t("gratuit", "free", "miễn phí")}`;
    }
    case "ChooseTarget":
      return actionLabel(action, state);
  }
}
/** One line describing what the clicked space means for this decision. */
function pickDetail(action: BoardPickAction, state: PublicState): string {
  const tile = action.tile;
  const property = getProperty(state, tile);
  const owner =
    property?.owner != null
      ? state.players.find((player) => player.seat === property.owner)
      : undefined;
  const resort = getBoard(state.config)[tile].kind === "resort";
  if (action.type === "ChooseHost") {
    const championship = nextChampionship(state, tile);
    const multiplier = championship.multiplier;
    const hosted = propertyRent(
      { ...state, championshipHost: championship },
      tile,
    );
    return t(
      `Loyer ${money(propertyRent(state, tile))} → ${money(hosted)} · ×${multiplier}`,
      `Rent ${money(propertyRent(state, tile))} → ${money(hosted)} · ×${multiplier}`,
      `Tiền thuê ${money(propertyRent(state, tile))} → ${money(hosted)} · ×${multiplier}`,
    );
  }
  if (action.type === "ChooseTarget")
    return owner
      ? `${owner.name} · ${levelName(property?.level ?? 0)}`
      : levelName(property?.level ?? 0);
  if (getBoard(state.config)[tile].kind === "start")
    // Arriving on Start is a landing, so it collects the landing rate.
    return t(
      `Salaire de ${money(arrivalSalary(state.config))} à l’arrivée`,
      `Collect ${money(arrivalSalary(state.config))} on arrival`,
      `Nhận ${money(arrivalSalary(state.config))} khi đến`,
    );
  if (owner)
    return resort
      ? t(
          `Votre plage · loyer ${money(propertyRent(state, tile))}`,
          `Your beach · rent ${money(propertyRent(state, tile))}`,
          `Biển của bạn · thuê ${money(propertyRent(state, tile))}`,
        )
      : t(
          `Votre ville · ${levelName(property?.level ?? 0)} · construire`,
          `Your city · ${levelName(property?.level ?? 0)} · build`,
          `Thành phố của bạn · ${levelName(property?.level ?? 0)} · xây`,
        );
  return resort
    ? t(
        `Plage libre · ${money(tilePrice(tile, state) ?? 0)}`,
        `Unowned beach · ${money(tilePrice(tile, state) ?? 0)}`,
        `Biển chưa có chủ · ${money(tilePrice(tile, state) ?? 0)}`,
      )
    : t(
        `Ville libre · terrain ${money(tilePrice(tile, state) ?? 0)}`,
        `Unowned city · land ${money(tilePrice(tile, state) ?? 0)}`,
        `Thành phố trống · đất ${money(tilePrice(tile, state) ?? 0)}`,
      );
}
function confirmLabel(action: Action, state: PublicState): string {
  switch (action.type) {
    case "Buy":
      return t(
        `Acheter · ${money(actionCost(state, action))}`,
        `Buy · ${money(actionCost(state, action))}`,
        `Mua · ${money(actionCost(state, action))}`,
      );
    case "Build":
      return t(
        `Construire · ${money(actionCost(state, action))}`,
        `Build · ${money(actionCost(state, action))}`,
        `Xây · ${money(actionCost(state, action))}`,
      );
    case "Buyout":
      return t(
        `Confirmer le rachat · ${money(actionCost(state, action))}`,
        `Confirm buyout · ${money(actionCost(state, action))}`,
        `Xác nhận mua lại · ${money(actionCost(state, action))}`,
      );
    case "Sell":
      return t(
        `Vendre · ${money(propertyRefund(state, action.tile))}`,
        `Sell · ${money(propertyRefund(state, action.tile))}`,
        `Bán · ${money(propertyRefund(state, action.tile))}`,
      );
    case "Travel":
      return t(
        `Voyager ici · ${money(actionCost(state, action))}`,
        `Travel here · ${money(actionCost(state, action))}`,
        `Đến đây · ${money(actionCost(state, action))}`,
      );
    case "DeclareBankruptcy":
    case "Decline":
      return settledSale(state)
        ? t("Terminer les ventes", "Finish selling", "Bán xong")
        : t("Confirmer la faillite", "Confirm bankruptcy", "Xác nhận phá sản");
    default:
      return actionLabel(action, state);
  }
}

function TaiXiuDie({ value }: { value: number }) {
  const pips: Record<number, readonly [number, number][]> = {
    1: [[16, 16]],
    2: [
      [10, 10],
      [22, 22],
    ],
    3: [
      [10, 10],
      [16, 16],
      [22, 22],
    ],
    4: [
      [10, 10],
      [22, 10],
      [10, 22],
      [22, 22],
    ],
    5: [
      [10, 10],
      [22, 10],
      [16, 16],
      [10, 22],
      [22, 22],
    ],
    6: [
      [10, 9],
      [22, 9],
      [10, 16],
      [22, 16],
      [10, 23],
      [22, 23],
    ],
  };
  return (
    <svg className="taixiu-die-svg" viewBox="0 0 32 32" aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="6"
        fill="#fffaf0"
        stroke="#d4c5a9"
        strokeWidth="2"
      />
      {(pips[value] ?? pips[1]).map(([cx, cy]) => (
        <circle
          key={`${cx}:${cy}`}
          cx={cx}
          cy={cy}
          r="2.4"
          fill={value === 1 ? "#dc2626" : "#1e293b"}
        />
      ))}
    </svg>
  );
}

type TaiResult = Extract<GameEvent, { type: "TaiXiuRolled" }>;
type RollInfo = Pick<TaiResult, "side" | "amount" | "won" | "dice">;
function TaiWheel({ last, spin }: { last?: RollInfo; spin: boolean }) {
  const { reducedMotion } = useDirector();
  const dice = last?.dice;
  const total = dice ? dice[0] + dice[1] + dice[2] : 0;
  const triple = dice && dice[0] === dice[1] && dice[1] === dice[2];
  const outcome = triple
    ? t("Triple", "Triple", "Bão")
    : total >= 11
      ? t("Grand", "Over", "Tài")
      : t("Petit", "Under", "Xỉu");
  const angle = total >= 11 ? 345 : 315;
  return (
    <div className="taixiu-wheel-stage" data-spin={spin && !reducedMotion}>
      {!triple && <span className="taixiu-pointer" aria-hidden="true" />}
      <motion.div
        className="taixiu-wheel-ring"
        initial={spin && !reducedMotion ? { rotate: angle - 720 } : false}
        animate={{ rotate: angle }}
        transition={{
          duration: spin && !reducedMotion ? 0.72 : 0,
          ease: "easeOut",
        }}
      />
      <div className="taixiu-wheel-core">
        <div className="taixiu-dice-row">
          <TaiXiuDie value={dice?.[0] ?? 4} />
          <TaiXiuDie value={dice?.[1] ?? 5} />
          <TaiXiuDie value={dice?.[2] ?? 6} />
        </div>
        <span className="taixiu-result-text">
          {last
            ? outcome + " · " + total
            : t("Grand / Petit", "Over / Under", "Tài / Xỉu")}
        </span>
        {last && (
          <span className="taixiu-result-text" data-won={last.won}>
            {last.won ? "+" : "-"}
            {money(last.amount)}
          </span>
        )}
      </div>
    </div>
  );
}
function useTaiResult() {
  const [result, setResult] = useState<TaiResult | null>(null);
  useEffect(() => {
    let finish: (() => void) | undefined;
    function clear() {
      finish?.();
    }
    const off = director.registerPresenter({
      snap: clear,
      cancel: clear,
      async animate(event, ctx) {
        if (event.type !== "TaiXiuRolled" || ctx.playbackRate > 1) return;
        setResult(event);
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(clear, 1600);
          finish = () => {
            window.clearTimeout(timer);
            finish = undefined;
            setResult(null);
            resolve();
          };
        });
      },
    });
    return () => {
      off();
      clear();
    };
  }, []);
  return result;
}
export default function DecisionPanel({
  state,
  seat: viewer,
  saleTiles = [],
  onSaleTiles,
  playerName,
  act,
  blocked,
  randomness,
  selected,
  onSelect,
  obscured = false,
  picked,
  onPick,
}: DecisionPanelProps) {
  const { t } = useLocale();
  const { busy, reducedMotion, viewState } = useDirector();
  const [now, setNow] = useState(Date.now());
  const [selection, setSelection] = useState<{
    decision: string;
    action: string;
    pending: PublicState["pending"];
    tile: number | null;
  } | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const taiResult = useTaiResult();
  const [taiXiuBet, setTaiXiuBet] = useState<number | null>(null);
  const [taiXiuSide, setTaiXiuSide] = useState<"tai" | "xiu">("tai");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const resumeRef = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const obscuredRef = useRef(obscured);
  obscuredRef.current = obscured;
  const pending = state.pending;
  const decisionSeat = pending?.seat ?? state.activeSeat;
  // Previews take the deciding player's view for someone only watching.
  const seat = viewer ?? decisionSeat;
  const active = state.players.find((player) => player.seat === decisionSeat);
  const ownTurn =
    viewer !== null &&
    decisionSeat === viewer &&
    !active?.bankrupt &&
    state.status === "active";
  const named = (text: string) =>
    playerName ? `${playerName} · ${text}` : text;
  // The debt is covered and the sale stayed open: the panel stops pressing.
  const saleSettled = settledSale(state);
  const rngBusy = randomness !== null && randomness.status !== "resolved";
  const decisionKey = `${pending?.kind ?? "roll"}:${decisionSeat}:${pending?.deadline ?? 0}:${pending && "tile" in pending ? pending.tile : ""}`;
  const actions = ownTurn
    ? legalActions(state, seat).filter((a) => a.type !== "Hunt")
    : [];
  const constructions = actions.filter(
    (action): action is ConstructionAction =>
      action.type === "Buy" || action.type === "Build",
  );
  const destinations = actions.filter(
    (action): action is DestinationAction => "tile" in action,
  );
  const freeRoll = actions.find((action) => action.type === "Roll");
  const islandChoices: readonly Action[] = [
    { type: "Roll" },
    { type: "PayIsland" },
    { type: "UseEscapeCard" },
  ];
  const boardPick = ownTurn && isBoardPick(state);
  const pickActions = boardPick ? boardPickActions(state, seat) : [];
  const pickedAction = pickActions.find((action) => action.tile === picked);
  const destinationChoice =
    destinations.find((action) => action.tile === selected) ??
    (pending?.kind === "sell" ? undefined : destinations[0]);
  const choices = constructions.length
    ? constructions
    : destinations.length
      ? destinations
      : actions.filter((action) => action.type !== "Decline");
  const fallbackChoice =
    pending?.kind === "travel" && freeRoll
      ? freeRoll
      : (destinationChoice ?? choices[0]);
  const selectedAction =
    pending?.kind === "sell"
      ? selection?.pending === pending &&
        selection.action === "DeclareBankruptcy:" &&
        selection.tile === selected
        ? actions.find((action) => action.type === "DeclareBankruptcy")
        : destinationChoice
      : selection?.decision === decisionKey
        ? (actions.find((action) => actionKey(action) === selection.action) ??
          fallbackChoice)
        : fallbackChoice;
  const decline = actions.find((action) => action.type === "Decline");
  const saleExit = saleSettled
    ? decline
    : actions.find((a) => a.type === "DeclareBankruptcy");
  const decisionTile =
    pending && "tile" in pending
      ? pending.tile
      : selectedAction && "tile" in selectedAction
        ? selectedAction.tile
        : undefined;
  const property =
    decisionTile !== undefined ? getProperty(state, decisionTile) : undefined;
  const resort =
    decisionTile !== undefined &&
    getBoard(state.config)[decisionTile].kind === "resort";
  const owner =
    property?.owner != null
      ? state.players.find((player) => player.seat === property.owner)
      : undefined;
  const construction = pending?.kind === "buy" || pending?.kind === "build";
  const selectedLevel =
    selectedAction && "level" in selectedAction
      ? selectedAction.level
      : (property?.level ?? 0);
  const hosting = selectedAction?.type === "ChooseHost";
  const rent =
    decisionTile === undefined
      ? null
      : construction || selectedAction?.type === "Buyout"
        ? previewPropertyRent(state, decisionTile, seat, selectedLevel)
        : hosting
          ? propertyRent(
              {
                ...state,
                championshipHost: nextChampionship(state, decisionTile),
              },
              decisionTile,
            )
          : propertyRent(state, decisionTile);
  const cost = selectedAction
    ? pending?.kind === "rent-card"
      ? rentCardPayment(
          pending.amount,
          selectedAction.type === "UseRentCard" ? selectedAction.card : null,
        )
      : actionCost(state, selectedAction)
    : 0;
  const refund =
    selectedAction?.type === "Sell"
      ? saleTiles.length
        ? saleTiles.reduce((sum, tile) => sum + propertyRefund(state, tile), 0)
        : propertyRefund(state, selectedAction.tile)
      : null;
  // A flight past Start collects the salary on the way.
  const salary =
    selectedAction?.type === "Travel"
      ? travelSalary(state, seat, selectedAction.tile)
      : 0;
  const projectedCash =
    active &&
    selectedAction &&
    ([
      "Buy",
      "Build",
      "Buyout",
      "PayIsland",
      "Travel",
      "Sell",
      "ChooseHost",
    ].includes(selectedAction.type) ||
      pending?.kind === "rent-card")
      ? active.cash + (refund ?? salary - cost)
      : null;
  // Every level up to the hotel is shown; the ones this player cannot take
  // now stay visible but locked, so the hotel reads as "not yet".
  const constructionKind = pending?.kind === "buy" ? "Buy" : ("Build" as const);
  // The same cap legalActions applies; levels within it lack only cash.
  const ruleCap =
    pending?.kind === "buy" || pending?.kind === "build"
      ? state.config.hotelPurchaseRule === "staged-hotels"
        ? Math.min(
            pending.maxLevel,
            maxBuildLevel(state, seat, pending.tile, pending.kind === "buy"),
          )
        : pending.maxLevel
      : 0;
  const levelSteps: { action: ConstructionAction; legal: boolean }[] = [];
  if (construction && !resort && pending && "tile" in pending) {
    const first =
      pending.kind === "buy"
        ? 0
        : (getProperty(state, pending.tile)?.level ?? 0) + 1;
    const last = Math.min(
      ruleEconomy(economyRule(state.config)).topLevel,
      Math.max(4, ruleCap),
    );
    for (let level = first; level <= last; level++) {
      const legal = constructions.find((action) => action.level === level);
      levelSteps.push({
        action: legal ?? {
          type: constructionKind,
          level: level as BuildLevel,
        },
        legal: Boolean(legal),
      });
    }
  }
  const unavailableReason = blocked
    ? t(
        "Attendez la fin de l’action ou la reconnexion au serveur.",
        "Wait for the current action to finish or for the server to reconnect.",
        "Chờ hành động hiện tại hoàn tất.",
      )
    : t(
        "Choisissez une propriété en surbrillance sur le plateau.",
        "Choose a highlighted property on the board.",
        "Chọn tài sản đang sáng trên bàn cờ.",
      );
  const lockedReason = (level: BuildLevel) =>
    level <= ruleCap
      ? t("Pas assez d’argent", "Not enough cash", "Thiếu tiền mặt")
      : level === 4 && state.config.hotelPurchaseRule === "staged-hotels"
        ? t(
            "Hôtel : 3 maisons, un tour complet, puis revenir ici",
            "Hotel: three houses, one complete lap, then land here again",
            "Khách sạn cần ba nhà, đủ một vòng và quay lại thành phố.",
          )
        : level === 4
          ? t(
              "Hôtel après votre premier tour complet",
              "Hotel after your first complete lap",
              "Khách sạn sau vòng đầu tiên",
            )
          : level === 3
            ? t(
                "3 maisons après votre premier tour complet",
                "Three houses after your first complete lap",
                "Ba nhà sau vòng đầu tiên",
              )
            : t("Pas encore disponible", "Not available yet", "Chưa khả dụng");
  const modalOpen = Boolean(
    ownTurn &&
      pending &&
      pending.kind !== "roll" &&
      pending.kind !== "sell" &&
      !boardPick &&
      !busy &&
      !rngBusy &&
      !obscured &&
      dismissed !== decisionKey,
  );
  const countdown = pending
    ? Math.max(
        0,
        Math.ceil(
          (pending.deadline -
            (state.pause?.kind === "paused" ? state.pause.startedAt : now)) /
            1000,
        ),
      )
    : 0;
  const urgency =
    ownTurn &&
    pending &&
    !busy &&
    !rngBusy &&
    state.pause?.kind !== "paused" &&
    countdown <= 5
      ? countdown <= 2
        ? "critical"
        : "warning"
      : undefined;
  const lastTick = useRef<string | null>(null);
  useEffect(() => {
    if (
      !ownTurn ||
      !pending ||
      state.pause?.kind === "paused" ||
      countdown < 1 ||
      countdown > 5
    ) {
      if (!pending || !ownTurn) lastTick.current = null;
      return;
    }
    const tickKey = `${decisionKey}:${countdown}`;
    if (lastTick.current === tickKey) return;
    lastTick.current = tickKey;
    soundTick(countdown);
  }, [countdown, decisionKey, ownTurn, pending, state.pause?.kind]);
  const islandRollsLeft = Math.max(
    0,
    ruleEconomy(economyRule(state.config)).islandMaxFailedEscapes -
      (active?.islandTurns ?? 0),
  );
  const copy: readonly [string, string] = saleSettled
    ? [
        t("Vendre encore ?", "Sell more?", "Bán thêm?"),
        t(
          "Votre dette est réglée. Vendez autant de propriétés que vous voulez, puis terminez.",
          "Your debt is settled. Sell as many properties as you like, then finish.",
          "Đã trả hết nợ. Bạn có thể bán thêm hoặc kết thúc.",
        ),
      ]
    : pending?.kind === "island"
      ? [
          decisionCopy("island")[0],
          `${
            state.config.escapeCard === true
              ? t(
                  `Faites un double, utilisez votre carte d’évasion ou payez ${money(pending.fee)} pour repartir.`,
                  `Roll doubles, use your escape card or pay ${money(pending.fee)} to leave.`,
                  isVietnamBoard()
                    ? `Gieo đôi, dùng thẻ ra tù hoặc trả ${money(pending.fee)} để ra tù.`
                    : `Gieo đôi, dùng thẻ thoát đảo hoặc trả ${money(pending.fee)} để rời đảo.`,
                )
              : t(
                  `Faites un double ou payez ${money(pending.fee)} pour repartir.`,
                  `Roll doubles or pay ${money(pending.fee)} to leave.`,
                  isVietnamBoard()
                    ? `Gieo đôi hoặc trả ${money(pending.fee)} để ra tù.`
                    : `Gieo đôi hoặc trả ${money(pending.fee)} để rời đảo.`,
                )
          } ${t(
            `Vous serez libéré après ${islandRollsLeft} lancer${islandRollsLeft === 1 ? "" : "s"} raté${islandRollsLeft === 1 ? "" : "s"} supplémentaire${islandRollsLeft === 1 ? "" : "s"}.`,
            `You are released after ${islandRollsLeft} more failed roll${islandRollsLeft === 1 ? "" : "s"}.`,
            `Bạn được thả sau ${islandRollsLeft} lần gieo hụt nữa.`,
          )}`,
        ]
      : pending?.kind === "card-target"
        ? [
            cardName(pending.card),
            pending.card === "Land Swap" && pending.sourceTile !== undefined
              ? t(
                  `Votre ville de ${tileName(pending.sourceTile, state.config)} sera échangée avec la ville choisie. Les constructions restent sur chaque propriété.`,
                  `Your city of ${tileName(pending.sourceTile, state.config)} will be swapped for the selected city. Buildings stay on each property.`,
                  `Thành phố ${tileName(pending.sourceTile, state.config)} của bạn sẽ đổi lấy thành phố đã chọn. Công trình giữ nguyên vị trí.`,
                )
              : cardTargetCopy(state, pending.card, pending.seat),
          ]
        : pending?.kind === "buy" && resort
          ? [t("Acheter une plage", "Buy a beach", "Mua bãi biển"), ""]
          : pending?.kind === "host" && decline
            ? [
                decisionCopy("host")[0],
                t(
                  `Déplacer le championnat coûte ${money(ruleEconomy(economyRule(state.config)).championshipFee)}, le renouveler est gratuit. Chaque édition ajoute ×1 au loyer de la ville hôte.`,
                  `Moving the championship costs ${money(ruleEconomy(economyRule(state.config)).championshipFee)}; renewing it is free. Each edition adds ×1 to the host city’s rent.`,
                  isVietnamBoard()
                    ? `Chuyển địa điểm Concert tốn ${money(ruleEconomy(economyRule(state.config)).championshipFee)}, gia hạn miễn phí. Mỗi kỳ tăng thêm ×1 tiền thuê.`
                    : `Chuyển giải tốn ${money(ruleEconomy(economyRule(state.config)).championshipFee)}, gia hạn miễn phí. Mỗi kỳ tăng thêm ×1 tiền thuê.`,
                ),
              ]
            : decisionCopy(pending?.kind ?? "roll");
  const bankruptcy =
    selectedAction?.type === "DeclareBankruptcy" &&
    pending?.kind === "sell" &&
    !saleSettled;
  useEffect(() => {
    const deadline = pending?.deadline;
    if (deadline === undefined || state.pause?.kind === "paused") return;
    // Follow the server deadline even after the tab was asleep.
    let timer: number;
    function tick(end: number) {
      const time = Date.now();
      setNow(time);
      const left = end - time;
      if (left > 0)
        timer = window.setTimeout(() => tick(end), left % 1000 || 1000);
    }
    tick(deadline);
    return () => window.clearTimeout(timer);
  }, [state.pause?.kind, pending?.deadline]);
  useEffect(() => {
    if (!modalOpen) return;
    const dialog = dialogRef.current;
    if (!dialog || dialog.dataset.decision !== decisionKey) return;
    previousFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialog.showModal();
    headingRef.current?.focus();
    return () => {
      dialog.close();
      if (!obscuredRef.current && previousFocus.current?.isConnected)
        previousFocus.current.focus();
    };
  }, [modalOpen, decisionKey]);
  useEffect(() => {
    if (dismissed === decisionKey && !modalOpen && !obscuredRef.current)
      resumeRef.current?.focus();
  }, [dismissed, decisionKey, modalOpen]);
  function choose(action: Action) {
    setSelection({
      decision: decisionKey,
      action: actionKey(action),
      pending,
      tile: selected,
    });
    if ("tile" in action) onSelect(action.tile);
  }
  function dismiss() {
    setDismissed(decisionKey);
  }
  function confirm() {
    if (
      selectedAction &&
      !blocked &&
      actions.some((action) => actionKey(action) === actionKey(selectedAction))
    )
      act(
        selectedAction.type === "Sell" && saleTiles.length > 1
          ? { type: "Sell", tile: saleTiles[0], additional: saleTiles.slice(1) }
          : selectedAction,
      );
  }
  // While animations play, name the player the board is showing, not the
  // server's next one: a purchase still animates after the turn has passed.
  const shownSeat =
    busy && viewState
      ? (viewState.pending?.seat ?? viewState.activeSeat)
      : decisionSeat;
  const shownName = state.players.find(
    (player) => player.seat === shownSeat,
  )?.name;
  // Only what the player acts on: their own countdown, and a debt warning.
  const debt = ownTurn && pending?.kind === "sell";
  // The rolling player's clock is the bar on their HUD; a decision shows its seconds here.
  const timer = ownTurn && pending && pending.kind !== "roll" && !rngBusy;
  const kicker =
    debt || timer ? (
      <div className="decision-kicker">
        {debt && (
          <>
            <span
              className="player-dot"
              style={{ color: PLAYER_COLORS[decisionSeat] }}
              aria-hidden="true"
            />
            <span>
              {saleSettled
                ? t("Dette réglée", "Debt settled", "Đã trả hết nợ")
                : t(
                    "Votre dette à régler",
                    "Settle your debt",
                    "Thanh toán nợ",
                  )}
            </span>
          </>
        )}
        {timer && (
          <span
            className="decision-timer"
            data-urgency={urgency}
            role="timer"
            aria-label={t(
              `${countdown} secondes restantes`,
              `${countdown} seconds remaining`,
              `Còn ${countdown} giây`,
            )}
          >
            {countdown}s
          </span>
        )}
      </div>
    ) : null;

  if (debt && !busy && !rngBusy)
    return (
      <section
        className="decision-panel decision-sale"
        data-kind="sell"
        data-own="true"
        data-busy={blocked}
        aria-labelledby="decision-heading"
        aria-describedby="sale-instruction"
        aria-busy={blocked}
      >
        <div className="sale-topline">
          <h2 id="decision-heading">
            {named(
              bankruptcy
                ? t(
                    "Déclarer faillite ?",
                    "Declare bankruptcy?",
                    "Tuyên bố phá sản?",
                  )
                : saleSettled
                  ? t("Vendre encore ?", "Sell more?", "Bán thêm?")
                  : t("Vendre des biens", "Sell properties", "Bán đất trả nợ"),
            )}
          </h2>
          <dl className="sale-ledger">
            <div data-negative={!saleSettled}>
              <dt>
                {saleSettled
                  ? t("Argent", "Cash", "Tiền mặt")
                  : t("Dette", "Debt", "Nợ")}
              </dt>
              <dd>
                {money(
                  saleSettled
                    ? (active?.cash ?? 0)
                    : Math.max(0, -(active?.cash ?? 0)),
                )}
              </dd>
            </div>
            {!bankruptcy && projectedCash !== null && (
              <div data-negative={projectedCash < 0}>
                <dt>
                  {projectedCash < 0
                    ? t(
                        "Dette après vente",
                        "Debt after sale",
                        "Nợ sau khi bán",
                      )
                    : t(
                        "Argent après vente",
                        "Cash after sale",
                        "Tiền sau khi bán",
                      )}
                </dt>
                <dd>{money(Math.abs(projectedCash))}</dd>
              </div>
            )}
          </dl>
          {timer && (
            <span
              className="decision-timer"
              data-urgency={urgency}
              role="timer"
              aria-label={t(
                `${countdown} secondes restantes`,
                `${countdown} seconds remaining`,
                `Còn ${countdown} giây`,
              )}
            >
              {countdown}s
            </span>
          )}
        </div>
        {saleSettled && !bankruptcy && (
          <p className="sale-note">
            {t(
              "Dette réglée. Vendez autant de propriétés que vous voulez, puis terminez.",
              "Debt settled. Sell as many properties as you like, then finish.",
              "Đã hết nợ. Bạn có thể tiếp tục bán hoặc kết thúc.",
            )}
          </p>
        )}
        <div className="sale-controls">
          {bankruptcy ? (
            <p id="sale-instruction" className="sale-warning">
              {t(
                "Définitif : vos propriétés retournent à la banque.",
                "Final: your properties return to the bank.",
                "Quyết định cuối cùng. Tài sản sẽ về ngân hàng.",
              )}
            </p>
          ) : (
            <div
              id="sale-instruction"
              className="sale-selection"
              role="status"
              aria-live="polite"
            >
              <div>
                <strong>
                  {saleTiles.length
                    ? saleTiles
                        .map((tile) => tileName(tile, state.config))
                        .join(" · ")
                    : t(
                        "Sélectionnez un ou plusieurs biens",
                        "Select one or more properties",
                        "Chọn một hoặc nhiều ô",
                      )}
                </strong>
                <span>
                  {t(
                    "Touchez à nouveau pour retirer",
                    "Tap again to deselect",
                    "Chạm lại để bỏ chọn",
                  )}
                </span>
              </div>
              {refund !== null && <b>+{money(refund)}</b>}
            </div>
          )}
          <div className="sale-confirmation">
            {!bankruptcy && !saleSettled && onSaleTiles && (
              <button
                type="button"
                className="button sale-auto"
                disabled={blocked}
                onClick={() =>
                  onSaleTiles(
                    suggestSale(
                      pending.targets.map((tile) => ({
                        tile,
                        amount: propertyRefund(state, tile),
                      })),
                      -(active?.cash ?? 0),
                    ),
                  )
                }
              >
                {t("Auto", "Auto-select", "Tự chọn")}
              </button>
            )}
            {!bankruptcy && saleTiles.length > 0 && onSaleTiles && (
              <button
                type="button"
                className="button quiet"
                disabled={blocked}
                onClick={() => onSaleTiles([])}
              >
                {t("Effacer", "Clear", "Bỏ chọn")}
              </button>
            )}
            {saleExit && (
              <ActionButton
                type="button"
                className="button quiet"
                disabled={blocked}
                disabledReason={unavailableReason}
                onClick={() => {
                  if (bankruptcy) setSelection(null);
                  else if (saleSettled) act(saleExit);
                  else choose(saleExit);
                }}
              >
                {bankruptcy
                  ? t(
                      "Revenir aux ventes",
                      "Back to property sales",
                      "Quay lại bán đất",
                    )
                  : saleSettled
                    ? t("Terminer les ventes", "Finish selling", "Bán xong")
                    : t(
                        "Déclarer faillite",
                        "Declare bankruptcy",
                        "Tuyên bố phá sản",
                      )}
              </ActionButton>
            )}
            <ActionButton
              type="button"
              className={`button primary sale-confirm ${bankruptcy ? "decision-bankruptcy" : ""}`}
              disabled={blocked || !selectedAction}
              disabledReason={unavailableReason}
              onClick={confirm}
            >
              {blocked
                ? t("Veuillez patienter…", "Please wait…", "Vui lòng đợi…")
                : selectedAction?.type === "Sell" && saleTiles.length > 1
                  ? t(
                      `Vendre ${saleTiles.length} biens`,
                      `Sell ${saleTiles.length} lots`,
                      `Bán ${saleTiles.length} ô`,
                    )
                  : selectedAction
                    ? confirmLabel(selectedAction, state)
                    : t(
                        "Choisissez une ville",
                        "Choose a city",
                        "Chọn thành phố",
                      )}
              <Icon name="arrow" size={18} />
            </ActionButton>
          </div>
        </div>
      </section>
    );

  if (boardPick && pending && !busy && !rngBusy) {
    const travel = pending.kind === "travel";
    const pickLabel = travel
      ? t("Destination", "Destination", "Điểm đến")
      : pending.kind === "host"
        ? t(
            "Ville hôte",
            "Host city",
            isVietnamBoard() ? "Nơi tổ chức" : "Nơi đăng cai",
          )
        : t("Ville ciblée", "Target city", "Thành phố mục tiêu");
    const hint =
      travel && pickActions.length === 0
        ? t(
            `Il faut ${money(pending.fee)} pour voyager. Lancez les dés pour continuer.`,
            `Travel costs ${money(pending.fee)}. Roll the dice to continue.`,
            `Chuyến đi tốn ${money(pending.fee)}. Gieo xúc xắc để tiếp tục.`,
          )
        : pending.kind === "card-target"
          ? `${copy[1]} ${t("Cliquez-la sur le plateau.", "Click it on the board.", "Nhấn vào ô trên bàn cờ.")}`
          : copy[1];
    return (
      <motion.section
        className="decision-panel decision-compact decision-pick"
        data-kind={pending.kind}
        data-own="true"
        data-busy={blocked}
        data-picked={Boolean(pickedAction)}
        aria-labelledby="decision-heading"
        aria-describedby="decision-description"
        aria-busy={blocked}
        initial={reducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.22 }}
      >
        <div className="pick-head">
          <span
            className="player-dot"
            style={{ color: PLAYER_COLORS[decisionSeat] }}
            aria-hidden="true"
          />
          <h2 id="decision-heading">
            {named(
              pending.kind === "card-target" ? cardName(pending.card) : copy[0],
            )}
          </h2>
          {pickActions.length > 0 && (
            <select
              className="pick-list"
              aria-label={pickLabel}
              value={pickedAction?.tile ?? ""}
              disabled={blocked}
              data-disabled-reason={unavailableReason}
              onChange={(event) => {
                if (event.target.value !== "")
                  onPick(Number(event.target.value));
              }}
            >
              <option value="" disabled>
                {t(
                  `Liste des cases (${pickActions.length})`,
                  `List of spaces (${pickActions.length})`,
                  `Danh sách ô (${pickActions.length})`,
                )}
              </option>
              {pickActions.map((action) => (
                <option key={actionKey(action)} value={action.tile}>
                  {tileName(action.tile, state.config)}
                  {action.type === "ChooseHost"
                    ? ` · ×${nextChampionship(state, action.tile).multiplier}${championshipCost(state, action.tile) > 0 ? ` · ${money(championshipCost(state, action.tile))}` : ""}`
                    : ""}
                </option>
              ))}
            </select>
          )}
          <span
            className="decision-timer"
            data-urgency={urgency}
            role="timer"
            aria-label={t(
              `${countdown} secondes restantes`,
              `${countdown} seconds remaining`,
              `Còn ${countdown} giây`,
            )}
          >
            {countdown}s
          </span>
        </div>
        <div className="pick-body">
          <div className="pick-summary" data-empty={!pickedAction}>
            {pickedAction ? (
              <>
                <span
                  className="pick-chip"
                  style={{
                    backgroundColor: tileColor(pickedAction.tile, state.config),
                  }}
                  aria-hidden="true"
                >
                  {TILE_ICONS[getBoard(state.config)[pickedAction.tile].kind]}
                </span>
                <span className="pick-name">
                  <strong>{tileName(pickedAction.tile, state.config)}</strong>
                  <small>{pickDetail(pickedAction, state)}</small>
                </span>
                {pickedAction.type === "ChooseHost" && active && (
                  <dl className="decision-ledger pick-host-ledger">
                    <div>
                      <dt>{t("À payer", "Amount due", "Cần thanh toán")}</dt>
                      <dd>
                        {money(championshipCost(state, pickedAction.tile))}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Nouveau loyer", "New rent", "Tiền thuê mới")}</dt>
                      <dd>
                        {money(
                          propertyRent(
                            {
                              ...state,
                              championshipHost: nextChampionship(
                                state,
                                pickedAction.tile,
                              ),
                            },
                            pickedAction.tile,
                          ),
                        )}
                      </dd>
                    </div>
                    <div className="ledger-balance">
                      <dt>
                        {t("Argent restant", "Cash remaining", "Tiền còn lại")}
                      </dt>
                      <dd>
                        {money(
                          active.cash -
                            championshipCost(state, pickedAction.tile),
                        )}
                      </dd>
                    </div>
                  </dl>
                )}
                {travel &&
                  active &&
                  (() => {
                    const salary = travelSalary(state, seat, pickedAction.tile);
                    return (
                      <span className="ledger-balance pick-balance">
                        {t("Il vous restera", "You keep", "Bạn giữ lại")}
                        <b>
                          {money(
                            active.cash +
                              salary -
                              actionCost(state, pickedAction),
                          )}
                        </b>
                        {salary > 0 && (
                          <small>
                            {t(
                              `+${money(salary)} au départ`,
                              `+${money(salary)} at Start`,
                              `+${money(salary)} ở ô Xuất phát`,
                            )}
                          </small>
                        )}
                      </span>
                    );
                  })()}
              </>
            ) : (
              <span className="pick-empty">
                <Icon name="pin" size={19} />
                <span id="decision-description">{hint}</span>
              </span>
            )}
          </div>
          <div className="pick-actions">
            {freeRoll && (
              <ActionButton
                type="button"
                className="button secondary"
                disabled={blocked}
                disabledReason={unavailableReason}
                onClick={() => act(freeRoll)}
              >
                <Icon name="dice" size={18} />
                {t("Lancer les dés", "Roll the dice", "Gieo xúc xắc")}
              </ActionButton>
            )}
            {decline && (
              <ActionButton
                type="button"
                className="button quiet"
                disabled={blocked}
                disabledReason={unavailableReason}
                onClick={() => act(decline)}
              >
                {actionLabel(decline, state)}
              </ActionButton>
            )}
            {pickedAction && (
              <ActionButton
                type="button"
                className="button primary decision-confirm"
                disabled={blocked}
                disabledReason={unavailableReason}
                onClick={() => act(pickedAction)}
              >
                {blocked
                  ? t("Veuillez patienter…", "Please wait…", "Vui lòng đợi…")
                  : pickConfirmLabel(pickedAction, state)}
                <Icon name="arrow" size={20} />
              </ActionButton>
            )}
          </div>
        </div>
        {pickedAction && (
          <p id="decision-description" className="sr-only">
            {hint}
          </p>
        )}
      </motion.section>
    );
  }

  const statusTitle = rngBusy
    ? randomness?.status === "error"
      ? t(
          "Le lancer se fait attendre",
          "Waiting for the dice",
          "Đang chờ xúc xắc",
        )
      : t("Les dés se préparent", "Preparing the dice", "Chuẩn bị xúc xắc")
    : ownTurn && !busy
      ? named(copy[0])
      : viewer !== null && shownSeat === viewer
        ? t("Votre tour", "Your turn", "Đến lượt bạn")
        : t(
            `${shownName ?? t("Votre adversaire", "Your opponent", "Đối thủ")} joue`,
            `${shownName ?? t("Votre adversaire", "Your opponent", "Đối thủ")} is playing`,
            `${shownName ?? t("Votre adversaire", "Your opponent")} đang chơi`,
          );
  if (
    !obscured &&
    (taiResult || (!ownTurn && !busy && pending?.kind === "tai-xiu"))
  ) {
    const last =
      taiResult ?? (pending?.kind === "tai-xiu" ? pending.lastRoll : undefined);
    const who = state.players.find(
      (p) => p.seat === (taiResult?.seat ?? decisionSeat),
    );
    return createPortal(
      <section className="tai-watch" role="status">
        <strong>
          {who?.name} · {t("Grand ou petit", "Over / Under", "Tài Xỉu")}
        </strong>
        <TaiWheel
          key={taiResult ? "roll" : "wait"}
          last={last}
          spin={!!taiResult}
        />
        {last && (
          <span>
            {last.side === "tai"
              ? t("Grand", "Over", "Tài")
              : t("Petit", "Under", "Xỉu")}{" "}
            · {money(last.amount)}
          </span>
        )}
        {!taiResult && pending?.kind === "tai-xiu" && (
          <small>
            {t("Choix", "Choosing", "Đang chọn cược")} · {pending.round}/3 ·{" "}
            {countdown}s
          </small>
        )}
      </section>,
      document.body,
    );
  }
  if (pending?.kind === "auction" && !busy && !obscured && active) {
    const location = tileName(pending.tile, state.config);
    const leader = state.players.find(
      (player) => player.seat === pending.leader,
    );
    const top = leader
      ? `${leader.name} · ${money(pending.bid)}`
      : t("Aucune offre", "No bids yet", "Chưa có người trả giá");
    if (!ownTurn)
      return (
        <section className="auction-watch" role="status">
          <strong>
            {copy[0]} · {location}
          </strong>
          <span>{top}</span>
          <span>
            {active.name} · {money(pending.asking)} · {countdown}s
          </span>
        </section>
      );
    if (modalOpen)
      return createPortal(
        <dialog
          className="market-dialog"
          ref={dialogRef}
          data-decision={decisionKey}
          aria-labelledby="auction-title"
          onCancel={(e) => {
            e.preventDefault();
            dismiss();
          }}
        >
          <header>
            <CardArt
              card={
                getBoard(state.config)[pending.tile].kind === "resort"
                  ? "Beach Auction"
                  : "City Auction"
              }
            />
            <div>
              <small>
                {copy[0]} · {countdown}s
              </small>
              <h2 id="auction-title" ref={headingRef} tabIndex={-1}>
                {location}
              </h2>
            </div>
            <button
              type="button"
              onClick={dismiss}
              aria-label={t("Réduire", "Minimize", "Thu gọn")}
            >
              ×
            </button>
          </header>
          <div className="market-body">
            <WorldNotice state={state} />
            <div className="market-total">
              {t("Prix du terrain", "Land price", "Giá đất")}{" "}
              <b>{money(tilePrice(pending.tile, state) ?? 0)}</b>
            </div>
            <div className="market-total">
              {t("En tête", "Leading", "Dẫn giá")} <b>{top}</b>
            </div>
            <p>
              {active.name} ·{" "}
              {t(
                "Solde si vous gagnez",
                "Cash if you win",
                "Còn lại nếu thắng",
              )}{" "}
              <b>{money(active.cash - pending.asking)}</b>
            </p>
            <div className="auction-actions">
              <button
                type="button"
                disabled={blocked}
                onClick={() => act({ type: "Decline" })}
              >
                {t("Passer", "Pass", "Bỏ lượt")}
              </button>
              <button
                type="button"
                disabled={blocked || !actions.some((a) => a.type === "Bid")}
                onClick={() => act({ type: "Bid" })}
              >
                {actionLabel({ type: "Bid" }, state)} · {money(pending.asking)}
              </button>
            </div>
            <small>
              {t(
                "Passer vous retire de cette vente. Seul le gagnant paie.",
                "Passing exits this auction. Only the winner pays.",
                "Bỏ lượt là rời phiên đấu giá. Chỉ người thắng mới trả tiền.",
              )}
            </small>
          </div>
        </dialog>,
        document.body,
      );
  }
  // Someone else's turn, or an animation in progress: the board and the active
  // HUD already show it, so the bottom of the screen stays empty.
  if (!modalOpen && !rngBusy && !(ownTurn && !busy))
    return (
      <p className="sr-only" role="status">
        {statusTitle}
      </p>
    );

  if (!modalOpen)
    return (
      <section
        className="decision-panel decision-compact"
        data-kind={pending?.kind ?? "roll"}
        data-own={ownTurn}
        data-busy={busy || rngBusy}
        aria-labelledby="decision-heading"
      >
        {kicker}
        {ownTurn && pending?.kind === "roll" && !rngBusy && (
          <span
            className="sr-only"
            role="timer"
            aria-label={t(
              `${countdown} secondes pour lancer`,
              `${countdown} seconds to roll`,
              `Còn ${countdown} giây để gieo`,
            )}
          >
            {countdown}s
          </span>
        )}
        <h2 id="decision-heading">{statusTitle}</h2>
        {rngBusy && randomness?.commitment?.mode === "drand" && (
          <p>
            {t(
              "Le serveur attend le signal drand annoncé et vérifie sa signature.",
              "Waiting for the announced drand beacon and verifying its signature.",
              "Đang chờ tín hiệu drand đã công bố.",
            )}
          </p>
        )}
        {rngBusy && (
          <div className="rng-wait" role="status">
            <span className="spinner" />
            {randomness?.commitment?.round
              ? t(
                  `Signal drand #${randomness.commitment.round}`,
                  `Drand beacon #${randomness.commitment.round}`,
                  `Tín hiệu drand #${randomness.commitment.round}`,
                )
              : t("Tirage serveur…", "Rolling dice…", "Đang gieo…")}
          </div>
        )}
        {ownTurn && !busy && !rngBusy && (
          <div className="decision-actions">
            {pending && pending.kind !== "roll" ? (
              <button
                ref={resumeRef}
                type="button"
                className="button primary decision-resume"
                onClick={() => setDismissed(null)}
              >
                <Icon name="screen" size={19} />
                <span>
                  {copy[0]}
                  <small>
                    {t(
                      "Reprendre le choix",
                      "Resume decision",
                      "Tiếp tục chọn",
                    )}
                  </small>
                </span>
                <span
                  className="decision-dock-timer"
                  data-urgency={urgency}
                  role="timer"
                >
                  {countdown}s
                </span>
              </button>
            ) : (
              actions
                .filter(
                  (a) =>
                    a.type !== "Deposit" &&
                    a.type !== "Borrow" &&
                    a.type !== "UseSkill" &&
                    a.type !== "DeclareBankruptcy",
                )
                .map((action) =>
                  action.type === "Roll" ? (
                    <RollButton
                      urgentSeconds={urgency ? countdown : undefined}
                      key={actionKey(action)}
                      label={actionLabel(action, state)}
                      disabled={blocked}
                      reason={unavailableReason}
                      roll={(power) => act(action, power)}
                    />
                  ) : (
                    <ActionButton
                      type="button"
                      key={actionKey(action)}
                      className="button primary roll-button"
                      aria-label={actionLabel(action, state)}
                      disabled={blocked}
                      disabledReason={unavailableReason}
                      onClick={() => act(action)}
                    >
                      <Icon name="dice" size={24} />
                      {actionLabel(action, state)}
                    </ActionButton>
                  ),
                )
            )}
            {pending?.kind === "roll" &&
              active?.chosenRoll === true &&
              actions.some((a) => a.type === "Roll") && (
                <div className="chosen-roll-picker">
                  <span className="chosen-roll-label">
                    {t(
                      "Choisir le total (2-12)",
                      "Pick roll total (2-12)",
                      "Chọn tổng xúc xắc (2-12)",
                    )}
                  </span>
                  <div className="chosen-roll-grid">
                    {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((total) => (
                      <ActionButton
                        key={total}
                        type="button"
                        className="chosen-roll-chip"
                        disabled={blocked}
                        disabledReason={unavailableReason}
                        onClick={() =>
                          act({ type: "Roll", chosenTotal: total })
                        }
                      >
                        {total}
                      </ActionButton>
                    ))}
                  </div>
                </div>
              )}
            {pending?.kind === "roll" &&
              active &&
              (() => {
                const skillActions = actions.filter(
                  (a): a is Extract<typeof a, { type: "UseSkill" }> =>
                    a.type === "UseSkill",
                );
                const canUseSkill = skillActions.length > 0;
                const skillCooldown = skillCooldownRemaining(state, active);
                const hasActiveSkill =
                  active.skill !== undefined &&
                  ((state.config.trollSkills === true &&
                    active.skill >= 0 &&
                    active.skill <= 11) ||
                    (state.config.activeSkills === true &&
                      active.skill >= 8 &&
                      active.skill <= 11));
                const showSkillCooldown =
                  !canUseSkill && hasActiveSkill && skillCooldown > 0;
                if (!canUseSkill && !showSkillCooldown) return null;
                const button = (
                  <SkillButton
                    key={`skill:${decisionKey}`}
                    state={state}
                    skill={active.skill ?? 0}
                    actions={skillActions}
                    blocked={blocked || showSkillCooldown}
                    onUse={act}
                  />
                );
                if (!showSkillCooldown) return button;
                return (
                  <div className="skill-cooldown-wrap">
                    {button}
                    <span className="skill-cooldown-badge" role="status">
                      {t(
                        `Recharge : ${skillCooldown} ${skillCooldown === 1 ? "manche" : "manches"}`,
                        `Cooldown: ${skillCooldown} ${skillCooldown === 1 ? "round" : "rounds"}`,
                        `Còn ${skillCooldown} vòng`,
                      )}
                    </span>
                  </div>
                );
              })()}
            {pending?.kind === "roll" &&
              active &&
              state.config.marketEvents && (
                <BankOffer
                  key={decisionKey}
                  player={active}
                  actions={actions}
                  act={act}
                  blocked={blocked}
                  urgency={urgency}
                  countdown={countdown}
                />
              )}
          </div>
        )}
      </section>
    );

  return createPortal(
    <dialog
      ref={dialogRef}
      className="decision-panel decision-popup"
      data-kind={pending?.kind}
      data-decision={decisionKey}
      data-own="true"
      data-busy={blocked}
      aria-labelledby="decision-heading"
      aria-describedby={
        bankruptcy || copy[1] ? "decision-description" : undefined
      }
      aria-busy={blocked}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      }}
    >
      <div className="decision-popup-ribbon">
        {pending?.kind === "island" || pending?.kind === "tai-xiu" ? (
          <h2 ref={headingRef} tabIndex={-1} id="decision-heading">
            {named(copy[0])}
          </h2>
        ) : (
          <span>{named(copy[0])}</span>
        )}
      </div>
      <motion.div
        className="decision-popup-inner"
        initial={reducedMotion ? false : { opacity: 0.7, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: reducedMotion ? 0 : 0.28,
          ease: "easeOut",
        }}
      >
        <div className="decision-popup-topline">
          {kicker}
          <button
            type="button"
            className="icon-button decision-minimize"
            aria-label={t(
              "Réduire le choix",
              "Minimize the decision",
              "Thu nhỏ lựa chọn",
            )}
            onClick={dismiss}
          >
            <Icon name="minimize" size={17} />
          </button>
        </div>
        {pending?.kind !== "island" && pending?.kind !== "tai-xiu" && (
          <h2 ref={headingRef} tabIndex={-1} id="decision-heading">
            {bankruptcy
              ? t(
                  "Déclarer faillite ?",
                  "Declare bankruptcy?",
                  "Tuyên bố phá sản?",
                )
              : decisionTile !== undefined
                ? tileName(decisionTile, state.config)
                : copy[0]}
          </h2>
        )}
        <WorldNotice state={state} />
        {pending?.kind === "island" && (
          <div className="prison-cell-graphic" aria-hidden="true">
            <svg viewBox="0 0 180 78" width="180" height="78">
              <title>Prison cell</title>
              <rect
                x="6"
                y="4"
                width="168"
                height="70"
                rx="10"
                fill="#2c333d"
                stroke="#596475"
                strokeWidth="2.5"
              />
              <rect
                x="18"
                y="12"
                width="144"
                height="54"
                rx="4"
                fill="#1e242c"
              />
              <circle cx="90" cy="40" r="14" fill="#e8c39e" />
              <path d="M72 66 C72 52 108 52 108 66 Z" fill="#f2f4f7" />
              <rect x="74" y="56" width="32" height="4" fill="#1f2226" />
              <rect x="72" y="62" width="36" height="4" fill="#1f2226" />
              <circle cx="85" cy="39" r="2" fill="#1f2226" />
              <circle cx="95" cy="39" r="2" fill="#1f2226" />
              <path
                d="M85 46 Q90 43 95 46"
                stroke="#1f2226"
                strokeWidth="1.8"
                fill="none"
              />
              {[34, 56, 78, 102, 124, 146].map((x) => (
                <rect
                  key={x}
                  x={x}
                  y="10"
                  width="5"
                  height="58"
                  rx="2"
                  fill="#9aa4b2"
                />
              ))}
              <rect
                x="16"
                y="10"
                width="148"
                height="5"
                rx="2"
                fill="#6f7a8a"
              />
              <rect
                x="16"
                y="63"
                width="148"
                height="5"
                rx="2"
                fill="#6f7a8a"
              />
            </svg>
          </div>
        )}
        {(bankruptcy || copy[1]) && (
          <p id="decision-description">
            {bankruptcy
              ? t(
                  "Cette décision est définitive. Vos propriétés seront remises à la banque.",
                  "This decision is final. Your properties will return to the bank.",
                  "Không thể hoàn tác. Tài sản sẽ về ngân hàng và bạn bị loại.",
                )
              : copy[1]}
          </p>
        )}

        {pending?.kind === "buy" &&
          state.config.marketEvents &&
          state.config.auctions !== false && (
            <small className="auction-hint">
              {t(
                "Passez pour ouvrir les enchères à 80 % du prix du terrain.",
                "Pass to start an auction at 80% of land price.",
                "Bỏ qua để mở đấu giá từ 80% giá đất.",
              )}
            </small>
          )}
        {pending?.kind !== "tai-xiu" && (
          <div className="decision-popup-story">
            <div className="decision-illustration">
              {pending?.kind === "island" ? (
                <CardArt className="decision-island-art" card="Stranded" />
              ) : pending?.kind === "buyout" && owner ? (
                <NoticeArt compact sign={money(cost)} />
              ) : (
                <CityIllustration
                  level={selectedLevel}
                  color={
                    PLAYER_COLORS[
                      construction || pending?.kind === "buyout"
                        ? seat
                        : (owner?.seat ?? seat)
                    ]
                  }
                  resort={resort}
                  flag
                />
              )}
              {owner && pending?.kind === "buyout" && active ? (
                <div className="buyout-transfer">
                  <span style={{ color: PLAYER_COLORS[owner.seat] }}>
                    {owner.name}
                  </span>
                  <span className="buyout-arrow" aria-hidden="true">
                    -&gt;
                  </span>
                  <span style={{ color: PLAYER_COLORS[active.seat] }}>
                    {active.name}
                  </span>
                </div>
              ) : (
                owner && (
                  <span className="decision-property">
                    <span style={{ color: PLAYER_COLORS[owner.seat] }}>
                      {owner.name}
                    </span>{" "}
                    · {levelName(property?.level ?? 0)}
                  </span>
                )
              )}
            </div>
            <div className="decision-preview">
              <span className="decision-preview-name">
                {bankruptcy
                  ? t(
                      "Fin de votre partie",
                      "End of your game",
                      "Bạn đã kết thúc ván",
                    )
                  : pending?.kind === "buyout"
                    ? levelName(property?.level ?? 0)
                    : selectedAction && "level" in selectedAction
                      ? resort
                        ? t("Plage", "Beach", "Bãi biển")
                        : levelName(selectedAction.level)
                      : selectedAction
                        ? actionLabel(selectedAction, state)
                        : t("Votre choix", "Your choice", "Lựa chọn của bạn")}
              </span>
              <dl className="decision-ledger">
                {pending?.kind === "rent-card" ? (
                  <>
                    <div>
                      <dt>
                        {t(
                          "Loyer avant protection",
                          "Rent before protection",
                          "Tiền thuê trước bảo vệ",
                        )}
                      </dt>
                      <dd>{money(pending.amount)}</dd>
                    </div>
                    <div className="ledger-main">
                      <dt>{t("À payer", "Amount due", "Cần thanh toán")}</dt>
                      <dd>{money(cost)}</dd>
                    </div>
                  </>
                ) : refund !== null ? (
                  <div className="ledger-main">
                    <dt>
                      {t(
                        "Revente à la banque",
                        "Sell back to the bank",
                        "Bán lại cho ngân hàng",
                      )}
                    </dt>
                    <dd>+{money(refund)}</dd>
                  </div>
                ) : selectedAction && cost > 0 ? (
                  <div className="ledger-main">
                    <dt>
                      {pending?.kind === "buy"
                        ? t("Prix total", "Total price", "Tổng giá")
                        : pending?.kind === "build"
                          ? t(
                              "Coût des travaux",
                              "Building cost",
                              "Chi phí xây",
                            )
                          : pending?.kind === "buyout"
                            ? t("Prix de rachat", "Buyout price", "Giá mua đứt")
                            : t("À payer", "Amount due", "Cần thanh toán")}
                    </dt>
                    <dd>{money(cost)}</dd>
                  </div>
                ) : (
                  <div className="ledger-main">
                    <dt>{t("Votre argent", "Your cash", "Tiền của bạn")}</dt>
                    <dd>{money(active?.cash ?? 0)}</dd>
                  </div>
                )}
                {rent !== null &&
                  !bankruptcy &&
                  pending?.kind !== "rent-card" && (
                    <div>
                      <dt>
                        {construction || pending?.kind === "buyout" || hosting
                          ? t("Nouveau loyer", "New rent", "Tiền thuê mới")
                          : t(
                              "Loyer actuel",
                              "Current rent",
                              "Tiền thuê hiện tại",
                            )}
                      </dt>
                      <dd>{money(rent)}</dd>
                    </div>
                  )}
                {salary > 0 && !bankruptcy && (
                  <div>
                    <dt>
                      {t(
                        "Salaire au départ",
                        "Salary at Start",
                        "Lương ở ô Xuất phát",
                      )}
                    </dt>
                    <dd>+{money(salary)}</dd>
                  </div>
                )}
                {construction && decisionTile !== undefined && !bankruptcy && (
                  <div className="ledger-buyout">
                    <dt>
                      {t(
                        "Rachat par un adversaire",
                        "Opponent buyout",
                        "Đối thủ mua lại",
                      )}
                    </dt>
                    <dd>
                      {(() => {
                        const price = buyoutPriceAt(
                          state,
                          decisionTile,
                          selectedLevel,
                        );
                        return price === null
                          ? t("Protégé", "Protected", "Được bảo vệ")
                          : money(price);
                      })()}
                    </dd>
                  </div>
                )}
                {projectedCash !== null && !bankruptcy && (
                  <div
                    className="ledger-balance"
                    data-negative={projectedCash < 0}
                  >
                    <dt>
                      {refund !== null
                        ? t(
                            "Disponible pour la dette",
                            "Available to settle the debt",
                            "Có thể dùng trả nợ",
                          )
                        : pending?.kind === "travel"
                          ? t(
                              "Après le voyage",
                              "After the trip",
                              "Sau chuyến đi",
                            )
                          : t(
                              "Argent restant",
                              "Cash remaining",
                              "Tiền còn lại",
                            )}
                    </dt>
                    <dd>{money(projectedCash)}</dd>
                  </div>
                )}
              </dl>
            </div>
          </div>
        )}

        <div className="decision-actions">
          {construction && !bankruptcy ? (
            levelSteps.length > 0 && (
              <fieldset
                className="decision-construction-steps"
                style={{ "--steps": levelSteps.length } as CSSProperties}
                aria-label={t(
                  "Choisir une construction",
                  "Choose a building level",
                  "Chọn cấp công trình",
                )}
              >
                {levelSteps.map(({ action, legal }) => {
                  const futureRent =
                    decisionTile !== undefined
                      ? previewPropertyRent(
                          state,
                          decisionTile,
                          seat,
                          action.level,
                        )
                      : 0;
                  const chosen =
                    legal &&
                    selectedAction !== undefined &&
                    actionKey(selectedAction) === actionKey(action);
                  return (
                    <ActionButton
                      type="button"
                      className="construction-choice"
                      key={actionKey(action)}
                      data-locked={!legal}
                      aria-pressed={legal ? chosen : undefined}
                      aria-label={
                        legal
                          ? t(
                              `${actionLabel(action, state)} · loyer futur ${money(futureRent)}`,
                              `${actionLabel(action, state)} · future rent ${money(futureRent)}`,
                              `${actionLabel(action, state)} · tiền thuê mới ${money(futureRent)}`,
                            )
                          : `${levelName(action.level)} · ${lockedReason(action.level)}`
                      }
                      disabledReason={
                        !legal ? lockedReason(action.level) : unavailableReason
                      }
                      disabled={blocked || !legal}
                      onClick={() => choose(action)}
                    >
                      <CityIllustration
                        level={action.level}
                        color={PLAYER_COLORS[seat]}
                      />
                      <span className="construction-name">
                        {levelName(action.level)}
                      </span>
                      <strong className="construction-cost">
                        {money(actionCost(state, action))}
                      </strong>
                      <span className="construction-rent">
                        {t("Loyer", "Rent", "Tiền thuê")} {money(futureRent)}
                      </span>
                      <span
                        className="construction-selected"
                        aria-hidden="true"
                      >
                        {!legal ? (
                          <Icon name="lock" size={15} />
                        ) : chosen ? (
                          <Icon name="check" size={15} />
                        ) : null}
                      </span>
                    </ActionButton>
                  );
                })}
              </fieldset>
            )
          ) : destinations.length > 0 && !bankruptcy ? (
            <div className="destination-choice">
              <label htmlFor="destination">
                {pending?.kind === "sell"
                  ? t(
                      "Propriété à vendre",
                      "Property to sell",
                      "Tài sản cần bán",
                    )
                  : pending?.kind === "host"
                    ? t(
                        "Ville hôte",
                        "Host city",
                        isVietnamBoard() ? "Nơi tổ chức" : "Nơi đăng cai",
                      )
                    : t("Destination", "Destination", "Điểm đến")}
              </label>
              <select
                id="destination"
                value={
                  selectedAction && "tile" in selectedAction
                    ? selectedAction.tile
                    : destinations[0]?.tile
                }
                disabled={blocked}
                data-disabled-reason={unavailableReason}
                onChange={(event) => {
                  const action = destinations.find(
                    (choice) => choice.tile === Number(event.target.value),
                  );
                  if (action) choose(action);
                }}
              >
                {destinations.map((action) => (
                  <option key={actionKey(action)} value={action.tile}>
                    {tileName(action.tile, state.config)}
                    {action.type === "Sell"
                      ? ` · ${money(propertyRefund(state, action.tile))}`
                      : action.type === "ChooseHost"
                        ? ` · ×${nextChampionship(state, action.tile).multiplier}${actionCost(state, action) > 0 ? ` · ${money(actionCost(state, action))}` : ""}`
                        : ""}
                  </option>
                ))}
              </select>
              {pending?.kind === "travel" && freeRoll && (
                <fieldset
                  className="decision-other-choices"
                  aria-label={t(
                    "Choisir le lancer ou le voyage",
                    "Choose rolling or travel",
                    "Chọn gieo hoặc đi du lịch",
                  )}
                >
                  <ActionButton
                    type="button"
                    className="button secondary"
                    aria-label={t(
                      "Choisir le lancer gratuit",
                      "Choose a free roll",
                      "Chọn gieo miễn phí",
                    )}
                    aria-pressed={selectedAction?.type === "Roll"}
                    disabled={blocked}
                    disabledReason={unavailableReason}
                    onClick={() => choose(freeRoll)}
                  >
                    {t("Lancer gratuitement", "Roll for free", "Gieo miễn phí")}
                  </ActionButton>
                  {destinationChoice && (
                    <ActionButton
                      type="button"
                      className="button secondary"
                      aria-label={t(
                        `Choisir le voyage vers ${tileName(destinationChoice.tile, state.config)}`,
                        `Choose travel to ${tileName(destinationChoice.tile, state.config)}`,
                        `Chọn đến ${tileName(destinationChoice.tile, state.config)}`,
                      )}
                      aria-pressed={selectedAction?.type === "Travel"}
                      disabled={blocked}
                      disabledReason={unavailableReason}
                      onClick={() => choose(destinationChoice)}
                    >
                      {t("Voyager ici", "Travel here", "Đến đây")} ·{" "}
                      {money(actionCost(state, destinationChoice))}
                    </ActionButton>
                  )}
                </fieldset>
              )}
            </div>
          ) : pending?.kind === "tai-xiu" ? (
            (() => {
              const activeBet =
                taiXiuBet !== null && pending.bets.includes(taiXiuBet)
                  ? taiXiuBet
                  : (pending.bets[0] ?? 100_000);
              return (
                <div className="taixiu-wheel-box">
                  <div className="taixiu-top-row">
                    <span className="taixiu-round-badge">
                      {t(
                        `Tour ${pending.round}/3`,
                        `Round ${pending.round}/3`,
                        `Lượt ${pending.round}/3`,
                      )}
                    </span>
                    {pending.bets.length > 1 && (
                      <div className="taixiu-bets">
                        {pending.bets.map((bet) => (
                          <ActionButton
                            key={bet}
                            type="button"
                            className={
                              bet === activeBet
                                ? "button primary"
                                : "button secondary"
                            }
                            disabled={blocked}
                            onClick={() => setTaiXiuBet(bet)}
                          >
                            {money(bet)}
                          </ActionButton>
                        ))}
                      </div>
                    )}
                  </div>
                  <TaiWheel last={pending.lastRoll} spin={false} />
                  <div className="taixiu-sides">
                    <ActionButton
                      type="button"
                      className="button taixiu-side-btn"
                      data-side="tai"
                      data-selected={taiXiuSide === "tai"}
                      aria-pressed={taiXiuSide === "tai"}
                      disabled={blocked}
                      disabledReason={unavailableReason}
                      onClick={() => setTaiXiuSide("tai")}
                    >
                      <span>{t("Grand", "Over", "TÀI")}</span>
                      <small>11-17</small>
                    </ActionButton>
                    <ActionButton
                      type="button"
                      className="button taixiu-side-btn"
                      data-side="xiu"
                      data-selected={taiXiuSide === "xiu"}
                      aria-pressed={taiXiuSide === "xiu"}
                      disabled={blocked}
                      disabledReason={unavailableReason}
                      onClick={() => setTaiXiuSide("xiu")}
                    >
                      <span>{t("Petit", "Under", "XỈU")}</span>
                      <small>4-10</small>
                    </ActionButton>
                  </div>
                  <div className="taixiu-actions-row">
                    <ActionButton
                      type="button"
                      className="button secondary"
                      disabled={blocked}
                      onClick={() => act({ type: "Decline" })}
                    >
                      {t("Quitter", "Stop", "Dừng chơi")}
                    </ActionButton>
                    <ActionButton
                      type="button"
                      className="button primary"
                      disabled={blocked || !taiXiuSide}
                      disabledReason={
                        !taiXiuSide
                          ? t(
                              "Choisissez Grand ou Petit",
                              "Pick Over or Under",
                              "Chọn Tài hoặc Xỉu trước",
                            )
                          : unavailableReason
                      }
                      onClick={() => {
                        if (!taiXiuSide) return;
                        act({
                          type: "PlayTaiXiu",
                          side: taiXiuSide,
                          amount: activeBet,
                        });
                      }}
                    >
                      {taiXiuSide
                        ? t(
                            `Lancer · ${money(activeBet)}`,
                            `Spin · ${money(activeBet)}`,
                            `Bắt đầu quay · ${money(activeBet)}`,
                          )
                        : t(
                            "Choisir Grand / Petit",
                            "Pick Over / Under",
                            "Chọn Tài hoặc Xỉu",
                          )}
                    </ActionButton>
                  </div>
                </div>
              );
            })()
          ) : pending?.kind === "island" ? (
            <fieldset
              className="decision-other-choices"
              aria-label={t(
                "Choisir comment quitter l’île",
                "Choose how to leave the Island",
                isVietnamBoard() ? "Chọn cách ra tù" : "Chọn cách rời đảo",
              )}
            >
              {islandChoices.map((action) => {
                const legal = actions.find(
                  (choice) => choice.type === action.type,
                );
                const reason = blocked
                  ? unavailableReason
                  : action.type === "UseEscapeCard"
                    ? active?.heldCards.includes("Escape")
                      ? t(
                          "Cette carte ne peut pas être utilisée maintenant.",
                          "This card cannot be used right now.",
                          "Chưa thể dùng thẻ này.",
                        )
                      : state.config.escapeCard === true
                        ? t(
                            "Vous n’avez pas de carte d’évasion. Obtenez-la sur une case Surprise.",
                            "You do not have an escape card. Draw one on a Chance space.",
                            isVietnamBoard()
                              ? "Bạn chưa có thẻ ra tù. Hãy rút thẻ cơ hội."
                              : "Bạn chưa có thẻ thoát đảo. Hãy rút thẻ cơ hội.",
                          )
                        : t(
                            "Les cartes d’évasion ne font pas partie des règles de cette salle.",
                            "Escape cards are not part of this room’s rules.",
                            isVietnamBoard()
                              ? "Phòng này không có thẻ ra tù."
                              : "Phòng này không có thẻ thoát đảo.",
                          )
                    : t(
                        "Pas assez d’argent",
                        "Not enough cash",
                        "Thiếu tiền mặt",
                      );
                return (
                  <ActionButton
                    type="button"
                    key={actionKey(action)}
                    className="button secondary"
                    data-locked={!legal}
                    aria-pressed={
                      legal ? selectedAction?.type === action.type : undefined
                    }
                    disabled={blocked || !legal}
                    disabledReason={reason}
                    onClick={() => legal && choose(legal)}
                  >
                    {!legal && <Icon name="lock" size={16} />}
                    {actionLabel(action, state)}
                  </ActionButton>
                );
              })}
            </fieldset>
          ) : choices.length > 1 && !bankruptcy ? (
            <fieldset
              className="decision-other-choices"
              aria-label={t(
                "Choisir une action",
                "Choose an action",
                "Chọn hành động",
              )}
            >
              {choices.map((action) => (
                <ActionButton
                  type="button"
                  key={actionKey(action)}
                  className="button secondary"
                  aria-pressed={
                    selectedAction &&
                    actionKey(selectedAction) === actionKey(action)
                  }
                  disabled={blocked}
                  disabledReason={unavailableReason}
                  onClick={() => choose(action)}
                >
                  {actionLabel(action, state)}
                </ActionButton>
              ))}
            </fieldset>
          ) : null}
        </div>
        {pending?.kind !== "tai-xiu" && (
          <div className="decision-confirmation">
            {decline && (
              <ActionButton
                type="button"
                className="button quiet"
                disabled={blocked}
                disabledReason={unavailableReason}
                onClick={() => {
                  if (pending?.kind === "sell") {
                    if (bankruptcy && fallbackChoice) choose(fallbackChoice);
                    else choose(decline);
                  } else act(decline);
                }}
              >
                {bankruptcy
                  ? t(
                      "Revenir aux ventes",
                      "Back to property sales",
                      "Quay lại bán đất",
                    )
                  : actionLabel(decline, state)}
              </ActionButton>
            )}
            <ActionButton
              type="button"
              className={`button primary decision-confirm ${bankruptcy ? "decision-bankruptcy" : ""}`}
              disabled={blocked || !selectedAction}
              disabledReason={unavailableReason}
              onClick={confirm}
            >
              {blocked
                ? t("Veuillez patienter…", "Please wait…", "Vui lòng đợi…")
                : selectedAction
                  ? confirmLabel(selectedAction, state)
                  : t(
                      "Choisir une option",
                      "Choose an option",
                      "Chọn phương án",
                    )}
              <Icon name="arrow" size={20} />
            </ActionButton>
          </div>
        )}
      </motion.div>
    </dialog>,
    document.body,
  );
}
