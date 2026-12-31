import { describe, expect, it } from "vitest";
import { getBoard } from "../board/index.js";
import {
  type Action,
  actionCost,
  applyAction,
  applyEvent,
  applyTimeout,
  armedShield,
  botAction,
  CHOICE_CARDS,
  chanceDeck,
  createGame,
  DEFAULT_GAME_CONFIG,
  decisionWindow,
  type GameConfig,
  type GameState,
  getPlayer,
  getProperty,
  HOUSE_PRANKS,
  islandTurnsRemaining,
  landPrice,
  legalActions,
  MARKET_CARDS,
  netWorth,
  powerCutActive,
  powerCutRemaining,
  propertyRent,
  type Seat,
  skillBonus,
  skillCooldownRemaining,
  skillRent,
  skillRentRelief,
  skillTargets,
  skillUsable,
  TROLL_CHANCE_CARDS,
  toPublic,
  trollScalePercent,
  WORLD_EVENTS,
  worldEventTurnsRemaining,
} from "./index.js";

function legacySale(state: GameState): GameState {
  return { ...state, config: { ...state.config, auctions: true } };
}

function game(enabled = true, players = 2) {
  return createGame(
    {
      ...DEFAULT_GAME_CONFIG,
      marketEvents: enabled,
      festivalCount: 0,
      timeLimitMinutes: null,
    },
    Array.from({ length: players }, (_, i) => ({
      playerId: `p${i}`,
      name: `P${i}`,
      control: "human" as const,
    })),
    7,
    { now: 0 },
  ).state;
}
function act(state: GameState, action: Action, entropy: number[] = [0, 3]) {
  const seat = state.pending?.seat;
  if (seat === undefined) throw new Error("Missing decision");
  const result = applyAction(state, seat, action, {
    now: 1,
    dice: [1, 2],
    chanceEntropy: entropy,
  });
  if (!result.ok) throw new Error(result.error.message);
  expect(result.events.reduce(applyEvent, toPublic(state))).toEqual(
    toPublic(result.state),
  );
  expect(
    result.state.bankLedger +
      result.state.players.reduce((sum, p) => sum + p.cash, 0),
  ).toBe(state.bankLedger + state.players.reduce((sum, p) => sum + p.cash, 0));
  return result.state;
}
function position(state: GameState, value: number): GameState {
  return {
    ...state,
    players: state.players.map((p) =>
      p.seat === state.activeSeat ? { ...p, position: value } : p,
    ),
  };
}
const roll = { type: "Roll" } as const;
const pass = { type: "Decline" } as const;
describe("market rules", () => {
  it("pays independent skill cards with capped growth", () => {
    const state = game();
    const player = state.players[0];
    for (const character of [0, 1, 2, 3]) {
      expect(
        [0, 1, 2, 3].map((skill) =>
          skillBonus(state, { ...player, character, skill }),
        ),
      ).toEqual([40000, 28000, 34000, 30000]);
    }
    const properties = state.properties.map((p) => ({
      ...p,
      level: 1 as const,
    }));
    for (const skill of [1, 2, 3])
      expect(
        skillBonus(
          { ...state, properties },
          {
            ...player,
            skill,
            laps: 10,
            properties: properties.map((p) => p.tile),
          },
        ),
      ).toBe(48000);
  });
  it.each(["six", "eight"] as const)(
    "handles extended movement, rent and duplicate skills on %s",
    (boardRule) => {
      const capacity = boardRule === "six" ? 6 : 8;
      const start = createGame(
        { ...DEFAULT_GAME_CONFIG, boardRule, roundPowerCut: true },
        Array.from({ length: capacity }, (_, i) => ({
          name: `P${i}`,
          playerId: `p${i}`,
          control: "human" as const,
          character: 4,
        })),
        7,
        { now: 0 },
      ).state;
      const size = 16 + capacity * 4;
      const board = getBoard(start.config);
      expect(board.length).toBe(size);
      expect(board[size / 4].kind).toBe("island");
      expect(board[size / 2].kind).toBe("championship");
      expect(board[(3 * size) / 4].kind).toBe("world-tour");
      for (const p of start.properties)
        expect(propertyRent(start, p.tile)).toBeGreaterThanOrEqual(0);
      const next = act(position(start, size - 2), roll);
      expect(getPlayer(next, start.activeSeat)).toMatchObject({
        position: 1,
        laps: 1,
        cash: start.config.startingCash + start.config.startSalary + 40000,
      });
      const cut = {
        ...start,
        championshipHost: { tile: 1, multiplier: 2 },
        properties: start.properties.map((p) =>
          p.tile === 1
            ? {
                ...p,
                owner: start.activeSeat,
                powerCutUntilRound: 4,
                powerCutUntilLap: 3,
              }
            : p,
        ),
      };
      expect(propertyRent({ ...cut, round: 3 }, 1)).toBe(0);
      expect(propertyRent({ ...cut, round: 4 }, 1)).toBeGreaterThan(0);
    },
  );

  it("keeps the old deck and normal turn for older rooms", () => {
    const old = game(false);
    expect(old.deck).toHaveLength(36);
    expect(new Set(old.deck).size).toBe(25);
    expect(game().deck).toHaveLength(48);
    expect(new Set(game().deck).size).toBe(37);
    expect(legalActions(old, old.activeSeat)).toEqual([roll]);
    expect(act(act(old, roll), pass).pending?.kind).toBe("roll");
  });
  it.each(["Deposit", "Borrow"] as const)(
    "settles %s once on passing Start",
    (type) => {
      const base = position(game(), 30),
        seat = base.activeSeat;
      const state = act(base, { type });
      expect(legalActions(state, seat)).toEqual([
        roll,
        { type: "DeclareBankruptcy" },
      ]);
      expect(state.pending).toEqual(base.pending);
      expect(netWorth(state, seat) - netWorth(base, seat)).toBe(
        type === "Deposit" ? 0 : -15000,
      );
      const next = act(state, roll);
      expect(getPlayer(next, seat).account).toBeNull();
      expect(getPlayer(next, seat).cash).toBe(
        base.config.startingCash +
          base.config.startSalary +
          (type === "Deposit" ? 20000 : -15000),
      );
    },
  );
  it("rotates bids, skips passes and charges only the winner", () => {
    const start = legacySale(game(true, 4));
    let state = act(act(start, roll), pass);
    const original = landPrice(start, 3);
    const [, b, c, d] = start.turnOrder;
    expect(state.pending).toMatchObject({
      kind: "auction",
      seat: b,
      asking: original * 0.8,
    });
    expect(botAction(state, b)).toEqual({ type: "Bid" });
    state = act(state, { type: "Bid" });
    expect(state.pending).toMatchObject({
      seat: c,
      leader: b,
      asking: original * 0.9,
    });
    state = act(state, pass);
    state = act(state, { type: "Bid" });
    state = act(act(state, pass), pass);
    expect(getProperty(state, 3)?.owner).toBe(d);
    expect(getPlayer(state, d).cash).toBe(
      start.config.startingCash - original * 0.9,
    );
    expect(getPlayer(state, b).cash).toBe(start.config.startingCash);
    expect(state.pending).toMatchObject({ kind: "roll", seat: b });
  });
  it("closes an auction without charging anyone when both time out", () => {
    let state = act(act(legacySale(game()), roll), pass);
    for (let i = 0; i < 2; i++)
      state = applyTimeout(state, { now: state.pending?.deadline ?? 0 }).state;
    expect(state.pending?.kind).toBe("roll");
    expect(getProperty(state, 3)?.owner).toBeNull();
  });
  it.each(MARKET_CARDS)(
    "resolves %s and replays the same public balance",
    (card) => {
      const base = position(game(), 9);
      const next = act({ ...base, deck: [card] }, roll);
      expect(next.lastCard?.card).toBe(card);
      const delta =
        getPlayer(next, base.activeSeat).cash - base.config.startingCash;
      if (card === "City Auction" || card === "Beach Auction") {
        const p = next.pending;
        if (p?.kind !== "auction") throw new Error("Missing sale");
        expect(p.asking).toBe(landPrice(next, p.tile) * 0.6);
        expect(getBoard(next.config)[p.tile].kind).toBe(
          card === "City Auction" ? "city" : "resort",
        );
      } else if (card === "Express Train" || card === "Beach Break") {
        expect(next.pending?.kind).toBe("buy");
      } else
        expect(delta).toBe(
          {
            "Lucky Envelope": 80_000,
            "Night Market": 40_000,
            "Bank Dividend": 60_000,
            "Tourist Season": 50_000,
            "Heritage Fund": 60_000,
            "Street Repairs": -20_000,
            Monsoon: -60_000,
            "Lantern Festival": 100_000,
          }[card],
        );
    },
  );
});
function finish(state: GameState, entropy: number[]) {
  return act(
    {
      ...state,
      roundSeatsRemaining: [state.activeSeat],
      extraRoll: false,
      pending: {
        kind: "build",
        tile: 1,
        seat: state.activeSeat,
        deadline: 1000,
        maxLevel: 2,
      },
      resolutionQueue: [{ kind: "finish" }],
    },
    pass,
    entropy,
  );
}
describe("whole board calendar", () => {
  it.each([10, 20])(
    "celebrates round %i once, with a second draw for last place",
    (round) => {
      const start = game(true, 4);
      const base = {
        ...start,
        round: round - 1,
        nextEventRound: round + 2,
        config: { ...start.config, tetGala: true, partyRules: true },
        players: start.players.map((p) =>
          p.seat === start.turnOrder[0] ? { ...p, cash: 100_000 } : p,
        ),
      };
      const result = finish(base, [0, 5, 1, 2, 3]);
      expect(result.worldEvent).toMatchObject({ midnight: true, kind: "tet" });
      expect(result.worldEvent?.transfers.map((row) => row.amount)).toEqual([
        150000, 70000, 90000, 110000,
      ]);
      expect(result.nextEventRound).toBe(round + 2);
      expect(finish(result, []).worldEvent).toBeNull();
      for (const config of [
        { ...base.config, vietnamEvents: false },
        { ...base.config, tetGala: false },
      ])
        expect(finish({ ...base, config }, []).worldEvent).toBeNull();
    },
  );
  it("counts awards from public events, including only successful pranks", () => {
    const start = game();
    const state = toPublic({
      ...start,
      config: { ...start.config, tetGala: true },
    });
    const paid = applyEvent(state, {
      type: "RentPaid",
      seat: 0,
      owner: 1,
      tile: 1,
      amount: 50000,
    });
    const jailed = applyEvent(paid, {
      type: "SentToIsland",
      seat: 0,
      reason: "tile",
    });
    const pranked = applyEvent(jailed, {
      type: "PlayerDebuffed",
      seat: 1,
      by: 0,
      skipNextTurn: true,
    });
    const lucky = applyEvent(pranked, {
      type: "CardDrawn",
      seat: 0,
      card: "Windfall",
      kept: false,
    });
    expect(lucky.players[0]).toMatchObject({
      rentSpent: 50000,
      jailVisits: 1,
      pranksLanded: 1,
      luckyDraws: 1,
    });
  });
  it.each(WORLD_EVENTS)("applies %s for exactly one round", (kind) => {
    const start = game(true, 4);
    expect(start.nextEventRound).toBeGreaterThanOrEqual(4);
    expect(start.nextEventRound).toBeLessThanOrEqual(6);
    const base = { ...start, round: 3, nextEventRound: 4 };
    const next = finish(base, [WORLD_EVENTS.indexOf(kind), 0, 1, 2, 3, 2]);
    expect(next.worldEvent?.kind).toBe(kind);
    expect(next.round).toBe(4);
    expect(next.nextEventRound).toBeGreaterThanOrEqual(7);
    expect(next.nextEventRound).toBeLessThanOrEqual(9);
    const tiles = next.worldEvent?.tiles ?? [];
    if (kind === "tax")
      expect(getPlayer(next, start.turnOrder[0]).cash).toBe(
        start.config.startingCash * 0.9,
      );
    else if (kind === "subsidy")
      expect(getPlayer(next, start.turnOrder[0]).cash).toBe(
        start.config.startingCash + 100_000,
      );
    else if (kind === "food_fest")
      for (const s of next.turnOrder)
        expect(getPlayer(next, s).cash).toBe(
          start.config.startingCash - 20_000,
        );
    else if (kind === "shark_tank")
      for (const s of next.turnOrder)
        expect(getPlayer(next, s).cash).toBe(start.config.startingCash);
    else if (kind === "tax_refund")
      for (const s of next.turnOrder)
        expect(getPlayer(next, s).cash).toBe(
          start.config.startingCash + 40_000,
        );
    else if (kind === "charity_day") {
      expect(getPlayer(next, start.turnOrder[0]).cash).toBe(
        start.config.startingCash,
      );
    } else if (kind === "tet")
      expect(
        next.turnOrder.map(
          (s) => getPlayer(next, s).cash - start.config.startingCash,
        ),
      ).toEqual([50000, 70000, 90000, 110000]);
    else if (kind === "crisis" || kind === "inflation") {
      const pending = {
        kind: "buy",
        tile: 3,
        seat: next.activeSeat,
        deadline: 1000,
        maxLevel: 2,
      } as const;
      const buy = { type: "Buy", level: 2 } as const;
      const delta =
        kind === "crisis"
          ? -Math.round(landPrice(base, 3) * 0.3)
          : Math.round(landPrice(base, 3) * 0.25);
      expect(landPrice(next, 3)).toBe(landPrice(base, 3) + delta);
      expect(actionCost({ ...next, pending }, buy)).toBe(
        actionCost({ ...base, pending }, buy) + delta,
      );
    } else {
      expect(tiles.length).toBeGreaterThan(0);
      if (kind === "storm" || kind === "traffic" || kind === "flood")
        expect(tiles).toHaveLength(3);
      if (kind === "land_grab" || kind === "night_owl")
        expect(tiles).toHaveLength(2);
      if (kind === "tourism" || kind === "free_parking")
        expect(tiles).toHaveLength(4);
      if (kind === "concert" || kind === "golden_hour")
        expect(tiles).toHaveLength(1);
      const mult =
        kind === "storm"
          ? 0.5
          : kind === "flood"
            ? 0.25
            : kind === "blackout" || kind === "free_parking"
              ? 0
              : kind === "tourism" || kind === "traffic"
                ? 1.5
                : kind === "night_owl"
                  ? 1.75
                  : kind === "land_grab"
                    ? 2.5
                    : kind === "golden_hour"
                      ? 3
                      : 2;
      for (const p of next.properties)
        expect(propertyRent(next, p.tile)).toBe(
          Math.round(
            propertyRent(base, p.tile) * (tiles.includes(p.tile) ? mult : 1),
          ),
        );
    }
    const after = finish(next, []);
    expect(after.worldEvent).toBeNull();
    expect(after.nextEventRound).toBe(next.nextEventRound);
  });
});

