import { z } from "zod";
import type { GameEvent, PublicState } from "../../shared/engine/index.js";
import type { ServerMessage } from "../../shared/protocol/index.js";
import {
  ChatTextSchema,
  CheerSchema,
  GlbIdSchema,
  HouseStyleSchema,
  ReactionSchema,
  RoomConfigSchema,
} from "../../shared/protocol/index.js";
import { RoomDiagnosticsSchema } from "../../shared/protocol/room-diagnostics.js";

const seat = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
]);
const botDifficulty = z.enum(["easy", "medium", "hard"]);
const tile = z.number().int().min(0).max(47);
const integer = z.number().int();
const pause = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("vote"),
      requestedBy: seat,
      requiredSeats: z.array(seat).min(2).max(8),
      acceptedSeats: z.array(seat).min(1).max(8),
      deadline: integer.nonnegative(),
    }),
    z.object({
      kind: z.literal("paused"),
      requestedBy: seat,
      startedAt: integer.nonnegative(),
    }),
  ])
  .nullable();
const face = integer.min(1).max(6);
const taiRoll = z.object({
  dice: z.tuple([face, face, face]),
  side: z.enum(["tai", "xiu"]),
  amount: integer.positive(),
  won: z.boolean(),
});
const taiDecision = z.object({
  kind: z.literal("tai-xiu"),
  seat,
  tile,
  deadline: z.number(),
  round: integer.min(1).max(3),
  bets: z.array(integer.positive()).min(1).max(2),
  lastRoll: taiRoll.optional(),
});
const pending = z
  .object({
    kind: z.enum([
      "auction",
      "roll",
      "island",
      "travel",
      "buy",
      "build",
      "buyout",
      "rent-card",
      "host",
      "card-target",
      "sell",
    ]),
    seat,
    deadline: z.number(),
  })
  .passthrough()
  .or(taiDecision)
  .nullable();
