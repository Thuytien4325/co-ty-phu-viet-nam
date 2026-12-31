import type {
  BoardRule,
  BuildLevel,
  ChanceRule,
  EconomyRule,
  WorldTourRule,
} from "../board/types.js";

export type Seat = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type SeatInfo = {
  readonly skill?: number;
  readonly character?: number;
  readonly playerId: string;
  readonly name: string;
  readonly control: "human" | "bot";
  /** An individual bot's choice, frozen when its match starts. */
  readonly botDifficulty?: BotDifficulty;
  /**
   * The table seat (colour and corner). Defaults to the list index, so a room
   * of two or three players can keep the seats they chose in the lobby.
   */
  readonly seat?: Seat;
};
export type GameConfig = {
  readonly tetGala?: boolean;
  readonly taiXiuTile?: boolean;
  readonly roundPowerCut?: boolean;
  readonly marketEvents?: boolean;
  /**
   * "quick" (rules 17+): the player who declined stays out of the sale, bids
   * stop at 110% of the land price and each turn lasts at most ten seconds.
   */
  readonly auctionRule?: "classic" | "quick";
  /** Legacy matches only. Absent means on in old snapshots. */
  readonly auctions?: boolean;
  readonly disasterRules?: boolean;
  readonly huntRules?: boolean;
  readonly wantedMode?: boolean;
  readonly partyRules?: boolean;
  readonly partyThrows?: boolean;
  readonly vietnamEvents?: boolean;
  readonly weather?: ("clear" | "cloudy" | "rain" | "storm" | "snow")[];
  readonly partyEffects?: boolean;
  readonly partyCooldown?: number;
  readonly partyFrequency?: number;
  /** Rules 18+: skill ids 4 to 7 (soup seller, creditor, spender, warden) work. */
  readonly skillCards?: boolean;
  /** Rules 19+: skill ids 8 to 11 can be used before a roll. */
  readonly activeSkills?: boolean;
  /** Rules 21+: 12 active troll skill cards (ids 0 to 11) replace legacy skill cards. */
  readonly trollSkills?: boolean;
  /** Rules 22+: troll cash values scale 50%-400% from avg net worth / 2M (rounded down to 1k). */
  readonly trollScaleRule?: "50-400";
  /** Rules 23+: 20 funny Vietnamese Chance cards join the reworked Chance deck. */
  readonly trollChance?: boolean;
  /** Rules 28+: building pranks, player-selected lots and skills 12-14. */
  readonly housePranks?: boolean;
  /** Rules 27+: a rent shield copied by Asking for Vibes (10) works and is spent. */
  readonly copiedShields?: boolean;
  /**
   * Rules 27+: the player picks who cards 0, 5, 6, 8 and 9 hit, a player who
   * just lost a turn to Dinner Call (9) is safe from it for a few rounds, and
   * Fake Jackpot (2) is a fresh coin toss.
   */
  readonly skillTargets?: boolean;
  readonly gameId: string;
  readonly startingCash: number;
  readonly startSalary: number;
  readonly roundLimit: number;
  readonly decisionSeconds?: number;
  /** null disables time and round limits; undefined retains round-only games. */
  readonly timeLimitMinutes?: number | null;
  readonly festivalCount?: number;
  /** Missing on saved rooms before version 12: retain the original random draw. */
  readonly festivalDistribution?: "spread" | "random";
  /** Missing on older saves: retain the economy's original resort festivals. */
  readonly resortFestivals?: boolean;
  readonly lineMonopoly?: boolean;
  readonly tripleMonopoly?: boolean;
  /** Missing on saved matches made before the option: they keep the win enabled. */
  readonly resortMonopoly?: boolean;
  readonly hotelsDirectly?: boolean;
  /** Missing on existing saves: preserve the original lap-only hotel rule. */
  readonly hotelPurchaseRule?: "staged-hotels" | "legacy-lap";
  /** Missing on existing saves: preserve the prototype economy and Landmark. */
  readonly economyRule?: EconomyRule;
  /** Missing on saved matches: keep the original production tile indices. */
  readonly boardRule?: BoardRule;
  /** Missing on saves before rules version 6: own properties only when none is free. */
  readonly worldTourRule?: WorldTourRule;
  /** Missing on saves before rules version 8: four resorts pay what three do. */
  readonly fourResortRent?: boolean;
  /** Missing on saves before rules version 8: a bought-out city is not built on. */
  readonly buildAfterBuyout?: boolean;
  /** Missing on saves before rules version 11: landing on Start pays a flat salary. */
  readonly startLandingBonus?: boolean;
  /** Missing on saves before rules version 9: retain the original Chance deck. */
  readonly escapeCard?: boolean;
  /** Missing on saves before rules version 10: the original card set. */
  readonly chanceRule?: ChanceRule;
  /** Missing on saves before rules version 11: their recorded order stays shuffled. */
  readonly turnOrderRule?: "clockwise" | "shuffled";
  /** An explicit room rule wins; old prototype saves default to 50%. */
  readonly sellBackPercent?: 50 | 100;
  /** Missing on saves before rules version 14: a forced sale stops at zero. */
  readonly sellBeyondDebt?: boolean;
  readonly extraRollOnDouble?: boolean;
  /** Missing on existing saves: the third consecutive double sends you to the island. */
  readonly tripleDoubleToIsland?: boolean;
  readonly botCanBuild?: boolean;
  /** Missing on saved matches: retain Medium decisions. */
  readonly botDifficulty?: BotDifficulty;
  readonly giftCanBankrupt?: boolean;
};
export type BotDifficulty = "easy" | "medium" | "hard";
export const LEGACY_CHANCE_CARDS = [
  "Grand Tour",
  "Stranded",
  "Jet Set",
  "Stadium Call",
  "Windfall",
  "Parking Fine",
  "Birthday",
  "Audit",
  "Guardian Angel",
  "Coupon",
  "Earthquake",
  "Land Swap",
  "Detour",
  "Contractor",
  "Rescue Boat",
  "Charity",
] as const;
/** Reworked decks only (rules version 10). */
export const REWORKED_CHANCE_CARDS = [
  "Tailwind",
  "Power Cut",
  "Forced Sale",
  "Shield",
  "Patron",
  "Fan Trip",
  "Gift",
  "Roll Again",
] as const;
export const CHANCE_CARDS = [
  ...LEGACY_CHANCE_CARDS,
  "Escape",
  ...REWORKED_CHANCE_CARDS,
] as const;
export const MARKET_CARDS = [
  "City Auction",
  "Beach Auction",
  "Lucky Envelope",
  "Night Market",
  "Bank Dividend",
  "Tourist Season",
  "Express Train",
  "Beach Break",
  "Heritage Fund",
  "Street Repairs",
  "Monsoon",
  "Lantern Festival",
] as const;
export type MarketCard = (typeof MARKET_CARDS)[number];
export const TROLL_CHANCE_CARDS = [
  "Milk Tea Mistake",
  "Unread Terms",
  "Wrong Restroom",
  "Drunk Home",
  "Wrong Boss Text",
  "Dawn Karaoke",
  "Neighbor's Kid",
  "Water Balloon",
  "Cursed Photo",
  "Market Debt Call",
  "Hood Lottery",
  "Blackout Hood",
  "Mass Move",
  "Village Wedding",
  "Fake Robin Hood",
  "Found Wallet",
  "Crush Replied",
  "Wedding Crasher",
  "Scrap Sale",
  "Fortune Teller",
] as const;
export const HOUSE_PRANKS = [
  "Brick Delivery",
  "Wrong Address",
  "Bubble Tea Roof",
] as const;
export const CHOICE_CARDS = [
  "Raise Road",
  "Land Tour",
  "Film Crew",
  "Dog Chase",
  "Cash on Delivery",
] as const;
export type TrollChanceCard = (typeof TROLL_CHANCE_CARDS)[number];
export type ChanceCard =
  | (typeof CHOICE_CARDS)[number]
  | (typeof CHANCE_CARDS)[number]
  | MarketCard
  | TrollChanceCard
  | (typeof HOUSE_PRANKS)[number];
