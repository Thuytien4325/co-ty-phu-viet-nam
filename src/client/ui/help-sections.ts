import { BOARD_SIZE, getBoard } from "../../shared/board/board.js";
import {
  ECONOMY,
  ruleEconomy,
  TROLL_CARDS,
} from "../../shared/board/economy.js";
import { DECISION_TIMING } from "../../shared/board/timing.js";
import { FINES, HUNT_ROUNDS } from "../../shared/board/wanted.js";
import {
  BANK_TERMS,
  boardRule,
  DISASTERS,
  economyRule,
  type GameConfig,
  VIETNAM_EVENTS,
  WORLD_EVENTS,
} from "../../shared/engine/index.js";
import { isVietnamBoard, translate as t } from "../i18n.js";
import { money, PALETTE } from "./board-display.js";
import { proceduralCharacterNames } from "./Characters.js";

export type HelpSection = {
  readonly id: string;
  readonly title: string;
  readonly summary?: string;
  readonly items?: readonly string[];
};

const OUTFIT_COUNT = 9;
const HAIRSTYLE_COUNT = 7;
const SKIN_TONE_COUNT = 6;
const HEADWEAR_COUNT = 6;
const EXPRESSION_COUNT = 3;
const DEFAULT_GLB_COUNT = 8;
const LIGHTNING_REPAIR_FEE = 50_000;
const TAI_XIU_BETS = [100_000, 200_000] as const;
const TAI_XIU_MAX_ROUNDS = 3;

