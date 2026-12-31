import { BOT_POLICY } from "../board/bot-policy.js";
import {
  CARD_BONUS,
  SKILL_BONUS,
  SKILL_CARDS,
  TROLL_CARDS,
} from "../board/economy.js";
import type {
  BoardRule,
  BuildLevel,
  ChanceRule,
  CityTile,
  EconomyRule,
  ResortTile,
  WorldTourRule,
} from "../board/index.js";
import {
  BOT_TIMING,
  CHANCE_AMOUNTS,
  CHANCE_DECK_COPIES,
  COUNTRY_IDS,
  DECISION_TIMING,
  ECONOMY,
  getBoard,
  getCountryCityTiles,
  getResortRent,
  getTile,
  getTileBaseRent,
  getTileInvestedValue,
  getTileLandPrice,
  isCityTile,
  isResortTile,
  originalTile,
  PAUSE_TIMING,
  ruleEconomy,
  startLandingSalary,
} from "../board/index.js";
import { FINES, HUNT_ROUNDS } from "../board/wanted.js";
import { selectInitialFestivals } from "./festivals.js";
import { applyEvent, toPublic } from "./reducer.js";
import { createEntropySampler, nextRandom, shuffle } from "./rng.js";
import type {
  Action,
  ApplyActionResult,
  BotDifficulty,
  ChanceCard,
  CreateGameResult,
  EngineContext,
  GameConfig,
  GameEvent,
  GameState,
  HuntAction,
  HuntResult,
  KeepCard,
  PendingDecision,
  PlayerState,
  PropertyState,
  PublicState,
  RentCard,
  ResolutionTask,
  Seat,
  SeatInfo,
  Standing,
  Wanted,
  WinKind,
} from "./types.js";
import {
  BANK_TERMS,
  CHANCE_CARDS,
  CHOICE_CARDS,
  DISASTERS,
  HOUSE_PRANKS,
  LEGACY_CHANCE_CARDS,
  MARKET_CARDS,
  SHIELDED_CARDS,
  TROLL_CHANCE_CARDS,
  VIETNAM_EVENTS,
  WORLD_EVENTS,
  type WorldEvent,
} from "./types.js";

export { applyEvent, toPublic } from "./reducer.js";
export const DEFAULT_GAME_CONFIG = {
  gameId: "local-game",
  auctions: false,
  startingCash: ECONOMY.startingCash,
  startSalary: ECONOMY.startSalary,
  roundLimit: 10_000,
  timeLimitMinutes: 120,
  festivalCount: 3,
  festivalDistribution: "spread",
  resortFestivals: false,
  lineMonopoly: true,
  tripleMonopoly: true,
  resortMonopoly: false,
  hotelsDirectly: false,
  hotelPurchaseRule: "staged-hotels",
  economyRule: "reference",
  boardRule: "country",
  worldTourRule: "free-and-own",
  fourResortRent: true,
  buildAfterBuyout: true,
  startLandingBonus: true,
  escapeCard: true,
  chanceRule: "reworked",
  turnOrderRule: "clockwise",
  sellBackPercent: 100,
  sellBeyondDebt: true,
  extraRollOnDouble: true,
  tripleDoubleToIsland: true,
  botCanBuild: true,
  botDifficulty: "medium",
  giftCanBankrupt: true,
} as const satisfies GameConfig;
/** Saves made before rules version 4 carry no marker: keep the prototype economy. */
export function economyRule(config: GameConfig): EconomyRule {
  return config.economyRule ?? "prototype";
}
/** Missing markers belong to matches made on the original production board. */
export function boardRule(config: Pick<GameConfig, "boardRule">): BoardRule {
  return config.boardRule ?? "legacy";
}
/** Saves made before rules version 6 reach own properties only when none is free. */
export function worldTourRule(
  config: Pick<GameConfig, "worldTourRule">,
): WorldTourRule {
  return config.worldTourRule ?? "free-first";
}
/** Saves before rules version 10 keep the original card set. */
export function chanceRule(config: Pick<GameConfig, "chanceRule">): ChanceRule {
  return config.chanceRule ?? "original";
}
/**
 * The salary an arrival on Start pays: the bonus rate from rules version 11,
 * and the flat salary on saves made before it.
 */
export function arrivalSalary(
  config: Pick<GameConfig, "startSalary" | "startLandingBonus">,
): number {
  return config.startLandingBonus === true
    ? startLandingSalary(config.startSalary)
    : config.startSalary;
}
/**
 * The cards a full deck holds under the match's frozen rules: every card with
 * copies (version 10), or the original sixteen plus Escape from version 9.
 */
export function chanceDeck(
  config: Pick<
    GameConfig,
    "chanceRule" | "escapeCard" | "marketEvents" | "trollChance" | "housePranks"
  >,
): ChanceCard[] {
  const copies: Partial<Record<ChanceCard, number>> = CHANCE_DECK_COPIES;
  if (chanceRule(config) === "reworked")
    return [
      ...CHANCE_CARDS,
      ...(config.marketEvents ? MARKET_CARDS : []),
      ...(config.trollChance ? TROLL_CHANCE_CARDS : []),
      ...(config.trollChance && config.housePranks
        ? [...HOUSE_PRANKS, ...CHOICE_CARDS]
        : []),
    ].flatMap((card) => Array<ChanceCard>(copies[card] ?? 1).fill(card));
  return config.escapeCard === true
    ? [...LEGACY_CHANCE_CARDS, "Escape"]
    : [...LEGACY_CHANCE_CARDS];
}
function rules(state: PublicState) {
  return ruleEconomy(economyRule(state.config));
}
/** New matches exclude resorts; unmarked saves retain their original economy. */
export function resortFestivals(
  config: Pick<GameConfig, "resortFestivals" | "economyRule">,
): boolean {
  return (
    config.resortFestivals ??
    ruleEconomy(config.economyRule ?? "prototype").resortFestivals
  );
}
export function getPlayer(state: PublicState, seat: Seat): PlayerState {
  const player = state.players.find((candidate) => candidate.seat === seat);
  if (!player) throw new RangeError(`Unknown seat ${seat}`);
  return player;
}
export function getProperty(
  state: PublicState,
  tile: number,
): PropertyState | undefined {
  return state.properties.find((property) => property.tile === tile);
}

/**
 * Rent actually paid once the payer's and the owner's skill cards apply.
 * Charges round up, discounts round down, and every extra is computed on the
 * base rent so the effects stack without compounding.
 */
export function skillRent(
  state: PublicState,
  from: Seat,
  to: Seat,
  amount: number,
): number {
  if (state.config.skillCards !== true || amount <= 0) return amount;
  const percent = (value: number) => Math.ceil((amount * value) / 100);
  const payer = getPlayer(state, from).skill;
  const owner = getPlayer(state, to).skill;
  let total = amount;
  if (payer === 5) total += percent(SKILL_CARDS.creditorPercent);
  if (payer === 6) total += percent(SKILL_CARDS.spenderPercent);
  if (payer === 7)
    total -= Math.min(
      SKILL_CARDS.wardenCap,
      Math.floor((amount * SKILL_CARDS.wardenPercent) / 100),
    );
  if (owner === 5) total += percent(SKILL_CARDS.creditorPercent);
  return total;
}

/** Integer percentage multiplier from average table net worth / 2M. */
export function trollScalePercent(state: PublicState): number {
  const active = state.players.filter((p) => !p.bankrupt);
  if (!active.length) return 100;
  let total = 0;
  for (const player of active) total += netWorth(state, player);
  const avg = Math.floor(total / active.length);
  const raw = Math.floor((avg * 100) / TROLL_CARDS.scaleBase);
  if (state.config.trollScaleRule === "50-400")
    return Math.min(
      TROLL_CARDS.scaleMaxPercent,
      Math.max(TROLL_CARDS.scaleMinPercent, raw),
    );
  return Math.max(100, raw);
}
function scaleTroll(state: PublicState, base: number): number {
  const scaled = Math.floor((base * trollScalePercent(state)) / 100);
  return state.config.trollScaleRule === "50-400"
    ? Math.floor(scaled / TROLL_CARDS.scaleStep) * TROLL_CARDS.scaleStep
    : scaled;
}

/** The troll rent shield (4 or 11) a player holds, including a copied one. */
export function armedShield(state: PublicState, seat: Seat): number | null {
  const player = getPlayer(state, seat);
  if (state.config.trollSkills !== true || player.skillArmed !== true)
    return null;
  const card =
    player.skill === 10 && state.config.copiedShields === true
      ? player.skillCopied
      : player.skill;
  return card === 4 || card === 11 ? card : null;
}
/** Rent after a gossip shield, which halves it up to a cap. */
export function skillRentRelief(
  state: PublicState,
  from: Seat,
  amount: number,
): number {
  const player = getPlayer(state, from);
  if (amount <= 0) return amount;
  if (player.freeNextRent === true) return 0;
  if (player.skillArmed !== true) return amount;
  if (state.config.trollSkills === true) {
    const shield = armedShield(state, from);
    if (shield === 4)
      return (
        amount -
        Math.min(
          scaleTroll(state, TROLL_CARDS.ghostShieldCap),
          Math.floor((amount * TROLL_CARDS.ghostShieldPercent) / 100),
        )
      );
    if (shield === 11)
      return Math.ceil((amount * TROLL_CARDS.poorRentPercent) / 100);
    return amount;
  }
  if (state.config.activeSkills !== true || player.skill !== 10) return amount;
  return (
    amount -
    Math.min(
      SKILL_CARDS.gossipCap,
      Math.floor((amount * SKILL_CARDS.gossipPercent) / 100),
    )
  );
}
/** The richest other player, whom the drinker may tap. */
function drinkTarget(state: PublicState, seat: Seat): Seat | null {
  const me = getPlayer(state, seat);
  let best: PlayerState | null = null;
  for (const p of state.players)
    if (p.seat !== seat && !p.bankrupt && (!best || p.cash > best.cash))
      best = p;
  return best && best.cash > me.cash && best.cash >= SKILL_CARDS.drinkSteal
    ? best.seat
    : null;
}
function nextPlayer(state: PublicState, seat: Seat): Seat | null {
  const order = state.turnOrder;
  const start = order.indexOf(seat);
  for (let i = 1; i < order.length; i++) {
    const candidate = order[(start + i) % order.length];
    if (!getPlayer(state, candidate).bankrupt) return candidate;
  }
  return null;
}
/** Troll cards that hit one opponent of the player's choice. */
const TARGETED_CARDS: readonly number[] = [0, 5, 6, 8, 9, 12, 13, 14];
/**
 * Opponents a troll card can hit, in turn order after `seat`, or null when the
 * card (or the room's rules) offers no choice. Players the card would not
 * change are left out, so it is never wasted.
 */
export function skillTargets(
  state: PublicState,
  seat: Seat,
  card = getPlayer(state, seat).skill,
): Seat[] | null {
  if (
    state.config.trollSkills !== true ||
    state.config.skillTargets !== true ||
    card === undefined ||
    !TARGETED_CARDS.includes(card)
  )
    return null;
  const order = state.turnOrder;
  const start = order.indexOf(seat);
  return order
    .map((_, i) => order[(start + i) % order.length])
    .filter((candidate) => {
      const player = getPlayer(state, candidate);
      if (candidate === seat || player.bankrupt) return false;
      if (card >= 12) {
        if (
          !state.config.housePranks ||
          state.round < (player.prankSafeUntil ?? 0)
        )
          return false;
        const mine = getPlayer(state, seat);
        if (card === 12)
          return player.cash >= mine.cash + TROLL_CARDS.milkTeaGap;
        if (card === 13)
          return Math.min(player.cash, mine.cash) >= TROLL_CARDS.duelStake;
        return !player.rollPenalty && !player.onIsland && !player.skipNextTurn;
      }
      switch (card) {
        case 0:
          return player.cash > 0;
        case 5:
          return !player.rollPenalty;
        case 6:
          return player.position !== getPlayer(state, seat).position;
        case 8:
          return player.buySurcharge !== true;
        default:
          return (
            player.skipNextTurn !== true &&
            state.round >= (player.skipSafeUntil ?? 0)
          );
      }
    });
}
/** Whether a hand-used skill card may be played now, before a roll. */
export function skillUsable(state: PublicState, seat: Seat): boolean {
  const player = getPlayer(state, seat);
  if (
    player.bankrupt ||
    player.skill === undefined ||
    player.skillArmed === true ||
    state.round < (player.skillReadyRound ?? 0)
  )
    return false;
  if (state.config.trollSkills === true) {
    if (
      player.skill < 0 ||
      player.skill >
        (state.config.housePranks && state.config.skillTargets ? 14 : 11)
    )
      return false;
    const targets = skillTargets(state, seat);
    if (targets) return targets.length > 0;
    const opponents = state.players.filter(
      (p) => p.seat !== seat && !p.bankrupt,
    );
    if (player.skill === 2) return true;
    if (player.skill === 3)
      return cashRankedOpponent(state, seat, true) !== undefined;
    if (player.skill === 7)
      return state.properties.some(
        (p) =>
          p.owner !== null &&
          p.owner !== seat &&
          getTile(p.tile, state.config)?.kind === "city" &&
          !powerCutActive(state, p),
      );
    return opponents.length > 0;
  }
  if (
    state.config.activeSkills !== true ||
    player.skill < 8 ||
    player.skill > 11
  )
    return false;
  switch (player.skill) {
    case 8:
      return !player.onIsland && player.cash >= SKILL_CARDS.motoFee;
    case 9:
      return drinkTarget(state, seat) !== null;
    case 11:
      return nextPlayer(state, seat) !== null;
    default:
      return true;
  }
}

export function skillBonus(state: PublicState, player: PlayerState) {
  if (!state.config.startSalary || state.config.trollSkills === true) return 0;
  if (player.skill !== undefined) {
    const b = CARD_BONUS;
    switch (player.skill) {
      case 0:
        return b.fixed;
      case 1:
        return Math.min(b.cap, b.landBase + b.land * player.properties.length);
      case 2:
        return Math.min(b.cap, b.lapBase + b.lap * (player.laps + 1));
      case 3:
        return Math.min(
          b.cap,
          b.cityBase +
            b.city *
              player.properties.filter(
                (tile) => (getProperty(state, tile)?.level ?? 0) > 0,
              ).length,
        );
      case 8:
      case 9:
      case 10:
      case 11:
        return state.config.activeSkills === true ? SKILL_CARDS.activeStart : 0;
      case 4:
      case 5:
      case 6:
      case 7:
        if (state.config.skillCards !== true) return 0;
        if (player.skill === 4)
          return Math.min(
            SKILL_CARDS.soupCap,
            Math.floor((player.cash * SKILL_CARDS.soupPercent) / 100),
          );
        if (player.skill === 6) return SKILL_CARDS.spenderStart;
        if (player.skill === 7) return SKILL_CARDS.wardenStart;
        return b.fixed;
      default:
        return 0;
    }
  }
  // Preserve the original payout for games saved before skill cards.
  if (player.character === undefined) return 0;
  const { traveller, cat, rabbit, bear, cap } = SKILL_BONUS;
  switch (player.character % 4) {
    case 0:
      return traveller;
    case 1:
      return Math.min(cap, cat * player.properties.length);
    case 2:
      return Math.min(cap, rabbit * (player.laps + 1));
    default:
      return Math.min(
        cap,
        bear *
          player.properties.filter(
            (tile) => (getProperty(state, tile)?.level ?? 0) > 0,
          ).length,
      );
  }
}

export function powerCutActive(
  state: PublicState,
  property: PropertyState,
): boolean {
  if (
    state.worldEvent?.kind === "lightning" &&
    state.worldEvent.tiles.includes(property.tile)
  )
    return true;
  if (
    property.silencedUntilRound !== undefined &&
    state.round < property.silencedUntilRound
  )
    return true;
  if (property.owner === null) return false;
  const roundOk =
    property.powerCutUntilRound === undefined ||
    state.round < property.powerCutUntilRound;
  if (!roundOk) return false;
  if (
    state.config.roundPowerCut &&
    property.powerCutUntilRound !== undefined &&
    (property.powerCutUntilLap === undefined ||
      getPlayer(state, property.owner).laps < property.powerCutUntilLap)
  ) {
    return true;
  }
  return (
    property.powerCutUntilLap !== undefined &&
    getPlayer(state, property.owner).laps < property.powerCutUntilLap
  );
}

export function powerCutRemaining(
  state: PublicState,
  property: PropertyState,
): {
  unit: "round" | "lap";
  remaining: number;
  lapRemaining?: number;
  reason: "silenced" | "power-cut";
} | null {
  const silencedRemaining =
    property.silencedUntilRound !== undefined &&
    state.round < property.silencedUntilRound
      ? property.silencedUntilRound - state.round
      : 0;
  const powerCutLapRemaining =
    property.owner !== null && property.powerCutUntilLap !== undefined
      ? property.powerCutUntilLap - getPlayer(state, property.owner).laps
      : undefined;
  const roundPowerCutRemaining =
    state.config.roundPowerCut &&
    property.powerCutUntilRound !== undefined &&
    state.round < property.powerCutUntilRound &&
    property.owner !== null &&
    (powerCutLapRemaining === undefined || powerCutLapRemaining > 0)
      ? property.powerCutUntilRound - state.round
      : 0;
  if (silencedRemaining > 0 || roundPowerCutRemaining > 0) {
    return roundPowerCutRemaining > silencedRemaining
      ? {
          unit: "round",
          remaining: roundPowerCutRemaining,
          ...(powerCutLapRemaining !== undefined
            ? { lapRemaining: powerCutLapRemaining }
            : {}),
          reason: "power-cut",
        }
      : { unit: "round", remaining: silencedRemaining, reason: "silenced" };
  }
  if (
    (property.powerCutUntilRound === undefined ||
      state.round < property.powerCutUntilRound) &&
    property.owner !== null &&
    property.powerCutUntilLap !== undefined
  ) {
    const lapRemaining =
      property.powerCutUntilLap - getPlayer(state, property.owner).laps;
    if (lapRemaining > 0) {
      return { unit: "lap", remaining: lapRemaining, reason: "power-cut" };
    }
  }
  return null;
}

export function worldEventTurnsRemaining(state: PublicState): number | null {
  if (state.status !== "active" || !state.worldEvent) return null;
  const remaining = state.roundSeatsRemaining.filter(
    (seat) => !getPlayer(state, seat).bankrupt,
  ).length;
  return Math.max(1, remaining);
}

export function islandTurnsRemaining(
  state: PublicState,
  player: PlayerState,
): number | null {
  if (!player.onIsland || player.bankrupt) return null;
  return Math.max(0, rules(state).islandMaxFailedEscapes - player.islandTurns);
}

