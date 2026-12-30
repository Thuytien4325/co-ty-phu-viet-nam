import { describe, expect, it } from "vitest";
import { createGame, DEFAULT_GAME_CONFIG } from "../../shared/engine/index.js";
import { RoomConfigSchema } from "../../shared/protocol/index.js";
import type { RoomDiagnostics } from "../../shared/protocol/room-diagnostics.js";
import { parseServerMessage } from "./server-message.js";

const welcome = {
  type: "welcome",
  protocolVersion: 1,
  you: { seat: 0 },
  seq: 0,
  snapshot: null,
  randomness: null,
  lobby: {
    roomCode: "ABCD35",
    hostSeat: 0,
    status: "lobby",
    config: RoomConfigSchema.parse({}),
    seats: [0, 1, 2, 3].map((seat) => ({
      seat,
      name: `Player ${seat + 1}`,
      control: seat === 0 ? "human" : null,
      online: seat === 0,
    })),
  },
};
const diagnostics: RoomDiagnostics = {
  worker: {
    worker: "polytour",
    hostname: "preview.example",
    runtime: "cloudflare",
    cloudflare: {
      colo: "IAD",
      location: "Ashburn, VA, USA",
      region: "North America",
    },
  },
  room: {
    className: "GameRoom",
    storage: "sqlite",
    location: null,
    jurisdiction: null,
  },
  peers: [
    {
      seat: 0,
      colo: "IAD",
      location: "Ashburn, VA, USA",
      region: "North America",
    },
  ],
};