describe("quick auctions", () => {
  function quick(extra: Partial<GameConfig> = {}) {
    return createGame(
      {
        ...DEFAULT_GAME_CONFIG,
        marketEvents: true,
        auctionRule: "quick",
        festivalCount: 0,
        timeLimitMinutes: null,
        ...extra,
      },
      Array.from({ length: 4 }, (_, i) => ({
        playerId: `p${i}`,
        name: `P${i}`,
        control: "human" as const,
      })),
      7,
      { now: 0 },
    ).state;
  }
  it.each(["pass", "timeout"])(
    "leaves land available after %s even with a stale lobby setting",
    (mode) => {
      const start = quick({ auctions: true });
      const buy = act(start, roll);
      expect(buy.pending?.kind).toBe("buy");
      const end =
        mode === "pass"
          ? act(buy, pass)
          : applyTimeout(buy, { now: buy.pending?.deadline ?? 0 }).state;
      expect(end.pending).toMatchObject({
        kind: "roll",
        seat: start.turnOrder[1],
      });
      expect(getProperty(end, 3)?.owner).toBeNull();
      expect(end.players.map((p) => p.cash)).toEqual(
        start.players.map((p) => p.cash),
      );
    },
  );
  it("keeps the player who declined out of the sale", () => {
    const start = legacySale(quick());
    let state = act(act(start, roll), pass);
    const [a, b, c, d] = start.turnOrder;
    expect(state.pending).toMatchObject({ kind: "auction", seat: b });
    if (state.pending?.kind !== "auction") throw new Error("Missing sale");
    expect(state.pending.queue).toEqual([b, c, d]);
    for (let i = 0; i < 3; i++) state = act(state, pass);
    expect(getProperty(state, 3)?.owner).toBeNull();
    expect(state.pending?.kind).not.toBe("auction");
    expect(a).toBe(start.activeSeat);
  });
  it("stops bidding at 110% of the land price", () => {
    const start = legacySale(quick());
    let state = act(act(start, roll), pass);
    const base = landPrice(state, 3);
    let bids = 0;
    while (state.pending?.kind === "auction") {
      state = act(state, { type: "Bid" });
      bids++;
      if (bids > 10) throw new Error("Auction never closed");
    }
    expect(bids).toBe(4);
    expect(getProperty(state, 3)?.owner).not.toBeNull();
    const owner = getProperty(state, 3)?.owner as GameState["activeSeat"];
    expect(start.config.startingCash - getPlayer(state, owner).cash).toBe(
      Math.round(base * 1.1),
    );
  });
  it("gives an auction 10 seconds and leaves other decisions alone", () => {
    const config = { ...quick().config, decisionSeconds: 30 };
    expect(decisionWindow(config, "auction")).toBe(10_000);
    expect(decisionWindow(config, "buy")).toBe(30_000);
    expect(
      decisionWindow({ ...config, auctionRule: "classic" }, "auction"),
    ).toBe(30_000);
    expect(decisionWindow({ ...config, decisionSeconds: 10 }, "auction")).toBe(
      10_000,
    );
  });
  it("skips the sale when nobody else can pay the opening price", () => {
    const start = legacySale(quick());
    const poor = {
      ...start,
      players: start.players.map((p) =>
        p.seat === start.activeSeat ? p : { ...p, cash: 0 },
      ),
    };
    const state = act(act(poor, roll), pass);
    expect(state.pending?.kind).not.toBe("auction");
    expect(getProperty(state, 3)?.owner).toBeNull();
  });
  it("opens no sale when the room turned auctions off", () => {
    const state = act(act(quick({ auctions: false }), roll), pass);
    expect(state.pending?.kind).not.toBe("auction");
    expect(getProperty(state, 3)?.owner).toBeNull();
  });
  it("keeps the original sale for rooms without the quick rule", () => {
    const start = legacySale(game());
    const state = act(act(start, roll), pass);
    if (state.pending?.kind !== "auction") throw new Error("Missing sale");
    expect(state.pending.queue).toContain(start.activeSeat);
  });
});