export const BANK_TERMS = {
  principal: 100_000,
  maturity: 120_000,
  repayment: 115_000,
} as const;
export type BankAccount = "savings" | "loan";
/** Cards that cost the drawer money, a turn or ground; framed as bad cards. */
export const BAD_CHANCE_CARDS: readonly ChanceCard[] = [
  "Street Repairs",
  "Monsoon",
  "Stranded",
  "Parking Fine",
  "Audit",
  "Charity",
  "Detour",
  "Fan Trip",
  "Gift",
];
/** Attacks a Shield absorbs: the first one aimed at a shielded property. */
export const SHIELDED_CARDS: readonly ChanceCard[] = [
  "Dog Chase",
  "Cash on Delivery",
  "Earthquake",
  "Power Cut",
  "Forced Sale",
  "Land Swap",
];
export type RentCard = "Guardian Angel" | "Coupon";
export type KeepCard = RentCard | "Escape";
export type TargetCard =
  | (typeof CHOICE_CARDS)[number]
  | "Earthquake"
  | "Land Swap"
  | "Contractor"
  | "Power Cut"
  | "Forced Sale"
  | "Shield"
  | "Patron"
  | "Gift";
export type PlayerState = {
  readonly rentSpent?: number;
  readonly jailVisits?: number;
  readonly pranksLanded?: number;
  readonly luckyDraws?: number;
  readonly account?: BankAccount | null;
  readonly skill?: number;
  /** Round from which a used skill card works again. */
  readonly skillReadyRound?: number;
  /** A skill card that waits for its trigger (motorbike steps, gossip shield). */
  readonly skillArmed?: boolean;
  /** Card the player's last Asking for Vibes (10) copied. */
  readonly skillCopied?: number;
  readonly rollPenalty?: number;
  readonly buySurcharge?: boolean;
  readonly skipNextTurn?: boolean;
  /** Who caused each penalty; absent when no player did. Display only. */
  readonly rollPenaltyBy?: Seat;
  readonly buySurchargeBy?: Seat;
  readonly skipNextTurnBy?: Seat;
  /** First round in which Dinner Call (9) may hit this player again. */
  readonly skipSafeUntil?: number;
  readonly prankSafeUntil?: number;
  readonly freeNextRent?: boolean;
  readonly chosenRoll?: boolean;
  readonly character?: number;
  readonly playerId: string;
  readonly name: string;
  readonly control: "human" | "bot";
  /** Missing saved fields use the match's default, then Medium. */
  readonly botDifficulty?: BotDifficulty;
  readonly seat: Seat;
  readonly cash: number;
  readonly position: number;
  readonly laps: number;
  readonly onIsland: boolean;
  readonly islandTurns: number;
  readonly bankrupt: boolean;
  readonly properties: readonly number[];
  readonly heldCards: readonly KeepCard[];
  readonly travelPending: boolean;
};
export type PropertyState = {
  readonly tile: number;
  readonly owner: Seat | null;
  readonly level: BuildLevel;
  /** Power Cut: no rent until the owner's lap count reaches this value. */
  readonly powerCutUntilRound?: number;
  readonly powerCutUntilLap?: number;
  readonly silencedUntilRound?: number;
  /** Shield: absorbs the next attack card aimed at this property. */
  readonly roadblock?: true;
  readonly shielded?: true;
};
type DecisionBase = { readonly seat: Seat; readonly deadline: number };
export type PendingDecision = DecisionBase &
  (
    | {
        readonly kind: "auction";
        readonly tile: number;
        readonly asking: number;
        readonly leader: Seat | null;
        readonly bid: number;
        readonly queue: readonly Seat[];
      }
    | { readonly kind: "roll" }
    | { readonly kind: "island"; readonly fee: number }
    | {
        readonly kind: "travel";
        readonly fee: number;
        readonly targets: readonly number[];
      }
    | {
        readonly kind: "buy";
        readonly tile: number;
        readonly maxLevel: BuildLevel;
      }
    | {
        readonly kind: "build";
        readonly tile: number;
        readonly maxLevel: BuildLevel;
      }
    | { readonly kind: "buyout"; readonly tile: number; readonly price: number }
    | {
        readonly kind: "rent-card";
        readonly tile: number;
        readonly owner: Seat;
        readonly amount: number;
        readonly cards: readonly RentCard[];
      }
    | { readonly kind: "host"; readonly targets: readonly number[] }
    | {
        readonly kind: "card-target";
        readonly card: TargetCard;
        readonly targets: readonly number[];
        readonly sourceTile?: number;
      }
    | {
        readonly kind: "tai-xiu";
        readonly tile: number;
        readonly bets: readonly number[];
        readonly round: 1 | 2 | 3;
        readonly lastRoll?: {
          readonly side: "tai" | "xiu";
          readonly dice: readonly [number, number, number];
          readonly won: boolean;
          readonly amount: number;
        };
      }
    | {
        readonly kind: "sell";
        readonly targets: readonly number[];
        readonly creditor: Seat | null;
      }
  );