describe("room debug server envelopes", () => {
  it.each(["spread", "random"] as const)(
    "retains the frozen festival distribution %s in the lobby and snapshot",
    (festivalDistribution) => {
      const snapshot = createGame(
        { ...DEFAULT_GAME_CONFIG, festivalDistribution },
        [
          { playerId: "ada", name: "Ada", control: "human" },
          { playerId: "bea", name: "Bea", control: "human" },
        ],
        7,
        { now: 0 },
      ).state;
      expect(
        parseServerMessage(
          JSON.stringify({
            ...welcome,
            snapshot,
            lobby: { ...welcome.lobby, festivalDistribution },
          }),
        ),
      ).toMatchObject({
        lobby: { festivalDistribution },
        snapshot: { config: { festivalDistribution } },
      });
      expect(() =>
        parseServerMessage(
          JSON.stringify({
            ...welcome,
            snapshot: {
              ...snapshot,
              config: { ...snapshot.config, festivalDistribution: "invalid" },
            },
          }),
        ),
      ).toThrow();
    },
  );
  it("accepts older welcomes without a festival distribution and rejects invalid markers", () => {
    expect(parseServerMessage(JSON.stringify(welcome))).not.toHaveProperty(
      "lobby.festivalDistribution",
    );
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          lobby: { ...welcome.lobby, festivalDistribution: "invalid" },
        }),
      ),
    ).toThrow();
  });

  it("validates individual bot levels in lobby updates and match snapshots", () => {
    const snapshot = createGame(
      DEFAULT_GAME_CONFIG,
      [
        { playerId: "ada", name: "Ada", control: "human" },
        { playerId: "bea", name: "Bea", control: "bot" },
      ],
      7,
      { now: 0 },
    ).state;
    for (const difficulty of ["easy", "medium", "hard"]) {
      const changedLobby = {
        ...welcome.lobby,
        seats: welcome.lobby.seats.map((player, index) =>
          index === 1
            ? { ...player, control: "bot", botDifficulty: difficulty }
            : player,
        ),
      };
      expect(
        parseServerMessage(
          JSON.stringify({ type: "lobby", lobby: changedLobby }),
        ),
      ).toMatchObject({
        lobby: {
          seats: [
            { seat: 0 },
            { seat: 1, botDifficulty: difficulty },
            { seat: 2 },
            { seat: 3 },
          ],
        },
      });
      expect(
        parseServerMessage(
          JSON.stringify({
            ...welcome,
            snapshot: {
              ...snapshot,
              players: snapshot.players.map((player) =>
                player.control === "bot"
                  ? { ...player, botDifficulty: difficulty }
                  : player,
              ),
            },
          }),
        ),
      ).toMatchObject({
        snapshot: {
          players: [{ seat: 0 }, { seat: 1, botDifficulty: difficulty }],
        },
      });
    }
    for (const difficulty of ["expert", null, 3]) {
      expect(() =>
        parseServerMessage(
          JSON.stringify({
            ...welcome,
            lobby: {
              ...welcome.lobby,
              seats: welcome.lobby.seats.map((player, index) =>
                index === 1 ? { ...player, botDifficulty: difficulty } : player,
              ),
            },
          }),
        ),
      ).toThrow();
      expect(() =>
        parseServerMessage(
          JSON.stringify({
            ...welcome,
            snapshot: {
              ...snapshot,
              players: snapshot.players.map((player) => ({
                ...player,
                botDifficulty: difficulty,
              })),
            },
          }),
        ),
      ).toThrow();
    }
    expect(
      parseServerMessage(JSON.stringify({ ...welcome, snapshot })),
    ).toMatchObject({ snapshot });
  });

  it("validates frozen bot difficulty while preserving unmarked saved matches", () => {
    const snapshot = createGame(
      DEFAULT_GAME_CONFIG,
      [
        { playerId: "ada", name: "Ada", control: "human" },
        { playerId: "bea", name: "Bea", control: "bot" },
      ],
      7,
      { now: 0 },
    ).state;
    const { botDifficulty: _difficulty, ...oldConfig } = snapshot.config;
    expect(
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          snapshot: { ...snapshot, config: oldConfig },
        }),
      ),
    ).not.toHaveProperty("snapshot.config.botDifficulty");
    for (const botDifficulty of ["easy", "medium", "hard"])
      expect(
        parseServerMessage(
          JSON.stringify({
            ...welcome,
            snapshot: { ...snapshot, config: { ...oldConfig, botDifficulty } },
          }),
        ),
      ).toMatchObject({ snapshot: { config: { botDifficulty } } });
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          snapshot: {
            ...snapshot,
            config: { ...oldConfig, botDifficulty: "expert" },
          },
        }),
      ),
    ).toThrow();
  });

  it("accepts Escape in snapshots and preserves the optional frozen deck marker", () => {
    const snapshot = createGame(
      DEFAULT_GAME_CONFIG,
      [
        { playerId: "ada", name: "Ada", control: "human" },
        { playerId: "bea", name: "Bea", control: "human" },
      ],
      7,
      { now: 0 },
    ).state;
    const withCard = {
      ...snapshot,
      players: snapshot.players.map((player) => ({
        ...player,
        heldCards: ["Escape"],
      })),
    };
    expect(
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          snapshot: withCard,
          lobby: { ...welcome.lobby, escapeCard: true },
        }),
      ),
    ).toMatchObject({
      snapshot: {
        players: [{ heldCards: ["Escape"] }, { heldCards: ["Escape"] }],
      },
      lobby: { escapeCard: true },
    });
    expect(parseServerMessage(JSON.stringify(welcome))).not.toHaveProperty(
      "lobby.escapeCard",
    );
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          lobby: { ...welcome.lobby, escapeCard: "yes" },
        }),
      ),
    ).toThrow();
  });
  it("validates pause and resume events before they reach the reducer", () => {
    const events = [
      {
        type: "PauseChanged",
        pause: { kind: "paused", requestedBy: 0, startedAt: 10 },
        pauseCooldownUntil: 300_000,
      },
      { type: "GameResumed", seat: 0, pending: null, matchDeadline: 400_000 },
    ];
    const envelope = { type: "events", fromSeq: 1, toSeq: 2, events };
    expect(parseServerMessage(JSON.stringify(envelope))).toMatchObject({
      events,
    });
    for (const event of [
      {
        ...events[0],
        pause: { kind: "paused", requestedBy: 9, startedAt: 10 },
      },
      { ...events[0], pauseCooldownUntil: "later" },
      { ...events[1], pending: { kind: "roll", seat: 0 } },
      { ...events[1], matchDeadline: "later" },
    ])
      expect(() =>
        parseServerMessage(JSON.stringify({ ...envelope, events: [event] })),
      ).toThrow();
  });
  it("accepts the reworked deck's die roll, Power Cut, shields and gifts", () => {
    const events = [
      { type: "CardDrawn", seat: 1, card: "Tailwind", kept: false, roll: 4 },
      { type: "PowerCut", seat: 1, tile: 13, untilLap: 3 },
      { type: "ShieldRaised", seat: 0, tile: 1 },
      { type: "ShieldBroken", seat: 1, tile: 1 },
      { type: "PropertyGiven", seat: 0, to: 2, tile: 3 },
    ];
    expect(
      parseServerMessage(
        JSON.stringify({ type: "events", fromSeq: 1, toSeq: 2, events }),
      ),
    ).toMatchObject({ events });
    expect(parseServerMessage(JSON.stringify(welcome))).toMatchObject({
      lobby: { chanceRule: "reworked" },
    });
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "events",
          fromSeq: 1,
          toSeq: 1,
          events: [{ ...events[1], tile: 48 }],
        }),
      ),
    ).toThrow();
  });
  it.each([false, true])(
    "retains the frozen resort festival marker %s",
    (resortFestivals) => {
      const message = parseServerMessage(
        JSON.stringify({
          ...welcome,
          lobby: { ...welcome.lobby, resortFestivals },
        }),
      );
      expect(message).toMatchObject({
        type: "welcome",
        lobby: { resortFestivals },
      });
    },
  );
  it("keeps the marker absent for older servers and rejects invalid values", () => {
    const message = parseServerMessage(JSON.stringify(welcome));
    expect(
      message.type === "welcome" && message.lobby.resortFestivals,
    ).toBeUndefined();
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          lobby: { ...welcome.lobby, resortFestivals: "yes" },
        }),
      ),
    ).toThrow();
    expect(RoomConfigSchema.safeParse({ resortFestivals: true }).success).toBe(
      false,
    );
  });
  it("retains the advertised capability without changing an older welcome", () => {
    const older = parseServerMessage(JSON.stringify(welcome));
    expect(older.type).toBe("welcome");
    expect(older).not.toHaveProperty("roomDebugVersion");
    expect(
      parseServerMessage(JSON.stringify({ ...welcome, roomDebugVersion: 1 })),
    ).toMatchObject({ type: "welcome", roomDebugVersion: 1 });
  });

  it("validates room metadata independently of game events", () => {
    expect(
      parseServerMessage(
        JSON.stringify({ type: "room-diagnostics", value: diagnostics }),
      ),
    ).toEqual({ type: "room-diagnostics", value: diagnostics });
  });

  it("accepts a future debug capability without rejecting the game welcome", () => {
    expect(
      parseServerMessage(JSON.stringify({ ...welcome, roomDebugVersion: 2 })),
    ).toMatchObject({ type: "welcome", roomDebugVersion: 2 });
  });

  it("rejects storage data and credentials in diagnostics", () => {
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "room-diagnostics",
          value: { ...diagnostics, token: "test-token-not-real" },
        }),
      ),
    ).toThrow();
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "room-diagnostics",
          value: { ...diagnostics, room: { ...diagnostics.room, rows: [] } },
        }),
      ),
    ).toThrow();
  });

  it("rejects invented physical DO locations and oversized peer lists", () => {
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "room-diagnostics",
          value: {
            ...diagnostics,
            room: { ...diagnostics.room, location: "IAD" },
          },
        }),
      ),
    ).toThrow();
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "room-diagnostics",
          value: { ...diagnostics, peers: Array(9).fill(diagnostics.peers[0]) },
        }),
      ),
    ).toThrow();
  });
});