describe("skill cards", () => {
  function cards(skills: number[], cash = 1_000_000) {
    const state = createGame(
      { ...DEFAULT_GAME_CONFIG, skillCards: true, timeLimitMinutes: null },
      skills.map((skill, i) => ({
        playerId: `p${i}`,
        name: `P${i}`,
        control: "human" as const,
        skill,
      })),
      7,
      { now: 0 },
    ).state;
    return {
      ...state,
      players: state.players.map((p) => ({ ...p, cash })),
    };
  }
  it("pays the soup seller 7% of cash on passing Start, capped", () => {
    const rich = cards([4, 0], 500_000);
    expect(skillBonus(rich, rich.players[0])).toBe(35_000);
    const very = cards([4, 0], 5_000_000);
    expect(skillBonus(very, very.players[0])).toBe(70_000);
    const poor = cards([4, 0], 100_000);
    expect(skillBonus(poor, poor.players[0])).toBe(7_000);
  });
  it("gives the spender a bigger Start bonus and the warden a small one", () => {
    const s = cards([6, 7]);
    expect(skillBonus(s, s.players[0])).toBe(55_000);
    expect(skillBonus(s, s.players[1])).toBe(15_000);
  });
  it("ignores the new cards in rooms without the card rule", () => {
    const old = { ...cards([4, 6]), config: { ...DEFAULT_GAME_CONFIG } };
    expect(skillBonus(old, old.players[0])).toBe(0);
    expect(skillRent(old, 0, 1, 100_000)).toBe(100_000);
  });
  it("adjusts rent between payer and owner", () => {
    const s = cards([0, 5, 6, 7]);
    // Plain payer, creditor owner: owner collects 8% extra.
    expect(skillRent(s, 0, 1, 100_000)).toBe(108_000);
    // Creditor pays 8% extra to a plain owner.
    expect(skillRent(s, 1, 0, 100_000)).toBe(108_000);
    // Spender pays 5% extra.
    expect(skillRent(s, 2, 0, 100_000)).toBe(105_000);
    // Warden pays 12% less, at most 30k less.
    expect(skillRent(s, 3, 0, 100_000)).toBe(88_000);
    expect(skillRent(s, 3, 0, 400_000)).toBe(370_000);
    // The effects stack: a warden paying a creditor.
    expect(skillRent(s, 3, 1, 100_000)).toBe(96_000);
  });
  it("rounds charges up and discounts down to whole units", () => {
    const s = cards([0, 5, 6, 7]);
    expect(skillRent(s, 2, 0, 1_005)).toBe(1_056);
    expect(skillRent(s, 3, 0, 1_005)).toBe(885);
  });
});

describe("skill actions", () => {
  function active(skills: number[], extra: Partial<GameConfig> = {}) {
    const state = createGame(
      {
        ...DEFAULT_GAME_CONFIG,
        skillCards: true,
        activeSkills: true,
        timeLimitMinutes: null,
        ...extra,
      },
      skills.map((skill, i) => ({
        playerId: `p${i}`,
        name: `P${i}`,
        control: "human" as const,
        skill,
      })),
      7,
      { now: 0 },
    ).state;
    // The first card goes to whoever rolls first, the rest follow in turn order.
    const order = [
      state.activeSeat,
      ...state.players.map((p) => p.seat).filter((x) => x !== state.activeSeat),
    ];
    return {
      ...state,
      players: state.players.map((p) => ({
        ...p,
        skill: skills[order.indexOf(p.seat)],
      })),
    };
  }
  const use = { type: "UseSkill" } as const;
  const cashOf = (state: GameState, seat: number) =>
    state.players.find((p) => p.seat === seat)?.cash ?? 0;
  function asSeat(state: GameState, seat: number) {
    // Make `seat` the one to roll without playing the turns before it.
    return {
      ...state,
      activeSeat: seat as GameState["activeSeat"],
      pending: state.pending
        ? { ...state.pending, seat: seat as GameState["activeSeat"] }
        : state.pending,
    } as GameState;
  }
  it("offers the skill only to its owner, in rooms with the rule", () => {
    const state = active([8, 0]);
    const first = state.activeSeat;
    expect(legalActions(state, first)).toContainEqual(use);
    const plain = active([0, 8]);
    expect(legalActions(plain, plain.activeSeat)).not.toContainEqual(use);
    const off = active([8, 0], { activeSkills: false });
    expect(legalActions(off, off.activeSeat)).not.toContainEqual(use);
  });
  it("lets the motorbike driver pay 20k for 2 extra steps, then rest", () => {
    const start = active([8, 0]);
    const seat = start.activeSeat;
    const before = getPlayer(start, seat);
    let state = act(start, use);
    expect(getPlayer(state, seat).cash).toBe(before.cash - 20_000);
    expect(getPlayer(state, seat).skillArmed).toBe(true);
    expect(getPlayer(state, seat).skillReadyRound).toBe(state.round + 4);
    expect(state.pending).toMatchObject({ kind: "roll", seat });
    expect(legalActions(state, seat)).not.toContainEqual(use);
    state = act(state, roll);
    const moved = getPlayer(state, seat).position;
    expect(moved).toBe(
      (before.position + 1 + 2 + 2) % getBoard(state.config).length,
    );
    expect(getPlayer(state, seat).skillArmed).toBeFalsy();
  });
  it("lets the drinker take 30k from the richest richer player", () => {
    const base = active([9, 0, 0]);
    const seat = base.activeSeat;
    const rich = base.players.find((p) => p.seat !== seat)?.seat ?? 0;
    const state = {
      ...base,
      players: base.players.map((p) =>
        p.seat === rich ? { ...p, cash: p.cash + 500_000 } : p,
      ),
    };
    const next = act(state, use);
    expect(cashOf(next, seat)).toBe(cashOf(state, seat) + 30_000);
    expect(cashOf(next, rich)).toBe(cashOf(state, rich) - 30_000);
    const poor = {
      ...state,
      players: state.players.map((p) =>
        p.seat === seat ? { ...p, cash: p.cash + 2_000_000 } : p,
      ),
    };
    expect(legalActions(poor, seat)).not.toContainEqual(use);
  });
  it("lets the gossip arm a half-rent shield, capped at 40k", () => {
    const state = act(active([10, 0]), use);
    const seat = state.pending?.seat as GameState["activeSeat"];
    expect(getPlayer(state, seat).skillArmed).toBe(true);
    expect(skillRentRelief(state, seat, 100_000)).toBe(60_000);
    expect(skillRentRelief(state, seat, 400_000)).toBe(360_000);
    expect(skillRentRelief(active([10, 0]), seat, 100_000)).toBe(100_000);
  });
  it("lets the matchmaker pay both herself and the next player 20k", () => {
    const start = active([11, 0, 0]);
    const seat = start.activeSeat;
    const next = start.turnOrder[(start.turnOrder.indexOf(seat) + 1) % 3];
    const state = act(start, use);
    expect(cashOf(state, seat)).toBe(cashOf(start, seat) + 20_000);
    expect(cashOf(state, next)).toBe(cashOf(start, next) + 20_000);
  });
  it("makes a card ready again after its rest rounds", () => {
    const used = act(active([8, 0]), use);
    const seat = used.pending?.seat as GameState["activeSeat"];
    const ready = getPlayer(used, seat).skillReadyRound ?? 0;
    const later = {
      ...used,
      round: ready,
      players: used.players.map((p) => ({ ...p, skillArmed: false })),
    };
    expect(legalActions(later, seat)).toContainEqual(use);
    expect(asSeat(later, seat).activeSeat).toBe(seat);
  });
});

describe("skill rent and rent cards", () => {
  /** The roller stands three tiles before a level-1 city of the other player. */
  function landing(
    skill: number,
    extra: Partial<GameState["players"][number]>,
  ) {
    const base = createGame(
      {
        ...DEFAULT_GAME_CONFIG,
        skillCards: true,
        activeSkills: true,
        timeLimitMinutes: null,
      },
      [skill, 0].map((s, i) => ({
        playerId: `p${i}`,
        name: `P${i}`,
        control: "human" as const,
        skill: s,
      })),
      7,
      { now: 0 },
    ).state;
    const payer = base.activeSeat;
    const owner = base.players.find((p) => p.seat !== payer)?.seat ?? 0;
    const target = getBoard(base.config).findIndex(
      (tile, i) => i >= 3 && tile.kind === "city",
    );
    const state: GameState = {
      ...base,
      players: base.players.map((p) => ({
        ...p,
        skill: p.seat === payer ? skill : 0,
        position: p.seat === payer ? target - 3 : p.position,
        ...(p.seat === payer ? extra : {}),
      })),
      properties: base.properties.map((p) =>
        p.tile === target ? { ...p, owner, level: 1 as const } : p,
      ),
    };
    return { state, payer, owner, target };
  }
  it("shows the rent with the payer's skill card before a Coupon halves it", () => {
    const {
      state: start,
      payer,
      owner,
      target,
    } = landing(5, {
      heldCards: ["Coupon"],
    });
    const plain = propertyRent(start, target);
    const shown = skillRent(start, payer, owner, plain);
    expect(shown).toBeGreaterThan(plain);
    let state = act(start, roll);
    expect(state.pending).toMatchObject({ kind: "rent-card", amount: shown });
    const before = getPlayer(state, payer).cash;
    state = act(state, { type: "UseRentCard", card: "Coupon" });
    expect(before - getPlayer(state, payer).cash).toBe(Math.ceil(shown / 2));
  });
  it("spends the gossip shield on the next rent it lands on", () => {
    const { state: start, payer, target } = landing(10, { skillArmed: true });
    const plain = propertyRent(start, target);
    const before = getPlayer(start, payer).cash;
    const state = act(start, roll);
    const paid = before - getPlayer(state, payer).cash;
    expect(paid).toBe(plain - Math.min(40_000, Math.floor(plain / 2)));
    expect(getPlayer(state, payer).skillArmed).toBe(false);
  });
});

