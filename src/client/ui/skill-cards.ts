import { TROLL_CARDS } from "../../shared/board/economy.js";
import {
  type GameEvent,
  netWorth,
  type PublicState,
  type Seat,
  type SkillUsedEvent,
  trollScalePercent,
} from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import { money, tileName } from "./board-display.js";

const ICONS = [
  "🧂",
  "💌",
  "🎟️",
  "📦",
  "🪔",
  "🛵",
  "🩴",
  "🎤",
  "🏷️",
  "🍚",
  "✨",
  "🪙",
  "🧋",
  "✌️",
  "🚲",
] as const;

export function skillIcon(skill: number): string | undefined {
  return ICONS[skill];
}

export function skillName(skill: number): string {
  switch (skill) {
    case 0:
      return t("Voisin emprunteur", "Borrowing Neighbor", "Mượn muối");
    case 1:
      return t("Mariage de l'ex", "Ex's Wedding", "Đám cưới người yêu cũ");
    case 2:
      return t("Faux jackpot", "Fake Jackpot", "Trúng số (giả)");
    case 3:
      return t("Colis COD piégé", "COD Prank", "Shipper bom hàng");
    case 4:
      return t("Offrande aux esprits", "Ghost Offering", "Cúng cô hồn");
    case 5:
      return t("Course égarée", "Lost Grab Ride", "Grab đi lạc");
    case 6:
      return t("Sandales échangées", "Wrong Slippers", "Đổi dép nhầm");
    case 7:
      return t("Karaoké du quartier", "Neighborhood Karaoke", "Karaoke xóm");
    case 8:
      return t("Contrefaçon", "Fake Goods", "Hàng giả");
    case 9:
      return t(
        "Maman appelle à table",
        "Mom Calls for Dinner",
        "Mẹ gọi về ăn cơm",
      );
    case 10:
      return t("Vol de talent", "Copy Vibe", "Xin vía");
    case 12:
      return t("Thé offert", "Treat me to tea", "Khao trà sữa");
    case 13:
      return t("Chifoumi", "Rock paper scissors", "Oẳn tù tì");
    case 14:
      return t("Pneu surgonflé", "Overinflated tires", "Bơm lốp quá tay");
    default:
      return t("Faux pauvre", "Play Poor", "Giả nghèo");
  }
}

/** A card amount at the table's current scale, as the engine rounds it. */
function scaled(base: number, scalePercent: number): string {
  const step = TROLL_CARDS.scaleStep;
  const amount =
    Math.floor(Math.floor((base * scalePercent) / 100) / step) * step;
  return `${Math.floor(amount / 1000)}k`;
}

/** What the card does right now, in a few words for the button. */
export function skillEffect(skill: number, scalePercent: number): string {
  const k = (base: number) => scaled(base, scalePercent);
  switch (skill) {
    case 0:
      return `+${k(TROLL_CARDS.saltSteal)}`;
    case 1: {
      const fee = k(TROLL_CARDS.weddingFee);
      return t(`+${fee}/joueur`, `+${fee}/player`, `+${fee}/người`);
    }
    case 2: {
      const win = k(TROLL_CARDS.lotteryWin);
      const lose = k(TROLL_CARDS.lotteryLose);
      return t(
        `+${win} ou -${lose}`,
        `+${win} or -${lose}`,
        `+${win} hoặc -${lose}`,
      );
    }
    case 3: {
      const fee = k(TROLL_CARDS.bomCodFee);
      return t(`le plus riche -${fee}`, `richest -${fee}`, `giàu nhất -${fee}`);
    }
    case 4: {
      const cost = k(TROLL_CARDS.ghostScatter);
      return t(
        `-${cost}, loyer -50%`,
        `-${cost}, rent -50%`,
        `-${cost}, giảm 50% thuê`,
      );
    }
    case 5:
      return t("-2 cases", "-2 steps", "-2 bước");
    case 6:
      return t("échanger de case", "swap places", "đổi chỗ đứng");
    case 7:
      return t(
        "loyer bloqué 1 tour",
        "no rent for 1 round",
        "khóa thuê 1 vòng",
      );
    case 8:
      return t("+25% au prochain achat", "+25% next buy", "+25% giá mua/xây");
    case 9:
      return t("passe 1 tour", "skip 1 turn", "mất 1 lượt");
    case 10:
      return t(
        "carte d'un adversaire",
        "an opponent's card",
        "dùng thẻ đối thủ",
      );
    case 12:
      return "+25K";
    case 13:
      return "±30K";
    case 14:
      return t("+1 case", "+1 step", "+1 bước");
    default:
      return t("payer 30% du loyer", "pay 30% rent", "chỉ trả 30% thuê");
  }
}