function lobby() {
  return {
    roomCode: "RULE23",
    hostSeat: 0,
    status: "lobby",
    config: RoomConfigSchema.parse({}),
    seats: [0, 1, 2, 3].map((seat) => ({
      seat,
      name: "Fixture",
      control: null,
      online: false,
    })),
  };
}
describe("frozen lobby rules at the client boundary", () => {
  it("retains old board, economy and hotel markers for a recovered lobby", () => {
    const markers = {
      sellBackPercent: 50,
      boardRule: "legacy",
      economyRule: "prototype",
      hotelPurchaseRule: "legacy-lap",
    };
    const message = parseServerMessage(
      JSON.stringify({ type: "lobby", lobby: { ...lobby(), ...markers } }),
    );
    expect(message.type).toBe("lobby");
    if (message.type !== "lobby") throw new Error("Expected lobby");
    expect(message.lobby).toMatchObject(markers);
  });
  it("retains the combined new-room markers", () => {
    const markers = {
      sellBackPercent: 100,
      boardRule: "country",
      economyRule: "reference",
      hotelPurchaseRule: "staged-hotels",
    };
    const message = parseServerMessage(
      JSON.stringify({ type: "lobby", lobby: { ...lobby(), ...markers } }),
    );
    if (message.type !== "lobby") throw new Error("Expected lobby");
    expect(message.lobby).toMatchObject(markers);
  });
  it("refuses an unknown board marker before displaying misleading tile semantics", () => {
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "lobby",
          lobby: { ...lobby(), boardRule: "unknown-board" },
        }),
      ),
    ).toThrow();
  });
});
describe("room people at the client boundary", () => {
  it("reads leaders, waiting members and local players", () => {
    const people = {
      ...lobby(),
      hostSeat: 2,
      locked: true,
      waiting: [
        { id: "0123456789abcdef", name: "Bo", approved: false, online: true },
      ],
      seats: [0, 1, 2, 3].map((seat) => ({
        seat,
        name: "Fixture",
        control: "human",
        online: true,
        controller: seat === 1 ? 0 : null,
      })),
    };
    const message = parseServerMessage(
      JSON.stringify({ type: "lobby", lobby: people }),
    );
    if (message.type !== "lobby") throw new Error("Expected lobby");
    expect(message.lobby).toMatchObject({
      hostSeat: 2,
      locked: true,
      waiting: people.waiting,
    });
    expect(message.lobby.seats.map((seat) => seat.controller)).toEqual([
      null,
      0,
      null,
      null,
    ]);
  });
  it("welcomes someone who waits without a seat", () => {
    const message = parseServerMessage(
      JSON.stringify({
        type: "welcome",
        protocolVersion: 4,
        you: { seat: null, member: "0123456789abcdef" },
        seq: 0,
        snapshot: null,
        lobby: lobby(),
        randomness: null,
      }),
    );
    if (message.type !== "welcome") throw new Error("Expected welcome");
    expect(message.you).toEqual({ seat: null, member: "0123456789abcdef" });
    // Fields a lobby fixture leaves out read as an open room without guests.
    expect(message.lobby).toMatchObject({ locked: false, waiting: [] });
    expect(message.lobby.seats[0].controller).toBeNull();
  });
});