describe("troll skill cards", () => {
  function trollSetup(
    skills: number[],
    trollScaleRule: "50-400" | "legacy" = "50-400",
  ) {
    return createGame(
      {
        ...DEFAULT_GAME_CONFIG,
        trollSkills: true,
        ...(trollScaleRule === "50-400" ? { trollScaleRule } : {}),
        timeLimitMinutes: null,
      },
      skills.map((skill, i) => ({
        playerId: `p${i}`,
        name: `P${i}`,
        control: "human" as const,
        skill,
      })),
      11,
      { now: 0 },
    ).state;
  }

  it("Ghost Offering charges one shared fee and is consumed once on rent", () => {
    const base = trollSetup([4, 4, 4, 4]);
    const seat = base.activeSeat,
      owner = base.turnOrder[1];
    const s = {
      ...base,
      players: base.players.map((p) =>
        p.seat === owner ? { ...p, properties: [3] } : p,
      ),
      properties: base.properties.map((p) =>
        p.tile === 3 ? { ...p, owner, level: 2 as const } : p,
      ),
    };
    const use = applyAction(s, seat, { type: "UseSkill" }, { now: 0 });
    if (!use.ok) throw Error(use.error.message);
    expect(use.events.filter((e) => e.type === "SkillUsed")).toHaveLength(1);
    const payments = use.events.filter((e) => e.type === "MoneyTransferred");
    expect(payments.map((e) => e.to).sort()).toEqual(
      base.turnOrder.filter((x) => x !== seat).sort(),
    );
    expect(getPlayer(s, seat).cash - getPlayer(use.state, seat).cash).toBe(
      30000,
    );
    expect(
      applyAction(use.state, seat, { type: "UseSkill" }, { now: 1 }).ok,
    ).toBe(false);
    const rent = propertyRent(use.state, 3);
    const roll = applyAction(
      use.state,
      seat,
      { type: "Roll" },
      { now: 2, dice: [1, 2] },
    );
    if (!roll.ok) throw Error(roll.error.message);
    expect(
      roll.events.filter((e) => e.type === "RentPaid").map((e) => e.amount),
    ).toEqual([skillRentRelief(use.state, seat, rent)]);
    expect(armedShield(roll.state, seat)).toBeNull();
    expect(skillRentRelief(roll.state, seat, rent)).toBe(rent);
  });
  it("runs all 12 troll cards and preserves cooldowns and money conservation", () => {
    for (let s = 0; s < 12; s++) {
      let state = trollSetup([s, 1, 2, 3]);
      if (s === 7) {
        const opp = state.turnOrder[1];
        const city = state.properties.find((p) => p.tile === 1);
        if (city) {
          state = {
            ...state,
            properties: state.properties.map((p) =>
              p.tile === 1 ? { ...p, owner: opp, level: 2 } : p,
            ),
          };
        }
      }
      const seat = state.activeSeat;
      const totalBefore =
        state.players.reduce((sum, p) => sum + p.cash, 0) + state.bankLedger;
      const res = applyAction(state, seat, { type: "UseSkill" }, { now: 0 });
      if (!res.ok) throw new Error(`UseSkill ${s} failed: ${res.error}`);
      const totalAfter =
        res.state.players.reduce((sum, p) => sum + p.cash, 0) +
        res.state.bankLedger;
      expect(totalAfter).toBe(totalBefore);
      expect(getPlayer(res.state, seat).skillReadyRound).toBeGreaterThan(
        state.round,
      );
    }
  });

  it("charges 30% rent when Gia ngheo (11) is armed and scales cash cards with table wealth", () => {
    let state = trollSetup([11, 0]);
    const payer = state.activeSeat;
    const owner = state.turnOrder.find((s) => s !== payer) ?? 1;
    state = {
      ...state,
      players: state.players.map((p) =>
        p.seat === payer ? { ...p, position: 0, skillArmed: true } : p,
      ),
      properties: state.properties.map((p) =>
        p.tile === 6 ? { ...p, owner, level: 3 } : p,
      ),
    };
    const plain = propertyRent(state, 6);
    const before = getPlayer(state, payer).cash;
    const res = applyAction(
      state,
      payer,
      { type: "Roll" },
      { now: 0, dice: [3, 3] },
    );
    if (!res.ok) throw new Error(`Roll failed: ${res.error}`);
    expect(before - getPlayer(res.state, payer).cash).toBe(
      Math.ceil((plain * 30) / 100),
    );
    expect(getPlayer(res.state, payer).skillArmed).toBe(false);

    // Rich 6M average table scales salt steal (30k -> 90k).
    const rich = {
      ...trollSetup([0, 1]),
      players: trollSetup([0, 1]).players.map((p) => ({
        ...p,
        cash: 6_000_000,
      })),
    };
    const seat = rich.activeSeat;
    const stolen = applyAction(rich, seat, { type: "UseSkill" }, { now: 0 });
    if (!stolen.ok) throw new Error(`UseSkill failed: ${stolen.error}`);
    expect(getPlayer(stolen.state, seat).cash).toBe(6_090_000);
  });

  it("lets Asking for Vibes (10) use and spend a copied rent shield", () => {
    for (const [copied, expected] of [
      [4, 50_000],
      [11, 30_000],
    ] as const) {
      for (const fixed of [true, false]) {
        const base = trollSetup([10, copied]);
        const start = {
          ...base,
          config: {
            ...base.config,
            ...(fixed ? { copiedShields: true } : {}),
          },
        };
        const payer = start.players.find((p) => p.skill === 10)?.seat ?? 0;
        const owner: Seat = payer === 0 ? 1 : 0;
        const ready = start.activeSeat === payer;
        if (!ready) throw new Error("Expected the copier to start");
        const used = applyAction(
          start,
          payer,
          { type: "UseSkill" },
          { now: 0 },
        );
        if (!used.ok) throw new Error(String(used.error));
        expect(used.events).toContainEqual(
          expect.objectContaining({ type: "SkillUsed", skill: 10, copied }),
        );
        expect(armedShield(used.state, payer)).toBe(fixed ? copied : null);
        expect(skillRentRelief(used.state, payer, 100_000)).toBe(
          fixed ? expected : 100_000,
        );
        const rented = {
          ...used.state,
          players: used.state.players.map((p) =>
            p.seat === payer ? { ...p, position: 0 } : p,
          ),
          properties: used.state.properties.map((p) =>
            p.tile === 6 ? { ...p, owner, level: 3 as const } : p,
          ),
        };
        const paid = applyAction(
          rented,
          payer,
          { type: "Roll" },
          { now: 0, dice: [3, 3] },
        );
        if (!paid.ok) throw new Error(String(paid.error));
        expect(getPlayer(paid.state, payer).skillArmed).toBe(!fixed);
        // The spent card comes back once its rest ends.
        const later = { ...paid.state, round: 99 };
        expect(skillUsable(later, payer)).toBe(fixed);
      }
    }
  });

  it("records who caused a penalty and forgets it once it is served", () => {
    const state = trollSetup([9, 0]);
    const seat = state.activeSeat;
    const other = state.turnOrder.find((s) => s !== seat) ?? 1;
    const caster = {
      ...state,
      players: state.players.map((p) => ({
        ...p,
        skill: p.seat === seat ? 9 : 0,
      })),
    };
    const used = applyAction(caster, seat, { type: "UseSkill" }, { now: 0 });
    if (!used.ok) throw new Error(String(used.error));
    expect(getPlayer(used.state, other)).toMatchObject({
      skipNextTurn: true,
      skipNextTurnBy: seat,
    });
    const cleared = applyEvent(used.state, {
      type: "PlayerDebuffed",
      seat: other,
      skipNextTurn: false,
    });
    expect(getPlayer(cleared, other).skipNextTurnBy).toBeUndefined();
  });

  it("clamps table wealth multiplier at 0.5x, 1x, and 4x and keeps old saves at 1x min", () => {
    const base = trollSetup([0, 1]);
    const setAvg = (cash: number, rule: "50-400" | "legacy" = "50-400") => ({
      ...trollSetup([0, 1], rule),
      players: base.players.map((p) => ({ ...p, cash })),
    });
    expect(trollScalePercent(setAvg(500_000, "50-400"))).toBe(50);
    expect(trollScalePercent(setAvg(2_000_000, "50-400"))).toBe(100);
    expect(trollScalePercent(setAvg(10_000_000, "50-400"))).toBe(400);
    // Saved version 21 without trollScaleRule keeps 100% floor.
    expect(trollScalePercent(setAvg(500_000, "legacy"))).toBe(100);
  });

  it("scales all cash troll cards and charges richest opponent on Shipper (3)", () => {
    // 0.5x table (1M avg cash -> 50%)
    const half = (skills: number[]) => ({
      ...trollSetup(skills),
      players: trollSetup(skills).players.map((p) => ({
        ...p,
        cash: 1_000_000,
      })),
    });
    // Card 0: 30k * 0.5 = 15k
    const s0 = half([0, 1]);
    const r0 = applyAction(s0, s0.activeSeat, { type: "UseSkill" }, { now: 0 });
    if (!r0.ok) throw new Error("Card 0 failed");
    expect(getPlayer(r0.state, s0.activeSeat).cash).toBe(1_015_000);

    // Card 1: 20k * 0.5 = 10k per opponent
    const s1 = half([1, 0, 2]);
    const r1 = applyAction(s1, s1.activeSeat, { type: "UseSkill" }, { now: 0 });
    if (!r1.ok) throw new Error("Card 1 failed");
    expect(getPlayer(r1.state, s1.activeSeat).cash).toBe(1_020_000);

    // Card 3 (Shipper): user is richest (10M), opponents have 6M and 2M -> drains 6M opponent (avg 6M => 3x => 120k)!
    const base3 = trollSetup([3, 0, 1]);
    const s3 = {
      ...base3,
      players: base3.players.map((p, i) => ({
        ...p,
        cash: i === 0 ? 10_000_000 : i === 1 ? 6_000_000 : 2_000_000,
      })),
    };
    const r3 = applyAction(s3, s3.activeSeat, { type: "UseSkill" }, { now: 0 });
    if (!r3.ok) throw new Error("Card 3 failed");
    // avg = (10M + 6M + 2M)/3 = 6M -> 300% -> 40k * 3 = 120k drained from richest opponent (seat 1)
    expect(getPlayer(r3.state, s3.turnOrder[1]).cash).toBe(5_880_000);
    expect(getPlayer(r3.state, s3.activeSeat).cash).toBe(10_000_000);

    // Card 4 (Cung co hon): 4x table (8M avg) -> scatter 120k, cap 240k at rent time
    const s4 = {
      ...trollSetup([4, 0]),
      players: trollSetup([4, 0]).players.map((p) => ({
        ...p,
        cash: 8_000_000,
      })),
    };
    const r4 = applyAction(s4, s4.activeSeat, { type: "UseSkill" }, { now: 0 });
    if (!r4.ok) throw new Error("Card 4 failed");
    expect(getPlayer(r4.state, s4.activeSeat).cash).toBe(7_880_000);
    expect(getPlayer(r4.state, s4.activeSeat).skillArmed).toBe(true);
    expect(skillRentRelief(r4.state, s4.activeSeat, 600_000)).toBe(360_000);
  });

  describe("aimed cards", () => {
    const aimed = (skills: number[], edit?: (s: GameState) => GameState) => {
      const base = trollSetup(skills);
      const state: GameState = {
        ...base,
        config: { ...base.config, copiedShields: true, skillTargets: true },
      };
      return edit ? edit(state) : state;
    };
    const edit = (
      state: GameState,
      change: (seat: Seat) => Partial<GameState["players"][number]>,
    ): GameState => ({
      ...state,
      players: state.players.map((p) => ({ ...p, ...change(p.seat) })),
    });
    const others = (state: GameState) =>
      state.turnOrder.filter((s) => s !== state.activeSeat);

    it.each([12, 13, 14])(
      "checks target protection, cooldown and balance for prank %i",
      (card) => {
        const base = aimed([card, card, card]);
        const seat = base.activeSeat;
        const [target, other] = others(base);
        const s = edit(
          { ...base, config: { ...base.config, housePranks: true } },
          (id) => ({ cash: id === target ? 2200000 : 2000000 }),
        );
        expect(skillTargets(base, seat)).toEqual([]);
        expect(skillTargets(s, seat)).toContain(target);
        if (card === 12) expect(skillTargets(s, seat)).not.toContain(other);
        const res = applyAction(
          s,
          seat,
          { type: "UseSkill", target },
          { now: 1 },
        );
        if (!res.ok) throw Error(res.error.message);
        const st = res.state;
        expect(getPlayer(st, seat).skillReadyRound).toBe(
          st.round + (card === 13 ? 5 : 4),
        );
        expect(getPlayer(st, seat).cash + getPlayer(st, target).cash).toBe(
          4200000,
        );
        expect(Math.abs(getPlayer(st, seat).cash - 2000000)).toBe(
          card === 12 ? 25000 : card === 13 ? 30000 : 0,
        );
        expect(
          skillTargets({ ...st, round: st.round + 1 }, other, 13),
        ).not.toContain(target);
        expect(
          skillTargets({ ...st, round: st.round + 2 }, other, 13),
        ).toContain(target);
        if (card === 14) {
          expect(
            skillTargets({ ...st, round: st.round + 2 }, other, 5),
          ).not.toContain(target);
          const roll = applyAction(
            {
              ...st,
              activeSeat: target,
              pending: { kind: "roll", seat: target, deadline: 99999 },
            },
            target,
            { type: "Roll" },
            { now: 2, dice: [1, 2] },
          );
          if (!roll.ok) throw Error(roll.error.message);
          expect(roll.events).toContainEqual(
            expect.objectContaining({
              type: "PlayerMoved",
              seat: target,
              steps: 4,
            }),
          );
          expect(getPlayer(roll.state, target).rollPenalty).toBe(0);
        }
      },
    );
    it("offers one move per opponent and rejects a missing or wrong target", () => {
      for (const card of [0, 5, 6, 8, 9]) {
        const caster = aimed([card, 1, 2, 3], (s) =>
          edit(s, (seat) => ({
            skill: seat === s.activeSeat ? card : 1,
            position: seat * 3,
          })),
        );
        const seat = caster.activeSeat;
        expect(skillTargets(caster, seat)).toEqual(others(caster));
        expect(
          legalActions(caster, seat).filter((a) => a.type === "UseSkill"),
        ).toEqual(
          others(caster).map((target) => ({ type: "UseSkill", target })),
        );
        for (const target of [undefined, seat, 7 as Seat]) {
          const action: Action =
            target === undefined
              ? { type: "UseSkill" }
              : { type: "UseSkill", target };
          expect(applyAction(caster, seat, action, { now: 0 }).ok).toBe(false);
        }
      }
    });

    it("hits exactly the chosen player and replays to the same state", () => {
      for (const card of [0, 5, 6, 8, 9]) {
        const caster = aimed([card, 1, 2, 3], (s) =>
          edit(s, (seat) => ({
            skill: seat === s.activeSeat ? card : 1,
            position: seat * 3,
          })),
        );
        const seat = caster.activeSeat;
        for (const target of others(caster)) {
          const used = applyAction(
            caster,
            seat,
            { type: "UseSkill", target },
            { now: 0 },
          );
          if (!used.ok) throw new Error(String(used.error));
          for (const other of others(caster)) {
            const before = getPlayer(caster, other);
            const after = getPlayer(used.state, other);
            const hit =
              after.cash < before.cash ||
              after.position !== before.position ||
              (after.rollPenalty ?? 0) > 0 ||
              after.buySurcharge === true ||
              after.skipNextTurn === true;
            expect(hit).toBe(other === target);
          }
          expect(
            toPublic(used.events.reduce(applyEvent, caster) as GameState),
          ).toEqual(toPublic(used.state));
        }
      }
    });

    it("leaves out players the card cannot affect", () => {
      const blocked: Record<number, Partial<GameState["players"][number]>> = {
        0: { cash: 0 },
        5: { rollPenalty: 3 },
        6: { position: 5 },
        8: { buySurcharge: true },
        9: { skipNextTurn: true },
      };
      for (const [card, change] of Object.entries(blocked)) {
        const base = aimed([0, 1, 2]);
        const [first, second] = others(base);
        const state = edit(base, (seat) => ({
          skill: Number(card),
          position: seat === base.activeSeat ? 5 : 8,
          ...(seat === first ? change : {}),
        }));
        expect(skillTargets(state, state.activeSeat)).toEqual([second]);
        const none = edit(state, (seat) =>
          seat === state.activeSeat ? {} : { position: 8, ...change },
        );
        expect(skillTargets(none, none.activeSeat)).toEqual([]);
        expect(skillUsable(none, none.activeSeat)).toBe(false);
        expect(
          legalActions(none, none.activeSeat).some(
            (a) => a.type === "UseSkill",
          ),
        ).toBe(false);
      }
    });

    it("protects a player for a while after Mom's Calling (9) skips them", () => {
      const state = aimed([0, 1, 2], (s) => edit(s, () => ({ skill: 9 })));
      const [first, second] = others(state);
      const used = applyAction(
        state,
        state.activeSeat,
        { type: "UseSkill", target: first },
        { now: 0 },
      );
      if (!used.ok) throw new Error(String(used.error));
      const until = getPlayer(used.state, first).skipSafeUntil ?? 0;
      expect(until).toBeGreaterThan(state.round);
      const served = edit(used.state, () => ({
        skipNextTurn: false,
        skillReadyRound: 0,
      }));
      expect(skillTargets(served, served.activeSeat)).toEqual([second]);
      expect(
        skillTargets({ ...served, round: until }, served.activeSeat),
      ).toEqual([first, second]);
    });

    it("draws Lottery Ticket (2) from the server's fresh entropy", () => {
      const state = aimed([2, 1], (s) => edit(s, () => ({ skill: 2 })));
      const before = getPlayer(state, state.activeSeat).cash;
      const play = (entropy: number) => {
        const used = applyAction(
          state,
          state.activeSeat,
          { type: "UseSkill" },
          { now: 0, chanceEntropy: [entropy] },
        );
        if (!used.ok) throw new Error(String(used.error));
        return getPlayer(used.state, state.activeSeat).cash - before;
      };
      expect(play(0)).toBeGreaterThan(0);
      expect(play(1)).toBeLessThan(0);
    });

    it("keeps the automatic pick in matches that started before", () => {
      const state = trollSetup([9, 0, 1]);
      const seat = state.activeSeat;
      const caster = edit(state, () => ({ skill: 9 }));
      expect(skillTargets(caster, seat)).toBeNull();
      expect(
        applyAction(
          caster,
          seat,
          { type: "UseSkill", target: others(caster)[1] },
          { now: 0 },
        ).ok,
      ).toBe(false);
      const used = applyAction(caster, seat, { type: "UseSkill" }, { now: 0 });
      if (!used.ok) throw new Error(String(used.error));
      expect(getPlayer(used.state, others(caster)[0]).skipNextTurn).toBe(true);
      expect(
        getPlayer(used.state, others(caster)[0]).skipSafeUntil,
      ).toBeUndefined();
    });

    it("lets server players aim at the richest opponent", () => {
      const base = aimed([0, 1, 2]);
      const rich = others(base)[1];
      for (const card of [0, 5, 8, 9]) {
        const state = edit(base, (seat) => ({
          skill: card,
          cash: seat === rich ? 5_000_000 : 1_000_000,
        }));
        const move = botAction(state, state.activeSeat);
        if (move?.type === "UseSkill") expect(move.target).toBe(rich);
        else expect(card).not.toBe(0);
      }
    });
  });

  describe("trollChance cards", () => {
    const chanceTile = () => {
      const tile = getBoard(DEFAULT_GAME_CONFIG).find(
        (t) => t.kind === "chance",
      );
      if (!tile) throw new Error("Missing chance tile");
      return tile.index;
    };

    it("deals Crush Replied from the actual shuffled room deck and grants another roll", () => {
      const base = createGame(
        {
          ...DEFAULT_GAME_CONFIG,
          marketEvents: true,
          trollChance: true,
          taiXiuTile: true,
        },
        [
          { playerId: "a", name: "An", control: "human" },
          { playerId: "b", name: "Bình", control: "human" },
        ],
        7,
        { now: 0 },
      ).state;
      expect([...base.deck].sort()).toEqual(chanceDeck(base.config).sort());
      const index = base.deck.indexOf("Crush Replied");
      expect(index).toBeGreaterThanOrEqual(0);
      const next = act(position(base, chanceTile() - 3), roll, [index]);
      expect(next.discard).toContain("Crush Replied");
      expect(next.deck).not.toContain("Crush Replied");
      expect(next.pending).toMatchObject({
        kind: "roll",
        seat: base.activeSeat,
      });
    });
    const drawCard = (
      card:
        | (typeof CHOICE_CARDS)[number]
        | (typeof TROLL_CHANCE_CARDS)[number]
        | (typeof HOUSE_PRANKS)[number],
      overrides?: (state: GameState) => GameState,
    ) => {
      const base = createGame(
        {
          ...DEFAULT_GAME_CONFIG,
          gameId: "troll-chance-test",
          trollChance: true,
        },
        [
          { playerId: "p0", name: "P0", control: "human" },
          { playerId: "p1", name: "P1", control: "human" },
          { playerId: "p2", name: "P2", control: "human" },
          { playerId: "p3", name: "P3", control: "human" },
        ],
        1,
        { now: 0 },
      ).state;
      const target = chanceTile();
      let seeded: GameState = {
        ...base,
        deck: [card, ...base.deck],
        players: base.players.map((p) =>
          p.seat === base.activeSeat ? { ...p, position: target - 3 } : p,
        ),
      };
      if (overrides) seeded = overrides(seeded);
      const res = applyAction(
        seeded,
        seeded.activeSeat,
        { type: "Roll" },
        { now: 1, dice: [1, 2] },
      );
      if (!res.ok)
        throw new Error(`Roll failed for ${card}: ${res.error.message}`);
      return { ...res, drawer: seeded.activeSeat, before: seeded };
    };

    const totalMoney = (state: GameState) =>
      state.players.reduce((s, p) => s + p.cash, 0) + state.bankLedger;

    it("includes all 20 troll Chance cards only when trollChance is true", () => {
      const withTroll = chanceDeck({
        chanceRule: "reworked",
        trollChance: true,
      });
      const withoutTroll = chanceDeck({ chanceRule: "reworked" });
      for (const card of TROLL_CHANCE_CARDS) {
        expect(withTroll).toContain(card);
        expect(withoutTroll).not.toContain(card);
      }
      expect(withoutTroll.length).toBe(36);
      expect(withTroll.length).toBe(56);
    });

    it("preserves old decks and adds house and choice cards for new games", () => {
      const config = {
        ...DEFAULT_GAME_CONFIG,
        trollChance: true,
        housePranks: true,
      };
      const base = createGame(
        config,
        [
          { playerId: "a", name: "An", control: "human" },
          { playerId: "b", name: "Bao", control: "human" },
        ],
        7,
        { now: 0 },
      ).state;
      for (const card of [...HOUSE_PRANKS, ...CHOICE_CARDS]) {
        expect(base.deck.filter((c) => c === card)).toHaveLength(1);
        expect(chanceDeck({ ...config, housePranks: undefined })).not.toContain(
          card,
        );
      }
    });
    for (const card of CHOICE_CARDS) {
      it(
        card + " accepts only valid choices and resolves the selected tile",
        () => {
          const { state, drawer, before } = drawCard(card, (s) => {
            const owner =
              card === "Dog Chase" || card === "Cash on Delivery"
                ? s.turnOrder[1]
                : s.activeSeat;
            return {
              ...s,
              players: s.players.map((p) =>
                p.seat === owner ? { ...p, properties: [1, 3] } : p,
              ),
              properties: s.properties.map((p) =>
                [1, 3].includes(p.tile)
                  ? { ...p, owner, level: 2 as const }
                  : p,
              ),
            };
          });
          expect(state.pending).toMatchObject({ kind: "card-target", card });
          const target = card === "Land Tour" ? 2 : 3;
          const choose = (tile: number) =>
            applyAction(
              state,
              drawer,
              { type: "ChooseTarget", tile },
              { now: 2 },
            );
          expect(choose(card === "Land Tour" ? 1 : 2).ok).toBe(false);
          const result = choose(target);
          if (!result.ok) throw Error(result.error.message);
          const other = state.turnOrder[1];
          if (card === "Raise Road")
            expect(getProperty(result.state, 3)?.roadblock).toBe(true);
          if (card === "Land Tour")
            expect(result.state.pending).toMatchObject({
              kind: "buy",
              tile: 2,
            });
          if (card === "Film Crew")
            expect(result.events).toContainEqual(
              expect.objectContaining({
                type: "MoneyTransferred",
                amount: 110000,
                to: drawer,
              }),
            );
          if (card === "Cash on Delivery")
            expect(result.events).toContainEqual(
              expect.objectContaining({
                type: "MoneyTransferred",
                amount: 60000,
                to: drawer,
                from: other,
              }),
            );
          if (card === "Dog Chase")
            expect(result.events).toContainEqual(
              expect.objectContaining({
                type: "PlayerMoved",
                seat: other,
                steps: -3,
              }),
            );
          expect(totalMoney(result.state)).toBe(totalMoney(before));
        },
      );
    }
    it.each([0, 2])(
      "stops before the barrier from %i and pays rent only after moving",
      (position) => {
        const { before: s, drawer } = drawCard("Raise Road");
        const other = s.turnOrder[1];
        const state = {
          ...s,
          players: s.players.map((p) =>
            p.seat === drawer
              ? { ...p, position }
              : p.seat === other
                ? { ...p, properties: [2, 3] }
                : p,
          ),
          properties: s.properties.map((p) =>
            p.tile === 2
              ? { ...p, owner: other }
              : p.tile === 3
                ? { ...p, owner: other, roadblock: true as const }
                : p,
          ),
        };
        const result = applyAction(
          state,
          drawer,
          { type: "Roll" },
          { now: 1, dice: [1, 3] },
        );
        if (!result.ok) throw Error(result.error.message);
        expect(getPlayer(result.state, drawer).position).toBe(2);
        expect(getProperty(result.state, 3)?.roadblock).toBeUndefined();
        expect(getProperty(result.state, 3)?.owner).toBe(other);
        expect(
          result.events.filter((e) => e.type === "RentPaid").map((e) => e.tile),
        ).toEqual(position === 0 ? [2] : []);
      },
    );
    for (const card of HOUSE_PRANKS) {
      it(card + " pays the drawer instead if no city qualifies", () => {
        const { events, drawer } = drawCard(card);
        expect(events).toContainEqual(
          expect.objectContaining({
            type: "MoneyTransferred",
            to: drawer,
            reason: card,
            amount: 50000,
          }),
        );
      });
      it(card + " changes one eligible city and conserves money", () => {
        const { state, events, drawer, before } = drawCard(card, (s) => {
          const seat = card === "Wrong Address" ? s.turnOrder[1] : s.activeSeat;
          return {
            ...s,
            players: s.players.map((p) =>
              p.seat === seat ? { ...p, laps: 1, properties: [1, 3] } : p,
            ),
            properties: s.properties.map((p) =>
              p.tile === 1 || p.tile === 3
                ? {
                    ...p,
                    owner: seat,
                    level: p.tile === 1 ? (2 as const) : (0 as const),
                  }
                : p,
            ),
          };
        });
        const sale = card === "Bubble Tea Roof";
        expect(events).toContainEqual(
          expect.objectContaining({
            type: sale ? "PropertyDowngraded" : "PropertyUpgraded",
            tile: sale ? 1 : 3,
            level: 1,
          }),
        );
        expect(getProperty(state, sale ? 1 : 3)?.level).toBe(1);
        expect(getProperty(state, 3)?.owner).toBe(
          card === "Wrong Address" ? state.turnOrder[1] : drawer,
        );
        if (sale)
          expect(events).toContainEqual(
            expect.objectContaining({
              type: "MoneyTransferred",
              amount: 120000,
              to: drawer,
            }),
          );
        expect(totalMoney(state)).toBe(totalMoney(before));
      });
    }
    it("resolves cash, movement, and status troll Chance cards with money conservation", () => {
      // Milk Tea Mistake: -60k
      const milk = drawCard("Milk Tea Mistake");
      expect(getPlayer(milk.state, milk.drawer).cash).toBe(
        DEFAULT_GAME_CONFIG.startingCash - 60_000,
      );
      expect(totalMoney(milk.state)).toBe(
        totalMoney(drawCard("Found Wallet").state),
      );

      // Unread Terms: -5% cash
      const terms = drawCard("Unread Terms");
      expect(getPlayer(terms.state, terms.drawer).cash).toBe(
        DEFAULT_GAME_CONFIG.startingCash -
          Math.ceil((DEFAULT_GAME_CONFIG.startingCash * 5) / 100),
      );

      // Wrong Restroom: -5 spaces from chance tile
      const restroom = drawCard("Wrong Restroom");
      expect(getPlayer(restroom.state, restroom.drawer).position).toBe(
        chanceTile() - 5,
      );

      // Dawn Karaoke: drawer stays put while all others move -2 spaces
      const karaoke = drawCard("Dawn Karaoke");
      for (const p of karaoke.state.players)
        expect(p.position).toBe(
          p.seat === karaoke.drawer
            ? chanceTile()
            : getBoard(DEFAULT_GAME_CONFIG).length - 2,
        );

      // Neighbor's Kid: richest pays poorest 80k regardless of drawer
      const neighbor = drawCard("Neighbor's Kid", (s) => ({
        ...s,
        players: s.players.map((p) =>
          p.seat === 0
            ? { ...p, cash: 900_000 }
            : p.seat === 1
              ? { ...p, cash: 100_000 }
              : { ...p, cash: 500_000 },
        ),
      }));
      expect(getPlayer(neighbor.state, 0).cash).toBe(820_000);
      expect(getPlayer(neighbor.state, 1).cash).toBe(180_000);
      expect(getPlayer(neighbor.state, 2).cash).toBe(500_000);
      expect(getPlayer(neighbor.state, 3).cash).toBe(500_000);

      // Fake Robin Hood: top 3 richest each pay poorest up to 30k
      const robin = drawCard("Fake Robin Hood", (s) => ({
        ...s,
        players: s.players.map((p) =>
          p.seat === 0
            ? { ...p, cash: 1_000_000 }
            : p.seat === 1
              ? { ...p, cash: 800_000 }
              : p.seat === 2
                ? { ...p, cash: 20_000 }
                : { ...p, cash: 10_000 },
        ),
      }));
      expect(getPlayer(robin.state, 0).cash).toBe(970_000);
      expect(getPlayer(robin.state, 1).cash).toBe(770_000);
      expect(getPlayer(robin.state, 2).cash).toBe(0);
      expect(getPlayer(robin.state, 3).cash).toBe(90_000);

      // Hood Lottery: total cash preserved across table
      const lottery = drawCard("Hood Lottery");
      const sumBefore = 4 * DEFAULT_GAME_CONFIG.startingCash;
      const sumAfter = lottery.state.players.reduce((s, p) => s + p.cash, 0);
      expect(sumAfter).toBe(sumBefore);

      // Blackout Hood: silences all owned properties (drawer + opponent), cities earn 0 while resorts keep rent
      const boardForBlackout = getBoard(DEFAULT_GAME_CONFIG);
      const cityTile = boardForBlackout.find((t) => t.kind === "city");
      const resortTile = boardForBlackout.find((t) => t.kind === "resort");
      if (!cityTile || !resortTile) throw new Error("Missing city or resort");
      const blackout = drawCard("Blackout Hood", (s) => ({
        ...s,
        properties: s.properties.map((p) =>
          p.tile === cityTile.index
            ? { ...p, owner: s.activeSeat, level: 1 }
            : p.tile === resortTile.index
              ? { ...p, owner: s.turnOrder[1], level: 1 }
              : p,
        ),
      }));
      expect(
        blackout.state.properties.find((p) => p.tile === cityTile.index)
          ?.silencedUntilRound,
      ).toBe(blackout.state.round + 1);
      expect(
        blackout.state.properties.find((p) => p.tile === resortTile.index)
          ?.silencedUntilRound,
      ).toBe(blackout.state.round + 1);
      expect(propertyRent(blackout.state, cityTile.index)).toBe(0);
      expect(propertyRent(blackout.state, resortTile.index)).toBeGreaterThan(0);

      // Village Wedding: everyone moves to tile 0 with no salary
      const wedding = drawCard("Village Wedding", (s) => ({
        ...s,
        players: s.players.map((p) =>
          p.seat === s.activeSeat ? p : { ...p, position: 10 },
        ),
      }));
      for (const p of wedding.state.players) {
        expect(p.position).toBe(0);
        expect(p.cash).toBe(DEFAULT_GAME_CONFIG.startingCash);
      }

      // Wedding Crasher: free next rent
      const crasher = drawCard("Wedding Crasher");
      const crasherPlayer = getPlayer(crasher.state, crasher.drawer);
      expect(crasherPlayer.freeNextRent).toBe(true);
      expect(skillRentRelief(crasher.state, crasherPlayer.seat, 500_000)).toBe(
        0,
      );

      // Scrap Sale: 20k per building level
      const scrap = drawCard("Scrap Sale", (s) => ({
        ...s,
        properties: s.properties.map((p, idx) =>
          idx === 0 ? { ...p, owner: s.activeSeat, level: 3 } : p,
        ),
      }));
      expect(getPlayer(scrap.state, scrap.drawer).cash).toBe(
        DEFAULT_GAME_CONFIG.startingCash + 60_000,
      );

      // Fortune Teller: allows choosing roll total 2..12 on next Roll
      const fortune = drawCard("Fortune Teller");
      const ftSeat = fortune.drawer;
      expect(getPlayer(fortune.state, ftSeat).chosenRoll).toBe(true);
      // Roll with chosenTotal = 11
      const rolled = applyAction(
        {
          ...fortune.state,
          pending: { kind: "roll", seat: ftSeat, deadline: 999999 },
          phase: "roll",
        },
        ftSeat,
        { type: "Roll", chosenTotal: 11 },
        { now: 2 },
      );
      if (!rolled.ok) throw new Error("Chosen roll failed");
      expect(
        (rolled.state.lastRoll?.dice[0] ?? 0) +
          (rolled.state.lastRoll?.dice[1] ?? 0),
      ).toBe(11);
      expect(getPlayer(rolled.state, ftSeat).chosenRoll).toBe(false);
    });
  });

  describe("effect countdown helpers", () => {
    it("computes powerCutRemaining across silenced, round power-cut, lap power-cut, and precedence", () => {
      const base = game(true, 2);
      const seat = base.activeSeat;
      const baseState = {
        ...base,
        config: { ...base.config, roundPowerCut: true },
        round: 3,
        players: base.players.map((p) =>
          p.seat === seat ? { ...p, laps: 1 } : p,
        ),
      };
      const baseProp = baseState.properties[0];
      if (!baseProp) throw new Error("Missing property");

      // Silenced only
      expect(
        powerCutRemaining(baseState, {
          ...baseProp,
          owner: seat,
          silencedUntilRound: 5,
        }),
      ).toEqual({ unit: "round", remaining: 2, reason: "silenced" });

      // Round power-cut with roundPowerCut enabled exposes lapRemaining too
      expect(
        powerCutRemaining(baseState, {
          ...baseProp,
          owner: seat,
          powerCutUntilRound: 6,
          powerCutUntilLap: 5,
        }),
      ).toEqual({
        unit: "round",
        remaining: 3,
        lapRemaining: 4,
        reason: "power-cut",
      });
      const roundOnlyCutProp = {
        ...baseProp,
        owner: seat,
        powerCutUntilRound: 6,
      };
      expect(powerCutActive(baseState, roundOnlyCutProp)).toBe(true);
      expect(powerCutRemaining(baseState, roundOnlyCutProp)).toEqual({
        unit: "round",
        remaining: 3,
        reason: "power-cut",
      });

      // Lap-based power-cut when roundPowerCut is disabled
      const lapState = {
        ...baseState,
        config: { ...baseState.config, roundPowerCut: false },
      };
      expect(
        powerCutRemaining(lapState, {
          ...baseProp,
          owner: seat,
          powerCutUntilLap: 4,
        }),
      ).toEqual({ unit: "lap", remaining: 3, reason: "power-cut" });

      // Both silenced and round power-cut active: longer remaining wins (tie favors silenced)
      expect(
        powerCutRemaining(baseState, {
          ...baseProp,
          owner: seat,
          silencedUntilRound: 5,
          powerCutUntilRound: 7,
          powerCutUntilLap: 5,
        }),
      ).toEqual({
        unit: "round",
        remaining: 4,
        lapRemaining: 4,
        reason: "power-cut",
      });
      expect(
        powerCutRemaining(baseState, {
          ...baseProp,
          owner: seat,
          silencedUntilRound: 8,
          powerCutUntilRound: 6,
          powerCutUntilLap: 5,
        }),
      ).toEqual({ unit: "round", remaining: 5, reason: "silenced" });
      expect(
        powerCutRemaining(baseState, {
          ...baseProp,
          owner: seat,
          silencedUntilRound: 6,
          powerCutUntilRound: 6,
          powerCutUntilLap: 5,
        }),
      ).toEqual({ unit: "round", remaining: 3, reason: "silenced" });

      // Silenced active alongside lap-based power-cut: silenced wins
      expect(
        powerCutRemaining(lapState, {
          ...baseProp,
          owner: seat,
          silencedUntilRound: 4,
          powerCutUntilLap: 5,
        }),
      ).toEqual({ unit: "round", remaining: 1, reason: "silenced" });

      // Cleared when owner completes laps or property has no owner
      expect(
        powerCutRemaining(baseState, {
          ...baseProp,
          owner: seat,
          powerCutUntilRound: 6,
          powerCutUntilLap: 1,
        }),
      ).toBeNull();
      expect(
        powerCutRemaining(baseState, {
          ...baseProp,
          owner: null,
          powerCutUntilRound: 6,
          powerCutUntilLap: 5,
        }),
      ).toBeNull();

      // Null when expired
      expect(
        powerCutRemaining(baseState, {
          ...baseProp,
          owner: seat,
          silencedUntilRound: 3,
          powerCutUntilRound: 3,
          powerCutUntilLap: 1,
        }),
      ).toBeNull();
    });

    it("computes worldEventTurnsRemaining for inactive, finished, and active states", () => {
      const base = game(true, 4);
      const event = { kind: "boom" as const, tiles: [], transfers: [] };
      expect(
        worldEventTurnsRemaining({ ...base, worldEvent: null }),
      ).toBeNull();
      expect(
        worldEventTurnsRemaining({
          ...base,
          status: "finished",
          worldEvent: event,
        }),
      ).toBeNull();

      const seats = base.turnOrder;
      const withBankrupt = {
        ...base,
        status: "active" as const,
        worldEvent: event,
        roundSeatsRemaining: [seats[0], seats[1], seats[2]],
        players: base.players.map((p) =>
          p.seat === seats[1] ? { ...p, bankrupt: true } : p,
        ),
      };
      expect(worldEventTurnsRemaining(withBankrupt)).toBe(2);

      expect(
        worldEventTurnsRemaining({
          ...withBankrupt,
          roundSeatsRemaining: [],
        }),
      ).toBe(1);
    });

    it("computes islandTurnsRemaining for active, free, and bankrupt players", () => {
      const base = game(true, 2);
      const player = base.players[0];
      expect(islandTurnsRemaining(base, player)).toBeNull();
      expect(
        islandTurnsRemaining(base, {
          ...player,
          onIsland: true,
          bankrupt: true,
          islandTurns: 1,
        }),
      ).toBeNull();
      expect(
        islandTurnsRemaining(base, {
          ...player,
          onIsland: true,
          islandTurns: 0,
        }),
      ).toBe(3);
      expect(
        islandTurnsRemaining(base, {
          ...player,
          onIsland: true,
          islandTurns: 2,
        }),
      ).toBe(1);
      expect(
        islandTurnsRemaining(base, {
          ...player,
          onIsland: true,
          islandTurns: 4,
        }),
      ).toBe(0);
    });

    it("computes skillCooldownRemaining when ready, undefined, or cooling down", () => {
      const base = { ...game(true, 2), round: 5 };
      const player = base.players[0];
      expect(
        skillCooldownRemaining(base, { ...player, skillReadyRound: undefined }),
      ).toBe(0);
      expect(
        skillCooldownRemaining(base, { ...player, skillReadyRound: 5 }),
      ).toBe(0);
      expect(
        skillCooldownRemaining(base, { ...player, skillReadyRound: 3 }),
      ).toBe(0);
      expect(
        skillCooldownRemaining(base, { ...player, skillReadyRound: 9 }),
      ).toBe(4);
    });
  });
});

