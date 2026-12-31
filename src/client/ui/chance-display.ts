import { CHANCE_CARD_POLARITY } from "../../shared/engine/card-polarity.js";

export { CHANCE_CARD_POLARITY };

import {
  CHANCE_AMOUNTS,
  ECONOMY,
  ruleEconomy,
} from "../../shared/board/index.js";
import {
  arrivalSalary,
  BAD_CHANCE_CARDS,
  type ChanceCard,
  chanceDeck,
  chanceRule,
  economyRule,
  type GameConfig,
  type GameEvent,
  type PublicState,
  worldTourRule,
} from "../../shared/engine/index.js";
import { isVietnamBoard, translate as t } from "../i18n.js";
import { money, tileName } from "./board-display.js";

import { cardName } from "./card-names.js";

export { CARD_NAMES, cardName } from "./card-names.js";
/** Extra rules for reference browsing, without exposing the private deck order. */
export function describeChanceCardDetails(
  card: ChanceCard,
  config: GameConfig,
): readonly string[] {
  const rules = ruleEconomy(economyRule(config));
  const sale = config.sellBackPercent ?? rules.sellBackPercent;
  const shielded = t(
    "Un bouclier sur la propriété choisie bloque l’attaque et se brise.",
    "A shield on the chosen property blocks the attack and breaks.",
    "Lá chắn trên tài sản sẽ chặn đòn rồi vỡ.",
  );
  const noTarget = t(
    "Sans cible éligible, la carte est défaussée sans effet.",
    "If there is no eligible target, the card is discarded without effect.",
    "Nếu không có mục tiêu phù hợp, thẻ bị bỏ và không có tác dụng.",
  );
  const gifts =
    config.giftCanBankrupt === false
      ? t(
          "Dans cette salle, chaque cadeau est limité au cash disponible du joueur qui paie : il ne provoque ni vente ni faillite.",
          "In this room, each gift is capped at the payer’s available cash: it cannot force a sale or bankruptcy.",
          "Quà tặng không vượt quá tiền mặt hiện có nên không buộc người tặng bán tài sản hay phá sản.",
        )
      : t(
          "Dans cette salle, ce paiement peut obliger le joueur à vendre des propriétés ou entraîner sa faillite.",
          "In this room, this payment can force the payer to sell properties or go bankrupt.",
          "Khoản này có thể buộc người trả bán tài sản hoặc phá sản.",
        );
  switch (card) {
    case "City Auction":
    case "Beach Auction":
    case "Express Train":
      return [
        t(
          "Sans terrain libre correspondant, recevez 50K.",
          "If no matching property is free, collect 50K.",
          "Nếu không còn ô trống phù hợp, nhận 50K.",
        ),
      ];
    case "Heritage Fund":
      return [
        t(
          "Sans ville admissible, recevez 60K.",
          "Without an eligible city, collect 60K.",
          "Nếu không có thành phố đủ điều kiện, nhận 60K.",
        ),
      ];
    case "Lucky Envelope":
    case "Night Market":
    case "Bank Dividend":
    case "Tourist Season":
    case "Beach Break":
    case "Street Repairs":
    case "Monsoon":
    case "Lantern Festival":
      return [];
    case "Grand Tour":
      return [
        t(
          "Le trajet suit le plateau dans le sens du jeu et compte un tour complet. Il ne donne pas de lancer supplémentaire sur un double.",
          "Move clockwise and complete a lap. This move does not grant another roll for doubles.",
          "Đi theo chiều kim đồng hồ và hoàn thành một vòng. Gieo đôi không được thêm lượt khi di chuyển bằng thẻ này.",
        ),
      ];
    case "Stranded":
      return [
        t(
          `Ce transfert termine votre tour, sans salaire ni tour complet. La traversée coûte ${money(rules.islandReleaseFee)} ; vous êtes aussi libéré après ${rules.islandMaxFailedEscapes} tentatives de double ratées.${config.escapeCard === true ? " Une carte d’évasion permet aussi de repartir sans payer." : ""}`,
          `This transfer ends your turn, without salary or lap credit. The fare is ${money(rules.islandReleaseFee)}; you are also released after ${rules.islandMaxFailedEscapes} failed doubles attempts.${config.escapeCard === true ? " An escape card also lets you leave without paying." : ""}`,
          isVietnamBoard()
            ? `Bạn hết lượt, không nhận lương hay tính vòng. Tiền bảo lãnh là ${money(rules.islandReleaseFee)}. Bạn cũng được thả sau ${rules.islandMaxFailedEscapes} lần gieo đôi thất bại.${config.escapeCard === true ? " Bạn cũng có thể dùng thẻ để được thả miễn phí." : ""}`
            : `Bạn hết lượt, không nhận lương hay tính vòng. Vé rời đảo giá ${money(rules.islandReleaseFee)}. Bạn cũng được thả sau ${rules.islandMaxFailedEscapes} lần gieo đôi thất bại.${config.escapeCard === true ? " Bạn cũng có thể dùng thẻ để được thả miễn phí." : ""}`,
        ),
      ];
    case "Jet Set":
      return [
        t(
          `Le trajet suit le sens du jeu : franchir le départ rapporte ${money(config.startSalary)} et compte un tour. Au prochain tour, un vol coûte ${money(ECONOMY.worldTourFee)} ; vous pouvez aussi lancer les dés normalement.`,
          `Move clockwise: passing Start pays ${money(config.startSalary)} and counts a lap. On your next turn, a flight costs ${money(ECONOMY.worldTourFee)}; you may also roll normally.`,
          `Đi theo chiều kim đồng hồ. Qua ô Xuất phát nhận ${money(config.startSalary)} và tính một vòng. Lượt sau có thể bay với giá ${money(ECONOMY.worldTourFee)} hoặc gieo như thường.`,
        ),
        rules.travelToFreeProperties
          ? worldTourRule(config) === "free-and-own"
            ? t(
                "Le vol vise une propriété libre ou l’une des vôtres.",
                "Fly to an unowned property or one of your own.",
                "Bay đến đất vô chủ hoặc đất của bạn.",
              )
            : t(
                "Le vol vise une propriété libre. S’il n’en reste aucune, choisissez une de vos propriétés.",
                "Fly to an unowned property. If none remain, choose one of your own properties.",
                "Bay đến đất vô chủ. Nếu không còn, chọn đất của bạn.",
              )
          : t(
              "Le vol peut viser toute autre case du plateau.",
              "Fly to any other space on the board.",
              "Bay đến ô khác bất kỳ.",
            ),
      ];
    case "Stadium Call":
      return [
        t(
          `Le trajet suit le sens du jeu ; franchir le départ rapporte ${money(config.startSalary)} et compte un tour.`,
          `Move clockwise; passing Start pays ${money(config.startSalary)} and counts a lap.`,
          `Đi theo chiều kim đồng hồ. Qua ô Xuất phát nhận ${money(config.startSalary)} và tính một vòng.`,
        ),
        rules.championshipPersists
          ? t(
              "Vous pouvez refuser d’organiser le championnat. Son multiplicateur continue d’augmenter lorsqu’il change de ville et reste attaché à sa case si elle change de propriétaire.",
              "You may decline to host. Its multiplier keeps increasing when it moves to another city and stays on its space if ownership changes.",
              isVietnamBoard()
                ? "Bạn có thể từ chối tổ chức. Hệ số thuê tăng khi gia hạn."
                : "Bạn có thể từ chối đăng cai. Hệ số thuê tăng khi gia hạn.",
            )
          : t(
              `Organisez gratuitement le championnat si vous avez une ville éligible. Le déplacer remet le multiplicateur à ×${CHANCE_AMOUNTS.initialHostMultiplier} ; un changement de propriétaire l’annule.`,
              `Host for free if you have an eligible city. Moving it resets the multiplier to ×${CHANCE_AMOUNTS.initialHostMultiplier}; an ownership change clears it.`,
              isVietnamBoard()
                ? `Miễn phí tổ chức nếu có thành phố phù hợp. Chuyển địa điểm đặt lại hệ số thành ×${CHANCE_AMOUNTS.initialHostMultiplier}. Đổi chủ sẽ hủy Concert.`
                : `Miễn phí đăng cai nếu có thành phố phù hợp. Chuyển địa điểm đặt lại hệ số thành ×${CHANCE_AMOUNTS.initialHostMultiplier}. Đổi chủ sẽ hủy giải.`,
            ),
        t(
          "Sans ville éligible, vous rejoignez tout de même le championnat, mais ne pouvez pas l’organiser.",
          "If you have no eligible city, you still move to the Championship but cannot host it.",
          "Nếu không có thành phố phù hợp, bạn vẫn dừng tại ô này.",
        ),
      ];
    case "Windfall":
      return [
        t(
          "Le versement est immédiat. Cette carte ne se conserve pas.",
          "The payment is immediate. You do not keep this card.",
          "Thanh toán ngay, không cần di chuyển.",
        ),
      ];
    case "Parking Fine":
      return [
        t(
          "Si votre cash ne suffit pas, vendez des propriétés pour régler la dette. Une dette impossible à couvrir entraîne la faillite.",
          "If you lack cash, sell properties to cover the debt. A debt you cannot cover causes bankruptcy.",
          "Nếu thiếu tiền, bán tài sản để trả nợ.",
        ),
      ];
    case "Birthday":
      return [gifts];
    case "Audit":
      return chanceRule(config) === "reworked"
        ? [
            t(
              `Le trajet suit le sens du jeu : franchir le départ rapporte ${money(config.startSalary)} et compte un tour. Le centre des impôts prélève ensuite ${ECONOMY.taxPercent} % de la valeur de vos propriétés.`,
              `Move clockwise: passing Start pays ${money(config.startSalary)} and counts a lap. The Tax office then charges ${ECONOMY.taxPercent}% of your properties’ value.`,
              `Đi theo chiều kim đồng hồ. Qua ô Xuất phát nhận ${money(config.startSalary)} và tính một vòng. Sau đó nộp thuế ${ECONOMY.taxPercent}% giá trị tài sản.`,
            ),
          ]
        : [
            t(
              "Le montant est arrondi à l’unité supérieure. Un cash nul ou négatif ne produit aucun paiement.",
              "The amount is rounded up to a whole unit. Zero or negative cash produces no charge.",
              "Số tiền được làm tròn lên đơn vị nguyên.",
            ),
          ];
    case "Guardian Angel":
    case "Coupon":
      return [
        t(
          "Vous choisissez de la jouer lorsqu’un loyer est dû. Une seule carte peut être utilisée par paiement ; elle est ensuite défaussée. Vous ne pouvez garder qu’un exemplaire de chaque protection.",
          "Choose whether to play it when rent is due. Use at most one card per payment, then discard it. You may hold only one of each protection.",
          "Bạn có thể chọn dùng thẻ khi đến hạn trả tiền thuê.",
        ),
        ...(card === "Coupon"
          ? [
              t(
                "Le loyer réduit est arrondi à l’unité supérieure.",
                "The reduced rent is rounded up to a whole unit.",
                "Tiền thuê sau giảm được làm tròn lên.",
              ),
            ]
          : []),
      ];
    case "Earthquake":
      return [
        t(
          "Choisissez une ville adverse construite, hôtels compris. Les terrains nus et les plages sont exclus. Le niveau retiré n’est pas remboursé.",
          "Choose an opponent’s built city, including Hotels. Bare land and beaches are excluded. The removed level is not refunded.",
          "Chọn thành phố đã xây của đối thủ, kể cả khách sạn. Không áp dụng cho đất trống và biển. Không hoàn tiền cấp bị phá.",
        ),
        shielded,
        noTarget,
      ];
    case "Forced Sale":
      return [
        t(
          `Choisissez une propriété adverse, plages comprises. Son propriétaire la revend à la banque pour ${sale} % de sa valeur. Un hôtel perd seulement son dernier niveau, remboursé de la même façon.`,
          `Choose an opponent’s property, beaches included. Its owner sells it to the bank for ${sale}% of its value. A Hotel only loses its top level, refunded the same way.`,
          `Chọn tài sản đối thủ, kể cả biển. Chủ bán lại cho ngân hàng với giá ${sale}% giá trị. Khách sạn chỉ mất cấp trên cùng và được hoàn theo cùng tỷ lệ.`,
        ),
        shielded,
        noTarget,
      ];
    case "Shield":
      return [
        t(
          "Choisissez une de vos propriétés. La prochaine attaque visée sur elle (tremblement de terre, coupure de courant, vente forcée, échange de terrain) est bloquée et brise le bouclier. Les rachats ne sont pas bloqués, et un nouveau propriétaire perd le bouclier.",
          "Choose one of your properties. The next attack aimed at it (earthquake, power cut, forced sale, land swap) is blocked and breaks the shield. Buyouts are not blocked, and a new owner loses the shield.",
          "Chọn tài sản của bạn để chặn lần tấn công tiếp theo.",
        ),
        noTarget,
      ];
    case "Patron":
      return [
        t(
          "Choisissez une de vos villes, avec les mêmes limites que Coup de pouce. L’adversaire qui a le plus de cash paie ce niveau à la banque ; en cas d’égalité, le premier dans l’ordre des tours.",
          "Choose one of your cities, with the same limits as Contractor. The opponent with the most cash pays the bank for that level; if tied, the first in turn order.",
          "Chọn thành phố của bạn để nâng cấp bằng tiền của đối thủ giàu nhất.",
        ),
        gifts,
        noTarget,
      ];
    case "Fan Trip":
      return [
        t(
          `Le trajet suit le sens du jeu ; franchir le départ rapporte ${money(config.startSalary)}. Payez le loyer de la ville hôte si elle ne vous appartient pas. Sans championnat organisé, la carte n’a aucun effet. Cette carte est rare.`,
          `Move clockwise; passing Start pays ${money(config.startSalary)}. Pay the host city’s rent unless you own it. With no championship hosted, the card has no effect. This card is rare.`,
          isVietnamBoard()
            ? `Đi theo chiều kim đồng hồ. Qua ô Xuất phát nhận ${money(config.startSalary)}. Trả tiền thuê nếu bạn không sở hữu nơi tổ chức. Chưa có Concert thì thẻ hiếm này không có tác dụng.`
            : `Đi theo chiều kim đồng hồ. Qua ô Xuất phát nhận ${money(config.startSalary)}. Trả tiền thuê nếu bạn không sở hữu nơi đăng cai. Chưa có giải thì thẻ hiếm này không có tác dụng.`,
        ),
      ];
    case "Gift":
      return [
        t(
          "Choisissez une de vos villes, hors hôtels et plages. Elle revient avec ses bâtiments à l’adversaire qui a le moins de cash ; en cas d’égalité, le premier dans l’ordre des tours.",
          "Choose one of your cities, except Hotels and beaches. It goes with its buildings to the opponent with the least cash; if tied, the first in turn order.",
          "Chọn thành phố không có khách sạn, không chọn biển. Tặng cả công trình cho đối thủ ít tiền mặt nhất. Nếu hòa, ưu tiên thứ tự lượt.",
        ),
        noTarget,
      ];
    case "Roll Again":
      return [
        t(
          "Vous relancez les dés après cette carte. Si un double vous donne déjà un lancer, il n’y en a pas un deuxième.",
          "You roll the dice again after this card. If doubles already give you a roll, you do not get a second one.",
          "Gieo thêm một lần sau khi dùng thẻ.",
        ),
      ];
    case "Land Swap":
      return [
        t(
          "Votre ville est choisie automatiquement selon le prix du terrain, sans ses bâtiments. Vous pouvez refuser l’échange. Les deux villes conservent leurs bâtiments ; les plages sont exclues.",
          "Your city is selected automatically by land price, excluding buildings. You may decline the swap. Both cities keep their buildings; beaches are excluded.",
          "Thành phố phù hợp rẻ nhất của bạn được chọn tự động.",
        ),
        shielded,
        noTarget,
      ];
    case "Detour":
      return [
        ...(chanceRule(config) === "reworked"
          ? [
              t(
                "Un dé décide du nombre de cases, de 1 à 6.",
                "A die decides how many spaces, from 1 to 6.",
                "Gieo một xúc xắc để xác định số ô từ 1 đến 6.",
              ),
            ]
          : []),
        t(
          "Même si vous traversez le départ à reculons, vous ne recevez pas de salaire et ne comptez pas de tour complet. Ce déplacement ne donne pas de lancer supplémentaire sur un double.",
          "Crossing Start backwards pays no salary and does not count a lap. This move does not grant another roll for doubles.",
          "Đi lùi qua ô Xuất phát không nhận lương và không tính vòng.",
        ),
      ];
    case "Tailwind":
      return [
        t(
          `Un dé décide du nombre de cases, de 1 à 6. Franchir le départ rapporte ${money(config.startSalary)} et compte un tour. Ce déplacement ne donne pas de lancer supplémentaire sur un double.`,
          `A die decides how many spaces, from 1 to 6. Passing Start pays ${money(config.startSalary)} and counts a lap. This move does not grant another roll for doubles.`,
          `Gieo một xúc xắc để đi 1 đến 6 ô. Qua Xuất phát nhận ${money(config.startSalary)} và tính một vòng. Không được thêm lượt gieo đôi.`,
        ),
      ];
    case "Power Cut":
      if (config.roundPowerCut)
        return [
          t(
            `Coupure pendant 3 manches ou ${CHANCE_AMOUNTS.powerCutLaps} passages du propriétaire par le départ (première échéance atteinte). La vente rétablit le courant.`,
            `No rent for 3 rounds or until the owner passes Start ${CHANCE_AMOUNTS.powerCutLaps} times (whichever comes first). Changing owners restores power.`,
            `Cúp điện một thành phố đối thủ tối đa 3 vòng bàn hoặc đến khi chủ qua Xuất phát ${CHANCE_AMOUNTS.powerCutLaps} lần (tùy điều kiện nào đến trước). Đổi chủ có điện lại ngay.`,
          ),
          shielded,
          noTarget,
        ];
      return [
        t(
          `Choisissez une ville adverse, hôtels compris. Elle ne rapporte aucun loyer tant que son propriétaire n’a pas franchi le départ ${CHANCE_AMOUNTS.powerCutLaps} fois. Un nouveau propriétaire rétablit le courant ; les plages sont exclues.`,
          `Choose an opponent’s city, Hotels included. It earns no rent until its owner has passed Start ${CHANCE_AMOUNTS.powerCutLaps} times. A new owner restores the power; beaches are excluded.`,
          `Chọn thành phố đối thủ, kể cả khách sạn. Miễn thuê đến khi chủ qua Xuất phát ${CHANCE_AMOUNTS.powerCutLaps} lần. Đổi chủ sẽ có điện lại. Không áp dụng cho biển.`,
        ),
        shielded,
        noTarget,
      ];
    case "Contractor":
      return [
        config.hotelsDirectly === true
          ? t(
              "Le réglage hôtels directs autorise cette carte à construire jusqu’à l’hôtel, même avant votre premier tour complet.",
              "The direct Hotels setting lets this card build up to a Hotel, even before your first completed lap.",
              "Luật xây thẳng khách sạn cho phép nâng cấp sớm.",
            )
          : t(
              `Avant votre premier tour complet, la limite est de ${rules.firstLapHouseCap} maisons. Après un tour complet, cette carte peut offrir l’hôtel sans attendre un retour sur la ville.`,
              `Before your first completed lap, the limit is ${rules.firstLapHouseCap} houses. After a lap, this card can grant a Hotel without waiting to revisit the city.`,
              `Trước khi hết vòng đầu, tối đa ${rules.firstLapHouseCap} nhà. Sau đó thẻ có thể nâng lên khách sạn ngay, không cần quay lại.`,
            ),
        t(
          "Les plages, les hôtels et les monuments ne sont pas des cibles éligibles.",
          "Beaches, Hotels and Landmarks are not eligible targets.",
          "Không áp dụng cho biển, khách sạn và công trình biểu tượng.",
        ),
        noTarget,
      ];
    case "Rescue Boat":
      return [
        t(
          "Les pions restent sur place. Sans joueur bloqué sur l’île, la carte n’a aucun effet.",
          "Pawns stay in place. If nobody is on the Island, the card has no effect.",
          isVietnamBoard()
            ? "Quân cờ giữ nguyên vị trí. Nếu không ai trong tù, thẻ không có tác dụng."
            : "Quân cờ giữ nguyên vị trí. Nếu không ai ở đảo, thẻ không có tác dụng.",
        ),
      ];
    case "Escape":
      return [
        t(
          "Gardez cette carte jusqu’au début d’un de vos tours sur l’île. Elle vous libère sans payer ; lancez ensuite les dés normalement. Elle est défaussée après usage. Vous ne pouvez en garder qu’un exemplaire.",
          "Keep this card until the start of one of your turns on the Island. Leave without paying, then roll normally. Discard it after use. You may hold only one escape card.",
          isVietnamBoard()
            ? "Giữ thẻ đến đầu một lượt của bạn trong tù."
            : "Giữ thẻ đến đầu một lượt của bạn trên đảo.",
        ),
      ];
    case "Charity":
      return [
        t(
          "En cas d’égalité, le premier adversaire dans l’ordre des tours reçoit le cadeau.",
          "If cash balances are tied, the first opponent in turn order receives the gift.",
          "Nếu bằng tiền mặt, ưu tiên người đi trước theo thứ tự lượt.",
        ),
        gifts,
      ];
    default:
      return [];
  }
}
export type CardDraw = Extract<GameEvent, { type: "CardDrawn" }>;
export type CardPresentation = {
  title: string;
  /** How to play: the full description beside the badge and notes. */
  text: string;
  badge: string;
  /** In game: one short sentence under the card's drawing. */
  short: string;
  tone: "gain" | "cost" | "travel" | "keep";
};