export type PauseState =
  | {
      readonly kind: "vote";
      readonly requestedBy: Seat;
      readonly requiredSeats: readonly Seat[];
      readonly acceptedSeats: readonly Seat[];
      readonly deadline: number;
    }
  | {
      readonly kind: "paused";
      readonly requestedBy: Seat;
      readonly startedAt: number;
    };
export const WORLD_EVENTS = [
  "storm",
  "tet",
  "boom",
  "crisis",
  "concert",
  "tourism",
  "tax",
  "traffic",
  "blackout",
  "inflation",
  "subsidy",
  "golden_hour",
  "flood",
  "food_fest",
  "shark_tank",
  "land_grab",
  "tax_refund",
  "charity_day",
  "free_parking",
  "night_owl",
] as const;
export const VIETNAM_EVENTS = [
  "police",
  "victory",
  "lion",
  "danang",
  "race",
  "tornado",
] as const;
export const DISASTERS = ["lightning", "quake", "hail"] as const;
export type WorldEvent = {
  readonly midnight?: boolean;
  readonly racers?: readonly Seat[];
  readonly kind:
    | (typeof WORLD_EVENTS)[number]
    | (typeof VIETNAM_EVENTS)[number]
    | (typeof DISASTERS)[number];
  readonly tiles: readonly number[];
  readonly transfers: readonly { seat: Seat; amount: number }[];
};
export type Wanted = {
  bribeSpent?: boolean;
  seat: Seat;
  stars: number;
  started: number;
  expires: number;
  checkpoint: number;
  officer: Seat;
  cause: "wealth" | "land" | "rent" | "streak";
  funds: readonly { seat: Seat; amount: number }[];
  defense?: "lawyer" | "disguise" | "bribe";
  protected?: boolean;
};
export type HuntAction = {
  type: "Hunt";
  move: typeof import("../board/wanted.js").HUNT_MOVES[number];
};
export type HuntResult = {
  seat: Seat;
  hunter: Seat | null;
  stars: number;
  fine: number;
  reward: number;
  method:
    | "land"
    | "buyout"
    | "warrant"
    | "prison"
    | "checkpoint"
    | "expired"
    | "bankrupt";
};
export type PublicState = {
  readonly wanted?: Wanted | null;
  readonly huntAfter?: number;
  readonly rentRun?: { seat: Seat; count: number };
  readonly turnRents?: Partial<Record<Seat, number>>;
  readonly topRoll?: { seat: Seat; total: number; round: number };
  readonly nextEventRound?: number;
  readonly worldEvent?: WorldEvent | null;
  readonly gameId: string;
  readonly config: GameConfig;
  readonly players: readonly PlayerState[];
  readonly properties: readonly PropertyState[];
  readonly turnOrder: readonly Seat[];
  readonly startingTurnOrder: readonly Seat[];
  readonly roundSeatsRemaining: readonly Seat[];
  readonly eliminated: readonly Seat[];
  readonly activeSeat: Seat;
  readonly round: number;
  readonly phase: "roll" | "resolve";
  readonly doublesInTurn: number;
  readonly pending: PendingDecision | null;
  readonly pause: PauseState | null;
  readonly pauseCooldownUntil: number;
  readonly lastRoll: {
    readonly seat: Seat;
    readonly dice: readonly [number, number];
  } | null;
  readonly lastCard: { readonly seat: Seat; readonly card: ChanceCard } | null;
  readonly bankLedger: number;
  /**
   * The bank's own account: salaries and money that cards, taxes and fines move
   * between players and the bank. Property purchases, building, sales and
   * written-off debts stay in `bankLedger` only.
   */
  readonly bankReceived: number;
  readonly bankPaidOut: number;
  readonly championshipHost: {
    readonly tile: number;
    readonly multiplier: number;
  } | null;
  readonly status: "active" | "finished";
  readonly result: GameResult | null;
  readonly startedAt: number;
  readonly matchDeadline: number | null;
  readonly festivalTiles: readonly number[];
};
export type WinKind =
  | "last-standing"
  | "triple-monopoly"
  | "line-monopoly"
  | "resort-monopoly"
  | "round-limit"
  | "time-limit";