/** Rounds of rest after a card is used. */
function skillRest(skill: number): number {
  const rests = [
    TROLL_CARDS.saltRest,
    TROLL_CARDS.weddingRest,
    TROLL_CARDS.lotteryRest,
    TROLL_CARDS.bomCodRest,
    TROLL_CARDS.ghostRest,
    TROLL_CARDS.grabRest,
    TROLL_CARDS.slipperRest,
    TROLL_CARDS.karaokeRest,
    TROLL_CARDS.fakeGoodsRest,
    TROLL_CARDS.momRest,
    TROLL_CARDS.vibeRest,
    TROLL_CARDS.poorRest,
    TROLL_CARDS.milkTeaRest,
    TROLL_CARDS.duelRest,
    TROLL_CARDS.pumpRest,
  ];
  return rests[skill] ?? 0;
}

export function skillRestLabel(skill: number): string {
  const n = skillRest(skill);
  return t(`Repos ${n} tours`, `${n}-round rest`, `Hồi ${n} vòng`);
}

/**
 * The full rule of a card. `aimed` is false in matches started before players
 * could choose whom a card hits.
 */
export function skillDetail(
  skill: number,
  scalePercent = 100,
  aimed = true,
): string {
  const k = (base: number) => scaled(base, scalePercent);
  const next = aimed
    ? t("Le joueur choisi", "The player you pick", "Người bạn chọn")
    : t("Le joueur suivant", "The player after you", "Người đi sau bạn");
  switch (skill) {
    case 0: {
      const n = k(TROLL_CARDS.saltSteal);
      return aimed
        ? t(
            `Prenez ${n} à l'adversaire de votre choix.`,
            `Take ${n} from an opponent you pick.`,
            `Lấy ${n} của một đối thủ do bạn chọn.`,
          )
        : t(
            `Prenez ${n} à un adversaire au hasard.`,
            `Take ${n} from a random opponent.`,
            `Lấy ${n} của một đối thủ ngẫu nhiên.`,
          );
    }
    case 1: {
      const n = k(TROLL_CARDS.weddingFee);
      return t(
        `Chaque adversaire doit vous offrir ${n}.`,
        `Each opponent must gift you ${n}.`,
        `Mỗi đối thủ phải mừng bạn ${n}.`,
      );
    }
    case 2: {
      const win = k(TROLL_CARDS.lotteryWin);
      const lose = k(TROLL_CARDS.lotteryLose);
      return t(
        `Une chance sur deux : recevez ${win} ou perdez ${lose}.`,
        `50/50 chance: gain ${win} or lose ${lose}.`,
        `May rủi 50/50: bạn nhận ${win} hoặc mất ${lose}.`,
      );
    }
    case 3: {
      const n = k(TROLL_CARDS.bomCodFee);
      return t(
        `L'adversaire avec le plus de cash verse ${n} à la banque.`,
        `The opponent with the most cash pays ${n} to the bank.`,
        `Đối thủ nhiều tiền mặt nhất phải nộp ${n} cho ngân hàng.`,
      );
    }
    case 4: {
      const n = k(TROLL_CARDS.ghostScatter);
      const cap = k(TROLL_CARDS.ghostShieldCap);
      return t(
        `Partagez ${n} entre les adversaires. Prochain loyer -50% (max ${cap}).`,
        `Share ${n} among opponents. Your next rent is 50% off (up to ${cap}).`,
        `Chia ${n} cho các đối thủ. Lần trả thuê tới giảm 50% (tối đa ${cap}).`,
      );
    }
    case 5:
      return t(
        `${next} avance de 2 cases de moins au prochain lancer (min 1).`,
        `${next} moves 2 fewer steps on their next roll (at least 1).`,
        `${next} đi bớt 2 bước ở lần gieo tới (ít nhất 1 bước).`,
      );
    case 6:
      return aimed
        ? t(
            "Échangez votre case avec l'adversaire de votre choix.",
            "Swap places on the board with an opponent you pick.",
            "Đổi chỗ đứng với một đối thủ do bạn chọn.",
          )
        : t(
            "Échangez votre case avec un adversaire au hasard.",
            "Swap places on the board with a random opponent.",
            "Đổi chỗ đứng với một đối thủ ngẫu nhiên.",
          );
    case 7:
      return t(
        "La ville la plus haute des adversaires ne perçoit aucun loyer pendant 1 tour.",
        "The opponents' highest-level city collects no rent for 1 round.",
        "Thành phố cấp cao nhất của đối thủ không thu tiền thuê trong 1 vòng.",
      );
    case 8: {
      const cap = k(TROLL_CARDS.fakeGoodsCap);
      return t(
        `${next} paie 25% de plus son prochain achat ou chantier (max ${cap}).`,
        `${next} pays 25% more for their next buy or build (up to ${cap}).`,
        `${next} mua đất hoặc xây nhà lần tới đắt thêm 25% (tối đa ${cap}).`,
      );
    }
    case 9: {
      const n = TROLL_CARDS.momSafeRounds;
      return aimed
        ? t(
            `${next} passe un tour, puis ne peut plus être visé pendant ${n} tours.`,
            `${next} loses one turn, then cannot be picked again for ${n} rounds.`,
            `${next} mất một lượt, sau đó ${n} vòng không ai gọi về được nữa.`,
          )
        : t(
            `${next} passe un tour.`,
            `${next} loses one turn.`,
            `${next} mất một lượt.`,
          );
    }
    case 10:
      return t(
        "Utilisez tout de suite la carte d'un adversaire au hasard.",
        "Immediately use the card of a random opponent.",
        "Dùng ngay thẻ kỹ năng của một đối thủ ngẫu nhiên.",
      );
    case 12:
      return t(
        "Un rival ayant au moins 200K de plus vous offre 25K.",
        "Pick a rival with at least 200K more cash. They pay you 25K.",
        "Chọn người có nhiều hơn bạn ít nhất 200K tiền mặt để họ khao bạn 25K.",
      );
    case 13:
      return t(
        "Duel à chances égales. Chacun doit avoir 30K. Le perdant verse 30K au gagnant.",
        "A 50/50 duel. Both need 30K. The loser pays the winner 30K.",
        "Chọn đối thủ để đấu ngẫu nhiên 50/50. Hai bên cần ít nhất 30K, bên thua trả bên thắng 30K.",
      );
    case 14:
      return t(
        "Le rival avance d’une case de plus au prochain lancer. Non cumulable.",
        "Your rival moves one extra step on their next roll. Does not stack.",
        "Chọn đối thủ để họ đi thêm 1 bước ở lần gieo tới. Không cộng dồn với hiệu ứng đổi số bước.",
      );
    default:
      return t(
        "Vous ne payez que 30% de votre prochain loyer.",
        "You only pay 30% of your next rent.",
        "Lần trả tiền thuê kế tiếp, bạn chỉ trả 30%.",
      );
  }
}

