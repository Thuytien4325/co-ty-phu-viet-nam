import { z } from "zod";
import type {
  BoardRule,
  ChanceRule,
  EconomyRule,
  WorldTourRule,
} from "../board/index.js";
import type {
  Action,
  BotDifficulty,
  GameEvent,
  PublicState,
  Seat,
} from "../engine/index.js";
import type { DiceCommitment, DiceProof } from "../randomness/types.js";
import type { RoomDiagnostics } from "./room-diagnostics.js";

// Version 15 adds pre-match house choices.
// Version 14 adds lobby kick.
// Version 13 adds optional GLB character selection.
// Version 12 adds read-only spectators, chat and cheers to version 11 rooms.
// Version 11 extends seats and tiles and adds synchronized character choices.
// Version 10 adds the public PurchaseUnaffordable notice; version 9 added
// per-bot lobby choices and frozen player difficulty. Stale clients reload.
export const PROTOCOL_VERSION = 15;
export const HouseStyleSchema = z.enum([
  "auto",
  "hoian",
  "stilt",
  "garden",
  "villa",
]);
export type HouseStyle = z.infer<typeof HouseStyleSchema>;
export const GlbIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-_]{0,63}$/);
export const RoomCodeSchema = z
  .string()
  .regex(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
export const NameSchema = z.string().trim().min(1).max(24);
export const RoomConfigSchema = z
  .object({
    capacity: z.union([z.literal(4), z.literal(6), z.literal(8)]).optional(),
    startingCash: z.number().int().min(0).max(10_000_000).default(2_000_000),
    startSalary: z.number().int().min(0).max(1_000_000).default(400_000),
    roundLimit: z.number().int().min(1).max(10_000).default(10_000),
    timeLimitMinutes: z.number().int().min(15).nullable().default(120),
    festivalCount: z.number().int().min(0).max(20).default(3),
    lineMonopoly: z.boolean().default(true),
    tripleMonopoly: z.boolean().default(true),
    resortMonopoly: z.boolean().default(false),
    hotelsDirectly: z.boolean().default(false),
    extraRollOnDouble: z.boolean().default(true),
    tripleDoubleToIsland: z.boolean().default(true),
    botCanBuild: z.boolean().default(true),
    botDifficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
    giftCanBankrupt: z.boolean().default(true),
    auctions: z.boolean().default(false),
    wantedMode: z.boolean().optional(),
    partyThrows: z.boolean().optional(),
    vietnamEvents: z.boolean().optional(),
    weather: z
      .array(z.enum(["clear", "cloudy", "rain", "storm", "snow"]))
      .max(5)
      .refine((items) => new Set(items).size === items.length)
      .optional(),
    partyEffects: z.boolean().optional(),
    partyCooldown: z
      .union([z.literal(1), z.literal(3), z.literal(5)])
      .optional(),
    partyFrequency: z
      .union([z.literal(1), z.literal(3), z.literal(5)])
      .optional(),
    decisionSeconds: z.number().int().min(10).max(60).default(30),
    randomnessMode: z.enum(["secure", "drand"]).default("secure"),
  })
  .strict();
export type RoomConfig = z.infer<typeof RoomConfigSchema>;
export const CreateRoomSchema = z
  .object({
    name: NameSchema,
    config: RoomConfigSchema.optional(),
    looks: z.array(z.number().int().min(0).max(74843)).length(4).optional(),
    houseStyle: HouseStyleSchema.optional(),
    glbIds: z.array(GlbIdSchema.nullable()).length(4).optional(),
    /** Server bots seated after the creator. Play opens a lobby with three. */
    bots: z.number().int().min(0).max(7).default(0),
  })
  .strict()
  .refine((data) => data.bots < (data.config?.capacity ?? 4));
export const JoinRoomSchema = z
  .object({
    name: NameSchema,
    watch: z.boolean().optional(),
    look: z.number().int().min(0).max(74843).optional(),
    houseStyle: HouseStyleSchema.optional(),
    glbId: GlbIdSchema.nullable().optional(),
  })
  .strict();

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
/** A waiting member's public id: random, and never a capability. */
export const MemberIdSchema = z.string().regex(/^[a-f0-9]{16}$/);
const tile = z.number().int().min(0).max(47);
const level = z.number().int().min(0).max(5);

import { HUNT_MOVES } from "../board/wanted.js";
export const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Hunt"), move: z.enum(HUNT_MOVES) }).strict(),
  z.object({ type: z.literal("RequestPause") }).strict(),
  z.object({ type: z.literal("VotePause"), accept: z.boolean() }).strict(),
  z.object({ type: z.literal("ResumeGame") }).strict(),
  z.object({ type: z.literal("Bid") }).strict(),
  z.object({ type: z.literal("Deposit") }).strict(),
  z.object({ type: z.literal("Borrow") }).strict(),
  z.object({ type: z.literal("UseSkill"), target: seat.optional() }).strict(),
  z
    .object({
      type: z.literal("Roll"),
      chosenTotal: z.number().int().min(2).max(12).optional(),
    })
    .strict(),
  z.object({ type: z.literal("PayIsland") }).strict(),
  z.object({ type: z.literal("UseEscapeCard") }).strict(),
  z.object({ type: z.literal("DeclareBankruptcy") }).strict(),
  z.object({ type: z.literal("Decline") }).strict(),
  z.object({ type: z.literal("Buyout") }).strict(),
  z.object({ type: z.literal("Travel"), tile }).strict(),
  z
    .object({
      type: z.literal("Sell"),
      tile,
      additional: z.array(tile).min(1).max(47).optional(),
    })
    .strict(),
  z.object({ type: z.literal("ChooseHost"), tile }).strict(),
  z.object({ type: z.literal("ChooseTarget"), tile }).strict(),
  z
    .object({
      type: z.literal("PlayTaiXiu"),
      side: z.enum(["tai", "xiu"]),
      amount: z.number().int().positive(),
    })
    .strict(),
  z.object({ type: z.literal("Buy"), level }).strict(),
  z.object({ type: z.literal("Build"), level }).strict(),
  z
    .object({
      type: z.literal("UseRentCard"),
      card: z.enum(["Guardian Angel", "Coupon"]),
    })
    .strict(),
]);
const id = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[\w-]+$/);
export const ReactionSchema = z.enum([
  "bomb",
  "egg",
  "water",
  "beer",
  "kiss",
  "flowers",
  "brick",
  "ufo",
  "buffalo",
  "bees",
  "pit",
  "magnet",
  "rocket",
  "slipper",
  "stink",
  "frog",
  "bolt",
  "chickens",
  "ice",
  "dance",
  "shield",
  "tomato",
]);
export type Reaction = z.infer<typeof ReactionSchema>;
/** Applause from the stands: shown to everyone, never aimed at a seat. */
export const CheerSchema = z.enum([
  "applause",
  "cheer",
  "confetti",
  "spotlight",
  "gasp",
  "boo",
]);
export type Cheer = z.infer<typeof CheerSchema>;
/** WebSocket subprotocol that joins a room as a read-only spectator. */
export const SPECTATOR_PROTOCOL = "spectator";
export const MAX_SPECTATORS = 30;
/** One cheer per spectator per interval. */
export const CHEER_INTERVAL_MS = 3000;
export type ReactionEvent = {
  type: "reaction";
  id: string;
  seat: Seat;
  target: Seat;
  kind: Reaction;
  reflected?: boolean;
};
export const ChatTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .refine((text) => !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(text));
export const ClientMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("sync"),
      lastSeq: z.number().int().nonnegative().nullable(),
    })
    .strict(),
  z
    .object({
      type: z.literal("intent"),
      id,
      atSeq: z.number().int().nonnegative(),
      action: ActionSchema,
      power: z.number().int().min(0).max(100).optional(),
      seat: seat.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("lobby"),
      id,
      op: z.discriminatedUnion("type", [
        z.object({ type: z.literal("start"), fillBots: z.boolean() }).strict(),
        z
          .object({ type: z.literal("settings"), config: RoomConfigSchema })
          .strict(),
        z
          .object({
            type: z.literal("house-style"),
            seat,
            style: HouseStyleSchema,
          })
          .strict(),
        z
          .object({
            type: z.literal("character"),
            skill: z.number().int().min(0).max(14).optional(),
            color: z.number().int().min(0).max(11).optional(),
            glbId: GlbIdSchema.nullable().optional(),
            seat,
            value: z.number().int().min(0).max(74843),
          })
          .strict(),
        z.object({ type: z.literal("add-bot"), seat }).strict(),
        z.object({ type: z.literal("remove-bot"), seat }).strict(),
        z
          .object({
            type: z.literal("bot-difficulty"),
            seat,
            difficulty: z.enum(["easy", "medium", "hard"]),
          })
          .strict(),
        z
          .object({ type: z.literal("add-local"), seat, name: NameSchema })
          .strict(),
        z.object({ type: z.literal("remove-local"), seat }).strict(),
        z.object({ type: z.literal("transfer-host"), seat }).strict(),
        z.object({ type: z.literal("kick"), seat }).strict(),
        z.object({ type: z.literal("lock"), locked: z.boolean() }).strict(),
        z.object({ type: z.literal("admit"), member: MemberIdSchema }).strict(),
        z.object({ type: z.literal("deny"), member: MemberIdSchema }).strict(),
        z
          .object({
            type: z.literal("replace-bot"),
            member: MemberIdSchema,
            seat,
          })
          .strict(),
        z.object({ type: z.literal("return-to-lobby") }).strict(),
        z
          .object({ type: z.literal("spectators"), enabled: z.boolean() })
          .strict(),
      ]),
    })
    .strict(),
  z.object({ type: z.literal("ping"), t: z.number().finite() }).strict(),
  z
    .object({ type: z.literal("reaction"), target: seat, kind: ReactionSchema })
    .strict(),
  z.object({ type: z.literal("chat"), text: ChatTextSchema }).strict(),
  z.object({ type: z.literal("cheer"), kind: CheerSchema }).strict(),
  z.object({ type: z.literal("debug-info") }).strict(),
]);
/**
 * Room operations. The room leader (`hostSeat`) owns all of them except the
 * local-player pair: any seated device may add a player sharing its screen,
 * and remove that player again. `start` with `fillBots` seats bots in every
 * empty place; without it, the room starts with its occupied seats (two or
 * more). `start`, `settings`, the bot pair and the local pair are lobby-only;
 * `replace-bot` needs a match in progress and `return-to-lobby` a match.
 */