export type Standing = { readonly seat: Seat; readonly netWorth: number };
export type GameResult = {
  readonly winner: Seat;
  readonly kind: WinKind;
  readonly standings: readonly Standing[];
};
export type ResolutionTask =
  | { readonly kind: "landing"; readonly seat: Seat }
  | { readonly kind: "finish" }
  | {
      readonly kind: "payment";
      readonly from: Seat;
      readonly to: Seat | null;
      readonly amount: number;
      readonly reason: string;
    }
  | {
      readonly kind: "rent";
      readonly from: Seat;
      readonly to: Seat;
      readonly amount: number;
      readonly tile: number;
    }
  | { readonly kind: "buyout"; readonly seat: Seat; readonly tile: number }
  /** Offers the new owner of a bought-out city the chance to build on it. */
  | { readonly kind: "improve"; readonly seat: Seat; readonly tile: number }
  | { readonly kind: "wins" };
export type GameState = PublicState & {
  readonly rngState: number;
  readonly deck: readonly ChanceCard[];
  readonly discard: readonly ChanceCard[];
  readonly resolutionQueue: readonly ResolutionTask[];
  readonly extraRoll: boolean;
  readonly turnEnded: boolean;
};
export type GameCreatedEvent = {
  readonly type: "GameCreated";
  readonly state: PublicState;
};
export type DiceRolledEvent = {
  readonly type: "DiceRolled";
  /** Cosmetic throw intensity, never an input to dice resolution. */
  readonly power?: number;
  readonly seat: Seat;
  readonly dice: readonly [number, number];
  readonly isDouble: boolean;
  readonly purpose: "move" | "escape";
};
export type PlayerMovedEvent = {
  readonly type: "PlayerMoved";
  readonly seat: Seat;
  readonly position: number;
  readonly laps: number;
  readonly from?: number;
  readonly steps?: number;
};
export type SalaryPaidEvent = {
  readonly type: "SalaryPaid";
  readonly bonus?: number;
  readonly seat: Seat;
  readonly amount: number;
  /** Legacy absolute balance retained for wire compatibility; the reducer credits amount. */
  readonly cash: number;
};
export type TurnPhaseChangedEvent = {
  readonly type: "TurnPhaseChanged";
  readonly phase: "roll" | "resolve";
};
export type TurnAdvancedEvent = {
  readonly type: "TurnAdvanced";
  readonly activeSeat: Seat;
  readonly round: number;
  readonly roundSeatsRemaining: readonly Seat[];
};
export type SentToIslandEvent = {
  readonly type: "SentToIsland";
  readonly seat: Seat;
  readonly reason: "tile" | "triple-double" | "card" | "wanted";
};
export type IslandEscapeFailedEvent = {
  readonly type: "IslandEscapeFailed";
  readonly seat: Seat;
  readonly islandTurns: number;
};
export type LeftIslandEvent = {
  readonly type: "LeftIsland";
  readonly seat: Seat;
  readonly method: "doubles" | "released" | "paid" | "card";
};
export type GameOverEvent = { readonly type: "GameOver" } & GameResult;
export type SkillUsedEvent = {
  readonly type: "SkillUsed";
  readonly seat: Seat;
  readonly skill: number;
  /** Set when the card starts resting; absent when only the arming changes. */
  readonly readyRound?: number;
  readonly armed?: boolean;
  /** Card that Asking for Vibes (10) copied this time. */
  readonly copied?: number;
};
export type PlayerDebuffedEvent = {
  readonly type: "PlayerDebuffed";
  readonly seat: Seat;
  /** Player whose skill card caused the penalty. */
  readonly by?: Seat;
  readonly rollPenalty?: number;
  readonly buySurcharge?: boolean;
  readonly skipNextTurn?: boolean;
  readonly skipSafeUntil?: number;
  readonly prankSafeUntil?: number;
  readonly freeNextRent?: boolean;
  readonly chosenRoll?: boolean;
};
export type TileSilencedEvent = {
  readonly type: "TileSilenced";
  readonly tile: number;
  readonly untilRound: number;
};
export type PositionsSwappedEvent = {
  readonly type: "PositionsSwapped";
  readonly a: Seat;
  readonly b: Seat;
};
export type GameEvent =
  | { type: "WantedChanged"; wanted: Wanted | null; result?: HuntResult }
  | SkillUsedEvent
  | PlayerDebuffedEvent
  | TileSilencedEvent
  | PositionsSwappedEvent
  | GameCreatedEvent
  | DiceRolledEvent
  | PlayerMovedEvent
  | SalaryPaidEvent
  | TurnPhaseChangedEvent
  | TurnAdvancedEvent
  | {
      readonly type: "WorldEventChanged";
      readonly event: WorldEvent | null;
      readonly nextEventRound: number;
    }
  | SentToIslandEvent
  | IslandEscapeFailedEvent
  | LeftIslandEvent
  | GameOverEvent
  | {
      readonly type: "PauseChanged";
      readonly pause: PauseState | null;
      readonly pauseCooldownUntil: number;
    }
  | {
      readonly type: "GameResumed";
      readonly seat: Seat;
      readonly pending: PendingDecision | null;
      readonly matchDeadline: number | null;
    }
  | { readonly type: "DecisionOpened"; readonly pending: PendingDecision }
  | { readonly type: "DecisionClosed" }
  | {
      readonly type: "TravelOptionChanged";
      readonly seat: Seat;
      readonly available: boolean;
    }
  | {
      readonly type: "PropertyBought";
      readonly auction?: boolean;
      readonly seat: Seat;
      readonly tile: number;
      readonly level: BuildLevel;
      readonly amount: number;
    }
  | {
      readonly type: "PropertyUpgraded";
      readonly seat: Seat;
      readonly tile: number;
      readonly level: BuildLevel;
      readonly amount: number;
      readonly free: boolean;
    }
  | {
      readonly type: "PropertySold";
      readonly seat: Seat;
      readonly tile: number;
      readonly amount: number;
    }
  | {
      readonly type: "BoughtOut";
      readonly seat: Seat;
      readonly previousOwner: Seat;
      readonly tile: number;
      readonly amount: number;
    }
  /**
   * A player cannot pay for the city or resort they landed on: the land of a
   * free one, or the buyout of an opponent's. Public notice only; no state change.
   */
  | {
      readonly type: "PurchaseUnaffordable";
      readonly seat: Seat;
      readonly tile: number;
      readonly purchase: "buy" | "buyout";
      readonly price: number;
    }
  | {
      readonly type: "RentPaid";
      readonly seat: Seat;
      readonly owner: Seat;
      readonly tile: number;
      readonly amount: number;
    }
  | {
      readonly type: "MoneyTransferred";
      readonly account?: BankAccount | null;
      readonly from: Seat | null;
      readonly to: Seat | null;
      readonly amount: number;
      readonly reason: string;
    }
  | {
      readonly type: "ChampionshipChanged";
      readonly host: PublicState["championshipHost"];
    }
  | {
      readonly type: "CardDrawn";
      readonly seat: Seat;
      readonly card: ChanceCard;
      readonly kept: boolean;
      /** The die a reworked (rules version 10) Detour or Tailwind rolled, 1 to 6. */
      readonly roll?: number;
    }
  | { readonly type: "CardUsed"; readonly seat: Seat; readonly card: KeepCard }
  | {
      readonly type: "PropertyDowngraded";
      readonly tile: number;
      readonly level: BuildLevel;
    }
  | {
      readonly type: "ShieldRaised";
      readonly seat: Seat;
      readonly tile: number;
    }
  | {
      readonly type: "RoadblockChanged";
      readonly seat: Seat;
      readonly tile: number;
      readonly raised: boolean;
    }
  /** An attack card hit a shield: the shield breaks and the attack is lost. */
  | {
      readonly type: "ShieldBroken";
      readonly seat: Seat;
      readonly tile: number;
    }
  | {
      readonly type: "PropertyGiven";
      readonly seat: Seat;
      readonly to: Seat;
      readonly tile: number;
    }
  | {
      readonly type: "PowerCut";
      readonly seat: Seat;
      readonly tile: number;
      readonly untilRound?: number;
      readonly untilLap: number;
    }
  | {
      readonly type: "PropertiesSwapped";
      readonly seat: Seat;
      readonly otherSeat: Seat;
      readonly tile: number;
      readonly otherTile: number;
    }
  | {
      readonly type: "TaiXiuRolled";
      readonly seat: Seat;
      readonly tile: number;
      readonly side: "tai" | "xiu";
      readonly dice: readonly [number, number, number];
      readonly won: boolean;
      readonly amount: number;
    }
  | {
      readonly type: "PlayerBankrupt";
      readonly seat: Seat;
      readonly creditor: Seat | null;
      readonly writtenOff: number;
      readonly turnOrder: readonly Seat[];
      readonly roundSeatsRemaining: readonly Seat[];
    }
  | {
      readonly type: "PlayerControlChanged";
      readonly seat: Seat;
      readonly control: "human" | "bot";
      /** The new controller's name, when a person takes over a bot's place. */
      readonly name?: string;
    };