export function skillCooldownRemaining(
  state: PublicState,
  player: PlayerState,
): number {
  return Math.max(0, (player.skillReadyRound ?? 0) - state.round);
}
/** The opponent still in play with the least (or most) cash; ties keep turn order. */
export function cashRankedOpponent(
  state: PublicState,
  seat: Seat,
  most: boolean,
): Seat | undefined {
  return state.turnOrder
    .filter((other) => other !== seat)
    .map((other) => getPlayer(state, other))
    .sort(
      (a, b) =>
        (most ? b.cash - a.cash : a.cash - b.cash) ||
        state.turnOrder.indexOf(a.seat) - state.turnOrder.indexOf(b.seat),
    )[0]?.seat;
}
export function propertyOwner(state: PublicState, tile: number): Seat | null {
  return getProperty(state, tile)?.owner ?? null;
}
export function propertyInvestedValue(
  state: PublicState,
  tileIndex: number,
): number {
  const tile = getTile(tileIndex, state.config);
  if (tile && isCityTile(tile))
    return getTileInvestedValue(
      tileIndex,
      getProperty(state, tileIndex)?.level ?? 0,
      economyRule(state.config),
      boardRule(state.config),
    );
  if (tile && isResortTile(tile)) return ECONOMY.resortPrice;
  return 0;
}
export function netWorth(state: PublicState, seat: Seat | PlayerState): number {
  const player = typeof seat === "number" ? getPlayer(state, seat) : seat;
  return (
    player.cash +
    (player.account === "savings"
      ? BANK_TERMS.principal
      : player.account === "loan"
        ? -BANK_TERMS.repayment
        : 0) +
    player.properties.reduce(
      (value, tile) => value + propertyInvestedValue(state, tile),
      0,
    )
  );
}
export function resortCount(state: PublicState, seat: Seat): number {
  return state.properties.filter(
    (property) =>
      property.owner === seat &&
      getTile(property.tile, state.config)?.kind === "resort",
  ).length;
}
function ownsCountry(
  state: PublicState,
  seat: Seat,
  country: (typeof COUNTRY_IDS)[number],
): boolean {
  return getCountryCityTiles(country, state.config).every(
    (tile) => propertyOwner(state, tile.index) === seat,
  );
}
/**
 * Prototype rooms apply the single largest modifier. Reference rooms add each
 * modifier's bonus: a full country (×2) and a ×2 championship make ×3.
 */
function rentMultiplier(
  state: PublicState,
  modifiers: readonly number[],
): number {
  const economy = rules(state);
  return economy.rentModifiers === "largest"
    ? Math.max(1, ...modifiers)
    : Math.min(
        economy.maxRentMultiplier,
        modifiers.reduce((total, modifier) => total + modifier - 1, 1),
      );
}
export function propertyRent(state: PublicState, tileIndex: number): number {
  const rent = regularRent(state, tileIndex);
  const event = state.worldEvent;
  if (!event?.tiles.includes(tileIndex)) return rent;
  switch (event.kind) {
    case "lightning":
      return 0;
    case "quake":
      return Math.round(rent / 4);
    case "hail":
    case "storm":
      return Math.round(rent / 2);
    case "danang":
    case "boom":
    case "concert":
      return rent * 2;
    case "traffic":
    case "tourism":
      return Math.round(rent * 1.5);
    case "night_owl":
      return Math.round(rent * 1.75);
    case "land_grab":
      return Math.round(rent * 2.5);
    case "golden_hour":
      return rent * 3;
    case "flood":
      return Math.round(rent * 0.25);
    case "blackout":
    case "free_parking":
      return 0;
    default:
      return rent;
  }
}
function regularRent(state: PublicState, tileIndex: number): number {
  const tile = getTile(tileIndex, state.config);
  const property = getProperty(state, tileIndex);
  const rule = economyRule(state.config);
  const festival = state.festivalTiles.includes(tileIndex)
    ? CHANCE_AMOUNTS.initialHostMultiplier
    : 1;
  if (tile && isResortTile(tile)) {
    const count =
      property?.owner !== null && property?.owner !== undefined
        ? resortCount(state, property.owner)
        : 1;
    // Saves before rules version 8 pay a fourth resort like the third.
    const top = state.config.fourResortRent === true ? 4 : 3;
    const rent = getResortRent(
      Math.min(top, Math.max(1, count)) as 1 | 2 | 3 | 4,
      rule,
    );
    return resortFestivals(state.config)
      ? rent * rentMultiplier(state, [festival])
      : rent;
  }
  if (!tile || !isCityTile(tile) || !property) return 0;
  if (powerCutActive(state, property)) return 0;
  const rent = getTileBaseRent(
    tileIndex,
    property.level,
    rule,
    boardRule(state.config),
  );
  if (property.level === 5) return rent;
  const country =
    property.owner !== null && ownsCountry(state, property.owner, tile.country)
      ? CHANCE_AMOUNTS.countryMultiplier
      : 1;
  const host =
    state.championshipHost?.tile === tileIndex
      ? state.championshipHost.multiplier
      : 1;
  return rent * rentMultiplier(state, [country, host, festival]);
}
export type RentBoost = {
  readonly multiplier: number;
  readonly source: "championship" | "festival" | "country" | "combined";
};
/** Uses the same frozen stacking rule as the live rent calculation. */
export function rentBoost(
  state: PublicState,
  tileIndex: number,
): RentBoost | null {
  const tile = getTile(tileIndex, state.config);
  const property = getProperty(state, tileIndex);
  if (!tile || !property || (!isCityTile(tile) && !isResortTile(tile)))
    return null;
  if (isCityTile(tile) && property.level === 5) return null;
  if (isResortTile(tile) && !resortFestivals(state.config)) return null;
  if (powerCutActive(state, property)) return null;
  const boosts: RentBoost[] = [];
  if (isCityTile(tile) && state.championshipHost?.tile === tileIndex)
    boosts.push({
      multiplier: state.championshipHost.multiplier,
      source: "championship",
    });
  if (state.festivalTiles.includes(tileIndex))
    boosts.push({
      multiplier: CHANCE_AMOUNTS.initialHostMultiplier,
      source: "festival",
    });
  if (
    isCityTile(tile) &&
    property.owner !== null &&
    ownsCountry(state, property.owner, tile.country)
  )
    boosts.push({
      multiplier: CHANCE_AMOUNTS.countryMultiplier,
      source: "country",
    });
  if (boosts.length === 0) return null;
  if (rules(state).rentModifiers === "additive")
    return {
      multiplier: rentMultiplier(
        state,
        boosts.map((boost) => boost.multiplier),
      ),
      source: boosts.length > 1 ? "combined" : boosts[0].source,
    };
  return boosts.reduce((best, boost) =>
    best.multiplier >= boost.multiplier ? best : boost,
  );
}
/** Quote another build level without changing ownership or frozen bonuses. */
export function propertyRentAt(
  state: PublicState,
  tile: number,
  level: BuildLevel,
): number {
  return propertyRent(
    {
      ...state,
      properties: state.properties.map((property) =>
        property.tile === tile ? { ...property, level } : property,
      ),
    },
    tile,
  );
}
/** Quote the current owned city; the protected Hotel/legacy Landmark cannot be bought out. */
export function buyoutPrice(state: PublicState, tile: number): number | null {
  const property = getProperty(state, tile);
  return !property || property.owner === null
    ? null
    : buyoutPriceAt(state, tile, property.level);
}
/** Projects a single purchase or upgrade through the same rent rules as live play. */
export function previewPropertyRent(
  state: PublicState,
  tile: number,
  seat: Seat,
  level: BuildLevel,
): number {
  const property = getProperty(state, tile);
  if (!property) return 0;
  const hostChangesOwner =
    !rules(state).championshipPersists &&
    property.owner !== seat &&
    state.championshipHost?.tile === tile;
  return propertyRent(
    {
      ...state,
      properties: state.properties.map((candidate) =>
        candidate.tile === tile
          ? { ...candidate, owner: seat, level }
          : candidate,
      ),
      championshipHost: hostChangesOwner ? null : state.championshipHost,
    },
    tile,
  );
}

/** Construction cap before checking the player's budget or stored decision cap. */
export function maxBuildLevel(
  state: PublicState,
  seat: Seat,
  tileIndex: number,
  purchasing: boolean,
): BuildLevel {
  if (getTile(tileIndex, state.config)?.kind === "resort") return 0;
  const level = getProperty(state, tileIndex)?.level ?? 0;
  if (!purchasing && level === 4) return rules(state).topLevel;
  if (state.config.hotelsDirectly === true) return 4;
  // Reference rooms allow two houses before a first completed lap, then three.
  const lapped = getPlayer(state, seat).laps > 0;
  const houses = lapped ? 3 : rules(state).firstLapHouseCap;
  if (
    state.config.hotelPurchaseRule === "staged-hotels" &&
    (purchasing || level < 3)
  )
    return houses;
  return lapped ? 4 : houses;
}
/**
 * Whether a forced sale is now the seller's own choice: the debt is settled
 * and the room lets them keep raising cash. Saves before rules version 14
 * close the phase the moment cash reaches zero.
 */
function optionalSale(state: PublicState, seat: Seat): boolean {
  return (
    state.config.sellBeyondDebt === true && getPlayer(state, seat).cash >= 0
  );
}
export function propertyRefund(state: PublicState, tile: number): number {
  return Math.floor(
    (propertyInvestedValue(state, tile) *
      (state.config.sellBackPercent ?? rules(state).sellBackPercent)) /
      100,
  );
}
function purchaseCost(
  state: PublicState,
  tileIndex: number,
  level: BuildLevel,
): number {
  const tile = getTile(tileIndex, state.config);
  const price =
    tile && isCityTile(tile)
      ? getTileInvestedValue(
          tileIndex,
          level,
          economyRule(state.config),
          boardRule(state.config),
        )
      : ECONOMY.resortPrice;
  // Only unowned land is discounted or inflated. Existing buildings keep their normal cost.
  if (propertyOwner(state, tileIndex) !== null) return price;
  if (state.worldEvent?.kind === "crisis")
    return price - Math.round(standardLandPrice(state, tileIndex) * 0.3);
  if (state.worldEvent?.kind === "inflation")
    return price + Math.round(standardLandPrice(state, tileIndex) * 0.25);
  return price;
}
/**
 * What an opponent would pay to buy out this city at a level, or null when
 * the level (reference Hotel, prototype Landmark) or a resort is protected.
 */
export function buyoutPriceAt(
  state: PublicState,
  tileIndex: number,
  level: BuildLevel,
): number | null {
  const tile = getTile(tileIndex, state.config);
  if (!tile || !isCityTile(tile) || level >= rules(state).protectedLevel)
    return null;
  return (
    getTileInvestedValue(
      tileIndex,
      level,
      economyRule(state.config),
      boardRule(state.config),
    ) * ECONOMY.buyoutMultiplier
  );
}
/** Hosting again on the current host is free; moving the championship has a fee. */
export function championshipCost(state: PublicState, tile: number): number {
  return state.championshipHost?.tile === tile
    ? 0
    : rules(state).championshipFee;
}
/** The championship after hosting it on a tile: a prototype move restarts at ×2. */
export function nextChampionship(
  state: PublicState,
  tile: number,
): NonNullable<PublicState["championshipHost"]> {
  const economy = rules(state);
  const host = state.championshipHost;
  return {
    tile,
    multiplier:
      host && (host.tile === tile || economy.championshipPersists)
        ? Math.min(economy.maxHostMultiplier, host.multiplier + 1)
        : CHANCE_AMOUNTS.initialHostMultiplier,
  };
}
/** The rent owed after choosing at most one protection; null pays it in full. */
export function rentCardPayment(amount: number, card: KeepCard | null): number {
  return card === "Guardian Angel"
    ? 0
    : card === "Coupon"
      ? Math.ceil(amount / 2)
      : amount;
}
/** Destinations are quoted from the same rule used when opening a flight. */
export function worldTourTargets(state: PublicState, seat: Seat): number[] {
  const player = getPlayer(state, seat);
  const others = getBoard(state.config)
    .filter((tile) => tile.index !== player.position)
    .map((tile) => tile.index);
  if (!rules(state).travelToFreeProperties) return others;
  const owned = (...owners: (Seat | null)[]) =>
    others.filter(
      (tile) =>
        getProperty(state, tile) !== undefined &&
        owners.includes(propertyOwner(state, tile)),
    );
  if (worldTourRule(state.config) === "free-and-own") return owned(null, seat);
  const free = owned(null);
  return free.length > 0 ? free : owned(seat);
}
/** Tiles from one space to another going clockwise; the same space is a lap. */
function clockwiseSteps(state: PublicState, from: number, to: number): number {
  const size = getBoard(state.config).length;
  return (to - from + size) % size || size;
}
/** The Start salary a flight to this tile collects on its clockwise route. */
export function travelSalary(
  state: PublicState,
  seat: Seat,
  tile: number,
): number {
  const position = getPlayer(state, seat).position;
  return position + clockwiseSteps(state, position, tile) >=
    getBoard(state.config).length
    ? state.config.startSalary + skillBonus(state, getPlayer(state, seat))
    : 0;
}
export function actionCost(state: PublicState, action: Action): number {
  const pending = state.pending;
  if (!pending) return 0;
  switch (action.type) {
    case "Buy":
      return pending.kind === "buy"
        ? purchaseCost(state, pending.tile, action.level)
        : 0;
    case "Build":
      return pending.kind === "build"
        ? purchaseCost(state, pending.tile, action.level) -
            propertyInvestedValue(state, pending.tile)
        : 0;
    case "Deposit":
      return BANK_TERMS.principal;
    case "UseSkill":
      return getPlayer(state, pending.seat).skill === 8
        ? SKILL_CARDS.motoFee
        : 0;
    case "Bid":
      return pending.kind === "auction" ? pending.asking : 0;
    case "Buyout":
      return pending.kind === "buyout" ? pending.price : 0;
    case "PayIsland":
      return pending.kind === "island" ? pending.fee : 0;
    case "Travel":
      return pending.kind === "travel" ? pending.fee : 0;
    case "ChooseHost":
      return pending.kind === "host" ? championshipCost(state, action.tile) : 0;
    default:
      return 0;
  }
}
export function huntActions(state: PublicState, seat: Seat): HuntAction[] {
  const w = state.wanted;
  if (
    !w ||
    state.status !== "active" ||
    state.pending?.seat !== seat ||
    state.pause?.kind === "paused" ||
    !(state.pending.kind === "roll" || state.pending.kind === "travel")
  )
    return [];
  const moves: HuntAction["move"][] = [];
  if (w.seat === seat) {
    if (!w.defense) {
      if (w.stars > 1) moves.push("lawyer");
      moves.push("disguise", "bribe");
    }
  } else {
    const cash = getPlayer(state, seat).cash;
    if (!w.funds.some((f) => f.seat === seat)) {
      if (cash >= 100000) moves.push("fund100");
      if (cash >= 200000) moves.push("fund200");
    }
    if (w.officer === seat && state.round > w.started && !w.protected)
      moves.push("arrest");
  }
  return moves.map((move) => ({ type: "Hunt", move }));
}
export function legalActions(state: PublicState, seat: Seat): Action[] {
  const pending = state.pending;
  if (
    state.status !== "active" ||
    state.pause?.kind === "paused" ||
    !pending ||
    pending.seat !== seat ||
    getPlayer(state, seat).bankrupt
  )
    return [];
  const player = getPlayer(state, seat);
  switch (pending.kind) {
    case "roll": {
      const options: Action[] = [{ type: "Roll" }];
      if (state.config.marketEvents && !player.account) {
        if (player.cash >= BANK_TERMS.principal)
          options.push({ type: "Deposit" });
        if (state.config.startSalary >= BANK_TERMS.repayment)
          options.push({ type: "Borrow" });
      }
      if (skillUsable(state, seat)) {
        const targets = skillTargets(state, seat);
        if (targets)
          for (const target of targets)
            options.push({ type: "UseSkill", target });
        else options.push({ type: "UseSkill" });
      }
      if (state.config.marketEvents && player.control === "human")
        options.push({ type: "DeclareBankruptcy" });
      return [...options, ...huntActions(state, seat)];
    }
    case "auction":
      return player.cash >= pending.asking
        ? [{ type: "Bid" }, { type: "Decline" }]
        : [{ type: "Decline" }];
    case "island":
      return [
        { type: "Roll" },
        ...(player.cash >= pending.fee ? [{ type: "PayIsland" as const }] : []),
        ...(player.heldCards.includes("Escape")
          ? [{ type: "UseEscapeCard" as const }]
          : []),
      ];
    case "travel":
      return [
        ...(player.cash >= pending.fee
          ? [
              { type: "Roll" as const },
              ...pending.targets.map((tile) => ({
                type: "Travel" as const,
                tile,
              })),
            ]
          : [{ type: "Roll" as const }]),
        ...huntActions(state, seat),
      ];
    case "buy": {
      const actions: Action[] = [{ type: "Decline" }];
      const purchaseCap =
        state.config.hotelPurchaseRule === "staged-hotels"
          ? Math.min(
              pending.maxLevel,
              maxBuildLevel(state, seat, pending.tile, true),
            )
          : pending.maxLevel;
      const maxLevel =
        player.control === "bot" && state.config.botCanBuild === false
          ? 0
          : purchaseCap;
      for (let level = 0; level <= maxLevel; level++)
        if (
          purchaseCost(state, pending.tile, level as BuildLevel) <= player.cash
        )
          actions.push({ type: "Buy", level: level as BuildLevel });
      return actions;
    }
    case "build": {
      const actions: Action[] = [{ type: "Decline" }];
      if (player.control === "bot" && state.config.botCanBuild === false)
        return actions;
      const current = getProperty(state, pending.tile)?.level ?? 0;
      const upgradeCap =
        state.config.hotelPurchaseRule === "staged-hotels"
          ? Math.min(
              pending.maxLevel,
              maxBuildLevel(state, seat, pending.tile, false),
            )
          : pending.maxLevel;
      for (let level = current + 1; level <= upgradeCap; level++) {
        const action: Action = { type: "Build", level: level as BuildLevel };
        if (actionCost(state, action) <= player.cash) actions.push(action);
      }
      return actions;
    }
    case "buyout":
      return player.cash >= pending.price
        ? [{ type: "Decline" }, { type: "Buyout" }]
        : [{ type: "Decline" }];
    case "rent-card":
      return [
        { type: "Decline" },
        ...pending.cards.map((card) => ({
          type: "UseRentCard" as const,
          card,
        })),
      ];
    case "host":
      return [
        // A paid championship is optional; the prototype host is mandatory.
        ...(rules(state).championshipFee > 0
          ? [{ type: "Decline" as const }]
          : []),
        ...pending.targets
          .filter((tile) => championshipCost(state, tile) <= player.cash)
          .map((tile) => ({ type: "ChooseHost" as const, tile })),
      ];
    case "card-target":
      return [
        ...(pending.card === "Land Swap" ? [{ type: "Decline" as const }] : []),
        ...pending.targets.map((tile) => ({
          type: "ChooseTarget" as const,
          tile,
        })),
      ];
    case "tai-xiu":
      return [
        { type: "Decline" as const },
        ...pending.bets.flatMap((amount) => [
          { type: "PlayTaiXiu" as const, side: "tai" as const, amount },
          { type: "PlayTaiXiu" as const, side: "xiu" as const, amount },
        ]),
      ];
    case "sell":
      // Settling the debt turns the phase optional: Decline finishes it.
      return [
        ...(optionalSale(state, seat) ? [{ type: "Decline" as const }] : []),
        ...pending.targets.map((tile) => ({ type: "Sell" as const, tile })),
        ...(player.cash < 0 && player.control === "human"
          ? [{ type: "DeclareBankruptcy" as const }]
          : []),
      ];
  }
}
function sameAction(a: Action, b: Action): boolean {
  return (
    a.type === b.type &&
    (!("move" in a) || ("move" in b && a.move === b.move)) &&
    ("target" in a ? a.target : undefined) ===
      ("target" in b ? b.target : undefined) &&
    (!("tile" in a) || ("tile" in b && a.tile === b.tile)) &&
    (!("level" in a) || ("level" in b && a.level === b.level)) &&
    (!("card" in a) || ("card" in b && a.card === b.card)) &&
    (!("side" in a) || ("side" in b && a.side === b.side)) &&
    (!("amount" in a) || ("amount" in b && a.amount === b.amount))
  );
}
function rankStandings(state: PublicState, winner?: Seat): Standing[] {
  const rank = (seat: Seat) => state.startingTurnOrder.indexOf(seat);
  const living = state.players
    .filter((player) => !player.bankrupt)
    .sort(
      (a, b) =>
        netWorth(state, b) - netWorth(state, a) ||
        b.cash - a.cash ||
        resortCount(state, b.seat) - resortCount(state, a.seat) ||
        rank(a.seat) - rank(b.seat),
    );
  const eliminated = [...state.eliminated]
    .reverse()
    .map((seat) => getPlayer(state, seat));
  const players = [...living, ...eliminated];
  if (winner !== undefined)
    players.sort((a, b) =>
      a.seat === winner ? -1 : b.seat === winner ? 1 : 0,
    );
  return players.map((player) => ({
    seat: player.seat,
    netWorth: netWorth(state, player),
  }));
}
function instantWin(state: PublicState, seat: Seat): WinKind | null {
  if (getPlayer(state, seat).bankrupt) return null;
  if (state.players.filter((player) => !player.bankrupt).length === 1)
    return "last-standing";
  if (
    state.config.tripleMonopoly !== false &&
    COUNTRY_IDS.filter((country) => ownsCountry(state, seat, country)).length >=
      3
  )
    return "triple-monopoly";
  for (let side = 1; state.config.lineMonopoly !== false && side <= 4; side++) {
    const tiles = getBoard(state.config).filter(
      (tile) => (isCityTile(tile) || isResortTile(tile)) && tile.side === side,
    );
    if (tiles.every((tile) => propertyOwner(state, tile.index) === seat))
      return "line-monopoly";
  }
  if (state.config.resortMonopoly !== false && resortCount(state, seat) === 4)
    return "resort-monopoly";
  return null;
}
function animationBudget(events: readonly GameEvent[]): number {
  return events.reduce((total, event) => {
    switch (event.type) {
      case "GameCreated":
        return (
          total +
          (event.state.config.turnOrderRule === "clockwise"
            ? DECISION_TIMING.startAnimation
            : 0)
        );
      case "TaiXiuRolled":
        return total + 1600;
      case "DiceRolled":
        return total + DECISION_TIMING.diceAnimation;
      case "PlayerMoved": {
        // Mirrors the client: a move walks its route tile by tile, a long one
        // hops faster; only a move without a route jumps.
        const steps = Math.abs(event.steps ?? 0);
        return (
          total +
          (steps === 0
            ? DECISION_TIMING.jumpAnimation
            : Math.min(
                steps * DECISION_TIMING.stepAnimation,
                DECISION_TIMING.walkAnimation,
              ))
        );
      }
      case "SentToIsland":
      case "PlayerBankrupt":
        return total + DECISION_TIMING.islandAnimation;
      case "CardDrawn":
        return total + DECISION_TIMING.cardAnimation;
      case "SalaryPaid":
      case "RentPaid":
        return total + DECISION_TIMING.moneyAnimation;
      case "MoneyTransferred":
        return (
          total +
          (event.reason === "Tax"
            ? Math.max(
                DECISION_TIMING.moneyAnimation,
                DECISION_TIMING.taxAnimation,
              )
            : DECISION_TIMING.moneyAnimation)
        );
      case "BoughtOut":
      case "PropertyBought":
      case "PropertySold":
      case "PropertyUpgraded":
        return (
          total +
          DECISION_TIMING.moneyAnimation +
          DECISION_TIMING.propertyAnimation
        );
      case "PurchaseUnaffordable":
        return total + DECISION_TIMING.noticeAnimation;
      case "PropertyDowngraded":
        return total + DECISION_TIMING.wreckAnimation;
      case "PropertiesSwapped":
      case "PowerCut":
      case "ShieldRaised":
      case "ShieldBroken":
      case "PropertyGiven":
        return total + DECISION_TIMING.propertyAnimation;
      default:
        return total;
    }
  }, 0);
}
/** A player's own time for a decision, after the animations that open it. */
export function decisionWindow(
  config: GameConfig,
  kind: PendingDecision["kind"],
): number {
  const choice =
    config.decisionSeconds !== undefined
      ? config.decisionSeconds * 1_000
      : null;
  if (kind === "auction" && config.auctionRule === "quick")
    return Math.min(choice ?? DECISION_TIMING.choice, 10_000);
  return config.decisionSeconds !== undefined
    ? config.decisionSeconds * 1_000
    : kind === "sell"
      ? DECISION_TIMING.sell
      : kind === "roll" || kind === "island" || kind === "travel"
        ? DECISION_TIMING.roll
        : DECISION_TIMING.choice;
}
/**
 * When the animations that opened the pending decision finish at 1× speed.
 * The deadline already holds that presentation budget.
 */