const publicState = z.object({
  gameId: z.string(),
  config: z
    .object({
      gameId: z.string(),
      startingCash: integer,
      startSalary: integer,
      roundLimit: integer,
      resortFestivals: z.boolean().optional(),
      escapeCard: z.boolean().optional(),
      startLandingBonus: z.boolean().optional(),
      botDifficulty: botDifficulty.optional(),
      turnOrderRule: z.enum(["clockwise", "shuffled"]).optional(),
      festivalDistribution: z.enum(["spread", "random"]).optional(),
    })
    .passthrough(),
  players: z.array(
    z.object({
      playerId: z.string(),
      name: z.string(),
      seat,
      control: z.enum(["human", "bot"]),
      botDifficulty: botDifficulty.optional(),
      account: z.enum(["savings", "loan"]).nullable().optional(),
      cash: integer,
      position: tile,
      laps: integer,
      onIsland: z.boolean(),
      bankrupt: z.boolean(),
      islandTurns: integer,
      properties: z.array(tile),
      heldCards: z.array(z.enum(["Guardian Angel", "Coupon", "Escape"])),
      travelPending: z.boolean(),
      skill: integer.optional(),
      skillReadyRound: integer.optional(),
      skillArmed: z.boolean().optional(),
      rollPenalty: integer.optional(),
      buySurcharge: z.boolean().optional(),
      skipNextTurn: z.boolean().optional(),
      freeNextRent: z.boolean().optional(),
      chosenRoll: z.boolean().optional(),
      skillCopied: integer.optional(),
      rollPenaltyBy: seat.optional(),
      buySurchargeBy: seat.optional(),
      skipNextTurnBy: seat.optional(),
      skipSafeUntil: integer.optional(),
      prankSafeUntil: integer.optional(),
    }),
  ),
  properties: z.array(
    z.object({
      tile,
      owner: seat.nullable(),
      level: integer.min(0).max(5),
      powerCutUntilLap: integer.optional(),
      silencedUntilRound: integer.optional(),
      roadblock: z.literal(true).optional(),
      shielded: z.literal(true).optional(),
    }),
  ),
  turnOrder: z.array(seat),
  startingTurnOrder: z.array(seat),
  roundSeatsRemaining: z.array(seat),
  eliminated: z.array(seat),
  activeSeat: seat,
  round: integer,
  phase: z.enum(["roll", "resolve"]),
  doublesInTurn: integer,
  pending,
  lastRoll: z
    .object({
      seat,
      dice: z.tuple([integer.min(1).max(6), integer.min(1).max(6)]),
    })
    .nullable(),
  lastCard: z.object({ seat, card: z.string() }).nullable(),
  bankLedger: integer,
  bankReceived: integer.min(0),
  bankPaidOut: integer.min(0),
  championshipHost: z.object({ tile, multiplier: integer }).nullable(),
  festivalTiles: z.array(tile),
  matchDeadline: z.number().nullable(),
  status: z.enum(["active", "finished"]),
  result: z
    .object({
      winner: seat,
      kind: z.string(),
      standings: z.array(z.object({ seat, netWorth: integer })),
    })
    .nullable(),
  startedAt: z.number(),
  pause,
  pauseCooldownUntil: integer.nonnegative(),
});
const state = z.custom<PublicState>(
  (value) => publicState.safeParse(value).success,
);
const eventTypes = new Set([
  "GameCreated",
  "DiceRolled",
  "TaiXiuRolled",
  "PlayerMoved",
  "SalaryPaid",
  "TurnPhaseChanged",
  "WantedChanged",
  "WorldEventChanged",
  "TurnAdvanced",
  "SentToIsland",
  "IslandEscapeFailed",
  "LeftIsland",
  "GameOver",
  "DecisionOpened",
  "DecisionClosed",
  "TravelOptionChanged",
  "PropertyBought",
  "PropertyUpgraded",
  "PropertySold",
  "BoughtOut",
  "PurchaseUnaffordable",
  "RentPaid",
  "SkillUsed",
  "PlayerDebuffed",
  "TileSilenced",
  "PositionsSwapped",
  "MoneyTransferred",
  "ChampionshipChanged",
  "CardDrawn",
  "CardUsed",
  "PropertyDowngraded",
  "PropertiesSwapped",
  "PowerCut",
  "RoadblockChanged",
  "ShieldRaised",
  "ShieldBroken",
  "PropertyGiven",
  "PlayerBankrupt",
  "PlayerControlChanged",
  "PauseChanged",
  "GameResumed",
]);
const event = z.custom<GameEvent>((value) => {
  if (
    typeof value !== "object" ||
    value === null ||
    !("type" in value) ||
    typeof value.type !== "string" ||
    !eventTypes.has(value.type)
  )
    return false;
  if (value.type === "GameCreated")
    return "state" in value && publicState.safeParse(value.state).success;
  if (value.type === "PauseChanged")
    return z
      .object({ pause, pauseCooldownUntil: integer.nonnegative() })
      .safeParse(value).success;
  if (value.type === "GameResumed")
    return z
      .object({ seat, pending, matchDeadline: z.number().nullable() })
      .safeParse(value).success;
  if ("seat" in value && !seat.safeParse(value.seat).success) return false;
  if ("tile" in value && !tile.safeParse(value.tile).success) return false;
  if (value.type === "TaiXiuRolled")
    return taiRoll.extend({ seat, tile }).safeParse(value).success;
  if (
    value.type === "DecisionOpened" &&
    "pending" in value &&
    value.pending &&
    typeof value.pending === "object" &&
    "kind" in value.pending &&
    value.pending.kind === "tai-xiu"
  )
    return taiDecision.safeParse(value.pending).success;
  if (value.type === "DiceRolled")
    return (
      (!("power" in value) ||
        integer.min(0).max(100).safeParse(value.power).success) &&
      "dice" in value &&
      z
        .tuple([integer.min(1).max(6), integer.min(1).max(6)])
        .safeParse(value.dice).success
    );
  return true;
});
const lobby = z.object({
  roomCode: z.string(),
  hostSeat: seat,
  locked: z.boolean().default(false),
  waiting: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        approved: z.boolean(),
        online: z.boolean(),
      }),
    )
    .default([]),
  status: z.enum(["lobby", "playing", "finished"]),
  config: RoomConfigSchema,
  boardRule: z.enum(["country", "legacy", "six", "eight"]).default("country"),
  economyRule: z.enum(["reference", "prototype"]).default("reference"),
  sellBackPercent: z.union([z.literal(50), z.literal(100)]).default(100),
  taiXiuTile: z.boolean().optional(),
  roundPowerCut: z.boolean().optional(),
  skillCards: z.boolean().optional(),
  activeSkills: z.boolean().optional(),
  trollSkills: z.boolean().optional(),
  trollScaleRule: z.literal("50-400").optional(),
  disasterRules: z.boolean().optional(),
  huntRules: z.boolean().optional(),
  partyRules: z.boolean().optional(),
  copiedShields: z.boolean().optional(),
  skillTargets: z.boolean().optional(),
  auctionRule: z.enum(["quick", "classic"]).optional(),
  trollChance: z.boolean().optional(),
  tetGala: z.boolean().optional(),
  housePranks: z.boolean().optional(),
  marketEvents: z.boolean().optional(),
  sellBeyondDebt: z.boolean().optional(),
  hotelPurchaseRule: z
    .enum(["staged-hotels", "legacy-lap"])
    .default("staged-hotels"),
  worldTourRule: z.enum(["free-and-own", "free-first"]).default("free-and-own"),
  fourResortRent: z.boolean().default(true),
  buildAfterBuyout: z.boolean().default(true),
  escapeCard: z.boolean().optional(),
  startLandingBonus: z.boolean().optional(),
  chanceRule: z.enum(["reworked", "original"]).default("reworked"),
  turnOrderRule: z.enum(["clockwise", "shuffled"]).optional(),
  festivalDistribution: z.enum(["spread", "random"]).optional(),
  resortFestivals: z.boolean().optional(),
  spectators: z
    .object({ enabled: z.boolean(), count: integer.nonnegative() })
    .optional(),
  seats: z
    .array(
      z.object({
        seat,
        name: z.string(),
        control: z.enum(["human", "bot"]).nullable(),
        botDifficulty: botDifficulty.optional(),
        online: z.boolean(),
        color: integer.min(0).max(11).optional(),
        skill: integer.min(0).max(14).optional(),
        character: integer.min(0).max(74843).optional(),
        houseStyle: HouseStyleSchema.optional(),
        glbId: GlbIdSchema.nullable().optional(),
        controller: seat.nullable().default(null),
      }),
    )
    .min(4)
    .max(8)
    .refine((s) => s.length % 2 === 0),
});
const commitment = z.object({
  mode: z.enum(["secure", "drand"]),
  context: z.string(),
  committedAt: z.number(),
  availableAt: z.number(),
  round: integer.nullable(),
  chainHash: z.string().nullable(),
});
const proof = commitment.extend({
  dice: z.tuple([integer.min(1).max(6), integer.min(1).max(6)]),
  verified: z.boolean(),
  randomness: z.string().nullable(),
  signature: z.string().nullable(),
  source: z.string(),
});
const randomness = z.object({
  status: z.enum(["committed", "waiting", "error", "resolved"]),
  commitment: commitment.optional(),
  proof: proof.optional(),
  message: z.string().optional(),
});
const envelope = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("welcome"),
    protocolVersion: integer,
    you: z.object({
      seat: seat.nullable(),
      member: z.string().nullable().default(null),
      spectator: z.object({ id: z.string(), name: z.string() }).optional(),
    }),
    seq: integer.nonnegative(),
    snapshot: state.nullable(),
    lobby,
    randomness: randomness.nullable(),
    roomDebugVersion: z.number().int().positive().optional(),
  }),
  z.object({
    type: z.literal("events"),
    fromSeq: integer.nonnegative(),
    toSeq: integer.nonnegative(),
    events: z.array(event),
    proofs: z.array(z.object({ seq: integer, proof })).optional(),
  }),
  z.object({ type: z.literal("lobby"), lobby }),
  z.object({
    type: z.literal("reaction"),
    id: z.string(),
    seat,
    target: seat,
    kind: ReactionSchema,
    reflected: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("chat"),
    id: z.string(),
    seat: seat.nullable(),
    name: z.string(),
    text: ChatTextSchema,
    mine: z.boolean(),
    spectator: z.literal(true).optional(),
  }),
  z.object({
    type: z.literal("cheer"),
    id: z.string(),
    kind: CheerSchema,
    name: z.string(),
    mine: z.boolean(),
  }),
  z.object({ type: z.literal("chat-limited") }),
  z.object({ type: z.literal("ack"), id: z.string() }),
  z.object({
    type: z.literal("reject"),
    id: z.string(),
    reason: z.string(),
    message: z.string().optional(),
  }),
  z.object({
    type: z.literal("presence"),
    seat,
    status: z.enum(["online", "away", "bot"]),
  }),
  randomness.extend({ type: z.literal("randomness") }),
  z.object({ type: z.literal("pong"), t: z.number(), serverNow: z.number() }),
  z.object({
    type: z.literal("room-diagnostics"),
    value: RoomDiagnosticsSchema,
  }),
]);
export function parseServerMessage(raw: string): ServerMessage {
  return envelope.parse(JSON.parse(raw) as unknown);
}