export type LobbyOp =
  | { type: "house-style"; seat: Seat; style: HouseStyle }
  | {
      type: "character";
      skill?: number;
      color?: number;
      glbId?: string | null;
      seat: Seat;
      value: number;
    }
  | { type: "start"; fillBots: boolean }
  | { type: "settings"; config: RoomConfig }
  | { type: "add-bot"; seat: Seat }
  | { type: "remove-bot"; seat: Seat }
  | { type: "bot-difficulty"; seat: Seat; difficulty: BotDifficulty }
  | { type: "add-local"; seat: Seat; name: string }
  | { type: "remove-local"; seat: Seat }
  | { type: "transfer-host"; seat: Seat }
  | { type: "kick"; seat: Seat }
  | { type: "lock"; locked: boolean }
  | { type: "admit"; member: string }
  | { type: "deny"; member: string }
  | { type: "replace-bot"; member: string; seat: Seat }
  | { type: "return-to-lobby" }
  | { type: "spectators"; enabled: boolean };
export type ClientMessage =
  | Pick<ReactionEvent, "type" | "target" | "kind">
  | { type: "chat"; text: string }
  | { type: "cheer"; kind: Cheer }
  | { type: "sync"; lastSeq: number | null }
  | {
      type: "intent";
      id: string;
      atSeq: number;
      action: Action;
      power?: number;
      /** A local player's seat on this device; the device's own seat if absent. */
      seat?: Seat;
    }
  | { type: "lobby"; id: string; op: LobbyOp }
  | { type: "ping"; t: number }
  | { type: "debug-info" };