export function decisionOpensAt(state: PublicState): number | null {
  const pending = state.pending;
  if (!pending || state.pause?.kind === "paused") return null;
  return pending.deadline - decisionWindow(state.config, pending.kind);
}
/** Server bots wait for the full presentation, followed by their thinking pause. */
export function botDecisionAt(state: PublicState): number | null {
  const presented = decisionOpensAt(state);
  if (presented === null || !state.pending) return null;
  return (
    presented +
    (state.pending.kind === "roll" ? BOT_TIMING.roll : BOT_TIMING.choice)
  );
}
type DecisionInput = PendingDecision extends infer T
  ? T extends PendingDecision
    ? Omit<T, "deadline">
    : never
  : never;

type ResolutionContext = EngineContext & {
  readonly chanceIndex?: (range: number) => number;
};
function resolutionContext(context: EngineContext): ResolutionContext {
  return {
    ...context,
    chanceIndex:
      context.chanceEntropy === undefined
        ? undefined
        : createEntropySampler(context.chanceEntropy),
  };
}

/** An action-local resolver: all public writes go through emit/applyEvent. */
function resolver(
  initial: GameState,
  context: ResolutionContext,
  openingEvents: readonly GameEvent[] = [],
) {
  let state = initial;
  const events: GameEvent[] = [...openingEvents];
  const emit = (event: GameEvent): void => {
    if (event.type === "SentToIsland" && state.wanted?.seat === event.seat)
      settle("prison", null);
    if (event.type === "PlayerBankrupt" && state.wanted?.seat === event.seat)
      settle("bankrupt", null);
    state = { ...state, ...applyEvent(toPublic(state), event) };
    events.push(event);
  };
  const secrets = (
    changes: Partial<
      Pick<
        GameState,
        | "rngState"
        | "deck"
        | "discard"
        | "resolutionQueue"
        | "extraRoll"
        | "turnEnded"
      >
    >,
  ) => {
    state = { ...state, ...changes };
  };
  const prepend = (...tasks: ResolutionTask[]) =>
    secrets({ resolutionQueue: [...tasks, ...state.resolutionQueue] });
  const open = (decision: DecisionInput) => {
    emit({
      type: "DecisionOpened",
      pending: {
        ...decision,
        deadline:
          context.now +
          decisionWindow(state.config, decision.kind) +
          animationBudget(events),
      } as PendingDecision,
    });
  };
  /** An ownership change clears a prototype host; a reference host stays put. */
  const clearHost = (tiles: readonly number[]) => {
    if (
      !rules(state).championshipPersists &&
      state.championshipHost &&
      tiles.includes(state.championshipHost.tile)
    )
      emit({ type: "ChampionshipChanged", host: null });
  };
  const checkWins = (): boolean => {
    const order = [
      state.activeSeat,
      ...state.startingTurnOrder.slice(
        state.startingTurnOrder.indexOf(state.activeSeat) + 1,
      ),
      ...state.startingTurnOrder.slice(
        0,
        state.startingTurnOrder.indexOf(state.activeSeat),
      ),
    ];
    for (const seat of order) {
      const kind = instantWin(state, seat);
      if (kind) {
        settle("expired", null);
        emit({
          type: "GameOver",
          winner: seat,
          kind,
          standings: rankStandings(state, seat),
        });
        secrets({ resolutionQueue: [], extraRoll: false });
        return true;
      }
    }
    return false;
  };
  const bankrupt = (seat: Seat, creditor: Seat | null) => {
    const player = getPlayer(state, seat);
    clearHost(player.properties);
    secrets({ discard: [...state.discard, ...player.heldCards] });
    emit({
      type: "PlayerBankrupt",
      seat,
      creditor,
      writtenOff: -Math.min(0, player.cash),
      turnOrder: state.turnOrder.filter((candidate) => candidate !== seat),
      roundSeatsRemaining: state.roundSeatsRemaining.filter(
        (candidate) => candidate !== seat,
      ),
    });
  };
  const insolvency = (seat: Seat, creditor: Seat | null) => {
    let player = getPlayer(state, seat);
    if (player.bankrupt || player.cash >= 0) return;
    if (player.account === "savings") {
      emit({
        type: "MoneyTransferred",
        from: null,
        to: seat,
        amount: BANK_TERMS.principal,
        reason: "Emergency withdrawal",
        account: null,
      });
      player = getPlayer(state, seat);
      if (player.cash >= 0) return;
    }
    const refund = player.properties.reduce(
      (sum, tile) => sum + propertyRefund(state, tile),
      0,
    );
    if (player.cash + refund < 0 || player.properties.length === 0)
      bankrupt(seat, creditor);
    else open({ kind: "sell", seat, targets: player.properties, creditor });
  };
  const payment = (
    from: Seat,
    to: Seat | null,
    amount: number,
    reason: string,
    tile?: number,
  ) => {
    if (getPlayer(state, from).bankrupt || amount === 0) return;
    if (to !== null && getPlayer(state, to).bankrupt) to = null;
    if (
      state.config.giftCanBankrupt === false &&
      ["Birthday", "Charity", "Patron"].includes(reason)
    )
      amount = Math.min(amount, Math.max(0, getPlayer(state, from).cash));
    if (tile !== undefined && to !== null)
      emit({ type: "RentPaid", seat: from, owner: to, tile, amount });
    else emit({ type: "MoneyTransferred", from, to, amount, reason });
    insolvency(from, to);
  };
  /** Reference flights reach unowned and own properties; see WorldTourRule. */
  const travelTargets = (player: PlayerState): number[] => {
    return worldTourTargets(state, player.seat);
  };
  const startDecision = () => {
    const player = getPlayer(state, state.activeSeat);
    if (player.onIsland)
      open({
        kind: "island",
        seat: player.seat,
        fee: rules(state).islandReleaseFee,
      });
    else if (player.travelPending)
      open({
        kind: "travel",
        seat: player.seat,
        fee: ECONOMY.worldTourFee,
        targets: travelTargets(player),
      });
    else open({ kind: "roll", seat: player.seat });
  };
  const randomIndex = (range: number) => {
    if (context.chanceIndex) return context.chanceIndex(range);
    const next = nextRandom(state.rngState);
    secrets({ rngState: next.state });
    return Math.floor(next.value * range);
  };
  function settle(method: HuntResult["method"], hunter: Seat | null) {
    const w = state.wanted;
    if (!w) return;
    const cost = FINES[w.stars - 1];
    const fine =
      method === "expired" || method === "bankrupt"
        ? 0
        : Math.min(cost, Math.max(0, getPlayer(state, w.seat).cash));
    const reward =
      hunter === null ? 0 : cost + w.funds.reduce((n, f) => n + f.amount, 0);
    emit({
      type: "WantedChanged",
      wanted: null,
      result: { seat: w.seat, stars: w.stars, method, hunter, fine, reward },
    });
    if (fine)
      emit({
        type: "MoneyTransferred",
        from: w.seat,
        to: null,
        amount: fine,
        reason: "Wanted fine",
      });
    if (hunter !== null)
      emit({
        type: "MoneyTransferred",
        from: null,
        to: hunter,
        amount: reward,
        reason: "Bounty",
      });
    else
      for (const f of w.funds)
        if (!getPlayer(state, f.seat).bankrupt)
          emit({
            type: "MoneyTransferred",
            from: null,
            to: f.seat,
            amount: f.amount,
            reason: "Bounty refund",
          });
    if (
      w.stars >= 3 &&
      method !== "expired" &&
      method !== "prison" &&
      method !== "bankrupt"
    )
      emit({ type: "SentToIsland", seat: w.seat, reason: "wanted" });
  }
  function issueHunt() {
    if (
      !state.config.huntRules ||
      state.config.wantedMode === false ||
      state.wanted ||
      state.round < (state.huntAfter ?? 0) ||
      state.turnOrder.length < 2
    )
      return;
    const wealth = state.turnOrder.map((seat) => ({
      seat,
      value: netWorth(state, seat),
    }));
    const total = wealth.reduce((n, p) => n + p.value, 0);
    let target: Pick<Wanted, "seat" | "stars" | "cause"> | undefined;
    for (const { seat, value } of wealth) {
      const player = getPlayer(state, seat);
      if (player.bankrupt || player.onIsland) continue;
      const ratio = value / Math.max(1, (total - value) / (wealth.length - 1));
      const run = state.rentRun?.seat === seat ? state.rentRun.count : 0;
      const rent = state.turnRents?.[seat] ?? 0;
      const land = player.properties.length;
      if (ratio < 2 && run < 3 && rent <= 1000000 && land < 8) continue;
      const stars = Math.min(
        5,
        Math.max(
          1,
          Math.floor((ratio - 1.5) * 2),
          run - 2,
          land - 7,
          Math.floor(rent / 500000),
        ),
      );
      if (!target || stars > target.stars)
        target = {
          seat,
          stars,
          cause:
            rent > 1000000
              ? "rent"
              : run >= 3
                ? "streak"
                : land >= 8
                  ? "land"
                  : "wealth",
        };
    }
    if (!target) return;
    const suspect = target.seat;
    const others = state.turnOrder.filter((s) => s !== suspect);
    const tiles = getBoard(state.config).filter(
      (t) => isCityTile(t) && t.index !== getPlayer(state, suspect).position,
    );
    emit({
      type: "WantedChanged",
      wanted: {
        ...target,
        started: state.round,
        expires: state.round + HUNT_ROUNDS,
        checkpoint: tiles[randomIndex(tiles.length)].index,
        officer: others[randomIndex(others.length)],
        funds: [],
      },
    });
  }
  const advanceCalendar = () => {
    if (!state.config.marketEvents || state.nextEventRound === undefined)
      return;
    const midnight =
      state.config.tetGala &&
      state.config.partyRules &&
      state.config.vietnamEvents !== false &&
      state.round % 10 === 0;
    if (!midnight && state.round < state.nextEventRound) {
      if (state.worldEvent)
        emit({
          type: "WorldEventChanged",
          event: null,
          nextEventRound: state.nextEventRound,
        });
      return;
    }
    const regularPool =
      state.config.partyRules && state.config.vietnamEvents !== false
        ? [...WORLD_EVENTS, ...VIETNAM_EVENTS].filter(
            (k) => k !== "police" || state.topRoll?.round === state.round - 1,
          )
        : WORLD_EVENTS;
    const pool = state.config.disasterRules
      ? [...regularPool, ...DISASTERS]
      : regularPool;
    const kind = midnight ? "tet" : pool[randomIndex(pool.length)];
    let racers: Seat[] | undefined;
    const board = getBoard(state.config);
    const cities = board.filter(isCityTile);
    const pick = <T>(items: readonly T[]) => items[randomIndex(items.length)];
    const transfers: { seat: Seat; amount: number }[] = [];
    let tiles: number[] = [];
    switch (kind) {
      case "lightning":
      case "quake":
      case "hail": {
        const owned = cities.filter(
          (c) => propertyOwner(state, c.index) !== null,
        );
        const center = pick(owned.length ? owned : cities);
        const count = kind === "lightning" ? 1 : kind === "quake" ? 2 : 3;
        const first = Math.max(
          0,
          Math.min(
            cities.length - count,
            cities.indexOf(center) - Math.floor((count - 1) / 2),
          ),
        );
        tiles = cities.slice(first, first + count).map((city) => city.index);
        const owner = propertyOwner(state, center.index);
        if (kind === "lightning" && owner !== null) {
          const amount = Math.min(50000, getPlayer(state, owner).cash);
          if (amount > 0) transfers.push({ seat: owner, amount: -amount });
        }
        break;
      }
      case "police": {
        const seat = state.topRoll?.seat;
        if (seat !== undefined) {
          const fine = Math.min(
            50000,
            Math.max(0, getPlayer(state, seat).cash),
          );
          transfers.push({ seat, amount: -fine });
        }
        break;
      }
      case "lion":
        for (const seat of state.turnOrder)
          transfers.push({ seat, amount: (1 + randomIndex(5)) * 20000 });
        break;
      case "danang": {
        const source = getBoard("country").filter(isCityTile)[11].index;
        const city = cities.find(
          (c) => originalTile(c.index, boardRule(state.config)) === source,
        );
        if (city) tiles = [city.index];
        break;
      }
      case "race": {
        const first = pick(state.turnOrder);
        const second = pick(state.turnOrder.filter((s) => s !== first));
        racers = [first, second];
        transfers.push({ seat: pick(racers), amount: 100000 });
        break;
      }
      case "victory":
      case "tornado":
        break;
      case "storm": {
        // Coastal cities from Thanh Hóa to Nha Trang in board order.
        const coast = cities.slice(7, 15);
        const start = randomIndex(coast.length - 2);
        tiles = coast.slice(start, start + 3).map((city) => city.index);
        break;
      }
      case "tet": {
        const poorest = midnight
          ? Math.min(...state.turnOrder.map((seat) => netWorth(state, seat)))
          : null;
        for (const seat of state.turnOrder) {
          const draw = randomIndex(6);
          const best =
            poorest !== null && netWorth(state, seat) === poorest
              ? Math.max(draw, randomIndex(6))
              : draw;
          transfers.push({ seat, amount: 50_000 + best * 20_000 });
        }
        break;
      }
      case "boom": {
        const country = pick([...new Set(cities.map((city) => city.country))]);
        tiles = cities
          .filter((city) => city.country === country)
          .map((city) => city.index);
        break;
      }
      case "concert": {
        const available = cities.filter((city) => {
          const lot = getProperty(state, city.index);
          return (
            state.championshipHost?.tile !== city.index &&
            (!state.config.roundPowerCut || !lot || !powerCutActive(state, lot))
          );
        });
        const owned = available.filter(
          (city) => propertyOwner(state, city.index) !== null,
        );
        tiles = [
          pick(owned.length ? owned : available.length ? available : cities)
            .index,
        ];
        break;
      }
      case "tourism":
        tiles = board.filter(isResortTile).map((tile) => tile.index);
        break;
      case "tax": {
        const richest = state.turnOrder.reduce((a, b) =>
          netWorth(state, b) > netWorth(state, a) ? b : a,
        );
        transfers.push({
          seat: richest,
          amount: -Math.floor(Math.max(0, getPlayer(state, richest).cash) / 10),
        });
        break;
      }
      case "crisis":
      case "inflation":
        break;
      case "traffic":
      case "flood": {
        const pool = [...cities];
        while (tiles.length < 3 && pool.length > 0) {
          const idx = randomIndex(pool.length);
          const picked = pool.splice(idx, 1)[0];
          if (picked) tiles.push(picked.index);
        }
        break;
      }
      case "blackout": {
        const country = pick([...new Set(cities.map((city) => city.country))]);
        tiles = cities
          .filter((city) => city.country === country)
          .map((city) => city.index);
        break;
      }
      case "golden_hour": {
        const owned = cities.filter(
          (city) => propertyOwner(state, city.index) !== null,
        );
        tiles = [pick(owned.length ? owned : cities).index];
        break;
      }
      case "subsidy": {
        const poorest = state.turnOrder.reduce((a, b) =>
          netWorth(state, b) < netWorth(state, a) ? b : a,
        );
        transfers.push({ seat: poorest, amount: 100_000 });
        break;
      }
      case "food_fest":
        for (const seat of state.turnOrder) {
          const amt = Math.min(
            Math.max(0, getPlayer(state, seat).cash),
            20_000,
          );
          if (amt > 0) transfers.push({ seat, amount: -amt });
        }
        break;
      case "shark_tank":
        for (const seat of state.turnOrder) {
          const amt = Math.min(
            150_000,
            getPlayer(state, seat).properties.length * 30_000,
          );
          if (amt > 0) transfers.push({ seat, amount: amt });
        }
        break;
      case "land_grab":
      case "night_owl": {
        const pool = [...cities];
        while (tiles.length < 2 && pool.length > 0) {
          const idx = randomIndex(pool.length);
          const picked = pool.splice(idx, 1)[0];
          if (picked) tiles.push(picked.index);
        }
        break;
      }
      case "tax_refund":
        for (const seat of state.turnOrder)
          transfers.push({ seat, amount: 40_000 });
        break;
      case "charity_day": {
        const richest = state.turnOrder.reduce((a, b) =>
          netWorth(state, b) > netWorth(state, a) ? b : a,
        );
        const poorest = state.turnOrder.reduce((a, b) =>
          netWorth(state, b) < netWorth(state, a) ? b : a,
        );
        if (richest !== poorest) {
          const amt = Math.min(
            Math.max(0, getPlayer(state, richest).cash),
            50_000,
          );
          if (amt > 0)
            transfers.push(
              { seat: richest, amount: -amt },
              { seat: poorest, amount: amt },
            );
        }
        break;
      }
      case "free_parking":
        tiles = board.filter(isResortTile).map((tile) => tile.index);
        break;
    }
    const event: WorldEvent = {
      ...(midnight ? { midnight: true } : {}),
      kind,
      tiles,
      transfers,
      ...(racers ? { racers } : {}),
    };
    emit({
      type: "WorldEventChanged",
      event,
      nextEventRound: midnight
        ? Math.max(state.round + 1, state.nextEventRound)
        : state.round + (state.config.partyFrequency ?? 3) + randomIndex(3),
    });
    if (kind === "tornado") {
      const seats = state.turnOrder.filter(
        (s) => !getPlayer(state, s).onIsland,
      );
      if (seats.length > 1) {
        const shift = 1 + randomIndex(seats.length - 1),
          positions = seats.map((s) => getPlayer(state, s).position);
        for (const [i, seat] of seats.entries()) {
          emit({
            type: "PlayerMoved",
            seat,
            position: positions[(i + shift) % seats.length],
            laps: getPlayer(state, seat).laps,
          });
        }
      }
    }
    for (const { seat, amount } of transfers)
      if (amount !== 0)
        emit({
          type: "MoneyTransferred",
          from: amount < 0 ? seat : null,
          to: amount > 0 ? seat : null,
          amount: Math.abs(amount),
          reason: kind,
        });
  };
  const endTurn = () => {
    if (checkWins()) return;
    issueHunt();
    if (
      state.extraRoll &&
      !state.turnEnded &&
      !getPlayer(state, state.activeSeat).bankrupt
    ) {
      secrets({ extraRoll: false });
      emit({ type: "TurnPhaseChanged", phase: "roll" });
      startDecision();
      return;
    }
    let remaining = state.roundSeatsRemaining.filter(
      (seat) => seat !== state.activeSeat && !getPlayer(state, seat).bankrupt,
    );
    const completedRound = remaining.length === 0;
    if (
      completedRound &&
      state.config.timeLimitMinutes !== null &&
      state.round >= state.config.roundLimit
    ) {
      settle("expired", null);
      const standings = rankStandings(state);
      emit({
        type: "GameOver",
        winner: standings[0].seat,
        kind: "round-limit",
        standings,
      });
      return;
    }
    if (completedRound) remaining = [...state.turnOrder];
    const index = state.startingTurnOrder.indexOf(state.activeSeat);
    const clockwise = [
      ...state.startingTurnOrder.slice(index + 1),
      ...state.startingTurnOrder.slice(0, index + 1),
    ];
    const activeSeat = clockwise.find((seat) => remaining.includes(seat));
    if (activeSeat === undefined)
      throw new Error("No next player in an active game");
    emit({
      type: "TurnAdvanced",
      activeSeat,
      round: state.round + Number(completedRound),
      roundSeatsRemaining: remaining,
    });
    if (state.wanted && state.round >= state.wanted.expires)
      settle("expired", null);
    if (completedRound) advanceCalendar();
    secrets({ extraRoll: false, turnEnded: false });
    if (
      (state.config.trollSkills === true ||
        state.config.trollChance === true) &&
      getPlayer(state, activeSeat).skipNextTurn === true
    ) {
      emit({
        type: "PlayerDebuffed",
        seat: activeSeat,
        skipNextTurn: false,
      });
      endTurn();
      return;
    }
    startDecision();
  };
  const move = (seat: Seat, steps: number) => {
    const player = getPlayer(state, seat);
    const absolute = player.position + steps;
    const size = getBoard(state.config).length;
    const crossings = steps > 0 ? Math.floor(absolute / size) : 0;
    const position = ((absolute % size) + size) % size;
    emit({
      type: "PlayerMoved",
      seat,
      from: player.position,
      position,
      steps,
      laps: player.laps + crossings,
    });
    if (crossings > 0) {
      // A clockwise landing exactly on Start pays its crossing at the bonus
      // rate; any earlier crossing on the same move stays at the flat salary.
      const landed =
        position === 0 && (state.config.startLandingBonus ?? false);
      const bonus = skillBonus(state, player);
      const amount =
        bonus +
        state.config.startSalary * (crossings - (landed ? 1 : 0)) +
        (landed ? startLandingSalary(state.config.startSalary) : 0);
      emit({
        type: "SalaryPaid",
        ...(bonus ? { bonus } : {}),
        seat,
        amount,
        cash: player.cash + amount,
      });
      if (player.account === "loan")
        emit({
          type: "MoneyTransferred",
          from: seat,
          to: null,
          amount: BANK_TERMS.repayment,
          reason: "Loan repayment",
          account: null,
        });
      if (player.account === "savings")
        emit({
          type: "MoneyTransferred",
          from: null,
          to: seat,
          amount: BANK_TERMS.maturity,
          reason: "Savings matured",
          account: null,
        });
    }
  };
  const moveTo = (seat: Seat, target: number) => {
    move(seat, clockwiseSteps(state, getPlayer(state, seat).position, target));
  };
  /** A gossip shield halves the next rent, then is spent. */
  const relieved = (from: Seat, amount: number) => {
    const player = getPlayer(state, from);
    if (player.freeNextRent === true && amount > 0) {
      emit({ type: "PlayerDebuffed", seat: from, freeNextRent: false });
      return 0;
    }
    const reduced = skillRentRelief(state, from, amount);
    if (reduced !== amount)
      emit({
        type: "SkillUsed",
        seat: from,
        skill: player.skill ?? 10,
        armed: false,
      });
    return reduced;
  };
  const roll = (seat: Seat, chosenTotal?: number) => {
    const player = getPlayer(state, seat);
    let dice = context.dice;
    if (player.chosenRoll === true) {
      emit({ type: "PlayerDebuffed", seat, chosenRoll: false });
      if (
        !dice &&
        chosenTotal !== undefined &&
        Number.isInteger(chosenTotal) &&
        chosenTotal >= 2 &&
        chosenTotal <= 12
      ) {
        const d1 =
          chosenTotal === 2
            ? 1
            : chosenTotal === 12
              ? 6
              : Math.floor((chosenTotal - 1) / 2);
        dice = [d1, chosenTotal - d1];
      }
    }
    if (!dice) {
      const a = nextRandom(state.rngState);
      const b = nextRandom(a.state);
      secrets({ rngState: b.state });
      dice = [Math.floor(a.value * 6) + 1, Math.floor(b.value * 6) + 1];
    }
    const isDouble = dice[0] === dice[1];
    const isEscapeRoll = player.onIsland;
    emit({
      type: "DiceRolled",
      seat,
      dice,
      isDouble,
      purpose: isEscapeRoll ? "escape" : "move",
    });
    emit({ type: "TurnPhaseChanged", phase: "resolve" });
    if (isEscapeRoll && !isDouble) {
      const islandTurns = player.islandTurns + 1;
      emit({ type: "IslandEscapeFailed", seat, islandTurns });
      if (islandTurns >= rules(state).islandMaxFailedEscapes)
        emit({ type: "LeftIsland", seat, method: "released" });
      secrets({ extraRoll: false, turnEnded: true });
      prepend({ kind: "finish" });
    } else if (
      !isEscapeRoll &&
      isDouble &&
      state.config.tripleDoubleToIsland !== false &&
      state.doublesInTurn >= ECONOMY.doublesToIsland
    ) {
      emit({ type: "SentToIsland", seat, reason: "triple-double" });
      secrets({ extraRoll: false, turnEnded: true });
      prepend({ kind: "finish" });
    } else {
      if (isEscapeRoll) emit({ type: "LeftIsland", seat, method: "doubles" });
      secrets({
        extraRoll:
          !isEscapeRoll && isDouble && state.config.extraRollOnDouble !== false,
        turnEnded: false,
      });
      const hurry =
        state.config.trollSkills !== true &&
        state.config.activeSkills === true &&
        player.skill === 8 &&
        player.skillArmed === true;
      if (hurry) emit({ type: "SkillUsed", seat, skill: 8, armed: false });
      const penalty =
        state.config.trollSkills === true ? (player.rollPenalty ?? 0) : 0;
      if (penalty !== 0) emit({ type: "PlayerDebuffed", seat, rollPenalty: 0 });
      const steps = Math.max(
        1,
        dice[0] + dice[1] + (hurry ? SKILL_CARDS.motoSteps : 0) - penalty,
      );
      // Only dice movement triggers a barrier. Stop before calculating salary.
      let distance = steps;
      const size = getBoard(state.config).length;
      if (state.properties.some((p) => p.roadblock))
        for (let i = 1; i <= steps; i++) {
          const tile = (player.position + i) % size;
          const lot = getProperty(state, tile);
          if (lot?.roadblock && lot.owner !== null && lot.owner !== seat) {
            distance = i - 1;
            emit({ type: "RoadblockChanged", seat, tile, raised: false });
            break;
          }
        }
      if (distance === 0) {
        prepend({ kind: "finish" });
        return;
      }
      move(seat, distance);
      const w = state.wanted;
      if (w && !w.protected) {
        const pos = getPlayer(state, seat).position;
        if (w.seat !== seat && pos === getPlayer(state, w.seat).position)
          settle("land", seat);
        else if (w.seat === seat && pos === w.checkpoint) {
          if (w.defense === "bribe" && !w.bribeSpent)
            emit({ type: "WantedChanged", wanted: { ...w, bribeSpent: true } });
          else settle("checkpoint", null);
          if (getPlayer(state, seat).onIsland) {
            secrets({ extraRoll: false, turnEnded: true });
            prepend({ kind: "finish" });
            return;
          }
        }
      }
      prepend({ kind: "landing", seat }, { kind: "finish" });
    }
  };
  /** Own cities below the Landmark: hosts and Contractor targets. */
  const eligibleOwnCities = (seat: Seat) =>
    state.properties.filter(
      (property) =>
        property.owner === seat &&
        getTile(property.tile, state.config)?.kind === "city" &&
        property.level < 5,
    );
  /** Own cities a free level can still raise: Contractor and Patron. */
  const upgradeTargets = (seat: Seat) => {
    const cap =
      getPlayer(state, seat).laps > 0 || state.config.hotelsDirectly === true
        ? 4
        : rules(state).firstLapHouseCap;
    return eligibleOwnCities(seat)
      .filter((property) => property.level < cap)
      .map((property) => property.tile);
  };
  /** A card's own die: live entropy, or the seeded sequence in simulations. */
  const rollDie = () => randomIndex(6) + 1;
  // Queue the last bidder behind their challengers. A pass exits this sale.
  const auction = (
    tile: number,
    queue: readonly Seat[],
    leader: Seat | null,
    bid: number,
    opening = 0,
  ) => {
    const base = landPrice(state, tile);
    const asking =
      leader === null ? opening : bid + Math.max(1000, Math.round(base / 10));
    const eligible = queue.filter(
      (seat) =>
        !getPlayer(state, seat).bankrupt &&
        getPlayer(state, seat).cash >= asking,
    );
    const ceiling = state.config.auctionRule === "quick" ? 1.1 : 1.5;
    if (eligible.length && eligible[0] !== leader && asking <= base * ceiling) {
      open({
        kind: "auction",
        seat: eligible[0],
        tile,
        asking,
        leader,
        bid,
        queue: eligible,
      });
    } else if (leader !== null) {
      emit({
        type: "PropertyBought",
        seat: leader,
        tile,
        level: 0,
        amount: bid,
        auction: true,
      });
      prepend({ kind: "wins" });
    }
  };
  const startAuction = (
    tile: number,
    seat: Seat,
    opening: number,
    declined?: Seat,
  ) => {
    const order = state.turnOrder,
      index = order.indexOf(seat);
    auction(
      tile,
      [...order.slice(index), ...order.slice(0, index)].filter(
        (s) => s !== declined,
      ),
      null,
      0,
      Math.round((landPrice(state, tile) * opening) / 100),
    );
  };
  const chance = (seat: Seat) => {
    if (state.deck.length === 0) {
      if (context.chanceIndex) {
        secrets({ deck: state.discard, discard: [] });
      } else {
        const reshuffled = shuffle(state.discard, state.rngState);
        secrets({
          deck: reshuffled.items,
          discard: [],
          rngState: reshuffled.state,
        });
      }
    }
    if (state.deck.length === 0) return;
    // Selecting anew makes even a saved seeded deck unpredictable in live play.
    const index = context.chanceIndex?.(state.deck.length) ?? 0;
    const card = state.deck[index];
    if (!card) return;
    secrets({
      deck: [...state.deck.slice(0, index), ...state.deck.slice(index + 1)],
    });
    const keep =
      card === "Guardian Angel" || card === "Coupon" || card === "Escape";
    const kept =
      keep && !getPlayer(state, seat).heldCards.includes(card as KeepCard);
    const reworked = chanceRule(state.config) === "reworked";
    // The card shows its die, so the roll happens with the draw.
    const roll =
      card === "Lucky Envelope" ||
      card === "Tailwind" ||
      (reworked && card === "Detour")
        ? rollDie()
        : undefined;
    emit({
      type: "CardDrawn",
      seat,
      card,
      kept,
      ...(roll === undefined ? {} : { roll }),
    });
    if (kept) return;
    secrets({ discard: [...state.discard, card] });
    const relocate = (target: number) => {
      secrets({ extraRoll: false });
      moveTo(seat, target);
      prepend({ kind: "landing", seat });
    };
    const bonus = (amount: number) =>
      emit({
        type: "MoneyTransferred",
        from: null,
        to: seat,
        amount,
        reason: card,
      });
    const drawer = getPlayer(state, seat);
    const nextLot = (kind: "city" | "resort" | "free") =>
      state.properties
        .filter((p) =>
          kind === "free"
            ? p.owner === null
            : getTile(p.tile, state.config)?.kind === kind &&
              (card === "Beach Break" || p.owner === null),
        )
        .sort(
          (a, b) =>
            clockwiseSteps(state, drawer.position, a.tile) -
            clockwiseSteps(state, drawer.position, b.tile),
        )[0];
    switch (card) {
      case "City Auction":
      case "Beach Auction": {
        const lot = nextLot(card === "City Auction" ? "city" : "resort");
        if (lot) startAuction(lot.tile, seat, 60);
        else bonus(50_000);
        break;
      }
      case "Lucky Envelope":
        bonus(20_000 * (roll ?? 1));
        break;
      case "Night Market":
        bonus(40_000 + Math.min(6, drawer.properties.length) * 15_000);
        break;
      case "Bank Dividend":
        bonus(drawer.account === "savings" ? 120_000 : 60_000);
        break;
      case "Tourist Season":
        bonus(50_000 + resortCount(state, seat) * 35_000);
        break;
      case "Express Train":
      case "Beach Break": {
        const lot = nextLot(card === "Beach Break" ? "resort" : "free");
        if (lot) relocate(lot.tile);
        else bonus(50_000);
        break;
      }
      case "Dog Chase":
      case "Cash on Delivery": {
        const targets = state.properties
          .filter(
            (p) =>
              p.owner !== null &&
              p.owner !== seat &&
              (card !== "Dog Chase" || !getPlayer(state, p.owner).onIsland),
          )
          .map((p) => p.tile);
        if (targets.length) open({ kind: "card-target", seat, card, targets });
        else bonus(50_000);
        break;
      }
      case "Raise Road":
      case "Land Tour":
      case "Film Crew": {
        const targets = state.properties
          .filter((p) =>
            card === "Land Tour"
              ? p.owner === null
              : p.owner === seat &&
                (card === "Raise Road" ? !p.roadblock : p.level > 0),
          )
          .map((p) => p.tile);
        if (targets.length) open({ kind: "card-target", seat, card, targets });
        else bonus(50_000);
        break;
      }
      case "Brick Delivery":
      case "Wrong Address": {
        const recipient =
          card === "Wrong Address" ? nextPlayer(state, seat) : seat;
        if (recipient === null) {
          bonus(50_000);
          break;
        }
        const targets = new Set(upgradeTargets(recipient));
        const city = state.properties
          .filter((p) => targets.has(p.tile))
          .sort((a, b) => a.level - b.level || a.tile - b.tile)[0];
        if (!city) bonus(50_000);
        else
          emit({
            type: "PropertyUpgraded",
            seat: recipient,
            tile: city.tile,
            level: (city.level + 1) as BuildLevel,
            amount: 0,
            free: true,
          });
        break;
      }
      case "Bubble Tea Roof": {
        const city = eligibleOwnCities(seat)
          .filter((p) => p.level > 0)
          .sort((a, b) => b.level - a.level || a.tile - b.tile)[0];
        if (!city) bonus(50_000);
        else {
          emit({
            type: "PropertyDowngraded",
            tile: city.tile,
            level: (city.level - 1) as BuildLevel,
          });
          bonus(120_000);
        }
        break;
      }
      case "Heritage Fund": {
        const target = upgradeTargets(seat)[0];
        if (target === undefined) bonus(60_000);
        else
          emit({
            type: "PropertyUpgraded",
            seat,
            tile: target,
            level: ((getProperty(state, target)?.level ?? 0) + 1) as BuildLevel,
            amount: 0,
            free: true,
          });
        break;
      }
      case "Street Repairs":
      case "Monsoon":
        prepend({
          kind: "payment",
          from: seat,
          to: null,
          amount:
            card === "Monsoon"
              ? 60_000
              : 20_000 + Math.min(5, drawer.properties.length) * 10_000,
          reason: card,
        });
        break;
      case "Lantern Festival": {
        for (const other of state.turnOrder)
          emit({
            type: "MoneyTransferred",
            from: null,
            to: other,
            amount: other === seat ? 100_000 : 30_000,
            reason: card,
          });
        break;
      }
      case "Grand Tour":
        relocate(0);
        break;
      case "Stranded":
        emit({ type: "SentToIsland", seat, reason: "card" });
        secrets({ turnEnded: true, extraRoll: false });
        break;
      case "Jet Set":
        relocate((getBoard(state.config).length * 3) / 4);
        break;
      case "Stadium Call":
        relocate(getBoard(state.config).length / 2);
        break;
      case "Windfall":
        emit({
          type: "MoneyTransferred",
          from: null,
          to: seat,
          amount: CHANCE_AMOUNTS.windfall,
          reason: card,
        });
        break;
      case "Parking Fine":
        prepend({
          kind: "payment",
          from: seat,
          to: null,
          amount: CHANCE_AMOUNTS.fine,
          reason: card,
        });
        break;
      case "Birthday":
        prepend(
          ...state.turnOrder
            .filter((other) => other !== seat)
            .map((from) => ({
              kind: "payment" as const,
              from,
              to: seat,
              amount: CHANCE_AMOUNTS.birthday,
              reason: card,
            })),
        );
        break;
      case "Audit":
        if (reworked) {
          const tax = getBoard(state.config).find(
            (tile) => tile.kind === "tax",
          );
          if (tax) relocate(tax.index);
          break;
        }
        prepend({
          kind: "payment",
          from: seat,
          to: null,
          amount: Math.ceil(
            (Math.max(0, getPlayer(state, seat).cash) *
              CHANCE_AMOUNTS.auditPercent) /
              100,
          ),
          reason: card,
        });
        break;
      case "Earthquake": {
        const targets = state.properties
          .filter(
            (property) =>
              property.owner !== null &&
              property.owner !== seat &&
              property.level > 0 &&
              property.level < 5 &&
              getTile(property.tile, state.config)?.kind === "city",
          )
          .map((property) => property.tile);
        if (targets.length) open({ kind: "card-target", seat, card, targets });
        break;
      }
      case "Land Swap": {
        // Protected cities (Landmarks, reference Hotels) never change hands.
        const swappable = (property: PropertyState) =>
          getTile(property.tile, state.config)?.kind === "city" &&
          property.level < rules(state).protectedLevel;
        const price = (tile: number) => landPrice(state, tile);
        const own = state.properties
          .filter((property) => property.owner === seat && swappable(property))
          .sort((a, b) => price(a.tile) - price(b.tile) || a.tile - b.tile)[0];
        if (!own) break;
        const targets = state.properties
          .filter(
            (property) =>
              property.owner !== null &&
              property.owner !== seat &&
              swappable(property) &&
              price(property.tile) <= price(own.tile),
          )
          .map((property) => property.tile);
        if (targets.length)
          open({
            kind: "card-target",
            seat,
            card,
            targets,
            sourceTile: own.tile,
          });
        break;
      }
      case "Detour":
      case "Tailwind":
        secrets({ extraRoll: false });
        move(
          seat,
          (card === "Detour" ? -1 : 1) * (roll ?? CHANCE_AMOUNTS.detourSteps),
        );
        prepend({ kind: "landing", seat });
        break;
      case "Power Cut": {
        const targets = state.properties
          .filter(
            (property) =>
              property.owner !== null &&
              property.owner !== seat &&
              getTile(property.tile, state.config)?.kind === "city" &&
              !powerCutActive(state, property),
          )
          .map((property) => property.tile);
        if (targets.length) open({ kind: "card-target", seat, card, targets });
        break;
      }
      case "Contractor":
      case "Patron": {
        const targets = upgradeTargets(seat);
        if (targets.length) open({ kind: "card-target", seat, card, targets });
        break;
      }
      case "Forced Sale":
      case "Shield":
      case "Gift": {
        // Forced Sale hits any opponent property; Shield guards one of yours;
        // Gift gives away one of your cities below the Hotel.
        const targets = state.properties
          .filter((property) =>
            card === "Forced Sale"
              ? property.owner !== null && property.owner !== seat
              : property.owner === seat &&
                (card === "Shield"
                  ? !property.shielded
                  : getTile(property.tile, state.config)?.kind === "city" &&
                    property.level < rules(state).protectedLevel),
          )
          .map((property) => property.tile);
        if (targets.length) open({ kind: "card-target", seat, card, targets });
        break;
      }
      case "Fan Trip":
        // Off to whoever hosts the championship, to pay its rent there.
        if (state.championshipHost) relocate(state.championshipHost.tile);
        break;
      case "Roll Again":
        secrets({ extraRoll: true });
        break;
      case "Rescue Boat":
        for (const player of state.players)
          if (player.onIsland)
            emit({ type: "LeftIsland", seat: player.seat, method: "card" });
        break;
      case "Escape":
        break;
      case "Charity": {
        const poorest = cashRankedOpponent(state, seat, false);
        if (poorest !== undefined)
          prepend({
            kind: "payment",
            from: seat,
            to: poorest,
            amount: CHANCE_AMOUNTS.charity,
            reason: card,
          });
        break;
      }
      case "Guardian Angel":
      case "Coupon":
        break;
      case "Milk Tea Mistake":
        prepend({
          kind: "payment",
          from: seat,
          to: null,
          amount: 60_000,
          reason: card,
        });
        break;
      case "Unread Terms": {
        const amount = Math.ceil((Math.max(0, drawer.cash) * 5) / 100);
        if (amount > 0)
          prepend({
            kind: "payment",
            from: seat,
            to: null,
            amount,
            reason: card,
          });
        break;
      }
      case "Wrong Restroom":
        secrets({ extraRoll: false });
        move(seat, -5);
        prepend({ kind: "landing", seat });
        break;
      case "Drunk Home": {
        const oppCities = state.properties.filter(
          (property) =>
            property.owner !== null &&
            property.owner !== seat &&
            getTile(property.tile, state.config)?.kind === "city",
        );
        if (oppCities.length > 0) {
          const r = nextRandom(state.rngState);
          secrets({ rngState: r.state });
          const target = oppCities[Math.floor(r.value * oppCities.length)];
          if (target) relocate(target.tile);
        }
        break;
      }
      case "Wrong Boss Text":
        emit({ type: "PlayerDebuffed", seat, skipNextTurn: true });
        break;
      case "Dawn Karaoke":
        for (const other of state.turnOrder)
          if (other !== seat) move(other, -2);
        break;
      case "Neighbor's Kid": {
        const ranked = state.turnOrder
          .map((s) => getPlayer(state, s))
          .sort((a, b) => b.cash - a.cash || a.seat - b.seat);
        const richest = ranked[0];
        const poorest = ranked[ranked.length - 1];
        if (richest && poorest && richest.seat !== poorest.seat)
          prepend({
            kind: "payment",
            from: richest.seat,
            to: poorest.seat,
            amount: 80_000,
            reason: card,
          });
        break;
      }
      case "Water Balloon":
      case "Cursed Photo": {
        const opps = state.turnOrder.filter((s) => s !== seat);
        if (opps.length > 0) {
          const r = nextRandom(state.rngState);
          secrets({ rngState: r.state });
          const target = opps[Math.floor(r.value * opps.length)];
          if (target !== undefined) {
            if (card === "Water Balloon") move(target, -4);
            else
              prepend({
                kind: "payment",
                from: target,
                to: seat,
                amount: 50_000,
                reason: card,
              });
          }
        }
        break;
      }
      case "Market Debt Call": {
        const poorest = cashRankedOpponent(state, seat, false);
        if (poorest !== undefined)
          prepend({
            kind: "payment",
            from: poorest,
            to: seat,
            amount: 30_000,
            reason: card,
          });
        break;
      }
      case "Hood Lottery": {
        if (state.turnOrder.length > 0) {
          const r = nextRandom(state.rngState);
          secrets({ rngState: r.state });
          const winner =
            state.turnOrder[Math.floor(r.value * state.turnOrder.length)];
          if (winner !== undefined)
            for (const other of state.turnOrder)
              if (other !== winner) {
                const amt = Math.min(getPlayer(state, other).cash, 40_000);
                if (amt > 0)
                  emit({
                    type: "MoneyTransferred",
                    from: other,
                    to: winner,
                    amount: amt,
                    reason: card,
                  });
              }
        }
        break;
      }
      case "Blackout Hood":
        for (const property of state.properties)
          if (property.owner !== null)
            emit({
              type: "TileSilenced",
              tile: property.tile,
              untilRound: state.round + 1,
            });
        break;
      case "Mass Move": {
        const seats = [...state.turnOrder];
        for (let i = seats.length - 1; i > 0; i--) {
          const r = nextRandom(state.rngState);
          secrets({ rngState: r.state });
          const j = Math.floor(r.value * (i + 1));
          const a = seats[i];
          const b = seats[j];
          if (a !== undefined && b !== undefined && a !== b) {
            seats[i] = b;
            seats[j] = a;
            emit({ type: "PositionsSwapped", a, b });
          }
        }
        break;
      }
      case "Village Wedding":
        for (const s of state.turnOrder) {
          const p = getPlayer(state, s);
          if (p.position !== 0)
            emit({
              type: "PlayerMoved",
              seat: s,
              from: p.position,
              position: 0,
              steps: 0,
              laps: p.laps,
            });
        }
        break;
      case "Fake Robin Hood": {
        const ranked = state.turnOrder
          .map((s) => getPlayer(state, s))
          .sort((a, b) => b.cash - a.cash || a.seat - b.seat);
        const poorest = ranked[ranked.length - 1];
        if (poorest)
          for (const donor of ranked.slice(0, 3))
            if (donor.seat !== poorest.seat) {
              const amt = Math.min(donor.cash, 30_000);
              if (amt > 0)
                emit({
                  type: "MoneyTransferred",
                  from: donor.seat,
                  to: poorest.seat,
                  amount: amt,
                  reason: card,
                });
            }
        break;
      }
      case "Found Wallet":
        bonus(100_000);
        break;
      case "Crush Replied":
        secrets({ extraRoll: true });
        break;
      case "Wedding Crasher":
        emit({ type: "PlayerDebuffed", seat, freeNextRent: true });
        break;
      case "Scrap Sale": {
        const levels = state.properties
          .filter((p) => p.owner === seat)
          .reduce((sum, p) => sum + p.level, 0);
        if (levels > 0) bonus(levels * 20_000);
        break;
      }
      case "Fortune Teller":
        emit({ type: "PlayerDebuffed", seat, chosenRoll: true });
        break;
    }
  };
  /** Opens a build decision on an own city that can still rise. */
  const offerBuild = (seat: Seat, tileIndex: number) => {
    const property = getProperty(state, tileIndex);
    if (
      getTile(tileIndex, state.config)?.kind !== "city" ||
      property?.owner !== seat ||
      property.level >= 5
    )
      return;
    const maxLevel = maxBuildLevel(state, seat, tileIndex, false);
    if (property.level < maxLevel)
      open({ kind: "build", seat, tile: tileIndex, maxLevel });
  };
  const landing = (seat: Seat) => {
    const player = getPlayer(state, seat);
    if (player.bankrupt) return;
    const tile = getTile(player.position, state.config);
    if (!tile) throw new Error("Invalid board tile");
    switch (tile.kind) {
      case "city":
      case "resort": {
        const property = getProperty(state, tile.index);
        if (!property) throw new Error("Missing property state");
        if (property.owner === null) {
          // Without the cash for even the land, everyone sees why nothing opens.
          const price = purchaseCost(state, tile.index, 0);
          if (player.cash < price)
            emit({
              type: "PurchaseUnaffordable",
              seat,
              tile: tile.index,
              purchase: "buy",
              price,
            });
          else
            open({
              kind: "buy",
              seat,
              tile: tile.index,
              maxLevel: maxBuildLevel(state, seat, tile.index, true),
            });
        } else if (property.owner === seat) {
          offerBuild(seat, tile.index);
        } else {
          // Skill cards change the rent before any Coupon, so the choice shows the real price.
          const amount = skillRent(
            state,
            seat,
            property.owner,
            propertyRent(state, tile.index),
          );
          prepend({ kind: "buyout", seat, tile: tile.index });
          const cards = player.heldCards.filter(
            (card): card is RentCard => card !== "Escape",
          );
          if (cards.length > 0 && amount > 0)
            open({
              kind: "rent-card",
              seat,
              tile: tile.index,
              owner: property.owner,
              amount,
              cards,
            });
          else
            prepend({
              kind: "rent",
              from: seat,
              to: property.owner,
              amount,
              tile: tile.index,
            });
        }
        break;
      }
      case "island":
        emit({ type: "SentToIsland", seat, reason: "tile" });
        secrets({ extraRoll: false, turnEnded: true });
        break;
      case "world-tour":
        emit({ type: "TravelOptionChanged", seat, available: true });
        secrets({ extraRoll: false, turnEnded: true });
        break;
      case "championship": {
        const targets = eligibleOwnCities(seat)
          .filter(
            (property) =>
              !state.config.roundPowerCut ||
              (!powerCutActive(state, property) &&
                !(
                  state.worldEvent?.kind === "concert" &&
                  state.worldEvent.tiles.includes(property.tile)
                )),
          )
          .map((property) => property.tile)
          .filter((tile) => championshipCost(state, tile) <= player.cash);
        if (targets.length) open({ kind: "host", seat, targets });
        break;
      }
      case "tax":
        prepend({
          kind: "payment",
          from: seat,
          to: null,
          amount: Math.max(
            rules(state).minimumTax,
            Math.ceil(
              (player.properties.reduce(
                (sum, index) => sum + propertyInvestedValue(state, index),
                0,
              ) *
                ECONOMY.taxPercent) /
                100,
            ),
          ),
          reason: "Tax",
        });
        break;
      case "chance":
        chance(seat);
        break;
      case "tai-xiu": {
        const tiers = [100_000, 200_000].filter((bet) => bet <= player.cash);
        const bets =
          tiers.length > 0 ? tiers : player.cash > 0 ? [player.cash] : [];
        if (bets.length > 0)
          open({
            kind: "tai-xiu",
            seat,
            tile: tile.index,
            bets,
            round: 1,
          });
        break;
      }
      case "start":
        break;
    }
  };
  const drain = () => {
    let count = 0;
    while (
      state.status === "active" &&
      state.pending === null &&
      state.resolutionQueue.length > 0
    ) {
      if (++count > 100)
        throw new Error("Resolution task loop exceeded safety bound");
      const task = state.resolutionQueue[0];
      secrets({ resolutionQueue: state.resolutionQueue.slice(1) });
      switch (task.kind) {
        case "landing":
          landing(task.seat);
          break;
        case "payment":
          payment(task.from, task.to, task.amount, task.reason);
          break;
        case "rent":
          payment(
            task.from,
            task.to,
            relieved(task.from, task.amount),
            "Rent",
            task.tile,
          );
          break;
        case "buyout": {
          const property = getProperty(state, task.tile);
          if (
            !getPlayer(state, task.seat).bankrupt &&
            property &&
            property.owner !== null &&
            property.owner !== task.seat &&
            property.level < rules(state).protectedLevel &&
            getTile(task.tile, state.config)?.kind === "city"
          ) {
            const price = buyoutPriceAt(state, task.tile, property.level);
            if (price !== null && getPlayer(state, task.seat).cash >= price)
              open({ kind: "buyout", seat: task.seat, tile: task.tile, price });
            else if (price !== null)
              emit({
                type: "PurchaseUnaffordable",
                seat: task.seat,
                tile: task.tile,
                purchase: "buyout",
                price,
              });
          }
          break;
        }
        case "improve":
          if (!getPlayer(state, task.seat).bankrupt)
            offerBuild(task.seat, task.tile);
          break;
        case "wins":
          checkWins();
          break;
        case "finish":
          endTurn();
          break;
      }
    }
  };
  const act = (seat: Seat, action: Action) => {
    const pending = state.pending;
    if (!pending) throw new Error("Action requires a decision");
    if (action.type === "Hunt") {
      const w = state.wanted;
      if (!w) return;
      const choice = action.move;
      if (choice === "arrest") settle("warrant", seat);
      else if (choice === "fund100" || choice === "fund200") {
        const amount = choice === "fund100" ? 100000 : 200000;
        emit({
          type: "MoneyTransferred",
          from: seat,
          to: null,
          amount,
          reason: "Bounty fund",
        });
        emit({
          type: "WantedChanged",
          wanted: { ...w, funds: [...w.funds, { seat, amount }] },
        });
      } else
        emit({
          type: "WantedChanged",
          wanted: {
            ...w,
            defense: choice,
            protected: choice === "disguise",
            stars: w.stars - Number(choice === "lawyer"),
          },
        });
      return;
    }
    emit({ type: "DecisionClosed" });
    switch (action.type) {
      case "DeclareBankruptcy": {
        const cash = getPlayer(state, seat).cash;
        if (cash > 0)
          emit({
            type: "MoneyTransferred",
            from: seat,
            to: null,
            amount: cash,
            reason: "Bankruptcy",
          });
        bankrupt(seat, pending.kind === "sell" ? pending.creditor : null);
        // Debt may belong to another player mid-turn. Preserve the remaining payments.
        if (pending.kind === "roll") prepend({ kind: "finish" });
        else prepend({ kind: "wins" });
        break;
      }
      case "Deposit":
      case "Borrow": {
        const saving = action.type === "Deposit";
        emit({
          type: "MoneyTransferred",
          from: saving ? seat : null,
          to: saving ? null : seat,
          amount: BANK_TERMS.principal,
          reason: action.type,
          account: saving ? "savings" : "loan",
        });
        emit({ type: "DecisionOpened", pending });
        break;
      }
      case "UseSkill": {
        const skill = getPlayer(state, seat).skill ?? 0;
        const pay = (to: Seat, amount: number) =>
          emit({
            type: "MoneyTransferred",
            from: null,
            to,
            amount,
            reason: "Skill",
          });
        let armed: boolean | undefined;
        let copiedCard: number | undefined;
        let rest = 0;
        if (state.config.trollSkills === true) {
          const opponents = state.players.filter(
            (p) => p.seat !== seat && !p.bankrupt,
          );
          const pickIdx = (len: number) =>
            Math.abs(state.round * 31 + seat * 17 + state.bankLedger) % len;
          // The chosen opponent, or for a card copied by Asking for Vibes (10)
          // the pick older rooms make, among the players it can still hit.
          const victimOf = (id: number): Seat | null => {
            if (action.target !== undefined) return action.target;
            const able = skillTargets(state, seat, id);
            if (id === 0 || id === 6) {
              const pool = able ?? opponents.map((p) => p.seat);
              return pool.length ? pool[pickIdx(pool.length)] : null;
            }
            return able ? (able[0] ?? null) : nextPlayer(state, seat);
          };
          const runTroll = (id: number): { armed?: boolean; rest: number } => {
            if (id === 0) {
              const target = victimOf(id);
              if (target === null) return { rest: TROLL_CARDS.saltRest };
              const victim = getPlayer(state, target);
              const take = Math.min(
                victim.cash,
                scaleTroll(state, TROLL_CARDS.saltSteal),
              );
              if (take > 0)
                emit({
                  type: "MoneyTransferred",
                  from: victim.seat,
                  to: seat,
                  amount: take,
                  reason: "Skill",
                });
              return { rest: TROLL_CARDS.saltRest };
            }
            if (id === 1) {
              const fee = scaleTroll(state, TROLL_CARDS.weddingFee);
              for (const opp of opponents) {
                const gift = Math.min(opp.cash, fee);
                if (gift > 0)
                  emit({
                    type: "MoneyTransferred",
                    from: opp.seat,
                    to: seat,
                    amount: gift,
                    reason: "Skill",
                  });
              }
              return { rest: TROLL_CARDS.weddingRest };
            }
            if (id === 2) {
              const win =
                state.config.skillTargets === true
                  ? randomIndex(2) === 0
                  : Math.abs(state.round * 19 + seat * 7 + state.bankLedger) %
                      2 ===
                    0;
              if (win) pay(seat, scaleTroll(state, TROLL_CARDS.lotteryWin));
              else {
                const lose = Math.min(
                  getPlayer(state, seat).cash,
                  scaleTroll(state, TROLL_CARDS.lotteryLose),
                );
                if (lose > 0)
                  emit({
                    type: "MoneyTransferred",
                    from: seat,
                    to: null,
                    amount: lose,
                    reason: "Skill",
                  });
              }
              return { rest: TROLL_CARDS.lotteryRest };
            }
            if (id === 3) {
              const victim = cashRankedOpponent(state, seat, true);
              if (victim !== undefined) {
                const fee = Math.min(
                  getPlayer(state, victim).cash,
                  scaleTroll(state, TROLL_CARDS.bomCodFee),
                );
                if (fee > 0)
                  emit({
                    type: "MoneyTransferred",
                    from: victim,
                    to: null,
                    amount: fee,
                    reason: "Skill",
                  });
              }
              return { rest: TROLL_CARDS.bomCodRest };
            }
            if (id === 4) {
              const total = Math.min(
                getPlayer(state, seat).cash,
                scaleTroll(state, TROLL_CARDS.ghostScatter),
              );
              const share = opponents.length
                ? Math.floor(total / opponents.length)
                : 0;
              if (share > 0) {
                for (const opp of opponents)
                  emit({
                    type: "MoneyTransferred",
                    from: seat,
                    to: opp.seat,
                    amount: share,
                    reason: "Skill",
                  });
              }
              return { armed: true, rest: TROLL_CARDS.ghostRest };
            }
            if (id === 5) {
              const target = victimOf(id);
              if (target !== null)
                emit({
                  type: "PlayerDebuffed",
                  seat: target,
                  by: seat,
                  rollPenalty: TROLL_CARDS.grabPenalty,
                });
              return { rest: TROLL_CARDS.grabRest };
            }
            if (id === 6) {
              const target = victimOf(id);
              if (target !== null)
                emit({ type: "PositionsSwapped", a: seat, b: target });
              return { rest: TROLL_CARDS.slipperRest };
            }
            if (id === 7) {
              const targets = state.properties
                .filter(
                  (p) =>
                    p.owner !== null &&
                    p.owner !== seat &&
                    getTile(p.tile, state.config)?.kind === "city" &&
                    !powerCutActive(state, p),
                )
                .sort((a, b) => b.level - a.level);
              if (targets.length)
                emit({
                  type: "TileSilenced",
                  tile: targets[0].tile,
                  untilRound: state.round + TROLL_CARDS.karaokeRounds,
                });
              return { rest: TROLL_CARDS.karaokeRest };
            }
            if (id === 8) {
              const target = victimOf(id);
              if (target !== null)
                emit({
                  type: "PlayerDebuffed",
                  seat: target,
                  by: seat,
                  buySurcharge: true,
                });
              return { rest: TROLL_CARDS.fakeGoodsRest };
            }
            if (id === 9) {
              const target = victimOf(id);
              if (target !== null)
                emit({
                  type: "PlayerDebuffed",
                  seat: target,
                  by: seat,
                  skipNextTurn: true,
                  ...(state.config.skillTargets === true
                    ? {
                        skipSafeUntil: state.round + TROLL_CARDS.momSafeRounds,
                      }
                    : {}),
                });
              return { rest: TROLL_CARDS.momRest };
            }
            if (id >= 12 && id <= 14) {
              const target = victimOf(id);
              const cooldown =
                id === 12
                  ? TROLL_CARDS.milkTeaRest
                  : id === 13
                    ? TROLL_CARDS.duelRest
                    : TROLL_CARDS.pumpRest;
              if (target === null) return { rest: cooldown };
              emit({
                type: "PlayerDebuffed",
                seat: target,
                by: seat,
                prankSafeUntil: state.round + TROLL_CARDS.prankProtection,
                ...(id === 14 ? { rollPenalty: -1 } : {}),
              });
              if (id !== 14) {
                const win = id === 12 || randomIndex(2) === 0;
                emit({
                  type: "MoneyTransferred",
                  from: win ? target : seat,
                  to: win ? seat : target,
                  amount:
                    id === 12 ? TROLL_CARDS.milkTeaGift : TROLL_CARDS.duelStake,
                  reason: "Skill",
                });
              }
              return { rest: cooldown };
            }
            if (id === 10 && opponents.length) {
              const otherSkills = opponents
                .map((o) => o.skill ?? 0)
                .filter(
                  (s) =>
                    s !== 10 &&
                    (s < 12 || (skillTargets(state, seat, s)?.length ?? 0) > 0),
                );
              const copied = otherSkills.length
                ? otherSkills[pickIdx(otherSkills.length)]
                : 0;
              copiedCard = copied;
              const inner = runTroll(copied);
              return { armed: inner.armed, rest: TROLL_CARDS.vibeRest };
            }
            if (id === 11) {
              return { armed: true, rest: TROLL_CARDS.poorRest };
            }
            return { rest: TROLL_CARDS.saltRest };
          };
          const out = runTroll(skill);
          armed = out.armed;
          rest = out.rest;
        } else if (skill === 8) {
          emit({
            type: "MoneyTransferred",
            from: seat,
            to: null,
            amount: SKILL_CARDS.motoFee,
            reason: "Skill",
          });
          armed = true;
          rest = SKILL_CARDS.motoRest;
        } else if (skill === 9) {
          const victim = drinkTarget(state, seat);
          if (victim !== null)
            emit({
              type: "MoneyTransferred",
              from: victim,
              to: seat,
              amount: SKILL_CARDS.drinkSteal,
              reason: "Skill",
            });
          rest = SKILL_CARDS.drinkRest;
        } else if (skill === 10) {
          armed = true;
          rest = SKILL_CARDS.gossipRest;
        } else if (skill === 11) {
          const friend = nextPlayer(state, seat);
          pay(seat, SKILL_CARDS.matchPay);
          if (friend !== null) pay(friend, SKILL_CARDS.matchPay);
          rest = SKILL_CARDS.matchRest;
        }
        emit({
          type: "SkillUsed",
          seat,
          skill,
          readyRound: state.round + rest,
          ...(armed === undefined ? {} : { armed }),
          ...(copiedCard === undefined ? {} : { copied: copiedCard }),
        });
        emit({ type: "DecisionOpened", pending });
        break;
      }
      case "Bid":
        if (pending.kind === "auction")
          auction(
            pending.tile,
            [...pending.queue.slice(1), seat],
            seat,
            pending.asking,
          );
        break;
      case "Roll":
        if (getPlayer(state, seat).travelPending)
          emit({ type: "TravelOptionChanged", seat, available: false });
        roll(seat, action.chosenTotal);
        break;
      case "PayIsland":
        if (pending.kind === "island")
          payment(seat, null, pending.fee, "Island release");
        emit({ type: "LeftIsland", seat, method: "paid" });
        startDecision();
        break;
      case "UseEscapeCard":
        emit({ type: "CardUsed", seat, card: "Escape" });
        secrets({ discard: [...state.discard, "Escape"] });
        emit({ type: "LeftIsland", seat, method: "card" });
        startDecision();
        break;
      case "Travel":
        if (pending.kind === "travel")
          payment(seat, null, pending.fee, "World Tour");
        emit({ type: "TravelOptionChanged", seat, available: false });
        emit({ type: "TurnPhaseChanged", phase: "resolve" });
        secrets({ extraRoll: false, turnEnded: false });
        moveTo(seat, action.tile);
        prepend({ kind: "landing", seat }, { kind: "finish" });
        break;
      case "Buy":
        if (pending.kind === "buy") {
          const base = purchaseCost(state, pending.tile, action.level);
          const buyer = getPlayer(state, seat);
          const extra =
            state.config.trollSkills === true && buyer.buySurcharge === true
              ? Math.min(
                  Math.max(0, buyer.cash - base),
                  scaleTroll(state, TROLL_CARDS.fakeGoodsCap),
                  Math.floor((base * TROLL_CARDS.fakeGoodsPercent) / 100),
                )
              : 0;
          if (buyer.buySurcharge === true)
            emit({ type: "PlayerDebuffed", seat, buySurcharge: false });
          emit({
            type: "PropertyBought",
            seat,
            tile: pending.tile,
            level: action.level,
            amount: base + extra,
          });
          prepend({ kind: "wins" });
        }
        break;
      case "Build":
        if (pending.kind === "build") {
          const base =
            purchaseCost(state, pending.tile, action.level) -
            propertyInvestedValue(state, pending.tile);
          const builder = getPlayer(state, seat);
          const extra =
            state.config.trollSkills === true && builder.buySurcharge === true
              ? Math.min(
                  Math.max(0, builder.cash - base),
                  scaleTroll(state, TROLL_CARDS.fakeGoodsCap),
                  Math.floor((base * TROLL_CARDS.fakeGoodsPercent) / 100),
                )
              : 0;
          if (builder.buySurcharge === true)
            emit({ type: "PlayerDebuffed", seat, buySurcharge: false });
          if (action.level === 5) clearHost([pending.tile]);
          emit({
            type: "PropertyUpgraded",
            seat,
            tile: pending.tile,
            level: action.level,
            amount: base + extra,
            free: false,
          });
        }
        break;
      case "Buyout":
        if (pending.kind === "buyout") {
          const owner = propertyOwner(state, pending.tile);
          if (owner === null) throw new Error("Buyout requires owner");
          clearHost([pending.tile]);
          emit({
            type: "BoughtOut",
            seat,
            previousOwner: owner,
            tile: pending.tile,
            amount: pending.price,
          });
          if (state.wanted?.seat === owner && !state.wanted.protected)
            settle("buyout", seat);
          prepend(
            { kind: "wins" },
            ...(state.config.buildAfterBuyout === true
              ? [{ kind: "improve" as const, seat, tile: pending.tile }]
              : []),
          );
        }
        break;
      case "Sell":
        if (pending.kind === "sell") {
          const tiles = [action.tile, ...(action.additional ?? [])];
          clearHost(tiles);
          for (const tile of tiles) {
            emit({
              type: "PropertySold",
              seat,
              tile,
              amount: propertyRefund(state, tile),
            });
          }
          insolvency(seat, pending.creditor);
          // A settled seller keeps the phase until they decline it.
          if (state.pending === null) {
            const player = getPlayer(state, seat);
            if (optionalSale(state, seat) && player.properties.length > 0)
              open({
                kind: "sell",
                seat,
                targets: player.properties,
                creditor: pending.creditor,
              });
            else prepend({ kind: "wins" });
          }
        }
        break;
      case "ChooseHost": {
        const host = nextChampionship(state, action.tile);
        const fee = championshipCost(state, action.tile);
        if (fee > 0) payment(seat, null, fee, "Championship");
        emit({ type: "ChampionshipChanged", host });
        break;
      }
      case "ChooseTarget":
        if (pending.kind === "card-target") {
          const property = getProperty(state, action.tile);
          if (!property) throw new Error("Card target requires property");
          const tile = action.tile;
          if (SHIELDED_CARDS.includes(pending.card) && property.shielded)
            emit({ type: "ShieldBroken", seat, tile });
          else if (pending.card === "Dog Chase" && property.owner !== null)
            move(property.owner, -3);
          else if (
            pending.card === "Cash on Delivery" &&
            property.owner !== null
          )
            prepend({
              kind: "payment",
              from: property.owner,
              to: seat,
              amount: 60_000,
              reason: pending.card,
            });
          else if (pending.card === "Raise Road")
            emit({ type: "RoadblockChanged", tile, seat, raised: true });
          else if (pending.card === "Land Tour") {
            secrets({ extraRoll: false });
            moveTo(seat, tile);
            prepend({ kind: "landing", seat });
          } else if (pending.card === "Film Crew") {
            emit({
              type: "MoneyTransferred",
              from: null,
              to: seat,
              amount: 50_000 + property.level * 30_000,
              reason: pending.card,
            });
          } else if (pending.card === "Earthquake")
            emit({
              type: "PropertyDowngraded",
              tile: action.tile,
              level: (property.level - 1) as BuildLevel,
            });
          else if (pending.card === "Power Cut" && property.owner !== null)
            emit({
              type: "PowerCut",
              seat,
              tile: action.tile,
              ...(state.config.roundPowerCut
                ? { untilRound: state.round + CHANCE_AMOUNTS.powerCutLaps }
                : {}),
              untilLap:
                getPlayer(state, property.owner).laps +
                CHANCE_AMOUNTS.powerCutLaps,
            });
          else if (pending.card === "Forced Sale" && property.owner !== null) {
            // A Hotel loses its top level instead of the whole city.
            const owner = property.owner;
            if (property.level >= 4) {
              const level = (property.level - 1) as BuildLevel;
              const refund =
                propertyRefund(state, tile) -
                propertyRefund(
                  {
                    ...state,
                    properties: state.properties.map((entry) =>
                      entry.tile === tile ? { ...entry, level } : entry,
                    ),
                  },
                  tile,
                );
              emit({ type: "PropertyDowngraded", tile, level });
              if (refund > 0)
                emit({
                  type: "MoneyTransferred",
                  from: null,
                  to: owner,
                  amount: refund,
                  reason: pending.card,
                });
            } else {
              clearHost([tile]);
              emit({
                type: "PropertySold",
                seat: owner,
                tile,
                amount: propertyRefund(state, tile),
              });
            }
          } else if (pending.card === "Shield")
            emit({ type: "ShieldRaised", seat, tile });
          else if (pending.card === "Gift") {
            const to = cashRankedOpponent(state, seat, false);
            if (to !== undefined) {
              clearHost([tile]);
              emit({ type: "PropertyGiven", seat, to, tile });
              prepend({ kind: "wins" });
            }
          } else if (pending.card === "Patron") {
            // The richest opponent pays the bank for your next level.
            const payer = cashRankedOpponent(state, seat, true);
            const level = (property.level + 1) as BuildLevel;
            const cost =
              purchaseCost(state, tile, level) -
              propertyInvestedValue(state, tile);
            emit({
              type: "PropertyUpgraded",
              seat,
              tile,
              level,
              amount: 0,
              free: true,
            });
            if (payer !== undefined)
              prepend({
                kind: "payment",
                from: payer,
                to: null,
                amount: cost,
                reason: pending.card,
              });
          } else if (pending.card === "Contractor")
            emit({
              type: "PropertyUpgraded",
              seat,
              tile: action.tile,
              level: (property.level + 1) as BuildLevel,
              amount: 0,
              free: true,
            });
          else if (
            pending.sourceTile !== undefined &&
            property.owner !== null
          ) {
            clearHost([action.tile, pending.sourceTile]);
            emit({
              type: "PropertiesSwapped",
              seat,
              otherSeat: property.owner,
              tile: pending.sourceTile,
              otherTile: action.tile,
            });
            prepend({ kind: "wins" });
          }
        }
        break;
      case "UseRentCard":
        if (pending.kind === "rent-card") {
          emit({ type: "CardUsed", seat, card: action.card });
          secrets({ discard: [...state.discard, action.card] });
          prepend({
            kind: "rent",
            from: seat,
            to: pending.owner,
            amount: rentCardPayment(pending.amount, action.card),
            tile: pending.tile,
          });
        }
        break;
      case "PlayTaiXiu": {
        if (pending.kind !== "tai-xiu") break;
        const rollDie = (): number => {
          if (context.chanceIndex) return context.chanceIndex(6) + 1;
          const rng = nextRandom(state.rngState);
          secrets({ rngState: rng.state });
          return Math.floor(rng.value * 6) + 1;
        };
        const dice: readonly [number, number, number] = context.taiXiuDice ?? [
          rollDie(),
          rollDie(),
          rollDie(),
        ];
        const total = dice[0] + dice[1] + dice[2];
        const triple = dice[0] === dice[1] && dice[1] === dice[2];
        const outcome = triple ? "triple" : total >= 11 ? "tai" : "xiu";
        const won = action.side === outcome;
        emit({
          type: "TaiXiuRolled",
          seat,
          tile: pending.tile,
          side: action.side,
          dice,
          won,
          amount: action.amount,
        });
        emit({
          type: "MoneyTransferred",
          from: won ? null : seat,
          to: won ? seat : null,
          amount: action.amount,
          reason: won ? "TaiXiuWin" : "TaiXiuLoss",
        });
        if (pending.round < 3) {
          const updatedCash = getPlayer(state, seat).cash;
          const tiers = [100_000, 200_000].filter((bet) => bet <= updatedCash);
          const nextBets =
            tiers.length > 0 ? tiers : updatedCash > 0 ? [updatedCash] : [];
          if (nextBets.length > 0)
            open({
              kind: "tai-xiu",
              seat,
              tile: pending.tile,
              bets: nextBets,
              round: (pending.round + 1) as 1 | 2 | 3,
              lastRoll: {
                side: action.side,
                dice,
                won,
                amount: action.amount,
              },
            });
        }
        break;
      }
      case "Decline":
        if (
          pending.kind === "buy" &&
          state.config.marketEvents &&
          state.config.auctions !== false
        ) {
          const index = state.turnOrder.indexOf(seat);
          startAuction(
            pending.tile,
            state.turnOrder[(index + 1) % state.turnOrder.length],
            80,
            state.config.auctionRule === "quick" ? seat : undefined,
          );
        }
        if (pending.kind === "auction")
          auction(
            pending.tile,
            pending.queue.slice(1),
            pending.leader,
            pending.bid,
            pending.asking,
          );
        // Only a settled seller may decline a sale; the phase ends here.
        if (pending.kind === "sell") prepend({ kind: "wins" });
        if (pending.kind === "rent-card")
          prepend({
            kind: "rent",
            from: seat,
            to: pending.owner,
            amount: rentCardPayment(pending.amount, null),
            tile: pending.tile,
          });
        break;
    }
    drain();
  };
  return {
    act,
    startDecision,
    endHunt: () => settle("expired", null),
    result: () => ({ state, events }),
  };
}
export function landPrice(state: PublicState, tileIndex: number): number {
  return purchaseCost(state, tileIndex, 0);
}
function standardLandPrice(state: PublicState, tileIndex: number): number {
  const tile = getTile(tileIndex, state.config);
  return tile && isCityTile(tile)
    ? getTileLandPrice(
        tileIndex,
        economyRule(state.config),
        boardRule(state.config),
      )
    : ECONOMY.resortPrice;
}