/** What helps choose between opponents: their cash, tile or fortune. */
export function targetHint(
  state: PublicState,
  skill: number,
  target: Seat,
): string {
  const player = state.players.find((p) => p.seat === target);
  if (!player) return "";
  if (skill === 0 || skill === 12 || skill === 13)
    return t(
      `${money(player.cash)} en cash`,
      `${money(player.cash)} cash`,
      `${money(player.cash)} tiền mặt`,
    );
  if (skill === 6 || skill === 14)
    return tileName(player.position, state.config);
  const worth = money(netWorth(state, target));
  return t(`fortune ${worth}`, `worth ${worth}`, `tài sản ${worth}`);
}

export type SkillPlay = {
  readonly used: SkillUsedEvent;
  readonly effects: readonly GameEvent[];
};

function isEffect(event: GameEvent): boolean {
  switch (event.type) {
    case "MoneyTransferred":
      return event.reason === "Skill";
    case "PlayerDebuffed":
      return event.by !== undefined;
    case "PositionsSwapped":
    case "TileSilenced":
      return true;
    default:
      return false;
  }
}

/**
 * The card play an event belongs to. The rules settle a card's effects just
 * before announcing the card, so the first effect already names the play.
 */
export function skillPlay(
  event: GameEvent,
  upcoming: readonly GameEvent[],
): SkillPlay | null {
  const effects: GameEvent[] = [];
  for (const next of [event, ...upcoming]) {
    if (next.type === "SkillUsed")
      return next.readyRound === undefined ? null : { used: next, effects };
    if (!isEffect(next)) return null;
    effects.push(next);
  }
  return null;
}