/** Card copy reads the same amounts as the engine; it never applies an effect. */
export function describeCard(
  event: CardDraw,
  state: PublicState,
  effect?: GameEvent,
): CardPresentation {
  const card = describeChanceCard(event.card, state.config, event.roll);
  if (
    event.card === "Dog Chase" ||
    event.card === "Cash on Delivery" ||
    event.card === "Raise Road" ||
    event.card === "Land Tour" ||
    event.card === "Film Crew" ||
    event.card === "Brick Delivery" ||
    event.card === "Wrong Address" ||
    event.card === "Bubble Tea Roof"
  ) {
    if (
      effect?.type === "PropertyUpgraded" ||
      effect?.type === "PropertyDowngraded"
    ) {
      const owner =
        effect.type === "PropertyUpgraded" ? effect.seat : event.seat;
      const name = state.players.find((p) => p.seat === owner)?.name;
      const before =
        effect.level + (effect.type === "PropertyUpgraded" ? -1 : 1);
      return {
        ...card,
        short: [
          name,
          tileName(effect.tile, state.config),
          t("Niveau", "Level", "Cấp") +
            " " +
            before +
            " → " +
            effect.level +
            (effect.type === "PropertyDowngraded" ? " · +120K" : ""),
        ].join(" · "),
      };
    }
    if (effect?.type === "MoneyTransferred" && effect.reason === event.card)
      return {
        ...card,
        tone: "gain",
        badge: "+50K",
        short: t(
          "Aucune ville éligible. Prime de 50K.",
          "No eligible city. Collect 50K instead.",
          "Không có ô phù hợp. Nhận 50K thay thế.",
        ),
      };
  }
  if (
    (event.card === "Guardian Angel" ||
      event.card === "Coupon" ||
      event.card === "Escape") &&
    !event.kept
  ) {
    return {
      ...card,
      badge: t(
        "Déjà dans votre main",
        "Already in your hand",
        "Bạn đã có thẻ này",
      ),
      short: t(
        "Déjà dans votre main.",
        "Already in your hand.",
        "Bạn đã có thẻ này.",
      ),
      text:
        event.card === "Guardian Angel"
          ? t(
              "Vous possédez déjà cette protection. Ce doublon ne rejoint pas votre main.",
              "You already have this protection. The duplicate is not added to your hand.",
              "Bạn đã có lá chắn này. Thẻ trùng sẽ bị bỏ.",
            )
          : event.card === "Coupon"
            ? t(
                "Vous possédez déjà ce bon. Ce doublon ne rejoint pas votre main.",
                "You already have this coupon. The duplicate is not added to your hand.",
                "Bạn đã có phiếu giảm giá này. Thẻ trùng sẽ bị bỏ.",
              )
            : t(
                "Vous possédez déjà une carte d’évasion. Ce doublon ne rejoint pas votre main.",
                "You already have an escape card. The duplicate is not added to your hand.",
                isVietnamBoard()
                  ? "Bạn đã có thẻ ra tù. Thẻ trùng sẽ bị bỏ."
                  : "Bạn đã có thẻ thoát đảo. Thẻ trùng sẽ bị bỏ.",
              ),
    };
  }
  return card;
}