function pauseChanged(
  state: GameState,
  pause: PublicState["pause"],
  pauseCooldownUntil = state.pauseCooldownUntil,
): CreateGameResult {
  const event: GameEvent = { type: "PauseChanged", pause, pauseCooldownUntil };
  return {
    state: { ...state, ...applyEvent(toPublic(state), event) },
    events: [event],
  };
}
/** Expire just the vote, without rolling dice or applying a player's decision. */
export function expirePauseVote(
  state: GameState,
  now: number,
): CreateGameResult {
  return state.status === "active" &&
    state.pause?.kind === "vote" &&
    now >= state.pause.deadline
    ? pauseChanged(state, null)
    : { state, events: [] };
}
function applyPauseAction(
  state: GameState,
  seat: Seat,
  action: Extract<
    Action,
    { type: "RequestPause" | "VotePause" | "ResumeGame" }
  >,
  context: ResolutionContext,
): ApplyActionResult {
  const humanSeats = state.players
    .filter(
      (player) =>
        !player.bankrupt &&
        (context.pauseSeats === undefined
          ? player.control === "human"
          : context.pauseSeats.includes(player.seat)),
    )
    .map((player) => player.seat);
  const reject = (message: string): ApplyActionResult => ({
    ok: false,
    error: { code: "illegal-action", message },
  });
  if (!humanSeats.includes(seat))
    return reject("Only a human player still in the game can pause or resume");
  if (action.type === "ResumeGame") {
    if (state.pause?.kind !== "paused") return reject("The game is not paused");
    const duration = context.now - state.pause.startedAt;
    if (duration < 0) return reject("Invalid resume time");
    const event: GameEvent = {
      type: "GameResumed",
      seat,
      pending: state.pending
        ? { ...state.pending, deadline: state.pending.deadline + duration }
        : null,
      matchDeadline:
        state.matchDeadline === null ? null : state.matchDeadline + duration,
    };
    return {
      ok: true,
      state: { ...state, ...applyEvent(toPublic(state), event) },
      events: [event],
    };
  }
  if (state.pause?.kind === "paused")
    return {
      ok: false,
      error: { code: "game-paused", message: "The game is paused" },
    };
  if (state.matchDeadline !== null && context.now >= state.matchDeadline)
    return { ok: true, ...finishOnTime(state, context) };
  if (state.pending && context.now >= state.pending.deadline)
    return reject("The current decision has expired");
  if (action.type === "RequestPause") {
    if (state.pause !== null)
      return reject("A pause vote is already in progress");
    if (humanSeats.length === 1)
      return {
        ok: true,
        ...pauseChanged(state, {
          kind: "paused",
          requestedBy: seat,
          startedAt: context.now,
        }),
      };
    if (context.now < state.pauseCooldownUntil)
      return {
        ok: false,
        error: {
          code: "pause-cooldown",
          message: "Wait before requesting another pause",
        },
      };
    return {
      ok: true,
      ...pauseChanged(
        state,
        {
          kind: "vote",
          requestedBy: seat,
          requiredSeats: humanSeats,
          acceptedSeats: [seat],
          deadline: context.now + PAUSE_TIMING.vote,
        },
        context.now + PAUSE_TIMING.cooldown,
      ),
    };
  }
  const vote = state.pause;
  if (vote?.kind !== "vote" || context.now >= vote.deadline)
    return reject("There is no open pause vote");
  if (!vote.requiredSeats.includes(seat))
    return reject("This player is not part of the pause vote");
  if (vote.acceptedSeats.includes(seat))
    return reject("This player has already voted");
  if (!action.accept) return { ok: true, ...pauseChanged(state, null) };
  const acceptedSeats = [...vote.acceptedSeats, seat];
  return {
    ok: true,
    ...pauseChanged(
      state,
      vote.requiredSeats.every((required) => acceptedSeats.includes(required))
        ? {
            kind: "paused",
            requestedBy: vote.requestedBy,
            startedAt: context.now,
          }
        : { ...vote, acceptedSeats },
    ),
  };
}
export function applyAction(
  state: GameState,
  seat: Seat,
  action: Action,
  context: EngineContext,
): ApplyActionResult {
  return applyActionWithContext(
    state,
    seat,
    action,
    resolutionContext(context),
  );
}
function applyActionWithContext(
  state: GameState,
  seat: Seat,
  action: Action,
  context: ResolutionContext,
): ApplyActionResult {
  if (state.status !== "active")
    return {
      ok: false,
      error: { code: "game-over", message: "The game is over" },
    };
  if (!Number.isFinite(context.now))
    return {
      ok: false,
      error: { code: "illegal-action", message: "Invalid action time" },
    };
  if (
    action.type === "RequestPause" ||
    action.type === "VotePause" ||
    action.type === "ResumeGame"
  )
    return applyPauseAction(state, seat, action, context);
  if (state.pause?.kind === "paused")
    return {
      ok: false,
      error: { code: "game-paused", message: "The game is paused" },
    };
  if (state.pending?.seat !== seat)
    return {
      ok: false,
      error: {
        code: "not-active-seat",
        message: "It is not this seat's decision",
      },
    };
  if (state.matchDeadline !== null && context.now >= state.matchDeadline)
    return { ok: true, ...finishOnTime(state, context) };
  if (
    action.type === "Roll" &&
    action.chosenTotal !== undefined &&
    (getPlayer(state, seat).chosenRoll !== true ||
      !Number.isInteger(action.chosenTotal) ||
      action.chosenTotal < 2 ||
      action.chosenTotal > 12)
  )
    return {
      ok: false,
      error: {
        code: "invalid-dice",
        message: "Chosen roll must be an integer from 2 to 12 when active",
      },
    };
  if (
    action.type === "Roll" &&
    context.dice !== undefined &&
    (context.dice.length !== 2 ||
      context.dice.some((die) => !Number.isInteger(die) || die < 1 || die > 6))
  )
    return {
      ok: false,
      error: {
        code: "invalid-dice",
        message: "Dice must be two integers from 1 to 6",
      },
    };
  // Validate the entire list before selling anything. Older rooms close
  // the sale immediately once the debt is covered.
  if (action.type === "Sell" && action.additional !== undefined) {
    const pending = state.pending;
    let balance = getPlayer(state, seat).cash;
    const seen = new Set<number>();
    for (const tile of [action.tile, ...action.additional]) {
      if (
        pending?.kind !== "sell" ||
        pending.seat !== seat ||
        !pending.targets.includes(tile) ||
        getProperty(state, tile)?.owner !== seat ||
        seen.has(tile) ||
        (balance >= 0 && !state.config.sellBeyondDebt)
      )
        return {
          ok: false,
          error: {
            code: "illegal-action",
            message: "Invalid property selection",
          },
        };
      seen.add(tile);
      balance += propertyRefund(state, tile);
    }
  }
  if (
    !legalActions(state, seat).some((candidate) =>
      sameAction(candidate, action),
    )
  )
    return {
      ok: false,
      error: {
        code: "illegal-action",
        message: "This action is not legal for the current decision",
      },
    };
  const resolved = resolver(state, context);
  resolved.act(seat, action);
  const result = resolved.result();
  if (
    result.state.pause?.kind === "vote" &&
    result.state.pause.requiredSeats.some(
      (required) => getPlayer(result.state, required).bankrupt,
    )
  ) {
    const cancelled = pauseChanged(result.state, null);
    return {
      ok: true,
      state: cancelled.state,
      events: [...result.events, ...cancelled.events],
    };
  }
  return { ok: true, ...result };
}
function bestRentTarget(
  state: PublicState,
  targets: readonly number[],
): number {
  return [...targets].sort(
    (a, b) => propertyRent(state, b) - propertyRent(state, a) || a - b,
  )[0];
}
function nextRentIncrease(state: PublicState, tileIndex: number): number {
  const property = getProperty(state, tileIndex);
  const rule = economyRule(state.config);
  return getTile(tileIndex, state.config)?.kind === "city" &&
    property &&
    property.level < 4
    ? getTileBaseRent(
        tileIndex,
        (property.level + 1) as BuildLevel,
        rule,
        boardRule(state.config),
      ) -
        getTileBaseRent(
          tileIndex,
          property.level,
          rule,
          boardRule(state.config),
        )
    : 0;
}
function timeoutAction(state: PublicState): Action {
  const pending = state.pending;
  if (!pending) return { type: "Roll" };
  switch (pending.kind) {
    case "roll":
    case "island":
    case "travel":
      return { type: "Roll" };
    case "auction":
    case "buy":
    case "build":
    case "buyout":
    case "rent-card":
    case "tai-xiu":
      return { type: "Decline" };
    case "host": {
      // A paid championship is optional: renew your own host for free, never
      // spend on a move by default.
      if (rules(state).championshipFee === 0)
        return {
          type: "ChooseHost",
          tile: bestRentTarget(state, pending.targets),
        };
      const current = state.championshipHost?.tile;
      return current !== undefined && pending.targets.includes(current)
        ? { type: "ChooseHost", tile: current }
        : { type: "Decline" };
    }
    case "card-target": {
      if (pending.card === "Land Swap") return { type: "Decline" };
      const targets = pending.targets;
      // Attacks prefer an unshielded property; a Gift gives the cheapest city.
      const exposed = targets.filter(
        (tile) => !getProperty(state, tile)?.shielded,
      );
      return {
        type: "ChooseTarget",
        tile:
          pending.card === "Gift"
            ? [...targets].sort(
                (a, b) =>
                  propertyInvestedValue(state, a) -
                    propertyInvestedValue(state, b) || a - b,
              )[0]
            : pending.card === "Contractor" || pending.card === "Patron"
              ? [...targets].sort(
                  (a, b) =>
                    nextRentIncrease(state, b) - nextRentIncrease(state, a) ||
                    a - b,
                )[0]
              : bestRentTarget(
                  state,
                  SHIELDED_CARDS.includes(pending.card) && exposed.length
                    ? exposed
                    : targets,
                ),
      };
    }
    case "sell":
      // An expired optional sale ends the phase instead of liquidating more.
      if (optionalSale(state, pending.seat)) return { type: "Decline" };
      return {
        type: "Sell",
        tile: [...pending.targets].sort(
          (a, b) =>
            propertyRefund(state, a) - propertyRefund(state, b) || a - b,
        )[0],
      };
  }
}
function finishOnTime(
  state: GameState,
  context: ResolutionContext,
): CreateGameResult {
  // Complete the already-earned landing before ranking; never start a fresh roll.
  let settled = state;
  const events: GameEvent[] = [];
  for (
    let count = 0;
    settled.status === "active" &&
    settled.pending &&
    !["roll", "island", "travel"].includes(settled.pending.kind);
    count++
  ) {
    if (count > 100)
      throw new Error("Deadline settlement exceeded safety bound");
    const result = applyActionWithContext(
      settled,
      settled.pending.seat,
      timeoutAction(settled),
      { ...context, now: (state.matchDeadline ?? state.startedAt) - 1 },
    );
    if (!result.ok)
      throw new Error(`Deadline settlement failed: ${result.error.message}`);
    settled = result.state;
    events.push(...result.events);
  }
  if (settled.status === "finished") return { state: settled, events };
  if (settled.wanted) {
    const r = resolver(settled, context);
    r.endHunt();
    const final = r.result();
    events.push(...final.events);
    settled = final.state;
  }
  const standings = rankStandings(settled);
  const event: GameEvent = {
    type: "GameOver",
    winner: standings[0].seat,
    kind: "time-limit",
    standings,
  };
  return {
    state: {
      ...settled,
      ...applyEvent(toPublic(settled), event),
      resolutionQueue: [],
      extraRoll: false,
    },
    events: [...events, event],
  };
}
export function applyTimeout(
  state: GameState,
  input: EngineContext,
): CreateGameResult {
  const context = resolutionContext(input);
  if (state.status !== "active" || state.pause?.kind === "paused")
    return { state, events: [] };
  const expiredVote = expirePauseVote(state, context.now);
  state = expiredVote.state;
  if (state.matchDeadline !== null && context.now >= state.matchDeadline) {
    const finished = finishOnTime(state, context);
    return {
      state: finished.state,
      events: [...expiredVote.events, ...finished.events],
    };
  }
  if (!state.pending || context.now < state.pending.deadline)
    return expiredVote;
  const events: GameEvent[] = [...expiredVote.events];
  let next = state;
  const forcedSell = state.pending.kind === "sell";
  do {
    const pending = next.pending;
    if (!pending) break;
    const applied = applyActionWithContext(
      next,
      pending.seat,
      timeoutAction(next),
      context,
    );
    if (!applied.ok)
      throw new Error(`Invalid timeout action: ${applied.error.message}`);
    next = applied.state;
    events.push(...applied.events);
  } while (
    forcedSell &&
    next.pending?.kind === "sell" &&
    next.pending.seat === state.pending.seat
  );
  return { state: next, events };
}
/**
 * Hands a seat to another controller during a match, as when someone who
 * joined late takes a server bot's place. The seat keeps its cash, cities,
 * position, cards and turn; only its name and control change.
 */