/** Opponents a card play touched, in the order it touched them. */
export function skillVictims(play: SkillPlay, state: PublicState): Seat[] {
  const actor = play.used.seat;
  const seats: Seat[] = [];
  for (const event of play.effects) {
    let seat: Seat | null | undefined;
    if (event.type === "MoneyTransferred")
      seat = event.from === actor ? event.to : event.from;
    else if (event.type === "PlayerDebuffed") seat = event.seat;
    else if (event.type === "PositionsSwapped")
      seat = event.a === actor ? event.b : event.a;
    else if (event.type === "TileSilenced")
      seat = state.properties.find((p) => p.tile === event.tile)?.owner;
    if (seat !== null && seat !== undefined && !seats.includes(seat))
      seats.push(seat);
  }
  return seats.filter((seat) => seat !== actor);
}

/** One sentence saying what a card play did, with names and amounts. */
export function skillResult(play: SkillPlay, state: PublicState): string {
  const actor = play.used.seat;
  const name = (seat: Seat) =>
    state.players.find((p) => p.seat === seat)?.name ?? "";
  const parts: string[] = [];
  const paid = play.effects.flatMap((event) =>
    event.type === "MoneyTransferred" ? [event] : [],
  );
  // "A, B each lose 30 k" when every amount is the same, else one by one.
  const each = (
    moves: readonly { seat: Seat; amount: number }[],
    say: (who: string, amount: string, many: boolean) => string,
  ) => {
    if (!moves.length) return;
    if (moves.every((m) => m.amount === moves[0].amount))
      parts.push(
        say(
          moves.map((m) => name(m.seat)).join(", "),
          money(moves[0].amount),
          moves.length > 1,
        ),
      );
    else
      for (const m of moves)
        parts.push(say(name(m.seat), money(m.amount), false));
  };
  each(
    paid.flatMap((m) =>
      m.from !== null && m.from !== actor && m.to === actor
        ? [{ seat: m.from, amount: m.amount }]
        : [],
    ),
    (who, amount, many) =>
      many
        ? t(
            `${who} perdent ${amount} chacun`,
            `${who} lose ${amount} each`,
            `${who} mỗi người mất ${amount}`,
          )
        : t(
            `${who} perd ${amount}`,
            `${who} loses ${amount}`,
            `${who} mất ${amount}`,
          ),
  );
  each(
    paid.flatMap((m) =>
      m.from !== null && m.from !== actor && m.to === null
        ? [{ seat: m.from, amount: m.amount }]
        : [],
    ),
    (who, amount) =>
      t(
        `${who} paie ${amount} à la banque`,
        `${who} pays ${amount} to the bank`,
        `${who} nộp ${amount} cho ngân hàng`,
      ),
  );
  each(
    paid.flatMap((m) =>
      m.from === actor && m.to !== null
        ? [{ seat: m.to, amount: m.amount }]
        : [],
    ),
    (who, amount, many) =>
      many
        ? t(
            `${who} reçoivent ${amount} chacun`,
            `${who} get ${amount} each`,
            `${who} mỗi người nhận ${amount}`,
          )
        : t(
            `${who} reçoit ${amount}`,
            `${who} gets ${amount}`,
            `${who} nhận ${amount}`,
          ),
  );
  for (const m of paid) {
    const amount = money(m.amount);
    if (m.from === null && m.to === actor)
      parts.push(t(`gagne ${amount}`, `wins ${amount}`, `trúng ${amount}`));
    else if (m.from === actor && m.to === null)
      parts.push(t(`perd ${amount}`, `loses ${amount}`, `mất ${amount}`));
  }
  for (const event of play.effects) {
    if (event.type === "PlayerDebuffed") {
      const who = name(event.seat);
      if (event.rollPenalty === -1)
        parts.push(
          t(
            `${who} avance d’une case de plus au prochain lancer`,
            `${who} moves one extra step next roll`,
            `${who} đi thêm 1 bước ở lần gieo tới`,
          ),
        );
      else if (event.rollPenalty)
        parts.push(
          t(
            `${who} avancera de ${event.rollPenalty} cases de moins`,
            `${who} moves ${event.rollPenalty} fewer steps next roll`,
            `${who} bị bớt ${event.rollPenalty} bước ở lần gieo tới`,
          ),
        );
      if (event.buySurcharge)
        parts.push(
          t(
            `${who} paiera son prochain achat 25% plus cher`,
            `${who} pays 25% more for the next buy or build`,
            `${who} mua/xây lần tới đắt thêm 25%`,
          ),
        );
      if (event.skipNextTurn)
        parts.push(
          t(`${who} passe un tour`, `${who} loses a turn`, `${who} mất 1 lượt`),
        );
    } else if (event.type === "PositionsSwapped") {
      const who = name(event.a === actor ? event.b : event.a);
      parts.push(
        t(
          `échange sa case avec ${who}`,
          `swaps places with ${who}`,
          `đổi chỗ đứng với ${who}`,
        ),
      );
    } else if (event.type === "TileSilenced") {
      const owner = state.properties.find((p) => p.tile === event.tile)?.owner;
      const city = tileName(event.tile, state.config);
      const who = owner === null || owner === undefined ? "" : name(owner);
      parts.push(
        t(
          `${city} (${who}) : aucun loyer pendant 1 tour`,
          `${city} (${who}) collects no rent for 1 round`,
          `${city} của ${who} không thu tiền thuê 1 vòng`,
        ),
      );
    }
  }
  if (play.used.armed) {
    const card = play.used.copied ?? play.used.skill;
    parts.push(
      card === 4
        ? t("prochain loyer -50%", "next rent -50%", "lần thuê tới giảm 50%")
        : t(
            "prochain loyer à 30%",
            "pays 30% of the next rent",
            "lần thuê tới chỉ trả 30%",
          ),
    );
  }
  return parts.length
    ? parts.join(" · ")
    : t("personne n'est touché", "nobody is affected", "không ai bị ảnh hưởng");
}

/** Scale to show on a card: only rooms with troll cards scale amounts. */
export function skillScale(state: PublicState): number {
  return state.config.trollSkills === true ? trollScalePercent(state) : 100;
}