/** The catalogue and drawn cards share the room's frozen rules and amounts. */
export function describeChanceCard(
  card: ChanceCard,
  config: GameConfig,
  /** The die a drawn Detour or Tailwind rolled; absent in the catalogue. */
  roll?: number,
): CardPresentation {
  const base = { title: cardName(card), tone: "gain" as const };
  const steps = roll === undefined ? "1-6" : `${roll}`;
  const rules = ruleEconomy(economyRule(config));
  // Landmarks guard prototype rooms; Hotels guard reference rooms from transfers.
  const reference = rules.topLevel === 4;
  switch (card) {
    case "City Auction": {
      const text = t(
        "La prochaine ville libre est mise aux enchères à 60 % du prix.",
        "Auction the next unowned city at 60% of its land price.",
        "Đấu giá thành phố trống tiếp theo từ 60% giá đất.",
      );
      return { ...base, text, short: text, badge: "60%", tone: "travel" };
    }
    case "Beach Auction": {
      const text = t(
        "La prochaine plage libre est mise aux enchères à 60 % du prix.",
        "Auction the next unowned beach at 60% of its price.",
        "Đấu giá khu biển đảo trống tiếp theo từ 60% giá đất.",
      );
      return { ...base, text, short: text, badge: "60%", tone: "travel" };
    }
    case "Lucky Envelope": {
      const text = t(
        "Recevez 20K par point du dé.",
        "Collect 20K for each pip on the die.",
        "Nhận 20K nhân với số chấm trên xúc xắc.",
      );
      return {
        ...base,
        text,
        short: text,
        badge: roll ? money(roll * 20000) : "× 20K",
        tone: "gain",
      };
    }
    case "Night Market": {
      const text = t(
        "Recevez 40K et 15K par propriété, jusqu’à six.",
        "Collect 40K plus 15K per property, counting up to six.",
        "Nhận 40K và thêm 15K mỗi tài sản, tính tối đa 6 tài sản.",
      );
      return {
        ...base,
        text,
        short: text,
        badge: "+40K / +130K",
        tone: "gain",
      };
    }
    case "Bank Dividend": {
      const text = t(
        "Recevez 120K avec une épargne, sinon 60K.",
        "Collect 120K with active savings, otherwise 60K.",
        "Có sổ tiết kiệm nhận 120K, chưa gửi nhận 60K.",
      );
      return {
        ...base,
        text,
        short: text,
        badge: "+60K / +120K",
        tone: "gain",
      };
    }
    case "Tourist Season": {
      const text = t(
        "Recevez 50K et 35K par plage possédée.",
        "Collect 50K plus 35K per beach you own.",
        "Nhận 50K và thêm 35K mỗi khu biển đảo bạn sở hữu.",
      );
      return { ...base, text, short: text, badge: "+50K", tone: "gain" };
    }
    case "Express Train": {
      const text = t(
        "Avancez jusqu’au prochain terrain libre.",
        "Move to the next unowned property.",
        "Đến ô đất trống tiếp theo và có thể mua ngay.",
      );
      return { ...base, text, short: text, badge: "→", tone: "travel" };
    }
    case "Beach Break": {
      const text = t(
        "Rejoignez la prochaine plage et appliquez ses règles.",
        "Visit the next beach. Normal landing rules apply.",
        "Đến khu biển đảo tiếp theo. Vẫn phải trả tiền thuê nếu có chủ.",
      );
      return { ...base, text, short: text, badge: "→", tone: "travel" };
    }
    case "Heritage Fund": {
      const text = t(
        "Améliorez gratuitement votre première ville admissible.",
        "Upgrade your first eligible city for free.",
        "Nâng miễn phí một cấp cho thành phố đầu tiên đủ điều kiện.",
      );
      return { ...base, text, short: text, badge: "+1", tone: "gain" };
    }
    case "Street Repairs": {
      const text = t(
        "Payez 20K puis 10K par propriété, jusqu’à cinq.",
        "Pay 20K plus 10K per property, counting up to five.",
        "Trả 20K và thêm 10K mỗi tài sản, tính tối đa 5 tài sản.",
      );
      return { ...base, text, short: text, badge: "-20K / -70K", tone: "cost" };
    }
    case "Monsoon": {
      const text = t(
        "Payez 60K de réparations après la pluie.",
        "Pay 60K to repair rain damage.",
        "Trả 60K để sửa thiệt hại do mưa lớn.",
      );
      return { ...base, text, short: text, badge: "-60K", tone: "cost" };
    }
    case "Lantern Festival": {
      const text = t(
        "La banque vous donne 100K et verse 30K aux autres joueurs.",
        "The bank pays you 100K and every other player 30K.",
        "Bạn nhận 100K. Mỗi người chơi khác nhận 30K từ ngân hàng.",
      );
      return { ...base, text, short: text, badge: "+100K", tone: "gain" };
    }
    case "Grand Tour":
      return {
        ...base,
        tone: "travel",
        badge: t("Retour au départ", "Back to Start", "Về ô Xuất phát"),
        short: t(
          "Allez au Départ et touchez votre salaire.",
          "Go to Start and collect your salary.",
          "Về ô Xuất phát và nhận lương.",
        ),
        text: t(
          `Rejoignez le Départ. Vous vous y arrêtez, donc le salaire versé est de ${money(arrivalSalary(config))}.`,
          `Move to Start. You land on it, so the salary paid is ${money(arrivalSalary(config))}.`,
          `Về đúng ô Xuất phát để nhận ${money(arrivalSalary(config))}.`,
        ),
      };
    case "Stranded":
      return {
        ...base,
        tone: "cost",
        badge: t(
          "Escale sur l’île",
          "Go to the Island",
          isVietnamBoard() ? "Vào Nhà tù Hỏa Lò" : "Ra đảo",
        ),
        short: t(
          "Allez sur l’île.",
          "Go to the Island.",
          isVietnamBoard() ? "Đến Nhà tù Hỏa Lò." : "Đi ra đảo.",
        ),
        text: t(
          `Rejoignez l’Île paisible. Repartez avec un double, en payant la traversée${config.escapeCard === true ? ", avec une carte d’évasion" : ""} ou grâce au bateau de secours.`,
          `Move to the Island. Leave by rolling doubles, paying the fare${config.escapeCard === true ? ", using an escape card" : ""} or when the rescue boat calls.`,
          isVietnamBoard()
            ? `Vào Nhà tù Hỏa Lò. Gieo đôi, trả tiền bảo lãnh${config.escapeCard === true ? ", dùng thẻ ra tù" : ""} hoặc chờ lệnh ân xá để ra tù.`
            : `Ra đảo. Gieo đôi, trả vé${config.escapeCard === true ? ", dùng thẻ thoát đảo" : ""} hoặc chờ tàu cứu hộ để rời đảo.`,
        ),
      };
    case "Jet Set":
      return {
        ...base,
        tone: "travel",
        badge: t(
          "Tour du monde",
          "World tour",
          isVietnamBoard() ? "Sân bay Tân Sơn Nhất" : "Du lịch thế giới",
        ),
        short: t(
          "Allez au Tour du monde.",
          "Go to World tour.",
          isVietnamBoard()
            ? "Đến ô Sân bay Tân Sơn Nhất."
            : "Đến ô Du lịch thế giới.",
        ),
        text: t(
          "Rejoignez le Tour du monde. À votre prochain tour, choisissez une destination.",
          "Move to World tour. On your next turn, choose a destination.",
          isVietnamBoard()
            ? "Đến ô Sân bay Tân Sơn Nhất. Lượt sau bạn có thể bay hoặc gieo xúc xắc."
            : "Đến ô Du lịch thế giới. Lượt sau bạn có thể bay hoặc gieo xúc xắc.",
        ),
      };
    case "Stadium Call":
      return {
        ...base,
        tone: "travel",
        badge: t(
          "Direction le championnat",
          "Go to the Championship",
          isVietnamBoard() ? "Đến ô Concert" : "Đến ô Giải đấu",
        ),
        short: t(
          "Allez au Championnat.",
          "Go to the Championship.",
          isVietnamBoard() ? "Đến ô Concert." : "Đến ô Giải đấu.",
        ),
        text: reference
          ? t(
              `Rejoignez le Championnat. Organisez-le dans une de vos villes : ${money(rules.championshipFee)} pour le déplacer, gratuit pour le renouveler. Chaque édition ajoute ×1 au loyer, jusqu’à ×${rules.maxHostMultiplier}.`,
              `Move to the Championship. Host it in one of your cities: ${money(rules.championshipFee)} to move it, free to renew it. Each edition adds ×1 to the rent, up to ×${rules.maxHostMultiplier}.`,
              isVietnamBoard()
                ? `Đến ô Concert. Chuyển nơi tổ chức tốn ${money(rules.championshipFee)}, gia hạn miễn phí. Mỗi kỳ tăng hệ số thuê thêm ×1, tối đa ×${rules.maxHostMultiplier}.`
                : `Đến ô Giải đấu. Chuyển nơi đăng cai tốn ${money(rules.championshipFee)}, gia hạn miễn phí. Mỗi kỳ tăng hệ số thuê thêm ×1, tối đa ×${rules.maxHostMultiplier}.`,
            )
          : t(
              `Rejoignez le Championnat. Une ville éligible, hors monuments, peut l’accueillir : son loyer sera multiplié jusqu’à ×${rules.maxHostMultiplier}.`,
              `Move to the Championship. An eligible city without a landmark can host it, multiplying its rent up to ×${rules.maxHostMultiplier}.`,
              isVietnamBoard()
                ? `Đến ô Concert. Thành phố hợp lệ chưa có công trình biểu tượng có thể tổ chức để tăng tiền thuê tối đa ×${rules.maxHostMultiplier}.`
                : `Đến ô Giải đấu. Thành phố hợp lệ chưa có công trình biểu tượng có thể đăng cai để tăng tiền thuê tối đa ×${rules.maxHostMultiplier}.`,
            ),
      };
    case "Windfall":
      return {
        ...base,
        badge: `+ ${money(CHANCE_AMOUNTS.windfall)}`,
        short: t(
          `Recevez ${money(CHANCE_AMOUNTS.windfall)} de la banque.`,
          `Collect ${money(CHANCE_AMOUNTS.windfall)} from the bank.`,
          `Nhận ${money(CHANCE_AMOUNTS.windfall)} từ ngân hàng.`,
        ),
        text: t(
          "La banque vous verse cette somme.",
          "Collect this amount from the bank.",
          "Nhận khoản này từ ngân hàng.",
        ),
      };
    case "Parking Fine":
      return {
        ...base,
        tone: "cost",
        badge: `- ${money(CHANCE_AMOUNTS.fine)}`,
        short: t(
          `Payez ${money(CHANCE_AMOUNTS.fine)}.`,
          `Pay ${money(CHANCE_AMOUNTS.fine)}.`,
          `Trả ${money(CHANCE_AMOUNTS.fine)}.`,
        ),
        text: t(
          "Réglez cette amende de stationnement à la banque.",
          "Pay this parking fine to the bank.",
          "Nộp phạt đỗ xe cho ngân hàng.",
        ),
      };
    case "Birthday":
      return {
        ...base,
        badge: t(
          `${money(CHANCE_AMOUNTS.birthday)} par adversaire`,
          `${money(CHANCE_AMOUNTS.birthday)} from each opponent`,
          `${money(CHANCE_AMOUNTS.birthday)} từ mỗi đối thủ`,
        ),
        short: t(
          `Recevez ${money(CHANCE_AMOUNTS.birthday)} de chaque adversaire.`,
          `Collect ${money(CHANCE_AMOUNTS.birthday)} from each opponent.`,
          `Thu ${money(CHANCE_AMOUNTS.birthday)} từ mỗi đối thủ.`,
        ),
        text: t(
          "Chaque adversaire encore en jeu vous offre cette somme, selon les règles de cadeaux de la salle.",
          "Each opponent still in the game gives you this amount, subject to the room’s gift rules.",
          "Mỗi đối thủ còn chơi tặng bạn khoản này.",
        ),
      };
    case "Audit":
      if (chanceRule(config) === "reworked")
        return {
          ...base,
          tone: "cost",
          badge: t(
            "Direction les impôts",
            "Go to the Tax office",
            "Đến cơ quan thuế",
          ),
          short: t(
            "Allez au centre des impôts.",
            "Go to the Tax office.",
            "Đến cơ quan thuế.",
          ),
          text: t(
            "Rejoignez le centre des impôts et payez-y l’impôt sur vos propriétés.",
            "Move to the Tax office and pay the tax on your properties there.",
            "Đến cơ quan thuế và đóng thuế.",
          ),
        };
      return {
        ...base,
        tone: "cost",
        short: t(
          `Payez ${CHANCE_AMOUNTS.auditPercent} % de votre cash.`,
          `Pay ${CHANCE_AMOUNTS.auditPercent}% of your cash.`,
          `Nộp ${CHANCE_AMOUNTS.auditPercent}% tiền mặt.`,
        ),
        badge: t(
          `${CHANCE_AMOUNTS.auditPercent} % de votre cash`,
          `${CHANCE_AMOUNTS.auditPercent}% of your cash`,
          `${CHANCE_AMOUNTS.auditPercent}% tiền mặt`,
        ),
        text: t(
          "Payez à la banque cette part de votre trésorerie positive.",
          "Pay this share of your positive cash balance to the bank.",
          "Nộp tỷ lệ này trên số tiền mặt dương.",
        ),
      };
    case "Guardian Angel":
      return {
        ...base,
        tone: "keep",
        badge: t("Gardez cette carte", "Keep this card", "Giữ thẻ này"),
        short: t(
          "Gardez-la : un loyer offert.",
          "Keep it: skip one rent.",
          "Giữ để miễn tiền thuê một lần.",
        ),
        text: t(
          "Au prochain loyer, vous pourrez jouer cette carte pour ne rien payer.",
          "Play this card when rent is due to pay nothing.",
          "Dùng khi đến hạn để miễn tiền thuê một lần.",
        ),
      };
    case "Coupon":
      return {
        ...base,
        tone: "keep",
        badge: t(
          "Loyer réduit de moitié",
          "Half-price rent",
          "Giảm nửa tiền thuê",
        ),
        short: t(
          "Gardez-le : un loyer à moitié prix.",
          "Keep it: pay half of one rent.",
          "Giữ để giảm nửa tiền thuê một lần.",
        ),
        text: t(
          "Gardez ce bon : vous pourrez l’utiliser pour diviser un futur loyer par deux.",
          "Keep this coupon to halve a future rent payment.",
          "Giữ phiếu để giảm một nửa tiền thuê lần sau.",
        ),
      };
    case "Earthquake":
      return {
        ...base,
        tone: "cost",
        badge: t(
          "Un bâtiment en moins",
          "Remove one building level",
          "Phá một cấp công trình",
        ),
        short: t(
          "Détruisez un bâtiment adverse.",
          "Knock down an opponent’s building.",
          "Phá một công trình của đối thủ.",
        ),
        text: reference
          ? t(
              "Choisissez une ville adverse construite pour lui retirer un niveau, hôtels compris.",
              "Choose an opponent’s built city to remove one building level, Hotels included.",
              "Chọn thành phố đã xây của đối thủ để hạ một cấp.",
            )
          : t(
              "Si une ville adverse est éligible, choisissez-la pour retirer un niveau de construction. Les monuments sont protégés.",
              "Choose an eligible opponent’s city to remove one building level. Landmarks are protected.",
              "Chọn thành phố phù hợp của đối thủ để trao đổi.",
            ),
      };
    case "Land Swap":
      return {
        ...base,
        tone: "travel",
        badge: t(
          "Échange de propriétés",
          "Swap properties",
          "Đổi bất động sản",
        ),
        short: t(
          "Échangez une ville avec un adversaire.",
          "Swap a city with an opponent.",
          "Đổi một thành phố với đối thủ.",
        ),
        text: reference
          ? t(
              "Votre ville éligible la moins chère peut être échangée contre une ville adverse de prix égal ou inférieur, hors hôtels.",
              "Swap your cheapest eligible city for an opponent’s city of equal or lower land price. Hotels are excluded.",
              "Đổi thành phố hợp lệ rẻ nhất của bạn lấy thành phố có giá đất bằng hoặc thấp hơn. Không áp dụng cho khách sạn.",
            )
          : t(
              "Votre ville éligible la moins chère peut être échangée contre une ville adverse de prix égal ou inférieur, hors monuments.",
              "Swap your cheapest eligible city for an opponent’s city of equal or lower land price. Landmarks are excluded.",
              "Đổi thành phố hợp lệ rẻ nhất lấy thành phố có giá đất bằng hoặc thấp hơn. Không áp dụng cho công trình biểu tượng.",
            ),
      };
    case "Detour": {
      const back =
        chanceRule(config) === "reworked"
          ? steps
          : `${CHANCE_AMOUNTS.detourSteps}`;
      return {
        ...base,
        tone: "travel",
        badge: t(
          `Reculez de ${back} cases`,
          `Move back ${back} spaces`,
          `Lùi ${back} ô`,
        ),
        short: t(
          `Reculez de ${back} cases.`,
          `Move back ${back} spaces.`,
          `Lùi ${back} ô.`,
        ),
        text: t(
          "Reculez, puis appliquez l’effet de votre nouvelle case.",
          "Move back, then resolve the space you land on.",
          "Lùi lại rồi thực hiện yêu cầu ở ô đến.",
        ),
      };
    }
    case "Tailwind":
      return {
        ...base,
        tone: "travel",
        badge: t(
          `Avancez de ${steps} cases`,
          `Move forward ${steps} spaces`,
          `Tiến ${steps} ô`,
        ),
        short: t(
          `Avancez de ${steps} cases.`,
          `Move forward ${steps} spaces.`,
          `Tiến ${steps} ô.`,
        ),
        text: t(
          "Avancez, puis appliquez l’effet de votre nouvelle case.",
          "Move forward, then resolve the space you land on.",
          "Tiến lên rồi thực hiện yêu cầu ở ô đến.",
        ),
      };
    case "Forced Sale":
      return {
        ...base,
        tone: "cost",
        badge: t(
          "Vente forcée adverse",
          "Force an opponent to sell",
          "Buộc đối thủ bán đất",
        ),
        short: t(
          "Forcez un adversaire à vendre une propriété.",
          "Force an opponent to sell a property.",
          "Buộc đối thủ bán một tài sản.",
        ),
        text: t(
          "Choisissez une propriété adverse : elle retourne à la banque et son propriétaire est remboursé. Un hôtel perd seulement un niveau.",
          "Choose an opponent’s property: it returns to the bank and its owner is refunded. A Hotel only loses one level.",
          "Chọn tài sản của đối thủ để bán lại cho ngân hàng.",
        ),
      };
    case "Shield":
      return {
        ...base,
        tone: "keep",
        badge: t(
          "Protège une propriété",
          "Protect a property",
          "Bảo vệ bất động sản",
        ),
        short: t(
          "Protégez une de vos propriétés.",
          "Protect one of your properties.",
          "Bảo vệ một bất động sản của bạn.",
        ),
        text: t(
          "Un bouclier flotte sur la propriété choisie et bloque la prochaine attaque.",
          "A shield floats over the chosen property and blocks the next attack.",
          "Lá chắn bảo vệ tài sản đã chọn khỏi đòn tấn công tiếp theo.",
        ),
      };
    case "Patron":
      return {
        ...base,
        badge: t(
          "Un niveau payé par le plus riche",
          "A level paid by the richest",
          "Người giàu nhất trả phí nâng cấp",
        ),
        short: t(
          "Le plus riche paie un niveau de votre ville.",
          "The richest opponent pays for a level in your city.",
          "Đối thủ giàu nhất trả phí nâng cấp.",
        ),
        text: t(
          "Choisissez une de vos villes : elle gagne un niveau, payé à la banque par l’adversaire le plus riche.",
          "Choose one of your cities: it gains a level, paid to the bank by the richest opponent.",
          "Chọn một thành phố của bạn để nâng một cấp.",
        ),
      };
    case "Fan Trip":
      return {
        ...base,
        tone: "cost",
        badge: t(
          "Direction la ville hôte",
          "Go to the host city",
          isVietnamBoard() ? "Đến thành phố tổ chức" : "Đến thành phố đăng cai",
        ),
        short: t(
          "Allez dans la ville du championnat.",
          "Go to the championship’s host city.",
          isVietnamBoard()
            ? "Đến thành phố tổ chức Concert."
            : "Đến thành phố đăng cai giải đấu.",
        ),
        text: t(
          "Rejoignez la ville qui organise le championnat et payez-y le loyer.",
          "Move to the city hosting the championship and pay its rent there.",
          isVietnamBoard()
            ? "Di chuyển đến thành phố đang tổ chức Concert."
            : "Di chuyển đến thành phố đang đăng cai giải đấu.",
        ),
      };
    case "Gift":
      return {
        ...base,
        tone: "cost",
        badge: t("Offrez une ville", "Give away a city", "Tặng một thành phố"),
        short: t(
          "Offrez une ville à l’adversaire le plus pauvre.",
          "Give a city to the poorest opponent.",
          "Tặng một thành phố cho đối thủ nghèo nhất.",
        ),
        text: t(
          "Choisissez une de vos villes : elle revient, avec ses bâtiments, à l’adversaire qui a le moins de cash.",
          "Choose one of your cities: it goes, with its buildings, to the opponent with the least cash.",
          "Chọn thành phố để tặng cả đất và công trình cho đối thủ nghèo nhất.",
        ),
      };
    case "Roll Again":
      return {
        ...base,
        tone: "travel",
        badge: t("Un lancer de plus", "One more roll", "Thêm lượt gieo"),
        short: t(
          "Relancez les dés.",
          "Roll the dice again.",
          "Gieo xúc xắc lần nữa.",
        ),
        text: t(
          "Après cette carte, vous relancez les dés.",
          "After this card, you roll the dice again.",
          "Gieo xúc xắc thêm một lần sau thẻ này.",
        ),
      };
    case "Power Cut":
      if (config.roundPowerCut)
        return {
          ...base,
          tone: "cost",
          badge: t(
            `3 manches / ${CHANCE_AMOUNTS.powerCutLaps} tours`,
            `3 rounds / ${CHANCE_AMOUNTS.powerCutLaps} laps`,
            `3 vòng / ${CHANCE_AMOUNTS.powerCutLaps} lượt Xuất phát`,
          ),
          short: t("Coupure", "Power cut", "Cúp điện"),
          text: describeChanceCardDetails(card, config)[0],
        };
      return {
        ...base,
        tone: "cost",
        badge: t(
          `Aucun loyer pendant ${CHANCE_AMOUNTS.powerCutLaps} tours`,
          `No rent for ${CHANCE_AMOUNTS.powerCutLaps} laps`,
          `Miễn tiền thuê trong ${CHANCE_AMOUNTS.powerCutLaps} vòng`,
        ),
        short: t(
          "Coupez le courant d’une ville adverse.",
          "Cut the power of an opponent’s city.",
          "Cắt điện một thành phố của đối thủ.",
        ),
        text: t(
          `Choisissez une ville adverse : elle ne rapporte plus de loyer pendant ${CHANCE_AMOUNTS.powerCutLaps} tours de son propriétaire.`,
          `Choose an opponent’s city: it earns no rent for its owner’s next ${CHANCE_AMOUNTS.powerCutLaps} laps.`,
          `Chọn thành phố đối thủ để ngừng thu tiền thuê trong ${CHANCE_AMOUNTS.powerCutLaps} vòng của chủ sở hữu.`,
        ),
      };
    case "Contractor":
      return {
        ...base,
        badge: t(
          "Une construction offerte",
          "One free building level",
          "Nâng cấp miễn phí",
        ),
        short: t(
          "Construisez gratuitement dans une de vos villes.",
          "Build for free in one of your cities.",
          "Xây miễn phí tại một thành phố của bạn.",
        ),
        text: t(
          "Si une de vos villes est éligible, choisissez-la pour recevoir un niveau de construction gratuit.",
          "Choose one of your eligible cities to add one building level for free.",
          "Chọn thành phố hợp lệ của bạn để nâng miễn phí một cấp.",
        ),
      };
    case "Rescue Boat":
      return {
        ...base,
        tone: "travel",
        badge: t("Tout le monde embarque", "Everyone boards", "Tất cả lên tàu"),
        short: t(
          "Tout le monde quitte l’île.",
          "Everyone leaves the Island.",
          isVietnamBoard() ? "Tất cả ra tù." : "Tất cả rời đảo.",
        ),
        text: t(
          "Un bateau de secours accoste sur l’Île paisible : tous les joueurs qui y sont bloqués rentrent. Ils repartent à leur tour.",
          "A rescue boat calls at the Island: everyone stuck there leaves. They move again on their next turn.",
          isVietnamBoard()
            ? "Có lệnh ân xá. Tất cả người chơi trong tù được tự do."
            : "Tàu cứu hộ đến đảo, tất cả được tự do.",
        ),
      };
    case "Escape":
      return {
        ...base,
        tone: "keep",
        badge: t("Gardez cette carte", "Keep this card", "Giữ thẻ này"),
        short: t(
          "Gardez-la : quittez l’île sans payer.",
          "Keep it: leave the Island for free.",
          isVietnamBoard()
            ? "Giữ thẻ để ra tù miễn phí."
            : "Giữ thẻ để rời đảo miễn phí.",
        ),
        text: t(
          "Au début d’un de vos tours sur l’île, utilisez cette carte pour repartir sans payer. Lancez ensuite les dés normalement.",
          "At the start of one of your turns on the Island, use this card to leave without paying. Then roll normally.",
          isVietnamBoard()
            ? "Dùng vào đầu lượt trong tù để ra tù miễn phí."
            : "Dùng vào đầu lượt trên đảo để rời đảo miễn phí.",
        ),
      };
    case "Charity":
      return {
        ...base,
        tone: "cost",
        badge: `- ${money(CHANCE_AMOUNTS.charity)}`,
        short: t(
          `Donnez ${money(CHANCE_AMOUNTS.charity)} à l’adversaire le plus pauvre.`,
          `Give ${money(CHANCE_AMOUNTS.charity)} to the poorest opponent.`,
          `Tặng ${money(CHANCE_AMOUNTS.charity)} cho đối thủ nghèo nhất.`,
        ),
        text: t(
          "Vous offrez cette somme à l’adversaire encore en jeu qui possède le moins de cash, selon les règles de cadeaux de la salle.",
          "Give this amount to the opponent still in the game with the least cash, subject to the room’s gift rules.",
          "Tặng khoản này cho đối thủ còn chơi có ít tiền mặt nhất.",
        ),
      };
    case "Milk Tea Mistake":
      return {
        ...base,
        tone: "cost",
        badge: `- ${money(60_000)}`,
        short: t("Vous payez 60k.", "You pay 60k.", "Bạn trả 60k."),
        text: t(
          "Vous avez commandé 100 thés au lait par erreur et payez 60k à la banque.",
          "You ordered 100 milk teas by mistake and pay 60k to the bank.",
          "Đặt nhầm 100 ly trà sữa: bạn trả 60k cho ngân hàng.",
        ),
      };
    case "Unread Terms":
      return {
        ...base,
        tone: "cost",
        badge: "- 5%",
        short: t(
          "Vous perdez 5% de cash.",
          "Lose 5% cash.",
          "Mất 5% tiền mặt.",
        ),
        text: t(
          "Vous avez accepté sans lire : vous perdez 5% de votre cash.",
          "You tapped agree without reading: lose 5% of your cash.",
          "Bấm đồng ý không đọc điều khoản: bạn mất 5% tiền mặt.",
        ),
      };
    case "Wrong Restroom":
      return {
        ...base,
        tone: "travel",
        badge: t("- 5 cases", "- 5 spaces", "Lùi 5 ô"),
        short: t(
          "Reculez de 5 cases.",
          "Move back 5 spaces.",
          "Lùi 5 ô, mọi người cười.",
        ),
        text: t(
          "Vous reculez de 5 cases puis appliquez la case d’arrivée.",
          "Move back 5 spaces and resolve the space you land on.",
          "Đi lộn nhà vệ sinh: lùi 5 ô rồi xử lý ô đến.",
        ),
      };
    case "Drunk Home":
      return {
        ...base,
        tone: "travel",
        badge: t("Ville adverse", "Opponent city", "Nhà đối thủ"),
        short: t(
          "Allez sur une ville adverse au hasard.",
          "Fly to a random opponent city.",
          "Bay đến thành phố ngẫu nhiên của đối thủ.",
        ),
        text: t(
          "Vous atterrissez dans une ville adverse aléatoire et payez son loyer.",
          "Fly to a random opponent's city and pay its rent.",
          "Nhậu say về nhầm nhà: bay đến một thành phố ngẫu nhiên của đối thủ và trả thuê.",
        ),
      };
    case "Wrong Boss Text":
      return {
        ...base,
        tone: "cost",
        badge: t("Tour sauté", "Skip turn", "Mất 1 lượt"),
        short: t(
          "Vous passez votre prochain tour.",
          "You lose your next turn.",
          "Mất lượt kế tiếp.",
        ),
        text: t(
          "Message envoyé au patron par erreur : vous sautez votre prochain tour.",
          "Texted the boss by mistake: skip your next turn.",
          "Gửi tin nhắn nhầm cho sếp: bạn mất lượt kế tiếp.",
        ),
      };
    case "Dawn Karaoke":
      return {
        ...base,
        tone: "travel",
        badge: t("Autres - 2 cases", "Others - 2 spaces", "Người khác lùi 2 ô"),
        short: t(
          "Chaque autre joueur recule de 2 cases.",
          "Every other player moves back 2 spaces.",
          "Mỗi người khác lùi 2 ô.",
        ),
        text: t(
          "Karaoké à 5h du matin : tous les autres joueurs reculent de 2 cases.",
          "5 AM karaoke: every other player moves back 2 spaces.",
          "Mở loa kéo lúc 5 giờ sáng: mỗi người khác lùi 2 ô.",
        ),
      };
    case "Neighbor's Kid":
      return {
        ...base,
        tone: "cost",
        badge: money(80_000),
        short: t(
          "Le plus riche donne 80k au plus pauvre.",
          "Richest gives poorest 80k.",
          "Người giàu nhất đưa người nghèo nhất 80k.",
        ),
        text: t(
          "Le joueur avec le plus de cash verse 80k à celui qui en a le moins.",
          "The player with the most cash gives 80k to the player with the least.",
          "Mẹ so sánh con nhà người ta: người giàu nhất đưa người nghèo nhất 80k.",
        ),
      };
    case "Water Balloon":
      return {
        ...base,
        tone: "travel",
        badge: t("Adversaire - 4", "Opponent - 4", "Đối thủ lùi 4 ô"),
        short: t(
          "Un adversaire aléatoire recule de 4 cases.",
          "A random opponent moves back 4 spaces.",
          "Một đối thủ ngẫu nhiên lùi 4 ô.",
        ),
        text: t(
          "Bombe à eau sur un adversaire tiré au sort : il recule de 4 cases.",
          "Hit a random opponent with a water balloon: they move back 4 spaces.",
          "Bom nước: một đối thủ ngẫu nhiên bị lùi 4 ô.",
        ),
      };
    case "Cursed Photo":
      return {
        ...base,
        tone: "gain",
        badge: `+ ${money(50_000)}`,
        short: t(
          "Un adversaire vous paie 50k.",
          "An opponent pays you 50k.",
          "Một đối thủ trả bạn 50k.",
        ),
        text: t(
          "Un adversaire aléatoire vous paie 50k pour retirer la photo.",
          "A random opponent pays you 50k to take down the photo.",
          "Đăng ảnh dìm bạn bè: một đối thủ trả bạn 50k để gỡ ảnh.",
        ),
      };
    case "Market Debt Call":
      return {
        ...base,
        tone: "gain",
        badge: `+ ${money(30_000)}`,
        short: t(
          "Le moins riche vous paie 30k.",
          "Poorest opponent pays you 30k.",
          "Người ít tiền nhất trả bạn 30k.",
        ),
        text: t(
          "L'adversaire avec le moins de cash vous verse 30k.",
          "The opponent with the least cash pays you 30k.",
          "Réo nợ giữa chợ: người ít tiền nhất trả bạn 30k.",
        ),
      };
    case "Hood Lottery":
      return {
        ...base,
        tone: "gain",
        badge: money(40_000),
        short: t(
          "Chacun mise 40k, un gagnant prend tout.",
          "Each puts in 40k, one winner takes all.",
          "Mỗi người góp 40k, một người hốt hết.",
        ),
        text: t(
          "Chaque joueur verse jusqu'à 40k et un gagnant tiré au sort remporte la cagnotte.",
          "Every player contributes up to 40k and one random player wins the pot.",
          "Xổ số xóm: mỗi người góp tối đa 40k, một người ngẫu nhiên hốt hết.",
        ),
      };
    case "Blackout Hood":
      return {
        ...base,
        tone: "cost",
        badge: t("1 tour sans loyer", "1 round no rent", "1 vòng miễn thuê"),
        short: t(
          "Aucun loyer pendant 1 manche.",
          "No rent for 1 round.",
          "Một vòng không ai phải trả thuê.",
        ),
        text: t(
          "Panne de secteur : toutes les propriétés sont coupées pendant 1 manche.",
          "Neighborhood blackout: all properties pay no rent for 1 round.",
          "Cúp điện cả xóm: toàn bộ nhà đất không thu tiền thuê trong 1 vòng.",
        ),
      };
    case "Mass Move":
      return {
        ...base,
        tone: "travel",
        badge: t("Échange de places", "Shuffle positions", "Đổi chỗ cả bàn"),
        short: t(
          "Tout le monde échange sa place.",
          "Everyone swaps positions randomly.",
          "Tất cả đổi vị trí cho nhau ngẫu nhiên.",
        ),
        text: t(
          "Les joueurs encore en jeu échangent leurs positions aléatoirement.",
          "All active players randomly swap positions on the board.",
          "Chuyển nhà tập thể: tất cả đổi vị trí cho nhau ngẫu nhiên.",
        ),
      };
    case "Village Wedding":
      return {
        ...base,
        tone: "travel",
        badge: t("Tous au Départ", "All to Start", "Tất cả về Xuất phát"),
        short: t(
          "Tout le monde va au Départ sans salaire.",
          "Everyone moves to Start without salary.",
          "Mọi người về Xuất phát, không nhận lương.",
        ),
        text: t(
          "Tous les joueurs sont ramenés sur la case Départ sans toucher de salaire.",
          "Every player moves to Start and nobody collects salary.",
          "Đám cưới đầu làng: mọi người phải đến ô Xuất phát, không ai nhận lương.",
        ),
      };
    case "Fake Robin Hood":
      return {
        ...base,
        tone: "cost",
        badge: money(30_000),
        short: t(
          "3 plus riches donnent 30k au plus pauvre.",
          "Top 3 richer give 30k to poorest.",
          "3 người giàu hơn chia 30k cho người nghèo nhất.",
        ),
        text: t(
          "Les trois joueurs les plus riches versent chacun jusqu'à 30k au plus pauvre.",
          "The three richest players each give up to 30k to the poorest player.",
          "Robin Hood rởm: ba người giàu hơn mỗi người chia 30k cho người nghèo nhất.",
        ),
      };
    case "Found Wallet":
      return {
        ...base,
        tone: "gain",
        badge: `+ ${money(100_000)}`,
        short: t("Recevez 100k.", "Receive 100k.", "Nhận 100k."),
        text: t(
          "Vous trouvez un portefeuille et recevez 100k.",
          "You found a wallet and receive 100k.",
          "Lượm được ví: bạn nhận 100k.",
        ),
      };
    case "Crush Replied":
      return {
        ...base,
        tone: "gain",
        badge: t("+ 1 lancer", "+ 1 roll", "Gieo thêm 1 lần"),
        short: t(
          "Vous relancez les dés.",
          "You get an extra roll.",
          "Được gieo thêm một lần.",
        ),
        text: t(
          "Votre crush a répondu : vous gagnez un lancer supplémentaire.",
          "Your crush replied: you get an extra dice roll.",
          "Crush vừa nhắn tin cho bạn! Bạn được gieo xúc xắc thêm một lần.",
        ),
      };
    case "Wedding Crasher":
      return {
        ...base,
        tone: "gain",
        badge: t("Loyer gratuit", "Free next rent", "Miễn thuê kế tiếp"),
        short: t(
          "Votre prochain loyer est gratuit.",
          "Your next rent is free.",
          "Lần trả thuê kế tiếp được miễn.",
        ),
        text: t(
          "Vous êtes invité surprise : votre prochain loyer est entièrement gratuit.",
          "Wedding crasher: your next rent payment is completely free.",
          "Ăn ké tiệc cưới: lần trả thuê kế tiếp của bạn được miễn phí.",
        ),
      };
    case "Scrap Sale":
      return {
        ...base,
        tone: "gain",
        badge: `+ ${money(20_000)} / niv.`,
        short: t(
          "20k par niveau de maison possédé.",
          "20k per building level you own.",
          "Nhận 20k cho mỗi nhà bạn đang có.",
        ),
        text: t(
          "Vous recevez 20k pour chaque niveau de bâtiment que vous possédez.",
          "Receive 20k for every building level you currently own.",
          "Bán ve chai: nhận 20k cho mỗi nhà bạn đang có.",
        ),
      };
    case "Dog Chase":
    case "Cash on Delivery":
    case "Raise Road":
    case "Land Tour":
    case "Film Crew": {
      const short =
        card === "Dog Chase"
          ? t(
              "Choisissez un terrain adverse. Son propriétaire libre recule de 3 cases sans effet d’arrivée.",
              "Choose a rival’s lot. Its owner moves back 3 spaces without activating the landing. Jailed players are safe.",
              "Chọn đất đối thủ để chó đuổi chủ đất lùi 3 bước, không kích hoạt ô đến. Người trong tù được an toàn.",
            )
          : card === "Cash on Delivery"
            ? t(
                "Choisissez un terrain adverse. Son propriétaire vous paie 60K.",
                "Choose a rival’s lot. Its owner pays you 60K.",
                "Chọn đất đối thủ để gửi đơn COD. Chủ đất phải trả bạn 60K.",
              )
            : card === "Raise Road"
              ? t(
                  "Choisissez un terrain à vous. Le premier adversaire qui l’atteint aux dés s’arrête juste avant. La barrière disparaît.",
                  "Pick your property. The first opponent to reach it by dice stops one space before it. The barrier disappears.",
                  "Chọn đất của bạn. Đối thủ đầu tiên gieo đến hoặc đi qua sẽ dừng ngay trước ô đó, rồi đường hạ xuống.",
                )
              : card === "Land Tour"
                ? t(
                    "Choisissez un terrain libre pour vous y rendre et décider de l’acheter.",
                    "Travel to a vacant lot of your choice and decide whether to buy it.",
                    "Chọn một ô đất trống để đến đó và quyết định có mua hay không.",
                  )
                : t(
                    "Choisissez un bâtiment. La banque verse 50K plus 30K par niveau.",
                    "Choose a building. The bank pays 50K plus 30K per level.",
                    "Chọn nhà của bạn để nhận 50K cộng 30K mỗi cấp nhà từ ngân hàng.",
                  );
      return {
        ...base,
        tone: card === "Land Tour" ? "travel" : "gain",
        badge: t("Au choix", "Your choice", "Tự chọn ô"),
        short,
        text:
          short +
          (card === "Dog Chase" || card === "Cash on Delivery"
            ? t(
                " Un bouclier bloque cette farce.",
                " A shield blocks this prank.",
                " Khiên sẽ đỡ trò này và vỡ.",
              )
            : "") +
          " " +
          t(
            "Sans cible, recevez 50K.",
            "No valid target? Collect 50K.",
            "Không có ô phù hợp thì nhận 50K.",
          ),
      };
    }
    case "Brick Delivery":
    case "Wrong Address":
    case "Bubble Tea Roof": {
      const sale = card === "Bubble Tea Roof";
      const short = sale
        ? t(
            "Vendez un étage de votre plus grande maison.",
            "Sell one level of your tallest eligible building.",
            "Nhà cao nhất của bạn giảm 1 cấp, nhận 120K.",
          )
        : card === "Wrong Address"
          ? t(
              "Le joueur suivant gagne un niveau gratuit.",
              "The next player gets a free upgrade on their lowest eligible city.",
              "Thợ xây nhầm! Ô thấp cấp nhất của người kế tiếp được nâng 1 cấp.",
            )
          : t(
              "Votre ville la moins développée monte d’un niveau.",
              "Your lowest eligible city gains one level for free.",
              "Ô thấp cấp nhất của bạn được nâng miễn phí 1 cấp.",
            );
      return {
        ...base,
        tone: sale ? "cost" : "gain",
        short,
        badge: sale ? "-1 · +120K" : "+1",
        text:
          short +
          " " +
          t(
            "Sans ville éligible, recevez 50K.",
            "If no city qualifies, collect 50K instead.",
            "Nếu không có ô phù hợp, người rút nhận 50K thay thế.",
          ),
      };
    }
    case "Fortune Teller":
      return {
        ...base,
        tone: "gain",
        badge: t("Total 2-12", "Pick 2-12", "Chọn tổng 2-12"),
        short: t(
          "Choisissez votre prochain total (2-12).",
          "Choose your next roll total (2-12).",
          "Lần gieo tới tự chọn tổng từ 2 đến 12.",
        ),
        text: t(
          "Au prochain lancer, choisissez librement le total des dés de 2 à 12.",
          "On your next roll, pick any dice total from 2 to 12.",
          "Thầy bói phán đúng: lần gieo tới bạn tự chọn tổng từ 2 đến 12.",
        ),
      };
  }
}