export function changeControl(
  state: GameState,
  seat: Seat,
  control: "human" | "bot",
  name?: string,
): ApplyActionResult {
  if (state.status !== "active")
    return {
      ok: false,
      error: { code: "game-over", message: "The game has ended" },
    };
  const player = state.players.find((candidate) => candidate.seat === seat);
  if (!player || player.bankrupt)
    return {
      ok: false,
      error: {
        code: "illegal-action",
        message: "Only a player still in the game can change control",
      },
    };
  if (name !== undefined && name.trim().length === 0)
    return {
      ok: false,
      error: { code: "illegal-action", message: "A player needs a name" },
    };
  const event: GameEvent = {
    type: "PlayerControlChanged",
    seat,
    control,
    ...(name === undefined ? {} : { name }),
  };
  return {
    ok: true,
    state: { ...state, ...applyEvent(toPublic(state), event) },
    events: [event],
  };
}
function acquiredState(
  state: PublicState,
  tile: number,
  seat: Seat | null,
): PublicState {
  const owner = propertyOwner(state, tile);
  if (owner === seat) return state;
  // Follow real ownership cleanup: transfer restores power and drops a shield.
  let acquired: PublicState;
  if (seat === null) {
    if (owner === null) return state;
    acquired = applyEvent(state, {
      type: "PropertySold",
      seat: owner,
      tile,
      amount: 0,
    });
  } else {
    acquired = applyEvent(state, {
      type: "PropertyGiven",
      seat: owner ?? seat,
      to: seat,
      tile,
    });
  }
  return {
    ...acquired,
    championshipHost:
      !rules(state).championshipPersists &&
      state.championshipHost?.tile === tile
        ? null
        : state.championshipHost,
  };
}