describe("Spectator messages", () => {
  it("keeps a viewer's identity and the lobby's viewer count", () => {
    const parsed = parseServerMessage(
      JSON.stringify({
        ...welcome,
        you: {
          seat: null,
          member: null,
          spectator: { id: "viewer-1", name: "Khán giả 1" },
        },
        lobby: {
          ...welcome.lobby,
          spectators: { enabled: true, count: 3 },
        },
      }),
    );
    if (parsed.type !== "welcome") throw new Error("welcome expected");
    expect(parsed.you.spectator).toEqual({
      id: "viewer-1",
      name: "Khán giả 1",
    });
    expect(parsed.lobby.spectators).toEqual({ enabled: true, count: 3 });
  });

  it("accepts a viewer's chat line without a seat and a cheer", () => {
    expect(
      parseServerMessage(
        JSON.stringify({
          type: "chat",
          id: "c1",
          seat: null,
          spectator: true,
          name: "Khán giả 1",
          text: "Cố lên!",
          mine: false,
        }),
      ),
    ).toMatchObject({ seat: null, spectator: true });
    expect(
      parseServerMessage(
        JSON.stringify({
          type: "cheer",
          id: "k1",
          kind: "applause",
          name: "Khán giả 1",
          mine: false,
        }),
      ),
    ).toMatchObject({ type: "cheer", kind: "applause" });
  });

  it("still rejects an unknown cheer kind", () => {
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "cheer",
          id: "k2",
          kind: "bomb",
          name: "x",
          mine: false,
        }),
      ),
    ).toThrow();
  });
});