export function buildHelpSections(
  config: GameConfig,
  options?: { glbCount?: number },
): HelpSection[] {
  const eco = ruleEconomy(economyRule(config));
  const vietnam = isVietnamBoard();
  const glbCount = options?.glbCount ?? DEFAULT_GLB_COUNT;
  const characterCount = proceduralCharacterNames(t).length;
  const board4 = BOARD_SIZE;
  const board6 = getBoard("six").length;
  const board8 = getBoard("eight").length;
  const worldEventCount = WORLD_EVENTS.length;
  const vietnamEventCount = VIETNAM_EVENTS.length;
  const disasterCount = DISASTERS.length;
  const scaleMinText = `${TROLL_CARDS.scaleMinPercent}%`;
  const scaleMaxText = `x${TROLL_CARDS.scaleMaxPercent / 100}`;
  const scaleBaseText = money(TROLL_CARDS.scaleBase);
  const trollCooldownMin = Math.min(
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
  );
  const trollCooldownMax = Math.max(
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
  );
  const partyCooldown = config.partyCooldown ?? 3;
  const partyFrequency = config.partyFrequency ?? 3;
  const eventWindowText = `${partyFrequency}-${partyFrequency + 2}`;
  const quickAuction = config.auctionRule === "quick";
  const auctionOpeningDeclined = 80;
  const auctionOpeningCard = 60;
  const auctionCap = quickAuction ? 110 : 150;
  const decisionSeconds =
    config.decisionSeconds ?? DECISION_TIMING.choice / 1_000;
  const auctionLimit = quickAuction
    ? Math.min(decisionSeconds, 10)
    : decisionSeconds;
  const vietnamEventsEnabled =
    config.partyRules === true && config.vietnamEvents !== false;
  const showTaiXiu =
    config.taiXiuTile === true && boardRule(config) !== "legacy";
  const showWanted = config.huntRules === true && config.wantedMode !== false;

  const skillSection: HelpSection | null =
    config.trollSkills === true
      ? {
          id: "skills",
          title: t(
            "Cartes de talent et ciblage",
            "Skill cards and targeting",
            "Thẻ kỹ năng và chọn mục tiêu",
          ),
          items: [
            t(
              `12 cartes de talent actives s'utilisent avant de lancer les dés via le bouton Talent. Recharge : ${trollCooldownMin}-${trollCooldownMax} manches.`,
              `All 12 active skill cards are used before rolling via the Skill button. Cooldown: ${trollCooldownMin}-${trollCooldownMax} rounds.`,
              `12 thẻ kỹ năng chủ động được dùng trước khi gieo xúc xắc qua nút Kỹ năng. Hồi chiêu: ${trollCooldownMin}-${trollCooldownMax} vòng.`,
            ),
            t(
              "Votre carte reste affichée près de votre nom avec son état (Prête, Active, Aucune cible, ou manches de recharge restantes).",
              "Your skill card stays visible beside your name showing Ready, Active, No target, or rounds left.",
              "Thẻ kỹ năng luôn hiện cạnh tên của bạn kèm trạng thái (Sẵn sàng, Đang bật, Chưa có ai để dùng, hoặc số vòng hồi chiêu còn lại).",
            ),
            config.trollScaleRule === "50-400"
              ? t(
                  `Les montants s'adaptent de ${scaleMinText} à ${scaleMaxText} selon le patrimoine moyen (repère ${scaleBaseText}).`,
                  `Cash amounts scale from ${scaleMinText} to ${scaleMaxText} based on average table net worth (${scaleBaseText} baseline).`,
                  `Mức tiền trên thẻ tự cân bằng từ ${scaleMinText} đến ${scaleMaxText} theo tài sản trung bình của cả bàn (mốc ${scaleBaseText}).`,
                )
              : t(
                  `Les montants s'adaptent à partir de 100 % selon le patrimoine moyen (repère ${scaleBaseText}).`,
                  `Cash amounts scale from 100% upward based on average table net worth (${scaleBaseText} baseline).`,
                  `Mức tiền trên thẻ tăng từ 100% theo tài sản trung bình của cả bàn (mốc ${scaleBaseText}).`,
                ),
            ...(config.skillTargets === true
              ? [
                  t(
                    "Vous choisissez quel adversaire viser avec votre carte de talent.",
                    "You choose which opponent to target with your skill card.",
                    "Bạn tự chọn đối thủ để dùng thẻ kỹ năng.",
                  ),
                ]
              : []),
            t(
              `Après « Maman appelle à table », le joueur visé est protégé pendant ${TROLL_CARDS.momSafeRounds} manches.`,
              `After "Mom Calls for Dinner", the target cannot be picked again for ${TROLL_CARDS.momSafeRounds} rounds.`,
              `Sau khi bị "Mẹ gọi về ăn cơm", người chơi đó được miễn nhiễm trong ${TROLL_CARDS.momSafeRounds} vòng tiếp theo.`,
            ),
          ],
        }
      : config.activeSkills === true
        ? {
            id: "skills",
            title: t("Cartes de talent", "Skill cards", "Thẻ kỹ năng"),
            items: [
              t(
                "Les cartes 8 à 11 s'activent avant le lancer via le bouton Talent, avec quelques manches de recharge.",
                "Skill cards 8 to 11 are activated before rolling via the Skill button, with a cooldown between uses.",
                "Các thẻ từ 8 đến 11 được kích hoạt trước khi gieo xúc xắc qua nút Kỹ năng và có số vòng hồi chiêu.",
              ),
              ...(config.skillCards === true
                ? [
                    t(
                      "Les cartes 4 à 7 restent passives et s'appliquent automatiquement en partie.",
                      "Skill cards 4 to 7 are passive and apply automatically during the match.",
                      "Các thẻ từ 4 đến 7 là kỹ năng bị động, tự áp dụng trong suốt ván chơi.",
                    ),
                  ]
                : []),
            ],
          }
        : config.skillCards === true
          ? {
              id: "skills",
              title: t("Cartes de talent", "Skill cards", "Thẻ kỹ năng"),
              items: [
                t(
                  "Dans cette partie, les cartes de talent 4 à 7 sont passives et s'appliquent automatiquement (sans bouton d'activation).",
                  "In this match, skill cards 4 to 7 are passive and apply automatically (no active button).",
                  "Trong ván này, các thẻ kỹ năng 4 đến 7 là kỹ năng bị động, tự động áp dụng (không có nút kích hoạt).",
                ),
              ],
            }
          : null;

  const sections: HelpSection[] = [
    {
      id: "boards-dice",
      title: t(
        "Plateaux, cartes et lancer de dés",
        "Boards, maps, and dice throws",
        "Bàn cờ, bản đồ và lực gieo xúc xắc",
      ),
      items: [
        t(
          `Taille du plateau selon la capacité : 4 places (${board4} cases), 6 places (${board6} cases), 8 places (${board8} cases).`,
          `Board size matches room capacity: 4 seats (${board4} tiles), 6 seats (${board6} tiles), 8 seats (${board8} tiles).`,
          `Bàn cờ mở rộng theo số ghế phòng: 4 ghế (${board4} ô), 6 ghế (${board6} ô), 8 ghế (${board8} ô).`,
        ),
        t(
          "Deux cartes au choix : Monde ou Vietnam (Phố cổ, Nhà tù Hỏa Lò, scène Concert, aéroport Tân Sơn Nhất).",
          "Two maps: World or Vietnam (Old Quarter, Hỏa Lò Prison, Concert stage, Tân Sơn Nhất Airport).",
          "Hai bản đồ: Thế giới và Việt Nam (Phố cổ, Nhà tù Hỏa Lò, Sân khấu Concert, Sân bay Tân Sơn Nhất).",
        ),
        t(
          "Un appui rapide sur Lancer fait un jet léger ; maintenez Lancer (ou Espace) pour charger la force de 0 à 100 % sur 4 paliers (1-25 %, 26-50 %, 51-80 %, 81-100 %).",
          "A quick tap on Roll makes a soft throw; hold Roll (or Space) to charge power from 0 to 100% across 4 tiers (1-25%, 26-50%, 51-80%, 81-100%).",
          "Chạm nhanh Gieo để ném nhẹ; giữ nút Gieo (hoặc phím Space) để tăng lực từ 0 đến 100% theo 4 mức (1-25%, 26-50%, 51-80%, 81-100%).",
        ),
        t(
          `Double : rejouer si l'option est active (${config.extraRollOnDouble ? "active" : "désactivée"}). ${ECONOMY.doublesToIsland} doubles de suite envoient sur l'île / Hỏa Lò (${config.tripleDoubleToIsland ? "active" : "désactivée"}).`,
          `Doubles grant another roll if enabled (${config.extraRollOnDouble ? "on" : "off"}). ${ECONOMY.doublesToIsland} doubles in a row send you to the Island / Hỏa Lò (${config.tripleDoubleToIsland ? "on" : "off"}).`,
          `Gieo đôi được thêm lượt nếu bật luật (${config.extraRollOnDouble ? "đang bật" : "đang tắt"}). Gieo đôi ${ECONOMY.doublesToIsland} lần liên tiếp sẽ ra đảo / vào Hỏa Lò (${config.tripleDoubleToIsland ? "đang bật" : "đang tắt"}).`,
        ),
      ],
    },
    {
      id: "buy-build-bank",
      title: t(
        "Acheter, construire, racheter et Banque",
        "Buy, build, buyouts, and Bank",
        "Mua đất, xây nhà, mua lại và Ngân hàng",
      ),
      items: [
        t(
          `Villes : 1 à 3 maisons puis Hôtel${config.hotelsDirectly ? " (achat direct autorisé)" : ""}. Groupes complets, Festivals (x2) et ${vietnam ? "Concerts" : "Championnats"} (jusqu'à x${eco.maxHostMultiplier}, transfert ${money(eco.championshipFee)}) augmentent les loyers.`,
          `Cities: 1 to 3 houses then Hotel${config.hotelsDirectly ? " (direct hotel purchase enabled)" : ""}. Full groups, Festivals (x2), and ${vietnam ? "Concerts" : "Championships"} (up to x${eco.maxHostMultiplier}, move fee ${money(eco.championshipFee)}) boost rent.`,
          `Thành phố: xây 1-3 nhà rồi Khách sạn${config.hotelsDirectly ? " (đang bật mua thẳng Khách sạn)" : ""}. Đủ nhóm màu, Lễ hội (x2) và ${vietnam ? "Concert" : "Giải đấu"} (tối đa x${eco.maxHostMultiplier}, phí dời ${money(eco.championshipFee)}) tăng tiền thuê.`,
        ),
        t(
          `Rachat : x${ECONOMY.buyoutMultiplier} la valeur investie (hors niveaux protégés et plages).`,
          `Buyout: x${ECONOMY.buyoutMultiplier} invested value (protected top buildings and beaches cannot be bought out).`,
          `Mua lại đất đối thủ: x${ECONOMY.buyoutMultiplier} vốn đầu tư (trừ công trình cấp cao được bảo vệ và bãi biển).`,
        ),
        t(
          `Plages : ${money(ECONOMY.resortPrice)} chacune ; loyer ${money(eco.resortRents[1])} / ${money(eco.resortRents[2])} / ${money(eco.resortRents[3])} / ${money(eco.resortRents[4])}.`,
          `Beaches: ${money(ECONOMY.resortPrice)} each; rent ${money(eco.resortRents[1])} / ${money(eco.resortRents[2])} / ${money(eco.resortRents[3])} / ${money(eco.resortRents[4])}.`,
          `Bãi biển: giá ${money(ECONOMY.resortPrice)} mỗi ô; tiền thuê ${money(eco.resortRents[1])} / ${money(eco.resortRents[2])} / ${money(eco.resortRents[3])} / ${money(eco.resortRents[4])}.`,
        ),
        t(
          `Banque (si événements actifs) : épargne ${money(BANK_TERMS.principal)} → ${money(BANK_TERMS.maturity)} au Départ ; emprunt ${money(BANK_TERMS.principal)} → ${money(BANK_TERMS.repayment)} au Départ.`,
          `Bank (with market events): deposit ${money(BANK_TERMS.principal)} → receive ${money(BANK_TERMS.maturity)} at Start; borrow ${money(BANK_TERMS.principal)} → repay ${money(BANK_TERMS.repayment)} at Start.`,
          `Ngân hàng (khi bật sự kiện thị trường): gửi ${money(BANK_TERMS.principal)} → nhận ${money(BANK_TERMS.maturity)} khi qua Xuất phát; vay ${money(BANK_TERMS.principal)} → trả ${money(BANK_TERMS.repayment)} khi qua Xuất phát.`,
        ),
      ],
    },
    {
      id: "reserve-selling",
      title: t(
        "Garder une réserve et vendre ses biens",
        "Cash reserve and selling assets",
        "Dự trữ tiền mặt và bán tài sản",
      ),
      items: [
        t(
          "Gardez du liquide pour encaisser un loyer élevé ou un rachat adverse.",
          "Keep cash in reserve to absorb high rents or buyouts.",
          "Nên giữ sẵn tiền mặt để tránh bị động khi gặp tiền thuê cao hoặc bị đối thủ mua lại đất.",
        ),
        t(
          `Si une dette dépasse votre argent, vendez des propriétés (remboursement à ${eco.sellBackPercent} % de la valeur investie).`,
          `If a payment exceeds your cash, sell properties (refunds ${eco.sellBackPercent}% of invested value).`,
          `Nếu thiếu tiền thanh toán, bạn cần bán tài sản (hoàn lại ${eco.sellBackPercent}% vốn đầu tư).`,
        ),
        t(
          "Avant de lancer, ouvrez la Banque pour déclarer faillite. Vous pouvez aussi le faire en cas de dette. Cette décision est définitive.",
          "Before rolling, open the Bank to declare bankruptcy. You can also do this while in debt. This decision is final.",
          "Trước khi gieo, mở Ngân hàng để tuyên bố phá sản. Khi đang nợ, bạn cũng có thể chọn phá sản thay vì bán đất. Sau khi xác nhận, bạn mất toàn bộ tài sản và dừng chơi ván này.",
        ),
        config.sellBeyondDebt !== false
          ? t(
              "Une fois la dette couverte, vous pouvez continuer à vendre des propriétés si vous le souhaitez.",
              "After covering your debt, you may keep selling properties if you want more cash.",
              "Sau khi bán đủ trả nợ, bạn vẫn có thể bán tiếp các tài sản khác nếu muốn giữ thêm tiền mặt.",
            )
          : t(
              "Dans cette partie, la vente s'arrête dès que la dette est couverte.",
              "In this match, selling stops as soon as the debt is covered.",
              "Trong ván này, việc bán tài sản dừng lại ngay khi đủ tiền trả nợ.",
            ),
      ],
    },
    {
      id: "winning",
      title: t(
        "Objectif et conditions de victoire",
        "Goal and win conditions",
        "Mục tiêu và điều kiện thắng",
      ),
      items: [
        t(
          "Dernier joueur en jeu.",
          "Be the last player standing.",
          "Là người cuối cùng còn lại trên bàn.",
        ),
        t(
          `3 groupes complets (${config.tripleMonopoly ? "active" : "selon le salon"}), 1 côté complet (${config.lineMonopoly ? "active" : "selon le salon"}), ou les 4 plages (${config.resortMonopoly !== false ? "active" : "selon le salon"}).`,
          `3 complete city groups (${config.tripleMonopoly ? "on" : "if enabled"}), 1 full side (${config.lineMonopoly ? "on" : "if enabled"}), or all 4 beaches (${config.resortMonopoly !== false ? "on" : "if enabled"}).`,
          `Hoàn thành 3 nhóm thành phố (${config.tripleMonopoly ? "đang bật" : "nếu phòng bật"}), trọn 1 cạnh bàn cờ (${config.lineMonopoly ? "đang bật" : "nếu phòng bật"}), hoặc cả 4 bãi biển (${config.resortMonopoly !== false ? "đang bật" : "nếu phòng bật"}).`,
        ),
        t(
          "À la fin du temps (15-120 min ou illimité) ou de la limite de manches, le plus haut patrimoine total gagne. Égalité : argent, plages, ordre de départ.",
          "When time (15-120 min or unlimited) or round limit ends, highest net worth wins. Tiebreak: cash, beaches, initial turn order.",
          "Khi hết giờ (15-120 phút hoặc không giới hạn) hay hết giới hạn vòng, người có tổng tài sản cao nhất thắng. Hòa sẽ xét tiền mặt, số bãi biển rồi thứ tự đi đầu.",
        ),
      ],
    },
    ...(skillSection ? [skillSection] : []),
    ...(config.marketEvents === true
      ? [
          {
            id: "events-vietnam",
            title: vietnamEventsEnabled
              ? t(
                  `Événements du monde et du Vietnam (${worldEventCount} + ${vietnamEventCount})`,
                  `World and Vietnam events (${worldEventCount} + ${vietnamEventCount})`,
                  `Sự kiện thế giới và Việt Nam (${worldEventCount} + ${vietnamEventCount})`,
                )
              : t(
                  `Événements du monde (${worldEventCount})`,
                  `World events (${worldEventCount})`,
                  `Sự kiện thế giới (${worldEventCount})`,
                ),
            summary: t(
              `Un événement dure 1 manche toutes les ${eventWindowText} manches. La bannière affiche son effet et le nombre de tours restants.`,
              `An event runs for 1 round every ${eventWindowText} rounds. The banner shows its effect and remaining turns.`,
              `Mỗi ${eventWindowText} vòng sẽ có 1 sự kiện hiệu lực 1 vòng. Thông báo hiển thị hiệu ứng và số lượt còn lại.`,
            ),
            items: [
              t(
                `${worldEventCount} événements mondiaux (Nouvel An lunaire, Jour des impôts, Tempête, Heure dorée x3, Coupure tournante, Inflation, Flambée foncière x2,5, Plages gratuites...).`,
                `${worldEventCount} world events (Lunar New Year, Tax day, Central coast storm, Golden hour x3, Rolling blackout, Inflation, Land rush x2.5, Free beaches...).`,
                `${worldEventCount} sự kiện thế giới (Tết Nguyên Đán, Ngày thu thuế, Bão miền Trung, Giờ vàng x3, Cắt điện luân phiên, Lạm phát, Sốt đất x2,5, Biển đảo miễn phí...).`,
              ),
              ...(vietnamEventsEnabled && config.tetGala
                ? [
                    t(
                      "Toutes les 10 manches, chaque joueur en lice reçoit 50 à 150 k. Les moins riches gardent le meilleur de deux tirages.",
                      "Every 10 rounds, active players get 50 to 150k. The lowest net worth gets the better of two draws.",
                      "Giao thừa mỗi 10 vòng. Ai còn chơi đều tự nhận 50 đến 150 nghìn. Người ít tài sản nhất được rút hai lần và giữ mức cao hơn.",
                    ),
                  ]
                : []),
              ...(vietnamEventsEnabled
                ? [
                    t(
                      `${vietnamEventCount} fêtes du Vietnam : contrôle police, Victoire Vietnam, Danse du lion, Festival de Đà Nẵng (loyer x2), Course xe ôm, Tornade.`,
                      `${vietnamEventCount} Vietnam events: traffic police check, Vietnam victory, lion dance, Da Nang fireworks (x2 rent), motorbike race, tornado swap.`,
                      `${vietnamEventCount} sự kiện Việt Nam: CSGT kiểm tra, Việt Nam vô địch!, Múa lân đón lộc, Festival pháo hoa Đà Nẵng (thuê x2), Đua xe ôm, Lốc xoáy đổi vị trí.`,
                    ),
                  ]
                : []),
            ],
          },
        ]
      : []),
    ...(config.marketEvents === true && config.disasterRules === true
      ? [
          {
            id: "disasters",
            title: t(
              `Catastrophes naturelles (${disasterCount})`,
              `Natural disasters (${disasterCount})`,
              `Thiên tai (${disasterCount})`,
            ),
            summary: t(
              "Durent 1 manche puis se réparent automatiquement.",
              "Last 1 round and recover automatically.",
              "Hiệu lực 1 vòng rồi tự phục hồi.",
            ),
            items: [
              t(
                `Foudre : 1 ville possédée, loyer = 0 et réparation jusqu'à ${money(LIGHTNING_REPAIR_FEE)}.`,
                `Lightning: 1 owned city, rent = 0, owner pays up to ${money(LIGHTNING_REPAIR_FEE)} in repairs.`,
                `Sét đánh: 1 thành phố có chủ, miễn tiền thuê và chủ trả phí sửa tối đa ${money(LIGHTNING_REPAIR_FEE)}.`,
              ),
              t(
                "Séisme : 2 villes voisines, loyers -75 %.",
                "Earthquake: 2 neighboring cities, rent -75%.",
                "Động đất: 2 thành phố liền kề, giảm 75% tiền thuê.",
              ),
              t(
                "Grêle : 3 villes voisines, loyers -50 %.",
                "Hailstorm: 3 neighboring cities, rent -50%.",
                "Mưa đá: 3 thành phố liền kề, giảm 50% tiền thuê.",
              ),
            ],
          },
        ]
      : []),
    ...(showWanted
      ? [
          {
            id: "wanted",
            title: t(
              `Chasse aux primes (${HUNT_ROUNDS} manches)`,
              `Bounty hunt (${HUNT_ROUNDS} rounds)`,
              `Truy nã đại gia (${HUNT_ROUNDS} vòng)`,
            ),
            summary: t(
              `Un joueur menant la partie devient recherché pendant ${HUNT_ROUNDS} manches.`,
              `A leading player becomes wanted for ${HUNT_ROUNDS} rounds.`,
              `Người dẫn đầu có thể bị truy nã trong ${HUNT_ROUNDS} vòng.`,
            ),
            items: [
              t(
                "Déclencheurs : patrimoine >= 2x la moyenne adverse, >= 8 terrains, loyer > 1 M en 1 tour, ou 3 loyers encaissés de suite.",
                "Triggers: net worth >= 2x opponents' average, >= 8 properties, rent > 1 M in one turn, or 3 rents in a row.",
                "Điều kiện: tài sản >= 2 lần trung bình đối thủ, >= 8 ô đất, thu hơn 1 M trong 1 lượt, hoặc thu thuê 3 lần liên tiếp.",
              ),
              t(
                `Amendes de 1 à 5 étoiles : ${FINES.map((fine) => money(fine)).join(" / ")}.`,
                `Fines for 1-5 stars: ${FINES.map((fine) => money(fine)).join(" / ")}.`,
                `Mức phạt từ 1 đến 5 sao: ${FINES.map((fine) => money(fine)).join(" / ")}.`,
              ),
              t(
                "Le joueur recherché choisit 1 défense : Avocat (-1 étoile si > 1), Déguisement (bloque la capture), ou Pot-de-vin (passe 1 barrage sans arrestation).",
                "The suspect picks 1 defense: Lawyer (-1 star if > 1), Disguise (blocks capture), or Bribe (passes 1 checkpoint without arrest).",
                "Người bị truy nã chọn 1 cách đối phó: Luật sư (-1 sao nếu > 1), Cải trang (chặn bị bắt), hoặc Hối lộ (qua 1 chốt không bị bắt).",
              ),
              t(
                "Les adversaires peuvent financer la prime (100 k ou 200 k). Le joueur policier peut lancer un mandat d'arrêt après la première manche.",
                "Opponents can fund the bounty (100 k or 200 k). The assigned officer can use Arrest after the first round.",
                "Đối thủ có thể góp quỹ thưởng (100 k hoặc 200 k). Người giữ lệnh bắt có thể bắt từ vòng tiếp theo nếu nghi phạm không cải trang.",
              ),
            ],
          },
        ]
      : []),
    ...(showTaiXiu
      ? [
          {
            id: "taixiu",
            title: t(
              `Case Tài Xỉu (${TAI_XIU_MAX_ROUNDS} manches)`,
              `Over / Under tile (${TAI_XIU_MAX_ROUNDS} rounds)`,
              `Ô Tài Xỉu (${TAI_XIU_MAX_ROUNDS} vòng)`,
            ),
            items: [
              t(
                `Sur la case Tài Xỉu (présente sur les cartes Monde et Vietnam), misez ${money(TAI_XIU_BETS[0])} ou ${money(TAI_XIU_BETS[1])} (ou tout votre liquide) jusqu'à ${TAI_XIU_MAX_ROUNDS} manches de suite, ou arrêtez quand vous voulez.`,
                `On the Over / Under (Tài Xỉu) tile (available on both World and Vietnam maps), bet ${money(TAI_XIU_BETS[0])} or ${money(TAI_XIU_BETS[1])} (or remaining cash) for up to ${TAI_XIU_MAX_ROUNDS} rounds, or stop anytime.`,
                `Ở ô Tài Xỉu (có ở cả bản đồ Thế giới lẫn Việt Nam), cược ${money(TAI_XIU_BETS[0])} hoặc ${money(TAI_XIU_BETS[1])} (hoặc số tiền mặt còn lại) tối đa ${TAI_XIU_MAX_ROUNDS} vòng liên tiếp, hoặc dừng bất cứ lúc nào.`,
              ),
              t(
                "Choisissez Grand (11-17) ou Petit (4-10) sur 3 dés pour gagner x1 la mise. Un triple (3 faces identiques) fait gagner la banque.",
                "Pick Over (11-17) or Under (4-10) on 3 dice for a 1:1 payout. Any triple (3 matching dice) wins for the house.",
                "Chọn Tài (11-17) hoặc Xỉu (4-10) trên 3 xúc xắc để thắng 1 ăn 1. Ra bộ ba (3 mặt giống nhau) thì nhà cái thắng.",
              ),
            ],
          },
        ]
      : []),
    {
      id: "auctions-settings",
      title: t(
        "Enchères et réglages de la salle",
        "Auctions and room settings",
        "Đấu giá và cài đặt phòng",
      ),
      items: [
        config.auctions === false
          ? t(
              `Si vous passez ou si le délai expire, le terrain reste libre. Les cartes Enchère ouvrent les enchères à ${auctionOpeningCard} %, par pas de 10 %, jusqu'à ${auctionCap} %, avec ${auctionLimit} s par tour.`,
              `If you pass or time runs out, the lot stays unowned. Auction cards start at ${auctionOpeningCard}%, with 10% increments, a ${auctionCap}% cap and ${auctionLimit} s per bid.`,
              `Nếu bạn bỏ qua hoặc hết giờ mua, đất vẫn chưa có chủ. Thẻ Đấu giá mở bán từ ${auctionOpeningCard}%, mỗi lần tăng 10%, tối đa ${auctionCap}%, mỗi lượt ${auctionLimit} giây.`,
            )
          : t(
              `Enchères de terrain refusé : départ à ${auctionOpeningDeclined} %, pas de +10 %, plafond ${auctionCap} %, limite ${auctionLimit} s, ${quickAuction ? "sans le joueur qui a refusé" : "le joueur qui a refusé peut participer"}. Les cartes Enchère vont de ${auctionOpeningCard} % à ${auctionCap} %.`,
              `Declined-land auctions: start at ${auctionOpeningDeclined}%, +10% steps, ${auctionCap}% cap, ${auctionLimit} s limit, ${quickAuction ? "excluding the declining player" : "the declining player may still bid"}. Auction cards run ${auctionOpeningCard}%-${auctionCap}%.`,
              `Đấu giá đất bị bỏ qua: khởi điểm ${auctionOpeningDeclined}%, bước giá +10%, trần ${auctionCap}%, tối đa ${auctionLimit} giây/lượt, ${quickAuction ? "người từ chối không tham gia" : "người từ chối vẫn được tham gia"}. Thẻ Đấu giá chạy từ ${auctionOpeningCard}% đến ${auctionCap}%.`,
            ),
        t(
          "Le chef de salle règle aussi : capital de départ, salaire au Départ, festivals initiaux, durée (15-120 min ou illimitée), temps de décision (10-60 s), difficulté et construction des bots, faillite sur cadeau.",
          "The leader also sets: starting cash, salary per lap, initial festivals, duration (15-120 min or unlimited), decision timer (10-60 s), bot difficulty and building, and whether gifts can bankrupt.",
          "Chủ phòng còn chỉnh được: vốn ban đầu, lương mỗi vòng, lễ hội ban đầu, thời gian ván (15-120 phút hoặc không giới hạn), thời gian quyết định (10-60 giây), độ khó và quyền xây nhà của máy, tặng quà có gây phá sản hay không.",
        ),
      ],
    },
    {
      id: "pranks-spectators-lobby",
      title: t(
        "Farces, bouclier, spectateurs et salon",
        "Pranks, shields, spectators, and lobby",
        "Trò chọc phá, khiên, khán giả và phòng chờ",
      ),
      items: [
        t(
          `Farces${config.partyThrows === false ? " (désactivées)" : ""} : touchez un adversaire pour lui lancer un objet. Touchez votre portrait pour activer un bouclier de 5 s qui renvoie les attaques. Recharge : ${partyCooldown} s (réglable 1 / 3 / 5 s).`,
          `Pranks${config.partyThrows === false ? " (off)" : ""}: tap an opponent to send a prank. Tap your own portrait for a 5 s shield that reflects pranks back. Cooldown: ${partyCooldown} s (1 / 3 / 5 s in settings).`,
          `Tương tác troll${config.partyThrows === false ? " (đang tắt)" : ""}: chạm đối thủ để quăng đồ chọc phá. Chạm ảnh của bạn để bật khiên phản đòn 5 giây. Hồi tương tác: ${partyCooldown} giây (chỉnh 1 / 3 / 5 giây trong cài đặt).`,
        ),
        t(
          `Effets plein écran${config.partyEffects === false ? " (désactivés)" : ""} : activables dans les réglages de salle. Les spectateurs rejoignent en lecture seule, écrivent dans le chat et envoient des encouragements animés.`,
          `Fullscreen effects${config.partyEffects === false ? " (off)" : ""}: toggleable in room settings. Spectators join read-only via the watch link, chat with the room, and send animated cheers.`,
          `Hiệu ứng toàn màn hình${config.partyEffects === false ? " (đang tắt)" : ""}: bật/tắt trong cài đặt phòng. Khán giả vào xem chỉ-đọc qua liên kết, trò chuyện và gửi cổ vũ có hiệu ứng.`,
        ),
        t(
          "Gestion du salon : le chef de salle peut exclure un joueur avant le départ. Sur le plateau, les terrains possédés montrent un bandeau coloré, un drapeau sur les monuments et des compteurs (Coupure, Loyer bloqué, Recharge, Événement, Prison).",
          "Lobby management: the leader can kick seated players before the match starts. On the board, owned lots show owner-colored strips, flags on monuments, and countdowns (Power cut, Rent locked, Cooldown, Event, Island turns).",
          "Quản lý phòng: chủ phòng có thể kích người chơi khỏi phòng chờ trước khi bắt đầu. Trên bàn cờ, ô có chủ hiện dải màu + số ghế, cờ chủ cạnh công trình và nhãn đếm ngược (Cúp điện, Khóa thuê, Hồi chiêu, Sự kiện, lượt ở tù).",
        ),
      ],
    },
    {
      id: "wardrobe",
      title: t(
        "Personnages et personnalisation",
        "Characters and customization",
        "Nhân vật và tùy biến",
      ),
      items: [
        t(
          `${characterCount} personnages intégrés, ${OUTFIT_COUNT} tenues, ${HAIRSTYLE_COUNT} coiffures, ${SKIN_TONE_COUNT} teints, ${HEADWEAR_COUNT} accessoires (dont Nón lá), ${EXPRESSION_COUNT} expressions et ${PALETTE.length} couleurs de propriété.`,
          `${characterCount} built-in characters, ${OUTFIT_COUNT} outfits, ${HAIRSTYLE_COUNT} hairstyles, ${SKIN_TONE_COUNT} skin tones, ${HEADWEAR_COUNT} headwear items (including Nón lá), ${EXPRESSION_COUNT} expressions, and ${PALETTE.length} ownership colors.`,
          `${characterCount} nhân vật có sẵn, ${OUTFIT_COUNT} trang phục, ${HAIRSTYLE_COUNT} kiểu tóc, ${SKIN_TONE_COUNT} màu da, ${HEADWEAR_COUNT} phụ kiện (có Nón lá), ${EXPRESSION_COUNT} biểu cảm và ${PALETTE.length} màu sở hữu.`,
        ),
        t(
          `Vous pouvez importer votre photo de visage, choisir parmi ${glbCount} modèles 3D en ligne ou prévisualiser un fichier .glb local.`,
          `You can upload a face photo, pick from ${glbCount} synced 3D models, or preview a local .glb file.`,
          `Bạn có thể tải ảnh khuôn mặt, chọn trong ${glbCount} mô hình 3D đồng bộ trực tuyến hoặc thử file .glb trên máy.`,
        ),
        t(
          "Météo sur 4 saisons et éclairage Auto / Jour / Nuit dans les paramètres personnels.",
          "4-season weather cycle and Auto / Day / Night lighting in personal settings.",
          "Thời tiết xoay vòng 4 mùa và ánh sáng Tự động / Ban ngày / Ban đêm trong cài đặt cá nhân.",
        ),
      ],
    },
  ];

  return sections;
}