/** A short public-state heuristic, not a search of future dice or Chance cards. */
function botHoldingsValue(state: PublicState, seat: Seat): number {
  if (instantWin(state, seat)) return BOT_POLICY.winningValue;
  const player = getPlayer(state, seat);
  const collections = COUNTRY_IDS.reduce((value, country) => {
    const cities = getCountryCityTiles(country, state.config);
    const owned = cities.filter(
      (city) => propertyOwner(state, city.index) === seat,
    ).length;
    return (
      value +
      (owned === cities.length ? BOT_POLICY.collectionValue : 0) +
      Math.max(0, owned - 1) * BOT_POLICY.collectionProgressValue
    );
  }, 0);
  return (
    collections +
    player.properties.reduce(
      (value, tile) =>
        value +
        propertyInvestedValue(state, tile) +
        propertyRent(state, tile) * BOT_POLICY.rentHorizon,
      0,
    )
  );
}

function acquisitionValue(
  state: PublicState,
  tile: number,
  seat: Seat,
): number {
  const acquired = acquiredState(state, tile, seat);
  if (instantWin(acquired, seat)) return BOT_POLICY.winningValue;
  const without = acquiredState(state, tile, null);
  const blocks = state.players.some(
    (player) =>
      player.seat !== seat &&
      !player.bankrupt &&
      instantWin(acquiredState(state, tile, player.seat), player.seat),
  );
  return (
    botHoldingsValue(acquired, seat) -
    botHoldingsValue(without, seat) +
    (blocks ? BOT_POLICY.winningValue / 2 : 0)
  );
}