describe("Tài Xỉu over multiplayer", () => {
  it("accepts the public decision on reconnect", () => {
    const snapshot = createGame(
      { ...DEFAULT_GAME_CONFIG, taiXiuTile: true },
      [
        { playerId: "a", name: "An", control: "human" },
        { playerId: "b", name: "Bình", control: "human" },
      ],
      42,
      { now: 0 },
    ).state;
    const pending = {
      kind: "tai-xiu",
      tile: 20,
      seat: 0,
      bets: [100000, 200000],
      round: 1,
      deadline: 30000,
    };
    expect(
      parseServerMessage(
        JSON.stringify({ ...welcome, snapshot: { ...snapshot, pending } }),
      ),
    ).toMatchObject({ snapshot: { pending } });
  });
  it("accepts the shared result and rejects impossible dice", () => {
    const result = {
      type: "TaiXiuRolled",
      seat: 0,
      tile: 20,
      dice: [3, 4, 5],
      side: "tai",
      amount: 100000,
      won: true,
    };
    const packet = { type: "events", fromSeq: 1, toSeq: 2, events: [result] };
    expect(parseServerMessage(JSON.stringify(packet))).toEqual(packet);
    expect(() =>
      parseServerMessage(
        JSON.stringify({ ...packet, events: [{ ...result, dice: [1, 2, 7] }] }),
      ),
    ).toThrow();
  });
});
it("retains the room's Vietnamese chance deck setting for help before play", () => {
  const lobby = { ...welcome.lobby, trollChance: true, marketEvents: true };
  expect(
    parseServerMessage(JSON.stringify({ type: "lobby", lobby })),
  ).toMatchObject({ lobby: { trollChance: true, marketEvents: true } });
});

describe("skill card effects in a snapshot", () => {
  it("keeps who caused each waiting effect", () => {
    const snapshot = createGame(
      { ...DEFAULT_GAME_CONFIG, trollSkills: true, skillTargets: true },
      ["A", "B"].map((name) => ({
        playerId: name,
        name,
        control: "human" as const,
        skill: 9,
      })),
      1,
      { now: 0 },
    ).state;
    const waiting = {
      skipSafeUntil: 5,
      skillCopied: 4,
      rollPenaltyBy: 1,
      buySurchargeBy: 1,
      skipNextTurnBy: 1,
    };
    const parsed = parseServerMessage(
      JSON.stringify({
        ...welcome,
        snapshot: {
          ...snapshot,
          players: snapshot.players.map((player, index) =>
            index === 0 ? { ...player, ...waiting } : player,
          ),
        },
      }),
    );
    if (parsed?.type !== "welcome") throw new Error("Expected a welcome");
    expect(parsed.snapshot?.players[0]).toMatchObject(waiting);
  });
});