export type ChanceDeckSummary = {
  readonly unique: number;
  readonly total: number;
  readonly beneficial: number;
  readonly chaotic: number;
  readonly adverse: number;
  readonly beneficialPct: number;
  readonly chaoticPct: number;
  readonly adversePct: number;
};

export function chanceDeckSummary(
  config: Pick<
    GameConfig,
    "chanceRule" | "escapeCard" | "marketEvents" | "trollChance"
  >,
): ChanceDeckSummary {
  const deck = chanceDeck(config);
  const total = deck.length;
  const unique = new Set(deck).size;
  let beneficial = 0;
  let chaotic = 0;
  let adverse = 0;
  for (const card of deck) {
    const polarity = BAD_CHANCE_CARDS.includes(card)
      ? "adverse"
      : CHANCE_CARD_POLARITY[card];
    if (polarity === "adverse") adverse += 1;
    else if (polarity === "chaotic") chaotic += 1;
    else beneficial += 1;
  }
  const pct = (count: number) =>
    total > 0 ? Math.round((count / total) * 1000) / 10 : 0;
  return {
    unique,
    total,
    beneficial,
    chaotic,
    adverse,
    beneficialPct: pct(beneficial),
    chaoticPct: pct(chaotic),
    adversePct: pct(adverse),
  };
}