function hardSwapTarget(
  state: PublicState,
  seat: Seat,
  actions: readonly Action[],
): Action {
  const pending = state.pending;
  if (pending?.kind !== "card-target" || pending.sourceTile === undefined)
    return { type: "Decline" };
  let best: Action = { type: "Decline" };
  let bestValue = 0;
  for (const action of actions) {
    if (action.type !== "ChooseTarget") continue;
    const target = getProperty(state, action.tile);
    if (!target || target.owner === null || target.shielded) continue;
    const beforeSwap =
      !rules(state).championshipPersists &&
      state.championshipHost !== null &&
      [pending.sourceTile, action.tile].includes(state.championshipHost.tile)
        ? { ...state, championshipHost: null }
        : state;
    const swapped = applyEvent(beforeSwap, {
      type: "PropertiesSwapped",
      seat,
      otherSeat: target.owner,
      tile: pending.sourceTile,
      otherTile: action.tile,
    });
    // The active seat wins first if the swap completes two instant conditions.
    if (instantWin(swapped, seat)) return action;
    if (instantWin(swapped, target.owner)) continue;
    const value =
      botHoldingsValue(swapped, seat) -
      botHoldingsValue(state, seat) -
      (botHoldingsValue(swapped, target.owner) -
        botHoldingsValue(state, target.owner));
    if (value > bestValue) {
      bestValue = value;
      best = action;
    }
  }
  return best;
}