it("keeps house choices in the browser when a seat changes its model", () => {
  const lobby = {
    ...welcome.lobby,
    seats: welcome.lobby.seats.map((s) => ({ ...s, houseStyle: "villa" })),
  };
  for (const message of [
    { ...welcome, lobby },
    { type: "lobby", lobby },
  ]) {
    const parsed = parseServerMessage(JSON.stringify(message));
    if (parsed.type !== "lobby" && parsed.type !== "welcome")
      throw Error("missing room");
    expect(parsed.lobby.seats[0].houseStyle).toBe("villa");
  }
});
describe("lobby seat glbId parsing", () => {
  it("preserves valid glbId strings, null, and omitted values in welcome and lobby messages", () => {
    const seats = [
      { ...welcome.lobby.seats[0], glbId: "gojo" },
      { ...welcome.lobby.seats[1], glbId: "yasuo" },
      { ...welcome.lobby.seats[2], glbId: null },
      { ...welcome.lobby.seats[3] },
    ];

    const parsedWelcome = parseServerMessage(
      JSON.stringify({
        ...welcome,
        lobby: { ...welcome.lobby, seats },
      }),
    );
    expect(parsedWelcome.type).toBe("welcome");
    if (parsedWelcome.type !== "welcome") throw new Error("welcome expected");
    expect(parsedWelcome.lobby.seats[0].glbId).toBe("gojo");
    expect(parsedWelcome.lobby.seats[1].glbId).toBe("yasuo");
    expect(parsedWelcome.lobby.seats[2].glbId).toBeNull();
    expect(parsedWelcome.lobby.seats[3].glbId).toBeUndefined();

    const parsedLobby = parseServerMessage(
      JSON.stringify({
        type: "lobby",
        lobby: { ...welcome.lobby, seats },
      }),
    );
    expect(parsedLobby.type).toBe("lobby");
    if (parsedLobby.type !== "lobby") throw new Error("lobby expected");
    expect(parsedLobby.lobby.seats[0].glbId).toBe("gojo");
    expect(parsedLobby.lobby.seats[1].glbId).toBe("yasuo");
    expect(parsedLobby.lobby.seats[2].glbId).toBeNull();
    expect(parsedLobby.lobby.seats[3].glbId).toBeUndefined();
  });

  it("preserves optional frozenRules v16-v27 fields in lobby messages and omits them for older servers", () => {
    const oldParsed = parseServerMessage(
      JSON.stringify({ type: "lobby", lobby: welcome.lobby }),
    );
    expect(oldParsed.type).toBe("lobby");
    if (oldParsed.type !== "lobby") throw new Error("lobby expected");
    expect(oldParsed.lobby.taiXiuTile).toBeUndefined();
    expect(oldParsed.lobby.disasterRules).toBeUndefined();
    expect(oldParsed.lobby.skillTargets).toBeUndefined();
    expect(oldParsed.lobby.auctionRule).toBeUndefined();

    const frozen = {
      taiXiuTile: true,
      roundPowerCut: true,
      skillCards: true,
      activeSkills: true,
      trollSkills: true,
      trollScaleRule: "50-400" as const,
      disasterRules: true,
      huntRules: true,
      partyRules: true,
      copiedShields: true,
      skillTargets: true,
      auctionRule: "quick" as const,
    };
    const newParsed = parseServerMessage(
      JSON.stringify({
        type: "lobby",
        lobby: { ...welcome.lobby, ...frozen },
      }),
    );
    expect(newParsed.type).toBe("lobby");
    if (newParsed.type !== "lobby") throw new Error("lobby expected");
    expect(newParsed.lobby).toMatchObject(frozen);

    const welcomeParsed = parseServerMessage(
      JSON.stringify({
        ...welcome,
        lobby: { ...welcome.lobby, ...frozen },
      }),
    );
    expect(welcomeParsed.type).toBe("welcome");
    if (welcomeParsed.type !== "welcome") throw new Error("welcome expected");
    expect(welcomeParsed.lobby).toMatchObject(frozen);
  });

  it("rejects invalid glbId strings in welcome and lobby messages", () => {
    const invalidSeats = welcome.lobby.seats.map((entry, index) =>
      index === 0 ? { ...entry, glbId: "../evil" } : entry,
    );
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          lobby: { ...welcome.lobby, seats: invalidSeats },
        }),
      ),
    ).toThrow();
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "lobby",
          lobby: { ...welcome.lobby, seats: invalidSeats },
        }),
      ),
    ).toThrow();
  });
});