export type RollAction = {
  readonly type: "Roll";
  readonly chosenTotal?: number;
};
export type Action =
  | HuntAction
  | { readonly type: "Deposit" }
  | { readonly type: "Borrow" }
  | { readonly type: "Bid" }
  | RollAction
  | { readonly type: "RequestPause" }
  | { readonly type: "VotePause"; readonly accept: boolean }
  | { readonly type: "ResumeGame" }
  | { readonly type: "PayIsland" }
  | { readonly type: "UseEscapeCard" }
  | { readonly type: "Travel"; readonly tile: number }
  | { readonly type: "DeclareBankruptcy" }
  | { readonly type: "Decline" }
  | { readonly type: "Buy"; readonly level: BuildLevel }
  | { readonly type: "Build"; readonly level: BuildLevel }
  | { readonly type: "Buyout" }
  | {
      readonly type: "Sell";
      readonly tile: number;
      readonly additional?: readonly number[];
    }
  | { readonly type: "ChooseHost"; readonly tile: number }
  | { readonly type: "ChooseTarget"; readonly tile: number }
  | {
      readonly type: "PlayTaiXiu";
      readonly side: "tai" | "xiu";
      readonly amount: number;
    }
  | { readonly type: "UseRentCard"; readonly card: RentCard }
  /** `target` is required exactly when `skillTargets()` lists seats. */
  | { readonly type: "UseSkill"; readonly target?: Seat };
export type RuleError = {
  readonly code:
    | "not-active-seat"
    | "invalid-phase"
    | "game-over"
    | "game-paused"
    | "pause-cooldown"
    | "illegal-action"
    | "invalid-dice";
  readonly message: string;
};
export type ApplyActionResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly events: readonly GameEvent[];
    }
  | { readonly ok: false; readonly error: RuleError };
export type EngineContext = {
  readonly now: number;
  /** Permanent human seats, including those under temporary disconnect takeover. */
  readonly pauseSeats?: readonly Seat[];
  readonly dice?: readonly [number, number];
  readonly taiXiuDice?: readonly [number, number, number];
  /** Fresh server uint32 words for live Chance draws; omit for seeded simulation. */
  readonly chanceEntropy?: readonly number[];
};
export type CreateGameResult = {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
};