function botReserve(state: PublicState, seat: Seat): number {
  const position = getPlayer(state, seat).position;
  let exposure = 0;
  for (let first = 1; first <= 6; first++) {
    for (let second = 1; second <= 6; second++) {
      const tile = (position + first + second) % getBoard(state.config).length;
      const owner = propertyOwner(state, tile);
      if (owner !== null && owner !== seat)
        exposure += propertyRent(state, tile);
    }
  }
  return Math.max(
    rules(state).islandReleaseFee,
    Math.ceil((exposure * BOT_POLICY.threatHorizon) / 36),
  );
}

/** A bot plays its card at once, against the opponent it slows down the most. */
function botSkillAction(
  state: PublicState,
  seat: Seat,
  actions: readonly Action[],
): Action | undefined {
  const card = getPlayer(state, seat).skill;
  const value = (action: Action): number => {
    if (action.type !== "UseSkill" || action.target === undefined) return 0;
    const target = getPlayer(state, action.target);
    // Salt wants cash and slippers want the longest way round; others, wealth.
    return card === 0
      ? target.cash
      : card === 6
        ? target.position
        : netWorth(state, action.target);
  };
  let best: Action | undefined;
  for (const action of actions)
    if (action.type === "UseSkill" && (!best || value(action) > value(best)))
      best = action;
  return best;
}
export function botAction(
  state: PublicState,
  seat: Seat,
  difficulty: BotDifficulty = getPlayer(state, seat).botDifficulty ??
    state.config.botDifficulty ??
    "medium",
): Action {
  const actions = legalActions(state, seat).filter(
    (a) => a.type !== "DeclareBankruptcy",
  );
  if (actions.length === 0) throw new RangeError("Bot has no legal decision");
  const pending = state.pending;
  if (!pending) return actions[0];
  const cash = getPlayer(state, seat).cash;
  // Public, reproducible lapses leave Easy close to the ordinary Medium policy.
  const easyLapse =
    difficulty === "easy" &&
    "tile" in pending &&
    (state.round + seat + pending.tile) % BOT_POLICY.easyLapsePeriod === 0;
  switch (pending.kind) {
    case "auction":
      return (
        actions.find(
          (a) =>
            a.type === "Bid" &&
            pending.asking <=
              landPrice(state, pending.tile) *
                (difficulty === "hard"
                  ? 1.1
                  : difficulty === "easy"
                    ? 0.8
                    : 1) &&
            cash - pending.asking >= 50_000,
        ) ?? { type: "Decline" }
      );
    case "island":
      return (
        actions.find((action) => action.type === "UseEscapeCard") ??
        actions.find(
          (action) => action.type === "PayIsland" && cash > pending.fee * 3,
        ) ??
        actions[0]
      );
    case "travel": {
      const travel = actions
        .filter(
          (action): action is Extract<Action, { type: "Travel" }> =>
            action.type === "Travel",
        )
        .filter(
          (action) =>
            difficulty !== "hard" ||
            (propertyOwner(state, action.tile) === seat
              ? nextRentIncrease(state, action.tile) > 0
              : cash +
                  travelSalary(state, seat, action.tile) -
                  ECONOMY.worldTourFee >=
                landPrice(state, action.tile)),
        )
        .sort((a, b) => {
          const score = (tile: number) =>
            difficulty === "hard"
              ? propertyOwner(state, tile) === null
                ? acquisitionValue(state, tile, seat)
                : nextRentIncrease(state, tile)
              : propertyOwner(state, tile) === null && getProperty(state, tile)
                ? landPrice(state, tile) +
                  (getTile(tile, state.config)?.kind === "resort"
                    ? ECONOMY.resortPrice
                    : 0)
                : propertyOwner(state, tile) === seat
                  ? nextRentIncrease(state, tile)
                  : -propertyRent(state, tile);
          return score(b.tile) - score(a.tile) || a.tile - b.tile;
        });
      return (difficulty === "hard" || cash > ECONOMY.worldTourFee * 4) &&
        travel.length
        ? travel[0]
        : actions[0];
    }
    case "buy":
    case "build": {
      if (state.config.botCanBuild === false)
        return pending.kind === "buy"
          ? (actions.find(
              (action) => action.type === "Buy" && action.level === 0,
            ) ?? { type: "Decline" })
          : { type: "Decline" };
      const builds = actions.filter(
        (action) => action.type === "Buy" || action.type === "Build",
      );
      const economy = rules(state);
      const reserve =
        difficulty === "hard"
          ? botReserve(state, seat)
          : economy.islandReleaseFee;
      const winningPurchase =
        difficulty === "hard" &&
        pending.kind === "buy" &&
        instantWin(acquiredState(state, pending.tile, seat), seat) !== null;
      const affordable = builds.filter(
        (action) =>
          cash - actionCost(state, action) >= (winningPurchase ? 0 : reserve),
      );
      const selected = [...affordable]
        .reverse()
        .find(
          (action) =>
            action.type !== "Build" ||
            action.level < 5 ||
            cash >= actionCost(state, action) * 3,
        );
      if (easyLapse && selected && selected.level > 0)
        return (
          affordable.find(
            (action) =>
              action.type === selected.type &&
              action.level === selected.level - 1,
          ) ?? { type: "Decline" }
        );
      return selected ?? { type: "Decline" };
    }
    case "buyout":
      if (difficulty === "hard")
        return actions.some((action) => action.type === "Buyout") &&
          (instantWin(acquiredState(state, pending.tile, seat), seat) !==
            null ||
            (cash - pending.price >= botReserve(state, seat) &&
              acquisitionValue(state, pending.tile, seat) >= pending.price))
          ? { type: "Buyout" }
          : { type: "Decline" };
      return !easyLapse &&
        cash - pending.price >= rules(state).islandReleaseFee &&
        pending.price <= cash / 2
        ? { type: "Buyout" }
        : { type: "Decline" };
    case "rent-card":
      return {
        type: "UseRentCard",
        card: pending.cards.includes("Guardian Angel")
          ? "Guardian Angel"
          : "Coupon",
      };
    case "host": {
      const best = bestRentTarget(state, pending.targets);
      const fee = championshipCost(state, best);
      // Free renewals always; a paid move only with a comfortable reserve.
      return fee === 0 || cash - fee >= rules(state).islandReleaseFee * 2
        ? { type: "ChooseHost", tile: best }
        : timeoutAction(state);
    }
    case "tai-xiu":
      return cash >= rules(state).islandReleaseFee * 4
        ? {
            type: "PlayTaiXiu",
            side: state.round % 2 === 0 ? "tai" : "xiu",
            amount: pending.bets[0],
          }
        : { type: "Decline" };
    case "sell":
      if (optionalSale(state, seat)) return { type: "Decline" };
      if (difficulty === "hard")
        return [...actions].sort((a, b) => {
          if (a.type !== "Sell" || b.type !== "Sell") return 0;
          const loss = (tile: number) =>
            acquisitionValue(state, tile, seat) /
            Math.max(1, propertyRefund(state, tile));
          return loss(a.tile) - loss(b.tile) || a.tile - b.tile;
        })[0];
      return timeoutAction(state);
    case "card-target":
      if (difficulty === "hard" && pending.card === "Land Swap")
        return hardSwapTarget(state, seat, actions);
      if (difficulty === "hard" && pending.card === "Gift") {
        const recipient = cashRankedOpponent(state, seat, false);
        if (recipient !== undefined)
          return {
            type: "ChooseTarget",
            tile: [...pending.targets].sort((a, b) => {
              const loss = (tile: number) =>
                acquisitionValue(state, tile, seat) +
                acquisitionValue(state, tile, recipient);
              return loss(a) - loss(b) || a - b;
            })[0],
          };
      }
      return pending.card === "Land Swap"
        ? (actions.find(
            (action) =>
              action.type === "ChooseTarget" &&
              !getProperty(state, action.tile)?.shielded,
          ) ??
            actions.find((action) => action.type === "ChooseTarget") ??
            actions[0])
        : timeoutAction(state);
    case "roll":
      return botSkillAction(state, seat, actions) ?? actions[0];
  }
}
export function createGame(
  config: GameConfig,
  seats: readonly SeatInfo[],
  seed: number,
  context: EngineContext,
): CreateGameResult {
  if (config.gameId.length === 0) throw new RangeError("A game ID is required");
  if (!Number.isSafeInteger(config.startingCash) || config.startingCash < 0)
    throw new RangeError("Starting cash must be a non-negative integer");
  if (!Number.isSafeInteger(config.startSalary) || config.startSalary < 0)
    throw new RangeError("Start salary must be a non-negative integer");
  if (!Number.isInteger(config.roundLimit) || config.roundLimit < 1)
    throw new RangeError("Round limit must be a positive integer");
  if (
    config.botDifficulty !== undefined &&
    !["easy", "medium", "hard"].includes(config.botDifficulty)
  )
    throw new RangeError("Unsupported bot difficulty");
  if (
    config.decisionSeconds !== undefined &&
    (!Number.isInteger(config.decisionSeconds) || config.decisionSeconds < 1)
  )
    throw new RangeError("Decision time must be a positive integer");
  if (
    config.timeLimitMinutes !== undefined &&
    config.timeLimitMinutes !== null &&
    (!Number.isFinite(config.timeLimitMinutes) || config.timeLimitMinutes <= 0)
  )
    throw new RangeError("Time limit must be positive");
  if (
    config.festivalCount !== undefined &&
    (!Number.isInteger(config.festivalCount) ||
      config.festivalCount < 0 ||
      config.festivalCount > 20)
  )
    throw new RangeError("Festival count must be from 0 to 20");
  if (
    config.resortFestivals !== undefined &&
    typeof config.resortFestivals !== "boolean"
  )
    throw new RangeError("Resort festival rule must be a boolean");
  if (
    config.hotelPurchaseRule !== undefined &&
    !["staged-hotels", "legacy-lap"].includes(config.hotelPurchaseRule)
  )
    throw new RangeError("Unsupported hotel purchase rule");
  if (
    config.economyRule !== undefined &&
    !["reference", "prototype"].includes(config.economyRule)
  )
    throw new RangeError("Unsupported economy rule");
  if (
    config.boardRule !== undefined &&
    !["country", "legacy", "six", "eight"].includes(config.boardRule)
  )
    throw new RangeError("Unsupported board rule");
  if (
    config.worldTourRule !== undefined &&
    !["free-and-own", "free-first"].includes(config.worldTourRule)
  )
    throw new RangeError("Unsupported World Tour rule");
  for (const marker of [config.fourResortRent, config.buildAfterBuyout])
    if (marker !== undefined && typeof marker !== "boolean")
      throw new RangeError("Unsupported rules version 8 marker");
  if (config.escapeCard !== undefined && typeof config.escapeCard !== "boolean")
    throw new RangeError("Escape card rule must be a boolean");
  if (
    config.sellBeyondDebt !== undefined &&
    typeof config.sellBeyondDebt !== "boolean"
  )
    throw new RangeError("Extra sale rule must be a boolean");
  if (
    config.startLandingBonus !== undefined &&
    typeof config.startLandingBonus !== "boolean"
  )
    throw new RangeError("Start landing bonus rule must be a boolean");
  if (
    config.chanceRule !== undefined &&
    !["reworked", "original"].includes(config.chanceRule)
  )
    throw new RangeError("Unsupported Chance rule");
  if (
    config.turnOrderRule !== undefined &&
    !["clockwise", "shuffled"].includes(config.turnOrderRule)
  )
    throw new RangeError("Unsupported turn order rule");
  const turnOrderRule = config.turnOrderRule ?? "clockwise";
  if (
    config.festivalDistribution !== undefined &&
    !["spread", "random"].includes(config.festivalDistribution)
  )
    throw new RangeError("Unsupported festival distribution rule");
  const festivalDistribution = config.festivalDistribution ?? "spread";
  const chances = config.chanceRule ?? "reworked";
  if (
    config.sellBackPercent !== undefined &&
    config.sellBackPercent !== 50 &&
    config.sellBackPercent !== 100
  )
    throw new RangeError("Sell-back percentage must be 50 or 100");
  const economy = ruleEconomy(config.economyRule ?? "reference");
  const board = getBoard(config.boardRule ?? "country");
  const capacity =
    config.boardRule === "six"
      ? 6
      : config.boardRule === "eight"
        ? 8
        : ECONOMY.maximumPlayers;
  if (!Number.isFinite(context.now))
    throw new RangeError("Game time must be finite");
  if (seats.length < ECONOMY.minimumPlayers || seats.length > capacity)
    throw new RangeError(
      `A game requires ${ECONOMY.minimumPlayers} to ${capacity} seats`,
    );
  if (new Set(seats.map((seat) => seat.playerId)).size !== seats.length)
    throw new RangeError("Every seat must have a unique player ID");
  if (
    seats.some((seat) => seat.playerId.length === 0 || seat.name.length === 0)
  )
    throw new RangeError("Every seat must have a player ID and name");
  if (
    seats.some(
      (seat) =>
        seat.botDifficulty !== undefined &&
        !["easy", "medium", "hard"].includes(seat.botDifficulty),
    )
  )
    throw new RangeError("Unsupported seat bot difficulty");
  const tableSeats = seats.map((seat, index) => seat.seat ?? index);
  if (
    tableSeats.some(
      (seat) => !Number.isInteger(seat) || seat < 0 || seat >= capacity,
    ) ||
    new Set(tableSeats).size !== tableSeats.length
  )
    throw new RangeError(
      "Every player needs a unique table seat within board capacity",
    );
  const players: PlayerState[] = seats
    .map((seat, index) => ({
      playerId: seat.playerId,
      ...(seat.skill === undefined ? {} : { skill: seat.skill }),
      ...(seat.character === undefined ? {} : { character: seat.character }),
      name: seat.name,
      control: seat.control,
      ...(seat.control === "bot"
        ? {
            botDifficulty:
              seat.botDifficulty ?? config.botDifficulty ?? "medium",
          }
        : {}),
      seat: tableSeats[index] as Seat,
      cash: config.startingCash,
      position: 0,
      laps: 0,
      onIsland: false,
      islandTurns: 0,
      bankrupt: false,
      properties: [],
      heldCards: [],
      travelPending: false,
    }))
    .sort((a, b) => a.seat - b.seat);
  const occupiedSeats = players.map((player) => player.seat);
  const order = shuffle(occupiedSeats, seed);
  const startingIndex = occupiedSeats.indexOf(order.items[0]);
  const turnOrder =
    turnOrderRule === "shuffled"
      ? order.items
      : [
          ...occupiedSeats.slice(startingIndex),
          ...occupiedSeats.slice(0, startingIndex),
        ];
  const deck = shuffle(
    chanceDeck({
      trollChance: config.trollChance,
      housePranks: config.housePranks,
      marketEvents: config.marketEvents,
      chanceRule: chances,
      escapeCard: config.escapeCard ?? true,
    }),
    order.state,
  );
  const festivals = selectInitialFestivals(
    board.filter(
      (tile): tile is CityTile | ResortTile =>
        isCityTile(tile) ||
        (config.resortFestivals === true && isResortTile(tile)),
    ),
    config.festivalCount ?? 0,
    deck.state,
    festivalDistribution,
  );
  const calendar = config.marketEvents ? nextRandom(festivals.state) : null;
  const publicState: PublicState = {
    ...(calendar
      ? {
          nextEventRound:
            1 + (config.partyFrequency ?? 3) + Math.floor(calendar.value * 3),
          worldEvent: null,
        }
      : {}),
    gameId: config.gameId,
    config: {
      ...config,
      // Ignore stale lobby settings. Saved games retain their original config.
      auctions: false,
      resortFestivals: config.resortFestivals ?? false,
      festivalDistribution,
      hotelPurchaseRule: config.hotelPurchaseRule ?? "staged-hotels",
      economyRule: config.economyRule ?? "reference",
      boardRule: config.boardRule ?? "country",
      worldTourRule: config.worldTourRule ?? "free-and-own",
      fourResortRent: config.fourResortRent ?? true,
      buildAfterBuyout: config.buildAfterBuyout ?? true,
      escapeCard: config.escapeCard ?? true,
      startLandingBonus: config.startLandingBonus ?? true,
      chanceRule: chances,
      turnOrderRule,
      sellBackPercent: config.sellBackPercent ?? economy.sellBackPercent,
      sellBeyondDebt: config.sellBeyondDebt ?? true,
    },
    players,
    properties: board
      .filter((tile) => isCityTile(tile) || isResortTile(tile))
      .map((tile) => ({ tile: tile.index, owner: null, level: 0 })),
    turnOrder,
    startingTurnOrder: turnOrder,
    roundSeatsRemaining: turnOrder,
    eliminated: [],
    activeSeat: turnOrder[0],
    round: 1,
    phase: "roll",
    doublesInTurn: 0,
    pending: null,
    pause: null,
    pauseCooldownUntil: 0,
    lastRoll: null,
    lastCard: null,
    bankLedger: 0,
    bankReceived: 0,
    bankPaidOut: 0,
    championshipHost: null,
    status: "active",
    result: null,
    startedAt: context.now,
    matchDeadline:
      config.timeLimitMinutes !== undefined && config.timeLimitMinutes !== null
        ? context.now + config.timeLimitMinutes * 60_000
        : null,
    festivalTiles: festivals.items,
  };
  const state: GameState = {
    ...publicState,
    rngState: calendar?.state ?? festivals.state,
    deck: deck.items,
    discard: [],
    resolutionQueue: [],
    extraRoll: false,
    turnEnded: false,
  };
  const resolved = resolver(state, resolutionContext(context), [
    { type: "GameCreated", state: toPublic(state) },
  ]);
  resolved.startDecision();
  const result = resolved.result();
  return {
    state: result.state,
    events: [{ type: "GameCreated", state: toPublic(result.state) }],
  };
}