describe("Vietnam party calendar", () => {
  it.each(["police", "victory", "lion", "danang", "race", "tornado"])(
    "replays %s across clients",
    (kind) => {
      const start = game(true, 4);
      const base = {
        ...start,
        config: {
          ...start.config,
          partyRules: true,
          partyFrequency: 1,
          boardRule: "country" as const,
        },
        round: 3,
        nextEventRound: 4,
        topRoll: { seat: start.turnOrder[0], round: 3, total: 12 },
        players: start.players.map((p, i) => ({ ...p, position: i + 1 })),
      };
      const next = finish(base, [
        WORLD_EVENTS.length +
          ["police", "victory", "lion", "danang", "race", "tornado"].indexOf(
            kind,
          ),
        0,
        1,
        0,
        1,
        0,
        1,
      ]);
      expect(next.worldEvent?.kind).toBe(kind);
      expect(next.nextEventRound).toBeLessThanOrEqual(7);
      if (kind === "police")
        expect(next.worldEvent?.transfers[0]).toEqual({
          seat: start.turnOrder[0],
          amount: -50000,
        });
      if (kind === "race")
        expect(new Set(next.worldEvent?.racers).size).toBe(2);
      if (kind === "danang") expect(next.worldEvent?.tiles.length).toBe(1);
      if (kind === "lion") expect(next.worldEvent?.transfers.length).toBe(4);
      if (kind === "tornado")
        expect(next.players.every((p, i) => p.position !== i + 1)).toBe(true);
    },
  );
});
describe("Truy nã", () => {
  function requiredHunt(s: GameState) {
    if (!s.wanted) throw new Error("Missing hunt");
    return s.wanted;
  }
  function start() {
    const s = game(false, 4),
      seat = s.activeSeat,
      target = s.turnOrder.find((x) => x !== seat);
    if (target === undefined) throw new Error("Missing suspect");
    const state: GameState = {
      ...s,
      config: { ...s.config, huntRules: true },
      players: s.players.map((p) =>
        p.seat === target ? { ...p, position: 3 } : p,
      ),
      wanted: {
        seat: target,
        started: s.round,
        expires: s.round + 3,
        stars: 3,
        checkpoint: 7,
        officer: seat,
        cause: "wealth",
        funds: [],
      },
    };
    return { state, seat, target };
  }
  it("escrows once, catches on landing and pays once", () => {
    const { state, seat, target } = start();
    const funded = act(state, { type: "Hunt", move: "fund100" });
    expect(legalActions(funded, seat)).not.toContainEqual({
      type: "Hunt",
      move: "fund200",
    });
    const caught = act(funded, roll);
    expect(caught.wanted).toBeNull();
    expect(getPlayer(caught, target).onIsland).toBe(true);
    expect(getPlayer(caught, seat).cash).toBe(
      getPlayer(state, seat).cash + 500000,
    );
  });
  it("restricts warrants by round and prevents a second reward", () => {
    const { state, seat } = start();
    const order = { type: "Hunt", move: "arrest" } as const;
    expect(legalActions(state, seat)).not.toContainEqual(order);
    const caught = act({ ...state, round: state.round + 1 }, order);
    expect(caught.wanted).toBeNull();
    expect(legalActions(caught, seat)).not.toContainEqual(order);
  });
  it("allows a single defence and keeps the roll deadline", () => {
    const { state, seat } = start();
    const s = act(
      { ...state, wanted: { ...requiredHunt(state), seat } },
      { type: "Hunt", move: "lawyer" },
    );
    expect(s.wanted?.stars).toBe(2);
    expect(s.pending).toEqual(state.pending);
    expect(legalActions(s, seat).some((a) => a.type === "Hunt")).toBe(false);
  });
  it("sends the suspect to prison at the checkpoint unless bribed", () => {
    const { state, seat } = start();
    const s = {
      ...state,
      wanted: { ...requiredHunt(state), seat, checkpoint: 3 },
    };
    expect(getPlayer(act(s, roll), seat).onIsland).toBe(true);
    const escaped = act(act(s, { type: "Hunt", move: "bribe" }), roll);
    expect(escaped.wanted?.bribeSpent).toBe(true);
  });
  it("blocks capture while disguised", () => {
    const { state } = start();
    expect(
      act(
        {
          ...state,
          wanted: {
            ...requiredHunt(state),
            protected: true,
            defense: "disguise",
          },
        },
        roll,
      ).wanted,
    ).toBeTruthy();
  });
  it("refunds contributions on expiry", () => {
    const { state, seat } = start();
    const funded = act(state, { type: "Hunt", move: "fund200" });
    const expired = finish(
      {
        ...funded,
        wanted: { ...requiredHunt(funded), expires: state.round + 1 },
      },
      [0, 1],
    );
    expect(expired.wanted).toBeNull();
    expect(getPlayer(expired, seat).cash).toBe(getPlayer(state, seat).cash);
  });
  it("issues a warrant only when enabled", () => {
    const { state, target } = start();
    const s = {
      ...state,
      wanted: null,
      players: state.players.map((p) =>
        p.seat === target ? { ...p, cash: p.cash * 4 } : p,
      ),
    };
    expect(finish(s, [0, 1]).wanted?.seat).toBe(target);
    expect(
      finish({ ...s, config: { ...s.config, wantedMode: false } }, [0, 1])
        .wanted,
    ).toBeNull();
  });
});
describe("Local disasters", () => {
  it.each([
    ["lightning", 1, 0],
    ["quake", 2, 0.25],
    ["hail", 3, 0.5],
  ] as const)(
    "applies %s to owned cities and restores rent",
    (kind, count, mult) => {
      const s = game(true, 4),
        owner = s.activeSeat;
      const base: GameState = {
        ...s,
        round: 3,
        nextEventRound: 4,
        config: { ...s.config, disasterRules: true },
        players: s.players.map((p) =>
          p.seat === owner ? { ...p, cash: 30000, properties: [3] } : p,
        ),
        properties: s.properties.map((p) =>
          p.tile === 3 ? { ...p, owner, level: 2 } : p,
        ),
      };
      const hit = finish(base, [WORLD_EVENTS.length + count - 1, 0, 0]);
      expect(hit.worldEvent?.kind).toBe(kind);
      expect(hit.worldEvent?.tiles).toHaveLength(count);
      expect(hit.worldEvent?.tiles).toContain(3);
      expect(getPlayer(hit, owner).cash).toBe(kind === "lightning" ? 0 : 30000);
      expect(propertyRent(base, 3)).toBeGreaterThan(0);
      expect(propertyRent(hit, 3)).toBe(
        Math.round(propertyRent(base, 3) * mult),
      );
      const visitor = hit.activeSeat;
      const landed = act(position(hit, 0), roll);
      expect(getPlayer(landed, visitor).cash).toBe(
        getPlayer(hit, visitor).cash - propertyRent(hit, 3),
      );
      expect(getPlayer(landed, owner).cash).toBe(
        getPlayer(hit, owner).cash + propertyRent(hit, 3),
      );
      expect(propertyRent(hit, 27)).toBe(propertyRent(base, 27));
      const restored = finish(hit, [0]);
      expect(restored.worldEvent).toBeNull();
      expect(propertyRent(restored, 3)).toBe(propertyRent(base, 3));
      expect(getProperty(restored, 3)?.level).toBe(2);
    },
  );
});