/** `seat` is null for someone who joined a waiting room instead of a place. */
export type RoomCredentials = {
  roomCode: string;
  seat: Seat | null;
  token: string;
};
export type LobbySeat = {
  houseStyle?: HouseStyle;
  color?: number;
  skill?: number;
  character?: number;
  glbId?: string | null;
  seat: Seat;
  name: string;
  control: "human" | "bot" | null;
  /** Only bots carry an individual level; missing fields use room config. */
  botDifficulty?: BotDifficulty;
  online: boolean;
  /** A local player shares this seat's device and screen. */
  controller: Seat | null;
};
/**
 * Someone without a place: they joined during a match, found every place
 * taken, or wait for the leader to admit them into a locked room.
 */
export type LobbyMember = {
  id: string;
  name: string;
  approved: boolean;
  online: boolean;
};
export type LobbyState = {
  roomCode: string;
  /** The room leader's seat. The leader can hand the role to another person. */
  hostSeat: Seat;
  /** A locked room holds new arrivals until the leader admits them. */
  locked: boolean;
  waiting: LobbyMember[];
  status: "lobby" | "playing" | "finished";
  config: RoomConfig;
  readonly boardRule: BoardRule;
  readonly economyRule: EconomyRule;
  readonly hotelPurchaseRule: "staged-hotels" | "legacy-lap";
  readonly sellBackPercent: 50 | 100;
  /** Omitted by older servers; those rooms end a forced sale at zero cash. */
  readonly taiXiuTile?: boolean;
  readonly roundPowerCut?: boolean;
  readonly skillCards?: boolean;
  readonly activeSkills?: boolean;
  readonly trollSkills?: boolean;
  readonly trollScaleRule?: "50-400";
  readonly disasterRules?: boolean;
  readonly huntRules?: boolean;
  readonly partyRules?: boolean;
  readonly copiedShields?: boolean;
  readonly skillTargets?: boolean;
  readonly auctionRule?: "quick" | "classic";
  readonly trollChance?: boolean;
  readonly tetGala?: boolean;
  readonly housePranks?: boolean;
  readonly marketEvents?: boolean;
  readonly sellBeyondDebt?: boolean;
  readonly worldTourRule: WorldTourRule;
  readonly fourResortRent: boolean;
  readonly buildAfterBuyout: boolean;
  /** Omitted by older servers; those rooms retain their original Chance deck. */
  readonly escapeCard?: boolean;
  readonly chanceRule: ChanceRule;
  /** Omitted by older servers; those rooms pay a flat salary on every crossing. */
  readonly startLandingBonus?: boolean;
  /** Omitted by older servers; existing rooms keep their recorded shuffled order. */
  readonly turnOrderRule?: "clockwise" | "shuffled";
  /** Omitted by older servers; existing rooms keep their original festival draw. */
  readonly festivalDistribution?: "spread" | "random";
  /** Omitted by older servers; those rooms retain their economy's festival rule. */
  readonly resortFestivals?: boolean;
  seats: LobbySeat[];
  /** Omitted by older servers; those rooms cannot be watched. */
  spectators?: { enabled: boolean; count: number };
};
export type RandomnessStatus = {
  status: "committed" | "waiting" | "error" | "resolved";
  commitment?: DiceCommitment;
  proof?: DiceProof;
  message?: string;
};
export type ChatLine = {
  type: "chat";
  id: string;
  /** Null for a spectator, who holds no seat. */
  seat: Seat | null;
  name: string;
  text: string;
  mine: boolean;
  spectator?: true;
};
export type CheerEvent = {
  type: "cheer";
  id: string;
  kind: Cheer;
  name: string;
  mine: boolean;
};
export type ServerMessage =
  | ReactionEvent
  | ChatLine
  | CheerEvent
  | { type: "chat-limited" }
  | {
      type: "welcome";
      protocolVersion: number;
      roomDebugVersion?: number;
      /** A seated device has a seat; a waiting member has an id instead. */
      you: {
        seat: Seat | null;
        member: string | null;
        /** Present for a read-only viewer; such a device never acts. */
        spectator?: { id: string; name: string };
      };
      seq: number;
      snapshot: PublicState | null;
      lobby: LobbyState;
      randomness: RandomnessStatus | null;
    }
  | {
      type: "events";
      fromSeq: number;
      toSeq: number;
      events: readonly GameEvent[];
      proofs?: { seq: number; proof: DiceProof }[];
    }
  | { type: "ack"; id: string }
  | { type: "reject"; id: string; reason: string; message?: string }
  | { type: "lobby"; lobby: LobbyState }
  | { type: "presence"; seat: Seat; status: "online" | "away" | "bot" }
  | ({ type: "randomness" } & RandomnessStatus)
  | { type: "pong"; t: number; serverNow: number }
  | { type: "room-diagnostics"; value: RoomDiagnostics };
