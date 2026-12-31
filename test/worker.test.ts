import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOT_POLICY } from "../src/shared/board/bot-policy.js";
import {
  BOT_TIMING,
  DECISION_TIMING,
  getBoard,
  isCityTile,
  isResortTile,
} from "../src/shared/board/index.js";
import type {
  Action,
  GameEvent,
  GameState,
  PublicState,
  Seat,
} from "../src/shared/engine/index.js";
import {
  applyEvent,
  botDecisionAt,
  CHANCE_CARDS,
  decisionWindow,
  propertyRent,
  toPublic,
} from "../src/shared/engine/index.js";
import type {
  LobbyState,
  RoomCredentials,
  ServerMessage,
} from "../src/shared/protocol/index.js";
import { ClientMessageSchema } from "../src/shared/protocol/index.js";
import { ROOM_ADMISSION_KEY } from "../src/worker/room-admission.js";

const origin = "https://example.test";
const activeSockets: WebSocket[] = [];
class Inbox {
  readonly socket: WebSocket;
  readonly messages: ServerMessage[] = [];
  readonly received: ServerMessage[] = [];
  private waiters: (() => void)[] = [];
  constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as ServerMessage;
      this.messages.push(message);
      this.received.push(message);
      for (const wake of this.waiters.splice(0)) wake();
    });
    socket.accept();
    activeSockets.push(socket);
  }
  send(value: unknown): void {
    this.socket.send(JSON.stringify(value));
  }
  async next<T extends ServerMessage["type"]>(
    type: T,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    for (;;) {
      const index = this.messages.findIndex((message) => message.type === type);
      if (index >= 0)
        return this.messages.splice(index, 1)[0] as Extract<
          ServerMessage,
          { type: T }
        >;
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    }
  }
}
// A bot may spend its first decision on a skill, then roll on its next alarm.
async function nextRoll(
  inbox: Inbox,
  stub: ReturnType<typeof env.GAME_ROOM.getByName>,
) {
  const batch = await inbox.next("events");
  if (
    !batch.events.some((event) => event.type === "SkillUsed") ||
    batch.events.some((event) => event.type === "DiceRolled")
  )
    return batch;
  await runInDurableObject(stub, (_instance, state) => {
    state.storage.sql.exec(
      "UPDATE timers SET fire_at=? WHERE kind='bot'",
      Date.now() - 1,
    );
  });
  // The real alarm may have fired while the skill batch was in transit.
  await runDurableObjectAlarm(stub);
  return inbox.next("events");
}
function createRoom(body: Record<string, unknown>): Promise<Response> {
  return exports.default.fetch(
    new Request(`${origin}/api/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify(body),
    }),
  );
}
// Pre-v16 saves predate the Vietnam board and targeted skills.
function legacyConfig(config: GameState["config"]) {
  const {
    tetGala: _tet,
    housePranks: _house,
    skillTargets: _targets,
    copiedShields: _copied,
    trollSkills: _skills,
    trollScaleRule: _scale,
    trollChance: _troll,
    huntRules: _hunt,
    partyRules: _party,
    disasterRules: _disaster,
    taiXiuTile: _tai,
    roundPowerCut: _cut,
    ...legacy
  } = config;
  return legacy;
}

async function create(
  mode?: "secure" | "drand",
  bots?: number,
): Promise<RoomCredentials & { seat: Seat }> {
  const response = await createRoom({
    name: "Alex",
    ...(mode === undefined ? {} : { config: { randomnessMode: mode } }),
    ...(bots === undefined ? {} : { bots }),
  });
  expect(response.status).toBe(201);
  const credentials = await response.json<RoomCredentials>();
  if (credentials.seat === null) throw new Error("Creator seat expected");
  return { ...credentials, seat: credentials.seat };
}
async function lobbyOf(code: string): Promise<LobbyState> {
  const response = await exports.default.fetch(
    new Request(`${origin}/api/rooms/${code}`),
  );
  return (await response.json<{ lobby: LobbyState }>()).lobby;
}
/** Resolves with "ack" or the rejection reason for one room message. */
async function answer(inbox: Inbox, id: string): Promise<string> {
  for (;;) {
    const reply = inbox.messages.find(
      (message) =>
        (message.type === "ack" || message.type === "reject") &&
        message.id === id,
    );
    if (reply) {
      inbox.messages.splice(inbox.messages.indexOf(reply), 1);
      return reply.type === "reject" ? reply.reason : "ack";
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
function roomOp(
  inbox: Inbox,
  id: string,
  op: Record<string, unknown>,
): Promise<string> {
  inbox.send({ type: "lobby", id, op });
  return answer(inbox, id);
}
async function eventsWith(
  inbox: Inbox,
  type: GameEvent["type"],
): Promise<Extract<ServerMessage, { type: "events" }>> {
  for (;;) {
    const message = await inbox.next("events");
    if (message.events.some((event) => event.type === type)) return message;
  }
}
async function join(code: string, name: string): Promise<RoomCredentials> {
  const response = await exports.default.fetch(
    new Request(`${origin}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ name }),
    }),
  );
  expect(response.status).toBe(200);
  return response.json<RoomCredentials>();
}
async function leave(credentials: RoomCredentials): Promise<Response> {
  return exports.default.fetch(
    new Request(`${origin}/api/rooms/${credentials.roomCode}/leave`, {
      method: "POST",
      headers: { Origin: origin, Authorization: `Bearer ${credentials.token}` },
    }),
  );
}
async function joinSeated(
  code: string,
  name: string,
): Promise<RoomCredentials & { seat: Seat }> {
  const credentials = await join(code, name);
  if (credentials.seat === null) throw new Error("Seated player expected");
  return { ...credentials, seat: credentials.seat };
}
async function readLobby(code: string): Promise<LobbyState> {
  const response = await exports.default.fetch(
    new Request(`${origin}/api/rooms/${code}`),
  );
  expect(response.status).toBe(200);
  return (await response.json<{ lobby: LobbyState }>()).lobby;
}
function waitForClose(inbox: Inbox): Promise<{ code: number; reason: string }> {
  return new Promise((resolve) =>
    inbox.socket.addEventListener(
      "close",
      (event) => resolve({ code: event.code, reason: event.reason }),
      { once: true },
    ),
  );
}
async function expectRevoked(credentials: RoomCredentials): Promise<void> {
  const repeated = await leave(credentials);
  expect(repeated.status).toBe(401);
  expect(await repeated.json()).toEqual({ error: "unauthorized" });
  const reconnect = await exports.default.fetch(
    new Request(`${origin}/ws/room/${credentials.roomCode}`, {
      headers: {
        Upgrade: "websocket",
        Origin: origin,
        "Sec-WebSocket-Protocol": `polytour, seat.${credentials.token}`,
      },
    }),
  );
  expect(reconnect.status).toBe(401);
  expect(await reconnect.json()).toEqual({ error: "unauthorized" });
}
async function connect(
  credentials: RoomCredentials,
  lastSeq: number | null = null,
): Promise<Inbox> {
  const response = await exports.default.fetch(
    new Request(`${origin}/ws/room/${credentials.roomCode}`, {
      headers: {
        Upgrade: "websocket",
        Origin: origin,
        "Sec-WebSocket-Protocol": `polytour, seat.${credentials.token}`,
      },
    }),
  );
  expect(response.status).toBe(101);
  if (!response.webSocket) throw new Error("WebSocket expected");
  const inbox = new Inbox(response.webSocket);
  inbox.send({ type: "sync", lastSeq });
  return inbox;
}
async function startFour(): Promise<{
  credentials: RoomCredentials[];
  inboxes: Inbox[];
  state: PublicState;
  seq: number;
}> {
  const host = await create();
  const credentials = [
    host,
    await join(host.roomCode, "Bo"),
    await join(host.roomCode, "Cam"),
    await join(host.roomCode, "Dee"),
  ];
  const inboxes = await Promise.all(
    credentials.map((credential) => connect(credential)),
  );
  await Promise.all(inboxes.map((inbox) => inbox.next("welcome")));
  inboxes[0].send({
    type: "lobby",
    id: "start",
    op: { type: "start", fillBots: false },
  });
  const events = await inboxes[0].next("events");
  const created = events.events.find((event) => event.type === "GameCreated");
  if (created?.type !== "GameCreated") throw new Error("GameCreated expected");
  const state = events.events.reduce(applyEvent, created.state);
  await Promise.all(inboxes.slice(1).map((inbox) => inbox.next("events")));
  return { credentials, inboxes, state, seq: events.toSeq };
}
async function closeInbox(inbox: Inbox): Promise<void> {
  const closed = new Promise<void>((resolve) =>
    inbox.socket.addEventListener("close", () => resolve(), { once: true }),
  );
  inbox.socket.close(1000);
  await closed;
}
beforeEach(async () => {
  // Edge throttling is covered in worker-api.test.ts; room fixtures share no quota.
  vi.spyOn(env.ROOM_CREATION_RATE_LIMIT, "limit").mockResolvedValue({
    success: true,
  });
  // Each test shares the real creation gate only among its own room fixtures.
  await runInDurableObject(
    env.MATCHMAKER.getByName("room-admission"),
    (_instance, state) => state.storage.delete(ROOM_ADMISSION_KEY),
  );
});
afterEach(() => {
  for (const socket of activeSockets.splice(0)) socket.close(1000);
  vi.restoreAllMocks();
});

describe("Authoritative private rooms", () => {
  it("delivers seated chat and targeted reactions without spending the next dice sequence", async () => {
    const { inboxes, state, seq } = await startFour();
    expect(state.config.huntRules).toBe(true);
    expect(state.config.disasterRules).toBe(true);
    expect(state.config.copiedShields).toBe(true);
    expect(state.config.skillTargets).toBe(true);
    expect(state.config.housePranks).toBe(true);
    inboxes[1].send({ type: "chat", text: "  Chúc cả phòng may mắn!  " });
    const lines = await Promise.all(inboxes.map((i) => i.next("chat")));
    for (const [index, line] of lines.entries())
      expect(line).toEqual({
        type: "chat",
        id: lines[0].id,
        name: "Bo",
        seat: 1,
        text: "Chúc cả phòng may mắn!",
        mine: index === 1,
      });
    inboxes[1].send({ type: "reaction", target: 1, kind: "tomato" });
    inboxes[1].send({ type: "reaction", target: 2, kind: "brick" });
    for (const inbox of inboxes)
      expect(await inbox.next("reaction")).toMatchObject({
        seat: 1,
        target: 2,
        kind: "brick",
      });
    inboxes[2].send({ type: "reaction", target: 2, kind: "shield" });
    for (const i of inboxes)
      expect(await i.next("reaction")).toMatchObject({
        seat: 2,
        kind: "shield",
      });
    inboxes[0].send({ type: "reaction", target: 2, kind: "frog" });
    for (const i of inboxes)
      expect(await i.next("reaction")).toMatchObject({
        seat: 0,
        target: 2,
        kind: "frog",
        reflected: true,
      });
    inboxes[3].send({ type: "reaction", target: 2, kind: "slipper" });
    for (const i of inboxes)
      expect(await i.next("reaction")).not.toHaveProperty("reflected");
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "with-strength",
      atSeq: seq,
      action: { type: "Roll" },
      power: 73,
    });
    for (const inbox of inboxes) {
      const batch = await inbox.next("events");
      expect(batch.fromSeq).toBe(seq + 1);
      expect(batch.events.find((e) => e.type === "DiceRolled")).toMatchObject({
        seat: state.activeSeat,
        power: 73,
      });
      expect(batch.proofs?.[0].proof.mode).toBe("secure");
    }
  });
  it("shares house styles before play, locks them on start and restores them on reconnect", async () => {
    const host = await create();
    const guest = await join(host.roomCode, "Bo");
    const a = await connect(host),
      b = await connect(guest);
    await a.next("welcome");
    await b.next("welcome");
    expect(
      await roomOp(a, "model", {
        type: "house-style",
        seat: 0,
        style: "garden",
      }),
    ).toBe("ack");
    expect(
      await roomOp(b, "other", {
        type: "house-style",
        seat: 0,
        style: "villa",
      }),
    ).toBe("not-authorized");
    // The initial presence broadcast can precede the host's choice.
    let broadcast = await b.next("lobby");
    while (!broadcast.lobby.seats[0].houseStyle)
      broadcast = await b.next("lobby");
    expect(broadcast.lobby.seats[0].houseStyle).toBe("garden");
    expect(await roomOp(a, "start", { type: "start", fillBots: true })).toBe(
      "ack",
    );
    await eventsWith(a, "GameCreated");
    expect(
      await roomOp(a, "model2", {
        type: "house-style",
        seat: 0,
        style: "stilt",
      }),
    ).toBe("game-already-started");
    const again = await connect(host);
    expect((await again.next("welcome")).lobby.seats[0].houseStyle).toBe(
      "garden",
    );
  });
  it.each([9, 14])(
    "lets a player choose whom skill %i hits and keeps it after a reconnect",
    async (skill) => {
      const host = await create();
      const credentials = [
        host,
        await join(host.roomCode, "Bo"),
        await join(host.roomCode, "Cam"),
      ];
      const inboxes = await Promise.all(credentials.map((c) => connect(c)));
      await Promise.all(inboxes.map((inbox) => inbox.next("welcome")));
      for (const seat of [0, 1, 2])
        expect(
          await roomOp(inboxes[seat], `card${seat}`, {
            type: "character",
            seat,
            value: seat,
            skill,
          }),
        ).toBe("ack");
      expect(
        await roomOp(inboxes[0], "start", { type: "start", fillBots: false }),
      ).toBe("ack");
      const opening = await inboxes[0].next("events");
      const created = opening.events.find((e) => e.type === "GameCreated");
      if (created?.type !== "GameCreated") throw new Error("No start");
      const actor = created.state.activeSeat;
      const target = [0, 1, 2].filter((seat) => seat !== actor)[1] as Seat;
      const use = (id: string, action: Action) =>
        inboxes[actor].send({
          type: "intent",
          id,
          atSeq: opening.toSeq,
          action,
        });
      use("no-target", { type: "UseSkill" });
      expect(await inboxes[actor].next("reject")).toMatchObject({
        id: "no-target",
      });
      use("self", { type: "UseSkill", target: actor });
      expect(await inboxes[actor].next("reject")).toMatchObject({ id: "self" });
      use("aimed", { type: "UseSkill", target });
      const batch = await inboxes[0].next("events");
      expect(batch.events).toContainEqual(
        expect.objectContaining({
          type: "PlayerDebuffed",
          seat: target,
          by: actor,
          ...(skill === 9
            ? { skipNextTurn: true }
            : { rollPenalty: -1, prankSafeUntil: created.state.round + 2 }),
        }),
      );
      await evictDurableObject(env.GAME_ROOM.getByName(host.roomCode));
      const again = await connect(host);
      const { snapshot } = await again.next("welcome");
      expect(snapshot?.players[target]).toMatchObject(
        skill === 14
          ? {
              rollPenalty: -1,
              rollPenaltyBy: actor,
              prankSafeUntil: created.state.round + 2,
            }
          : {
              skipNextTurn: true,
              skipNextTurnBy: actor,
            },
      );
    },
  );
  it("limits social messages independently of gameplay commands", async () => {
    const { inboxes } = await startFour();
    for (let i = 0; i < 6; i++) inboxes[1].send({ type: "chat", text: "Chào" });
    expect(await inboxes[1].next("chat-limited")).toEqual({
      type: "chat-limited",
    });
    inboxes[2].send({ type: "chat", text: "Xin chào" });
    expect(await inboxes[2].next("chat")).toMatchObject({ seat: 1 });
    for (let i = 0; i < 4; i++) await inboxes[2].next("chat");
    expect(await inboxes[2].next("chat")).toMatchObject({ seat: 2 });
  });

  it("accepts exact duration and decision settings and starts with the chosen deadline", async () => {
    const response = await createRoom({
      name: "Alex",
      config: { timeLimitMinutes: 200, decisionSeconds: 37 },
      bots: 1,
    });
    expect(response.status).toBe(201);
    const host = await response.json<RoomCredentials>();
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby.config).toMatchObject({
      timeLimitMinutes: 200,
      decisionSeconds: 37,
    });
    expect(
      await roomOp(inbox, "start-exact", { type: "start", fillBots: false }),
    ).toBe("ack");
    const events = await eventsWith(inbox, "GameCreated");
    const created = events.events.find((event) => event.type === "GameCreated");
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(created.state.config.decisionSeconds).toBe(37);
    expect(created.state.matchDeadline).toBe(
      created.state.startedAt + 200 * 60_000,
    );
  });
  it("broadcasts voluntary bankruptcy and persists the next player", async () => {
    const { credentials, inboxes, state, seq } = await startFour();
    const seat = state.activeSeat;
    inboxes[seat].send({
      type: "intent",
      id: "declare-loss",
      atSeq: seq,
      action: { type: "DeclareBankruptcy" },
    });
    for (const inbox of inboxes) {
      const batch = await eventsWith(inbox, "PlayerBankrupt");
      const view = batch.events.reduce(applyEvent, state);
      expect(view.turnOrder).not.toContain(seat);
      expect(view.pending?.seat).toBe(state.turnOrder[1]);
      expect(view.players.find((p) => p.seat === seat)).toMatchObject({
        cash: 0,
        bankrupt: true,
      });
    }
    await closeInbox(inboxes[seat]);
    const back = await connect(credentials[seat]);
    expect((await back.next("welcome")).snapshot?.eliminated).toContain(seat);
  });
  it("persists unlimited settings across reconnect, schedules only decision timers and broadcasts an alarm roll", async () => {
    const response = await createRoom({
      name: "Alex",
      config: { timeLimitMinutes: null },
    });
    expect(response.status).toBe(201);
    const host = await response.json<RoomCredentials>();
    const guest = await join(host.roomCode, "Bo");
    const inbox = await connect(host);
    const guestInbox = await connect(guest);
    expect(
      (await inbox.next("welcome")).lobby.config.timeLimitMinutes,
    ).toBeNull();
    await guestInbox.next("welcome");
    expect(
      await roomOp(inbox, "start-unlimited", {
        type: "start",
        fillBots: false,
      }),
    ).toBe("ack");
    const created = await eventsWith(inbox, "GameCreated");
    const initial = created.events.find(
      (event) => event.type === "GameCreated",
    );
    if (initial?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(initial.state.config.timeLimitMinutes).toBeNull();
    expect(initial.state.matchDeadline).toBeNull();
    await eventsWith(guestInbox, "GameCreated");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const timers = await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql
        .exec<{ kind: string }>("SELECT kind FROM timers")
        .toArray(),
    );
    expect(timers).toEqual([{ kind: "decision" }]);
    await closeInbox(inbox);
    const reconnected = await connect(host, created.toSeq);
    const welcome = await reconnected.next("welcome");
    expect(welcome.lobby.config.timeLimitMinutes).toBeNull();
    const snapshot = await connect(host);
    expect((await snapshot.next("welcome")).snapshot?.matchDeadline).toBeNull();
    await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      const row = sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const state = JSON.parse(row.json) as GameState;
      if (!state.pending) throw new Error("Decision expected");
      const deadline = Date.now() - 1;
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({ ...state, pending: { ...state.pending, deadline } }),
      );
      sql.exec("UPDATE timers SET fire_at=? WHERE kind='decision'", deadline);
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const rolled = await eventsWith(reconnected, "DiceRolled");
    const broadcast = await eventsWith(guestInbox, "DiceRolled");
    expect(broadcast).toEqual(rolled);
    expect(rolled.events.some((event) => event.type === "GameOver")).toBe(
      false,
    );
  });
  it("sleeps abandoned matches, retains their deadline and resumes after eviction", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    await Promise.all(game.inboxes.map(closeInbox));
    const dormant = await runInDurableObject(
      stub,
      (_instance, durableState) => {
        const sql = durableState.storage.sql;
        return {
          sockets: durableState.getWebSockets().length,
          state: sql
            .exec<{ seq: number; json: string }>(
              "SELECT seq,json FROM state WHERE id=1",
            )
            .toArray()[0],
          timers: sql
            .exec<{ kind: string; fire_at: number }>(
              "SELECT kind,fire_at FROM timers ORDER BY kind",
            )
            .toArray(),
        };
      },
    );
    expect(dormant.sockets).toBe(0);
    expect(dormant.state.seq).toBe(game.seq);
    expect(dormant.timers.map((timer) => timer.kind)).toEqual([
      "grace:0",
      "grace:1",
      "grace:2",
      "grace:3",
      "match-end",
    ]);
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind LIKE 'grace:%'",
        Date.now() - 1,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const sleeping = await runInDurableObject(
      stub,
      async (_instance, durableState) => ({
        timers: durableState.storage.sql
          .exec<{ kind: string; fire_at: number }>(
            "SELECT kind,fire_at FROM timers",
          )
          .toArray(),
        alarm: await durableState.storage.getAlarm(),
        seq: durableState.storage.sql
          .exec<{ seq: number }>("SELECT seq FROM state WHERE id=1")
          .toArray()[0].seq,
      }),
    );
    expect(sleeping.timers).toEqual([
      { kind: "match-end", fire_at: game.state.matchDeadline },
    ]);
    expect(sleeping.alarm).toBe(game.state.matchDeadline);
    expect(sleeping.seq).toBe(game.seq);
    // An old deployment may leave a due bot timer in an already abandoned room.
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec(
        "INSERT INTO timers(kind,fire_at) VALUES('bot',?)",
        Date.now() - 1,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(
      await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec<{ seq: number }>("SELECT seq FROM state WHERE id=1")
            .toArray()[0].seq,
      ),
    ).toBe(game.seq);
    await evictDurableObject(stub);
    const resumed = await connect(game.credentials[0]);
    const welcome = await resumed.next("welcome");
    expect(welcome.seq).toBe(game.seq);
    expect(welcome.snapshot?.matchDeadline).toBe(game.state.matchDeadline);
    expect(welcome.snapshot?.pending?.deadline).toBe(
      game.state.pending?.deadline,
    );
    expect(
      await runInDurableObject(stub, (_instance, durableState) => ({
        turnTimers: durableState.storage.sql
          .exec("SELECT kind FROM timers WHERE kind IN ('decision','bot')")
          .toArray().length,
        takeover: durableState.storage.sql
          .exec("SELECT v FROM meta WHERE k='takeover:0'")
          .toArray().length,
      })),
    ).toEqual({ turnTimers: 1, takeover: 0 });
  });

  it("expires an abandoned match once without replaying two hours of bot moves", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    await Promise.all(game.inboxes.map(closeInbox));
    await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      const row = sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({ ...saved, matchDeadline: Date.now() - 1 }),
      );
      sql.exec(
        "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('randomness',?)",
        Date.now() - 1,
      );
      sql.exec(
        "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('bot',?)",
        Date.now() - 1,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const ended = await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      const row = sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      return {
        state: JSON.parse(row.json) as GameState,
        events: sql
          .exec<{ json: string }>(
            "SELECT json FROM events WHERE seq>? ORDER BY seq",
            game.seq,
          )
          .toArray()
          .map((event) => JSON.parse(event.json) as { type: string }),
        timers: sql
          .exec<{ kind: string }>("SELECT kind FROM timers ORDER BY kind")
          .toArray()
          .map((timer) => timer.kind),
      };
    });
    expect(ended.state.status).toBe("finished");
    expect(
      ended.events.filter((event) => event.type === "GameOver"),
    ).toHaveLength(1);
    expect(ended.events.some((event) => event.type === "DiceRolled")).toBe(
      false,
    );
    expect(ended.timers).not.toContain("bot");
    expect(ended.timers).not.toContain("decision");
    expect(ended.timers).not.toContain("randomness");
    const resumed = await connect(game.credentials[0]);
    expect((await resumed.next("welcome")).snapshot?.result?.kind).toBe(
      "time-limit",
    );
  });

  it("leaves no application tables after room cleanup and ignores close callbacks", async () => {
    const host = await create();
    const inbox = await connect(host);
    await inbox.next("welcome");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const closed = new Promise<void>((resolve) =>
      inbox.socket.addEventListener("close", () => resolve(), { once: true }),
    );
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='cleanup'",
        Date.now() - 1,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    await closed;
    const missing = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${host.roomCode}`),
    );
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "room-not-found" });
    const missingJoin = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${host.roomCode}/join`, {
        method: "POST",
        body: JSON.stringify({ name: "Late" }),
      }),
    );
    expect(missingJoin.status).toBe(404);
    expect(await missingJoin.json()).toEqual({ error: "room-not-found" });
    const tables = () =>
      runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql
          .exec(
            "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('meta','seats','state','events','timers','commands')",
          )
          .toArray(),
      );
    expect(await tables()).toEqual([]);
    await evictDurableObject(stub);
    expect((await stub.fetch(`${origin}/missing`)).status).toBe(404);
    expect(await tables()).toEqual([]);
  });

  it("keeps unknown room reads, joins, health checks and alarms storage-free", async () => {
    const stub = env.GAME_ROOM.getByName("UNKNWN");
    const health = await stub.fetch(`${origin}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ kind: "game-room", status: "ok" });
    const missing = await stub.fetch(`${origin}/api/rooms/UNKNWN`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "room-not-found" });
    expect(await stub.join("Visitor")).toEqual({ error: "room-not-found" });
    const upgrade = await stub.fetch(
      new Request(`${origin}/ws/room/UNKNWN`, {
        headers: { Origin: origin, Upgrade: "websocket" },
      }),
    );
    expect(upgrade.status).toBe(404);
    expect(await upgrade.json()).toEqual({ error: "room-not-found" });
    await runInDurableObject(stub, async (instance, durableState) => {
      const room = instance as unknown as { alarm(): Promise<void> };
      await room.alarm();
      expect(
        durableState.storage.sql
          .exec(
            "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('meta','seats','state','events','timers','commands')",
          )
          .toArray(),
      ).toEqual([]);
      expect(await durableState.storage.getAlarm()).toBeNull();
    });
    await evictDurableObject(stub);
    const afterEviction = await stub.fetch(`${origin}/api/rooms/UNKNWN`);
    expect(afterEviction.status).toBe(404);
    expect(await afterEviction.json()).toEqual({ error: "room-not-found" });
    expect(
      await runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql
          .exec(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='meta'",
          )
          .toArray(),
      ),
    ).toEqual([]);
  });

  it("broadcasts lobby disconnects without adding grace timers or extending cleanup", async () => {
    const host = await create();
    const guest = await join(host.roomCode, "Bo");
    const hostInbox = await connect(host);
    await hostInbox.next("welcome");
    const guestInbox = await connect(guest);
    await guestInbox.next("welcome");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const readTimers = () =>
      runInDurableObject(stub, async (_instance, durableState) => ({
        timers: durableState.storage.sql
          .exec<{ kind: string; fire_at: number }>(
            "SELECT kind,fire_at FROM timers ORDER BY kind",
          )
          .toArray(),
        alarm: await durableState.storage.getAlarm(),
      }));
    const before = await readTimers();
    expect(before.timers.map((timer) => timer.kind)).toEqual(["cleanup"]);
    await closeInbox(guestInbox);
    for (;;) {
      const presence = await hostInbox.next("presence");
      if (presence.seat === guest.seat && presence.status === "away") break;
    }
    expect(await readTimers()).toEqual(before);
    const response = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${host.roomCode}`),
    );
    const body = await response.json<{
      lobby: { seats: { online: boolean }[] };
    }>();
    expect(body.lobby.seats[host.seat].online).toBe(true);
    expect(body.lobby.seats[guest.seat].online).toBe(false);
  });

  it("explicitly leaves the lobby and persists host authority on an online remaining human", async () => {
    const host = await create();
    const offlineGuest = await joinSeated(host.roomCode, "Bo");
    const nextHost = await joinSeated(host.roomCode, "Cam");
    const hostInbox = await connect(host);
    await hostInbox.next("welcome");
    const nextHostInbox = await connect(nextHost);
    await nextHostInbox.next("welcome");
    const closed = waitForClose(hostInbox);
    const response = await leave(host);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(await closed).toEqual({ code: 1008, reason: "Left room" });
    const shifted = await nextHostInbox.next("welcome");
    expect(shifted.you.seat).toBe(1);
    expect(shifted.lobby.hostSeat).toBe(1);
    expect(
      shifted.lobby.seats.map((seat) => [seat.name, seat.control]),
    ).toEqual([
      ["Bo", "human"],
      ["Cam", "human"],
      ["Place libre", null],
      ["Place libre", null],
    ]);
    const rejectedReconnect = await exports.default.fetch(
      new Request(`${origin}/ws/room/${host.roomCode}`, {
        headers: {
          Upgrade: "websocket",
          Origin: origin,
          "Sec-WebSocket-Protocol": `polytour, seat.${host.token}`,
        },
      }),
    );
    expect(rejectedReconnect.status).toBe(401);
    expect(await rejectedReconnect.json()).toEqual({ error: "unauthorized" });
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await closeInbox(nextHostInbox);
    await evictDurableObject(stub);
    const resumed = await connect(nextHost);
    const welcome = await resumed.next("welcome");
    expect(welcome.you.seat).toBe(1);
    expect(welcome.lobby.hostSeat).toBe(1);
    const guestInbox = await connect(offlineGuest);
    await guestInbox.next("welcome");
    guestInbox.send({
      type: "lobby",
      id: "former-guest-start",
      op: { type: "start", fillBots: false },
    });
    expect((await guestInbox.next("reject")).reason).toBe("host-only");
    resumed.send({
      type: "lobby",
      id: "new-host-settings",
      op: {
        type: "settings",
        config: { ...welcome.lobby.config, startingCash: 3_000_000 },
      },
    });
    expect((await resumed.next("ack")).id).toBe("new-host-settings");
    expect((await readLobby(host.roomCode)).config.startingCash).toBe(
      3_000_000,
    );
    for (const type of ["add-bot", "remove-bot"] as const) {
      resumed.send({ type: "lobby", id: type, op: { type, seat: 2 } });
      expect((await resumed.next("ack")).id).toBe(type);
    }
    resumed.send({
      type: "lobby",
      id: "new-host-start",
      op: { type: "start", fillBots: false },
    });
    expect((await resumed.next("ack")).id).toBe("new-host-start");
    const events = await resumed.next("events");
    expect(
      events.events.find((event) => event.type === "GameCreated"),
    ).toMatchObject({
      state: {
        players: [
          { seat: 0, name: "Bo" },
          { seat: 1, name: "Cam" },
        ],
      },
    });
  });

  it("keeps the host when a guest quits but retains seats for ordinary lobby disconnections", async () => {
    const host = await create();
    const guest = await joinSeated(host.roomCode, "Bo");
    const lastGuest = await joinSeated(host.roomCode, "Cam");
    const hostInbox = await connect(host);
    await hostInbox.next("welcome");
    const guestInbox = await connect(guest);
    await guestInbox.next("welcome");
    const lastGuestInbox = await connect(lastGuest);
    await lastGuestInbox.next("welcome");
    await closeInbox(hostInbox);
    const disconnected = await readLobby(host.roomCode);
    expect(disconnected.hostSeat).toBe(host.seat);
    expect(disconnected.seats[host.seat]).toMatchObject({
      control: "human",
      online: false,
    });
    expect(disconnected.seats[lastGuest.seat].name).toBe("Cam");
    const resumed = await connect(host);
    await resumed.next("welcome");
    const closed = waitForClose(guestInbox);
    expect((await leave(guest)).status).toBe(200);
    await closed;
    const departed = await readLobby(host.roomCode);
    expect(departed.hostSeat).toBe(host.seat);
    expect(departed.seats[guest.seat]).toMatchObject({
      name: "Cam",
      control: "human",
      online: true,
    });
    expect((await lastGuestInbox.next("welcome")).you.seat).toBe(1);
    expect((await join(host.roomCode, "Replacement")).seat).toBe(2);
    expect((await leave(guest)).status).toBe(401);
  });

  it("closes every tab, clears departed commands and ignores callbacks after the lobby seat is reused", async () => {
    const host = await create();
    const guest = await joinSeated(host.roomCode, "Bo");
    const hostInboxes = [await connect(host), await connect(host)];
    const guestInbox = await connect(guest);
    const welcome = await hostInboxes[0].next("welcome");
    await hostInboxes[1].next("welcome");
    await guestInbox.next("welcome");
    hostInboxes[0].send({
      type: "lobby",
      id: "reused-command",
      op: { type: "settings", config: welcome.lobby.config },
    });
    await hostInboxes[0].next("ack");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (instance, durableState) => {
      (
        instance as unknown as { departedSockets: WebSocket[] }
      ).departedSockets = durableState.getWebSockets(`seat:${host.seat}`);
    });
    const closes = hostInboxes.map(waitForClose);
    expect((await leave(host)).status).toBe(200);
    expect(await Promise.all(closes)).toEqual([
      { code: 1008, reason: "Left room" },
      { code: 1008, reason: "Left room" },
    ]);
    expect(
      await runInDurableObject(stub, (_instance, durableState) => ({
        seats: durableState.storage.sql
          .exec("SELECT seat FROM seats WHERE seat=0")
          .toArray(),
        commands: durableState.storage.sql
          .exec("SELECT id FROM commands WHERE seat=0")
          .toArray(),
      })),
    ).toEqual({ seats: [{ seat: 0 }], commands: [] });
    const replacement = await joinSeated(host.roomCode, "Replacement");
    expect(replacement.seat).toBe(1);
    const stalePresence = await runInDurableObject(stub, async (instance) => {
      const handlers = instance as unknown as {
        departedSockets: WebSocket[];
        webSocketClose(socket: WebSocket): Promise<void>;
        webSocketError(socket: WebSocket): Promise<void>;
        broadcast(message: ServerMessage): void;
      };
      const messages: ServerMessage[] = [];
      const original = handlers.broadcast;
      handlers.broadcast = (message) => messages.push(message);
      try {
        for (const socket of handlers.departedSockets) {
          await handlers.webSocketClose(socket);
          await handlers.webSocketError(socket);
        }
      } finally {
        handlers.broadcast = original;
      }
      return messages.filter((message) => message.type === "presence").length;
    });
    expect(stalePresence).toBe(0);
    const reused = await readLobby(host.roomCode);
    expect(reused.hostSeat).toBe(0);
    expect(reused.seats[replacement.seat]).toMatchObject({
      name: "Replacement",
      control: "human",
      online: false,
    });
    const replacementInbox = await connect(replacement);
    await replacementInbox.next("welcome");
    const guestClosed = waitForClose(guestInbox);
    expect((await leave(guest)).status).toBe(200);
    await guestClosed;
    replacementInbox.send({
      type: "lobby",
      id: "reused-command",
      op: { type: "settings", config: welcome.lobby.config },
    });
    expect((await replacementInbox.next("ack")).id).toBe("reused-command");
  });

  it("falls back to seat zero for legacy lobbies without persisted host metadata", async () => {
    const host = await create();
    const guest = await join(host.roomCode, "Bo");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec("DELETE FROM meta WHERE k='host'"),
    );
    await evictDurableObject(stub);
    const hostInbox = await connect(host);
    const welcome = await hostInbox.next("welcome");
    expect(welcome.lobby.hostSeat).toBe(host.seat);
    const guestInbox = await connect(guest);
    await guestInbox.next("welcome");
    hostInbox.send({
      type: "lobby",
      id: "legacy-host",
      op: { type: "settings", config: welcome.lobby.config },
    });
    expect((await hostInbox.next("ack")).id).toBe("legacy-host");
    const closed = waitForClose(hostInbox);
    expect((await leave(host)).status).toBe(200);
    await closed;
    expect((await readLobby(host.roomCode)).hostSeat).toBe(0);
  });

  it("makes the next human host after everyone leaves even when bots occupy earlier seats", async () => {
    const host = await create();
    const guest = await join(host.roomCode, "Bo");
    expect((await leave(host)).status).toBe(200);
    const guestInbox = await connect(guest);
    await guestInbox.next("welcome");
    guestInbox.send({
      type: "lobby",
      id: "earlier-bot",
      op: { type: "add-bot", seat: 1 },
    });
    expect((await guestInbox.next("ack")).id).toBe("earlier-bot");
    expect(
      await roomOp(guestInbox, "last-leader-lock", {
        type: "lock",
        locked: true,
      }),
    ).toBe("ack");
    const closed = waitForClose(guestInbox);
    expect((await leave(guest)).status).toBe(200);
    await closed;
    expect((await readLobby(host.roomCode)).locked).toBe(false);
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await evictDurableObject(stub);
    const replacement = await join(host.roomCode, "Replacement");
    expect(replacement.seat).toBe(1);
    const replacementInbox = await connect(replacement);
    const welcome = await replacementInbox.next("welcome");
    expect(welcome.lobby.hostSeat).toBe(replacement.seat);
    expect(welcome.lobby.seats[0].control).toBe("bot");
    replacementInbox.send({
      type: "lobby",
      id: "new-human-start",
      op: { type: "start", fillBots: false },
    });
    expect((await replacementInbox.next("ack")).id).toBe("new-human-start");
    expect(
      (await replacementInbox.next("events")).events.some(
        (event) => event.type === "GameCreated",
      ),
    ).toBe(true);
  });

  it("rejects unauthenticated, foreign-token and cross-origin departures without changing the room", async () => {
    const host = await create();
    const foreign = await create();
    const inbox = await connect(host);
    await inbox.next("welcome");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const readStored = () =>
      runInDurableObject(stub, (_instance, durableState) => ({
        meta: durableState.storage.sql
          .exec("SELECT k,v FROM meta ORDER BY k")
          .toArray(),
        seats: durableState.storage.sql
          .exec("SELECT seat,name,control,token_hash FROM seats ORDER BY seat")
          .toArray(),
        timers: durableState.storage.sql
          .exec("SELECT kind,fire_at FROM timers ORDER BY kind")
          .toArray(),
        sockets: durableState
          .getWebSockets()
          .filter((socket) => socket.readyState === WebSocket.OPEN).length,
      }));
    const before = await readStored();
    for (const [headers, status] of [
      [{ Origin: origin }, 401],
      [{ Origin: origin, Authorization: "Bearer test-token-not-real" }, 401],
      [{ Origin: origin, Authorization: `Bearer ${foreign.token}` }, 401],
      [
        { Origin: "https://evil.test", Authorization: `Bearer ${host.token}` },
        403,
      ],
    ] as const) {
      const response = await exports.default.fetch(
        new Request(`${origin}/api/rooms/${host.roomCode}/leave`, {
          method: "POST",
          headers,
        }),
      );
      expect(response.status).toBe(status);
      expect(await readStored()).toEqual(before);
    }
    const missing = await leave({ ...host, roomCode: "ZZYYYY" });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "room-not-found" });
  });

  it.each(["active", "finished"] as const)(
    "preserves %s matches and their seat credentials on explicit departure",
    async (status) => {
      const host = await create();
      const hostInbox = await connect(host);
      await hostInbox.next("welcome");
      expect(
        await roomOp(hostInbox, "local-player", {
          type: "add-local",
          seat: 1,
          name: "Sam",
        }),
      ).toBe("ack");
      const guest = await joinSeated(host.roomCode, "Bo");
      const guestInbox = await connect(guest);
      await guestInbox.next("welcome");
      expect(
        await roomOp(hostInbox, "start", { type: "start", fillBots: false }),
      ).toBe("ack");
      await hostInbox.next("events");
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      const secondTab = await connect(host);
      await secondTab.next("welcome");
      if (status === "finished") {
        await runInDurableObject(stub, (_instance, durableState) => {
          const row = durableState.storage.sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0];
          const state = JSON.parse(row.json) as GameState;
          durableState.storage.sql.exec(
            "UPDATE state SET json=? WHERE id=1",
            JSON.stringify({ ...state, matchDeadline: Date.now() - 1 }),
          );
          durableState.storage.sql.exec(
            "UPDATE timers SET fire_at=? WHERE kind='match-end'",
            Date.now() - 1,
          );
        });
        expect(await runDurableObjectAlarm(stub)).toBe(true);
      }
      const readStored = () =>
        runInDurableObject(stub, (_instance, durableState) => ({
          state: durableState.storage.sql
            .exec("SELECT seq,json FROM state WHERE id=1")
            .toArray(),
          seats: durableState.storage.sql
            .exec(
              "SELECT seat,name,control,token_hash FROM seats ORDER BY seat",
            )
            .toArray(),
          commands: durableState.storage.sql
            .exec("SELECT seat,id FROM commands ORDER BY seat,id")
            .toArray(),
          locals: durableState.storage.sql
            .exec("SELECT seat,controller FROM local_seats ORDER BY seat")
            .toArray(),
          host: durableState.storage.sql
            .exec("SELECT v FROM meta WHERE k='host'")
            .toArray(),
        }));
      const before = await readStored();
      const closes = [hostInbox, secondTab].map(waitForClose);
      const leftAt = Date.now();
      expect((await leave(host)).status).toBe(200);
      expect(await Promise.all(closes)).toEqual([
        { code: 1008, reason: "Left room" },
        { code: 1008, reason: "Left room" },
      ]);
      for (const seat of [0, 1]) {
        for (;;) {
          const presence = await guestInbox.next("presence");
          if (presence.seat === seat && presence.status === "away") break;
        }
      }
      expect(await readStored()).toEqual(before);
      const lobby = await readLobby(host.roomCode);
      expect(lobby.hostSeat).toBe(host.seat);
      expect(lobby.seats[host.seat]).toMatchObject({
        control: "human",
        online: false,
      });
      expect(lobby.seats[1]).toMatchObject({
        name: "Sam",
        control: "human",
        online: false,
        controller: host.seat,
      });
      const grace = await runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql
          .exec<{ kind: string; fire_at: number }>(
            "SELECT kind,fire_at FROM timers WHERE kind IN ('grace:0','grace:1') ORDER BY kind",
          )
          .toArray(),
      );
      if (status === "active") {
        expect(grace.map((timer) => timer.kind)).toEqual([
          "grace:0",
          "grace:1",
        ]);
        for (const timer of grace) {
          expect(timer.fire_at).toBeGreaterThanOrEqual(leftAt + 60_000);
          expect(timer.fire_at).toBeLessThanOrEqual(Date.now() + 60_000);
        }
      } else expect(grace).toEqual([]);
      const resumed = await connect(host);
      expect(
        (await resumed.next("welcome")).lobby.seats
          .slice(0, 2)
          .map((seat) => seat.online),
      ).toEqual([true, true]);
      expect(
        await runInDurableObject(stub, (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT kind FROM timers WHERE kind IN ('grace:0','grace:1')")
            .toArray(),
        ),
      ).toEqual([]);
    },
  );

  it("starts reconnect grace for humans who left the lobby and lets a bot take over", async () => {
    const host = await create();
    const guest = await join(host.roomCode, "Bo");
    const hostInbox = await connect(host);
    await hostInbox.next("welcome");
    const guestInbox = await connect(guest);
    await guestInbox.next("welcome");
    await closeInbox(guestInbox);
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    expect(
      await runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql
          .exec("SELECT kind FROM timers WHERE kind LIKE 'grace:%'")
          .toArray(),
      ),
    ).toEqual([]);
    hostInbox.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: true },
    });
    const started = await hostInbox.next("events");
    const created = started.events.find(
      (event) => event.type === "GameCreated",
    );
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    const grace = await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql
        .exec<{ kind: string; fire_at: number }>(
          "SELECT kind,fire_at FROM timers WHERE kind LIKE 'grace:%'",
        )
        .toArray(),
    );
    expect(grace).toEqual([
      {
        kind: `grace:${guest.seat}`,
        fire_at: created.state.startedAt + 60_000,
      },
    ]);
    await runInDurableObject(stub, async (instance, durableState) => {
      const sql = durableState.storage.sql;
      const row = sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      // Anchor this case on the absent guest's first roll, regardless of the
      // shuffled starting order; the real connection/grace flow stays intact.
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          activeSeat: guest.seat,
          pending: {
            kind: "roll",
            seat: guest.seat,
            deadline: saved.pending?.deadline,
          },
        }),
      );
      const room = instance as unknown as { updateTimers(): Promise<void> };
      await room.updateTimers();
      sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind=?",
        Date.now() - 1,
        `grace:${guest.seat}`,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    for (;;) {
      const presence = await hostInbox.next("presence");
      if (presence.seat === guest.seat && presence.status === "bot") break;
    }
    const takeover = await runInDurableObject(
      stub,
      (_instance, durableState) => {
        const sql = durableState.storage.sql;
        const row = sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0];
        return {
          meta: sql
            .exec<{ v: string }>(
              "SELECT v FROM meta WHERE k=?",
              `takeover:${guest.seat}`,
            )
            .toArray()[0]?.v,
          timers: sql
            .exec<{ kind: string }>(
              "SELECT kind FROM timers WHERE kind IN ('bot','decision')",
            )
            .toArray()
            .map((timer) => timer.kind),
          deadline: (JSON.parse(row.json) as GameState).matchDeadline,
        };
      },
    );
    expect(takeover).toEqual({
      meta: "true",
      timers: ["bot"],
      deadline: created.state.matchDeadline,
    });
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='bot'",
        Date.now() - 1,
      ),
    );
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const moved = await nextRoll(hostInbox, stub);
    expect(
      moved.events.some(
        (event) => event.type === "DiceRolled" && event.seat === guest.seat,
      ),
    ).toBe(true);
  });

  it("does not rewrite unchanged timers or postpone a bot when another seat reconnects", async () => {
    const host = await create();
    const inbox = await connect(host);
    await inbox.next("welcome");
    inbox.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: true },
    });
    await inbox.next("events");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const timers = await runInDurableObject(
      stub,
      async (instance, durableState) => {
        const sql = durableState.storage.sql;
        const read = () =>
          sql
            .exec<{ kind: string; fire_at: number }>(
              "SELECT kind,fire_at FROM timers ORDER BY kind",
            )
            .toArray();
        const before = read();
        const changesBefore = sql
          .exec<{ changes: number }>("SELECT total_changes() AS changes")
          .toArray()[0].changes;
        const room = instance as unknown as { updateTimers(): Promise<void> };
        await room.updateTimers();
        await room.updateTimers();
        return {
          before,
          after: read(),
          changes:
            sql
              .exec<{ changes: number }>("SELECT total_changes() AS changes")
              .toArray()[0].changes - changesBefore,
        };
      },
    );
    expect(timers.after).toEqual(timers.before);
    expect(timers.changes).toBe(0);
  });

  it.each([
    [2_000_000, "LeftIsland"],
    [100_000, "DiceRolled"],
  ] as const)(
    "a Lost Island bot with %i cash acts before its decision deadline",
    async (cash, eventType) => {
      const host = await create("secure", 1);
      const inbox = await connect(host);
      await inbox.next("welcome");
      expect(
        await roomOp(inbox, "start-island", { type: "start", fillBots: false }),
      ).toBe("ack");
      await inbox.next("events");
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      const timing = await runInDurableObject(
        stub,
        async (instance, durableState) => {
          const sql = durableState.storage.sql;
          const saved = JSON.parse(
            sql
              .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
              .toArray()[0].json,
          ) as GameState;
          const now = Date.now();
          const deadline = now + 60_000;
          sql.exec(
            "UPDATE state SET json=? WHERE id=1",
            JSON.stringify({
              ...saved,
              config: { ...saved.config, decisionSeconds: 60 },
              activeSeat: 1,
              players: saved.players.map((player) =>
                player.seat === 1
                  ? {
                      ...player,
                      position: 8,
                      onIsland: true,
                      islandTurns: 0,
                      cash,
                    }
                  : player,
              ),
              pending: { kind: "island", seat: 1, fee: 200_000, deadline },
            }),
          );
          sql.exec("DELETE FROM timers WHERE kind IN ('bot','decision')");
          const room = instance as unknown as { updateTimers(): Promise<void> };
          await room.updateTimers();
          const timers = sql
            .exec<{ kind: string; fire_at: number }>(
              "SELECT kind,fire_at FROM timers WHERE kind IN ('bot','decision')",
            )
            .toArray();
          // Keep the platform alarm in the future; invoke it explicitly after only
          // the SQL timer is due, avoiding a race with workerd's automatic alarm.
          await durableState.storage.setAlarm(now + 30_000);
          sql.exec(
            "UPDATE timers SET fire_at=? WHERE kind='bot'",
            Date.now() - 1,
          );
          return { now, deadline, timers };
        },
      );
      expect(timing.timers).toEqual([
        { kind: "bot", fire_at: timing.now + BOT_TIMING.choice },
      ]);
      expect(timing.timers[0].fire_at).toBeLessThan(timing.deadline);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      const events = await eventsWith(inbox, eventType);
      expect(events.events).toContainEqual(
        expect.objectContaining({ type: eventType, seat: 1 }),
      );
    },
  );

  it.each(["easy", "medium", "hard"] as const)(
    "persists %s bot difficulty through settings, eviction, reconnect and bot alarm",
    async (level) => {
      const host = await create("secure", 1);
      const inbox = await connect(host);
      const welcome = await inbox.next("welcome");
      expect(welcome.lobby.config.botDifficulty).toBe("medium");
      expect(
        await roomOp(inbox, "set-level", {
          type: "settings",
          config: { ...welcome.lobby.config, botDifficulty: level },
        }),
      ).toBe("ack");
      expect((await lobbyOf(host.roomCode)).config.botDifficulty).toBe(level);
      expect(
        await roomOp(inbox, "start-level", { type: "start", fillBots: false }),
      ).toBe("ack");
      await inbox.next("events");
      expect(
        await roomOp(inbox, "late-level", {
          type: "settings",
          config: { ...welcome.lobby.config, botDifficulty: "easy" },
        }),
      ).toBe("game-already-started");
      await closeInbox(inbox);
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      await runInDurableObject(stub, (_instance, durableState) => {
        const sql = durableState.storage.sql;
        const state = JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
        expect(state.config.botDifficulty).toBe(level);
        sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...state,
            round: BOT_POLICY.easyLapsePeriod - 2,
            activeSeat: 1,
            players: state.players.map((player) =>
              player.seat === 1
                ? { ...player, position: 1, cash: 2_000_000 }
                : player,
            ),
            pending: {
              kind: "buy",
              seat: 1,
              tile: 1,
              maxLevel: 2,
              deadline: Date.now() + 60_000,
            },
          }),
        );
      });
      await evictDurableObject(stub);
      const resumed = await connect(host);
      const recovered = await resumed.next("welcome");
      expect(recovered.snapshot?.config.botDifficulty).toBe(level);
      expect(recovered.lobby.config.botDifficulty).toBe(level);
      await runInDurableObject(stub, async (_instance, durableState) => {
        await durableState.storage.setAlarm(Date.now() + 30_000);
        durableState.storage.sql.exec(
          "UPDATE timers SET fire_at=? WHERE kind='bot'",
          Date.now() - 1,
        );
      });
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      const batch = await eventsWith(resumed, "PropertyBought");
      expect(batch.events).toContainEqual(
        expect.objectContaining({
          type: "PropertyBought",
          seat: 1,
          tile: 1,
          level: level === "easy" ? 1 : 2,
        }),
      );
    },
  );

  it("freezes mixed bot choices through reload, alarms, another lobby and shifted seats", async () => {
    const host = await create("secure", 3);
    let inbox = await connect(host);
    const welcome = await inbox.next("welcome");
    const levels = ["easy", "hard", "medium"] as const;
    for (const [index, difficulty] of levels.entries())
      expect(
        await roomOp(inbox, `pick-${index}`, {
          type: "bot-difficulty",
          seat: index + 1,
          difficulty,
        }),
      ).toBe("ack");
    expect(
      await roomOp(inbox, "new-default", {
        type: "settings",
        config: {
          ...welcome.lobby.config,
          botDifficulty: "hard",
          timeLimitMinutes: null,
        },
      }),
    ).toBe("ack");
    const botLevels = async () =>
      (await lobbyOf(host.roomCode)).seats
        .filter((entry) => entry.control === "bot")
        .map((entry) => entry.botDifficulty);
    expect(await botLevels()).toEqual(levels);
    await closeInbox(inbox);
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await evictDurableObject(stub);
    inbox = await connect(host);
    expect(
      (await inbox.next("welcome")).lobby.seats
        .slice(1)
        .map((entry) => entry.botDifficulty),
    ).toEqual(levels);
    expect(
      await roomOp(inbox, "mixed-start", { type: "start", fillBots: false }),
    ).toBe("ack");
    const batch = await eventsWith(inbox, "GameCreated");
    const created = batch.events.find((event) => event.type === "GameCreated");
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(created.state.config).toMatchObject({
      botDifficulty: "hard",
      timeLimitMinutes: null,
      turnOrderRule: "clockwise",
      festivalDistribution: "spread",
    });
    expect(created.state.matchDeadline).toBeNull();
    expect(created.state.players.map((player) => player.botDifficulty)).toEqual(
      [undefined, ...levels],
    );
    expect(
      await roomOp(inbox, "late-pick", {
        type: "bot-difficulty",
        seat: 1,
        difficulty: "hard",
      }),
    ).toBe("game-already-started");
    for (const seat of [1, 2, 3] as const) {
      await runInDurableObject(stub, async (_instance, durableState) => {
        const sql = durableState.storage.sql;
        const state = JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
        sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...state,
            round: BOT_POLICY.easyLapsePeriod - 2,
            activeSeat: seat,
            players: state.players.map((player) => ({
              ...player,
              properties: player.properties.filter((tile) => tile !== 1),
              ...(player.seat === seat ? { position: 1, cash: 2_000_000 } : {}),
            })),
            properties: state.properties.map((property) =>
              property.tile === 1
                ? { ...property, owner: null, level: 0 }
                : property,
            ),
            pending: {
              kind: "buy",
              seat,
              tile: 1,
              maxLevel: 2,
              deadline: Date.now() + 60_000,
            },
          }),
        );
        sql.exec(
          "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('bot',?)",
          Date.now() - 1,
        );
        await durableState.storage.setAlarm(Date.now() + 30_000);
      });
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      expect((await eventsWith(inbox, "PropertyBought")).events).toContainEqual(
        expect.objectContaining({
          type: "PropertyBought",
          seat,
          tile: 1,
          level: seat === 1 ? 1 : 2,
        }),
      );
    }
    await closeInbox(inbox);
    await evictDurableObject(stub);
    inbox = await connect(host);
    expect(
      (await inbox.next("welcome")).snapshot?.players.map(
        (player) => player.botDifficulty,
      ),
    ).toEqual([undefined, ...levels]);
    expect(
      await roomOp(inbox, "mixed-return", { type: "return-to-lobby" }),
    ).toBe("ack");
    expect(await botLevels()).toEqual(levels);
    expect(
      await roomOp(inbox, "remove-middle", { type: "remove-bot", seat: 2 }),
    ).toBe("ack");
    expect(await botLevels()).toEqual(["easy", "medium"]);
    expect(
      await roomOp(inbox, "fill-again", { type: "start", fillBots: true }),
    ).toBe("ack");
    const second = await eventsWith(inbox, "GameCreated");
    const restarted = second.events.find(
      (event) => event.type === "GameCreated",
    );
    expect(
      restarted?.type === "GameCreated"
        ? restarted.state.players.map((player) => player.botDifficulty)
        : [],
    ).toEqual([undefined, "easy", "medium", "hard"]);
  });

  it("restricts individual bot choices to a room leader and a real lobby bot", async () => {
    const host = await create();
    const guest = await joinSeated(host.roomCode, "Guest");
    const hostInbox = await connect(host);
    const guestInbox = await connect(guest);
    await hostInbox.next("welcome");
    await guestInbox.next("welcome");
    expect(
      await roomOp(hostInbox, "seat-bot", { type: "add-bot", seat: 2 }),
    ).toBe("ack");
    expect(
      await roomOp(guestInbox, "guest-level", {
        type: "bot-difficulty",
        seat: 2,
        difficulty: "easy",
      }),
    ).toBe("host-only");
    for (const seat of [0, 1, 3])
      expect(
        await roomOp(hostInbox, `not-bot-${seat}`, {
          type: "bot-difficulty",
          seat,
          difficulty: "hard",
        }),
      ).toBe("not-a-bot");
    expect(
      await roomOp(hostInbox, "leader-level", {
        type: "bot-difficulty",
        seat: 2,
        difficulty: "easy",
      }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).seats[2].botDifficulty).toBe("easy");
    const op = { type: "bot-difficulty", seat: 2, difficulty: "easy" };
    for (const invalid of [
      { ...op, difficulty: "expert" },
      { ...op, seat: 8 },
      { ...op, extra: true },
    ])
      expect(
        ClientMessageSchema.safeParse({
          type: "lobby",
          id: "invalid-level",
          op: invalid,
        }).success,
      ).toBe(false);
  });

  it.each([false, true])(
    "loads an old seat schema without writing, then adds bot choices on mutation (%s)",
    async (choose) => {
      const host = await create("secure", 1);
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      await runInDurableObject(stub, (_instance, durableState) => {
        const sql = durableState.storage.sql;
        sql.exec("ALTER TABLE seats DROP COLUMN bot_difficulty");
        const room = JSON.parse(
          sql
            .exec<{ v: string }>("SELECT v FROM meta WHERE k='room'")
            .toArray()[0].v,
        ) as { config: Record<string, unknown> };
        delete room.config.botDifficulty;
        sql.exec("UPDATE meta SET v=? WHERE k='room'", JSON.stringify(room));
      });
      await evictDurableObject(stub);
      expect((await lobbyOf(host.roomCode)).seats[1].botDifficulty).toBe(
        "medium",
      );
      await runInDurableObject(stub, (_instance, durableState) => {
        expect(
          durableState.storage.sql
            .exec<{ name: string }>("PRAGMA table_info(seats)")
            .toArray()
            .map((column) => column.name),
        ).not.toContain("bot_difficulty");
      });
      const inbox = await connect(host);
      await inbox.next("welcome");
      if (choose)
        expect(
          await roomOp(inbox, "legacy-choice", {
            type: "bot-difficulty",
            seat: 1,
            difficulty: "easy",
          }),
        ).toBe("ack");
      expect(
        await roomOp(inbox, "legacy-start", { type: "start", fillBots: false }),
      ).toBe("ack");
      const created = (await eventsWith(inbox, "GameCreated")).events.find(
        (event) => event.type === "GameCreated",
      );
      expect(
        created?.type === "GameCreated"
          ? created.state.players[1].botDifficulty
          : null,
      ).toBe(choose ? "easy" : "medium");
      await runInDurableObject(stub, (_instance, durableState) => {
        expect(
          durableState.storage.sql
            .exec<{ bot_difficulty: string }>(
              "SELECT bot_difficulty FROM seats WHERE seat=1",
            )
            .toArray()[0].bot_difficulty,
        ).toBe(choose ? "easy" : "medium");
      });
    },
  );

  it("clears an individual bot choice when a human takes its place and uses the match default on disconnect", async () => {
    const host = await create("secure", 3);
    const inbox = await connect(host);
    const welcome = await inbox.next("welcome");
    expect(
      await roomOp(inbox, "easy-seat", {
        type: "bot-difficulty",
        seat: 1,
        difficulty: "easy",
      }),
    ).toBe("ack");
    expect(
      await roomOp(inbox, "hard-replacement", {
        type: "settings",
        config: { ...welcome.lobby.config, botDifficulty: "hard" },
      }),
    ).toBe("ack");
    expect(
      await roomOp(inbox, "replacement-start", {
        type: "start",
        fillBots: false,
      }),
    ).toBe("ack");
    await eventsWith(inbox, "GameCreated");
    const late = await join(host.roomCode, "Late");
    const lateInbox = await connect(late);
    const waiting = await lateInbox.next("welcome");
    if (!waiting.you.member) throw new Error("Waiting member expected");
    expect(
      await roomOp(inbox, "replace-easy", {
        type: "replace-bot",
        seat: 1,
        member: waiting.you.member,
      }),
    ).toBe("ack");
    const promoted = await lateInbox.next("welcome");
    expect(
      promoted.snapshot?.players.find((player) => player.seat === 1),
    ).toMatchObject({ control: "human", name: "Late" });
    expect(
      promoted.snapshot?.players.find((player) => player.seat === 1)
        ?.botDifficulty,
    ).toBeUndefined();
    expect(
      (await lobbyOf(host.roomCode)).seats[1].botDifficulty,
    ).toBeUndefined();
    await closeInbox(lateInbox);
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, async (_instance, durableState) => {
      const sql = durableState.storage.sql;
      const state = JSON.parse(
        sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0].json,
      ) as GameState;
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...state,
          activeSeat: 1,
          players: state.players.map((player) =>
            player.seat === 1
              ? { ...player, position: 1, cash: 2_000_000 }
              : player,
          ),
          pending: {
            kind: "buy",
            seat: 1,
            tile: 1,
            maxLevel: 2,
            deadline: Date.now() + 60_000,
          },
        }),
      );
      sql.exec("DELETE FROM timers WHERE kind IN ('bot','decision')");
      sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='grace:1'",
        Date.now() - 1,
      );
      await durableState.storage.setAlarm(Date.now() + 30_000);
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    await runInDurableObject(stub, async (_instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='bot'",
        Date.now() - 1,
      );
      await durableState.storage.setAlarm(Date.now() + 30_000);
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect((await eventsWith(inbox, "PropertyBought")).events).toContainEqual(
      expect.objectContaining({
        type: "PropertyBought",
        seat: 1,
        tile: 1,
        level: 2,
      }),
    );
    expect(
      await roomOp(inbox, "human-return", { type: "return-to-lobby" }),
    ).toBe("ack");
    expect(
      (await lobbyOf(host.roomCode)).seats[1].botDifficulty,
    ).toBeUndefined();
  });

  it("lets a bot act only after the animations of its previous move", async () => {
    const host = await create();
    const inbox = await connect(host);
    await inbox.next("welcome");
    inbox.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: true },
    });
    await inbox.next("events");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const result = await runInDurableObject(
      stub,
      async (instance, durableState) => {
        const sql = durableState.storage.sql;
        const row = sql
          .exec<{ seq: number; json: string }>(
            "SELECT seq,json FROM state WHERE id=1",
          )
          .toArray()[0];
        const saved = JSON.parse(row.json) as GameState;
        // A bot followed by another bot: whatever the dice, the next
        // decision belongs to a bot, so it is paced by the bot timer.
        const order = saved.turnOrder;
        const bot = order.find(
          (seat, index) =>
            seat !== host.seat &&
            order[(index + 1) % order.length] !== host.seat,
        );
        if (bot === undefined) throw new Error("Expected two bots in a row");
        sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...saved,
            activeSeat: bot,
            pending: { kind: "roll", seat: bot, deadline: Date.now() + 10_000 },
          }),
        );
        const room = instance as unknown as {
          beginDice(
            seat: Seat,
            action: { type: "Roll" },
            intentId: null,
            atSeq: number,
          ): Promise<void>;
        };
        const rolledAt = Date.now();
        await room.beginDice(bot, { type: "Roll" }, null, row.seq);
        const next = JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
        return {
          rolledAt,
          next,
          timers: sql
            .exec<{ kind: string; fire_at: number }>(
              "SELECT kind,fire_at FROM timers WHERE kind IN ('bot','decision')",
            )
            .toArray(),
        };
      },
    );
    expect(result.next.pending?.seat).not.toBe(host.seat);
    expect(result.timers).toEqual([
      { kind: "bot", fire_at: botDecisionAt(toPublic(result.next)) },
    ]);
    // At least the dice throw and a pause, not a fixed 900 ms.
    expect(result.timers[0].fire_at - result.rolledAt).toBeGreaterThanOrEqual(
      DECISION_TIMING.diceAnimation + BOT_TIMING.roll,
    );
  });

  it("measures zero SQL row writes for a timer refresh that previously rewrote five rows", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    const measured = await runInDurableObject(
      stub,
      async (instance, durableState) => {
        const sql = durableState.storage.sql;
        const saved = JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
        if (!saved.pending || saved.matchDeadline === null)
          throw new Error("Timed human decision expected");
        // Execute the exact previous timer write sequence against the same room.
        // Cursor counters include primary-key index writes, not just total_changes().
        const previous = [
          sql.exec("DELETE FROM timers WHERE kind IN ('bot','decision')")
            .rowsWritten,
          sql.exec(
            "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('match-end',?)",
            saved.matchDeadline,
          ).rowsWritten,
          sql.exec(
            "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('decision',?)",
            saved.pending.deadline,
          ).rowsWritten,
        ].reduce((total, count) => total + count, 0);
        const originalExec = sql.exec.bind(sql);
        let current = 0;
        const spy = vi
          .spyOn(sql, "exec")
          .mockImplementation(
            <T extends Record<string, SqlStorageValue>>(
              query: string,
              ...bindings: SqlStorageValue[]
            ) => {
              const cursor = originalExec<T>(query, ...bindings);
              current += cursor.rowsWritten;
              return cursor;
            },
          );
        const room = instance as unknown as { updateTimers(): Promise<void> };
        try {
          await room.updateTimers();
        } finally {
          spy.mockRestore();
        }
        return { previous, current };
      },
    );
    expect(measured).toEqual({ previous: 5, current: 0 });
  });

  it("answers clock sync without reading or writing SQLite", async () => {
    const host = await create();
    const inbox = await connect(host);
    await inbox.next("welcome");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, async (instance, durableState) => {
      const spy = vi.spyOn(durableState.storage.sql, "exec");
      try {
        const room = instance as unknown as {
          webSocketMessage(socket: WebSocket, frame: string): Promise<void>;
        };
        await room.webSocketMessage(
          durableState.getWebSockets()[0],
          JSON.stringify({ type: "ping", t: 123 }),
        );
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    });
    expect(await inbox.next("pong")).toMatchObject({ t: 123 });
  });

  it("suspends legacy beacon retries while nobody is connected and keeps the committed round", async () => {
    const host = await create("drand");
    const inbox = await connect(host);
    await inbox.next("welcome");
    inbox.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: true },
    });
    await inbox.next("events");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, async (instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ seq: number; json: string }>(
          "SELECT seq,json FROM state WHERE id=1",
        )
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      const room = instance as unknown as {
        beginDice(
          seat: Seat,
          action: { type: "Roll" },
          intentId: null,
          atSeq: number,
        ): Promise<void>;
      };
      await room.beginDice(saved.activeSeat, { type: "Roll" }, null, row.seq);
    });
    const commitment = (await inbox.next("randomness")).commitment;
    await closeInbox(inbox);
    expect(
      await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT kind FROM timers WHERE kind='randomness'")
            .toArray().length,
      ),
    ).toBe(0);
    await evictDurableObject(stub);
    const resumed = await connect(host);
    expect((await resumed.next("welcome")).randomness).toEqual({
      status: "waiting",
      commitment,
    });
    expect(
      await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT kind FROM timers WHERE kind='randomness'")
            .toArray().length,
      ),
    ).toBe(1);
  });

  it("defaults new rooms to immediate secure dice without external network calls", async () => {
    const externalFetch = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("External network must not be needed"));
    const { credentials, inboxes, state, seq } = await startFour();
    const reconnect = await connect(credentials[0]);
    const welcome = await reconnect.next("welcome");
    expect(welcome.lobby.config.randomnessMode).toBe("secure");

    const current = inboxes[state.activeSeat];
    current.send({
      type: "intent",
      id: "secure-default-roll",
      atSeq: seq,
      action: { type: "Roll" },
    });
    const committed = await current.next("randomness");
    expect(committed.status).toBe("committed");
    expect(committed.commitment).toMatchObject({
      mode: "secure",
      round: null,
      chainHash: null,
    });
    expect(committed.commitment?.availableAt).toBe(
      committed.commitment?.committedAt,
    );
    const events = await current.next("events");
    const rolled = events.events.find((event) => event.type === "DiceRolled");
    if (rolled?.type !== "DiceRolled") throw new Error("DiceRolled expected");
    expect(rolled.dice.every((die) => die >= 1 && die <= 6)).toBe(true);
    expect(events.proofs?.[0].proof).toMatchObject({
      mode: "secure",
      dice: rolled.dice,
      round: null,
      chainHash: null,
      randomness: null,
      signature: null,
      verified: false,
      source: "Web Crypto / server CSPRNG",
    });
    const resolved = await current.next("randomness");
    expect(resolved.status).toBe("resolved");
    expect(resolved.proof).toEqual(events.proofs?.[0].proof);
    expect(externalFetch).not.toHaveBeenCalled();
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    expect(
      await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT v FROM meta WHERE k='pendingDice'")
            .toArray().length,
      ),
    ).toBe(0);
  });

  it("keeps scaffold health checks and rejects the removed debug handshake", async () => {
    const response = await exports.default.fetch(
      new Request(`${origin}/api/health`),
    );
    expect(await response.json()).toEqual({ status: "ok" });
    expect(
      (await exports.default.fetch(new Request(`${origin}/ws/debug/hello`)))
        .status,
    ).toBe(404);
    const room = env.GAME_ROOM.getByName("TESTAA");
    expect(await (await room.fetch(`${origin}/health`)).json()).toEqual({
      kind: "game-room",
      status: "ok",
    });
  });

  it("does not create rooms by connecting and checks origin + seat capability", async () => {
    const missing = await exports.default.fetch(
      new Request(`${origin}/ws/room/ZZZZZZ`, {
        headers: { Upgrade: "websocket", Origin: origin },
      }),
    );
    expect(missing.status).toBe(404);
    const host = await create();
    const badOrigin = await exports.default.fetch(
      new Request(`${origin}/ws/room/${host.roomCode}`, {
        headers: { Upgrade: "websocket", Origin: "https://evil.test" },
      }),
    );
    expect(badOrigin.status).toBe(403);
    const noAuth = await exports.default.fetch(
      new Request(`${origin}/ws/room/${host.roomCode}`, {
        headers: { Upgrade: "websocket", Origin: origin },
      }),
    );
    expect(noAuth.status).toBe(401);
    const foreign = await create();
    const wrong = await exports.default.fetch(
      new Request(`${origin}/ws/room/${host.roomCode}`, {
        headers: {
          Upgrade: "websocket",
          Origin: origin,
          "Sec-WebSocket-Protocol": `polytour, seat.${foreign.token}`,
        },
      }),
    );
    expect(wrong.status).toBe(401);
  });

  it("uses four seats, validates settings and only allows the host to start", async () => {
    const host = await create();
    const second = await join(host.roomCode, "Bo");
    const hostSocket = await connect(host);
    const secondSocket = await connect(second);
    const welcome = await hostSocket.next("welcome");
    expect(welcome.lobby.seats).toHaveLength(4);
    expect(welcome.you.seat).toBe(0);
    await secondSocket.next("welcome");
    secondSocket.send({
      type: "lobby",
      id: "not-host",
      op: { type: "start", fillBots: true },
    });
    expect((await secondSocket.next("reject")).reason).toBe("host-only");
    hostSocket.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: true },
    });
    const events = await hostSocket.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    expect(
      created?.type === "GameCreated" ? created.state.players.length : 0,
    ).toBe(4);
    // A late arrival waits without a seat: for a bot's place or the next game.
    const lateJoin = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${host.roomCode}/join`, {
        method: "POST",
        body: JSON.stringify({ name: "Late" }),
      }),
    );
    expect(lateJoin.status).toBe(200);
    expect((await lateJoin.json<RoomCredentials>()).seat).toBeNull();
  });

  it("lets the host add and remove bots, then start with only the filled seats", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    await hostSocket.next("lobby");
    const lobbyOp = async (
      id: string,
      op: Record<string, unknown>,
      socket = hostSocket,
    ) => {
      socket.send({ type: "lobby", id, op });
      for (;;) {
        const reply = socket.messages.find(
          (message) =>
            (message.type === "ack" || message.type === "reject") &&
            message.id === id,
        );
        if (reply) {
          socket.messages.splice(socket.messages.indexOf(reply), 1);
          return reply.type === "reject" ? reply.reason : "ack";
        }
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    };
    const seats = async () =>
      (await hostSocket.next("lobby")).lobby.seats.map((seat) => [
        seat.name,
        seat.control,
      ]);
    // Alone at the table, the host cannot start without filling seats.
    expect(await lobbyOp("alone", { type: "start", fillBots: false })).toBe(
      "players-required",
    );
    expect(await lobbyOp("skip-bot-1", { type: "add-bot", seat: 2 })).toBe(
      "seat-order",
    );
    expect(await lobbyOp("bot-1", { type: "add-bot", seat: 1 })).toBe("ack");
    expect(await seats()).toEqual([
      ["Alex", "human"],
      ["Milo", "bot"],
      ["Place libre", null],
      ["Place libre", null],
    ]);
    expect(await lobbyOp("again", { type: "add-bot", seat: 1 })).toBe(
      "seat-taken",
    );
    expect(await lobbyOp("host-seat", { type: "add-bot", seat: 0 })).toBe(
      "seat-taken",
    );
    expect(await lobbyOp("human", { type: "remove-bot", seat: 0 })).toBe(
      "not-a-bot",
    );
    expect(await lobbyOp("empty", { type: "remove-bot", seat: 2 })).toBe(
      "not-a-bot",
    );
    expect(await lobbyOp("skip-bot-2", { type: "add-bot", seat: 3 })).toBe(
      "seat-order",
    );
    expect(await lobbyOp("bot-2", { type: "add-bot", seat: 2 })).toBe("ack");
    await hostSocket.next("lobby");
    expect(await lobbyOp("bot-3", { type: "add-bot", seat: 3 })).toBe("ack");
    await hostSocket.next("lobby");
    expect(await lobbyOp("drop-2", { type: "remove-bot", seat: 2 })).toBe(
      "ack",
    );
    expect(await seats()).toEqual([
      ["Alex", "human"],
      ["Milo", "bot"],
      ["Atlas", "bot"],
      ["Place libre", null],
    ]);
    expect(await lobbyOp("drop-1", { type: "remove-bot", seat: 1 })).toBe(
      "ack",
    );
    expect(await seats()).toEqual([
      ["Alex", "human"],
      ["Atlas", "bot"],
      ["Place libre", null],
      ["Place libre", null],
    ]);
    // A friend takes the first free place; only the host manages bots.
    const friend = await join(host.roomCode, "Bo");
    expect(friend.seat).toBe(2);
    await hostSocket.next("lobby");
    const friendSocket = await connect(friend);
    await friendSocket.next("welcome");
    expect(
      await lobbyOp("guest", { type: "add-bot", seat: 2 }, friendSocket),
    ).toBe("host-only");
    expect(await lobbyOp("start", { type: "start", fillBots: false })).toBe(
      "ack",
    );
    const events = await hostSocket.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(
      created.state.players.map((player) => [
        player.seat,
        player.name,
        player.control,
      ]),
    ).toEqual([
      [0, "Alex", "human"],
      [1, "Atlas", "bot"],
      [2, "Bo", "human"],
    ]);
    expect([...created.state.turnOrder].sort()).toEqual([0, 1, 2]);
    let started = (await hostSocket.next("lobby")).lobby;
    while (started.status === "lobby")
      started = (await hostSocket.next("lobby")).lobby;
    expect(started.status).toBe("playing");
    expect(started.seats[3].control).toBeNull();
    expect(await lobbyOp("late-bot", { type: "add-bot", seat: 3 })).toBe(
      "game-already-started",
    );
    const lateJoin = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${host.roomCode}/join`, {
        method: "POST",
        body: JSON.stringify({ name: "Late" }),
      }),
    );
    expect(lateJoin.status).toBe(200);
    expect((await lateJoin.json<RoomCredentials>()).seat).toBeNull();
    expect((await lobbyOf(host.roomCode)).waiting).toEqual([
      { id: expect.any(String), name: "Late", approved: true, online: false },
    ]);
  });

  it("starts a one-human room against a single bot and advances its first turn", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    hostSocket.send({
      type: "lobby",
      id: "bot",
      op: { type: "add-bot", seat: 1 },
    });
    await hostSocket.next("ack");
    hostSocket.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: false },
    });
    const events = await hostSocket.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(created.state.players.map((player) => player.seat)).toEqual([0, 1]);
    const seat = created.state.activeSeat;
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const state = JSON.parse(row.json) as GameState;
      if (!state.pending) throw new Error("Pending decision expected");
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...state,
          pending: { ...state.pending, deadline: Date.now() - 1 },
        }),
      );
      expect(
        durableState.storage.sql
          .exec<{ kind: string }>(
            "SELECT kind FROM timers WHERE kind IN ('decision','bot')",
          )
          .toArray()
          .map((timer) => timer.kind),
      ).toEqual([seat === 1 ? "bot" : "decision"]);
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind IN ('decision','bot')",
        Date.now() - 1,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const rolled = await nextRoll(hostSocket, stub);
    expect(
      rolled.events.some(
        (event) => event.type === "DiceRolled" && event.seat === seat,
      ),
    ).toBe(true);
  });

  it("rejects wrong-seat, malformed and stale intents without changing money or sequence", async () => {
    const { inboxes, state, seq } = await startFour();
    const wrongSeat = ((state.activeSeat + 1) % 4) as Seat;
    inboxes[wrongSeat].send({
      type: "intent",
      id: "wrong",
      atSeq: seq,
      action: { type: "Roll" },
    });
    expect((await inboxes[wrongSeat].next("reject")).reason).toBe(
      "not-your-turn",
    );
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "stale",
      atSeq: seq - 1,
      action: { type: "Roll" },
    });
    expect((await inboxes[state.activeSeat].next("reject")).reason).toBe(
      "stale",
    );
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "forged",
      atSeq: seq,
      action: { type: "Roll", dice: [6, 6] },
    });
    expect((await inboxes[state.activeSeat].next("reject")).reason).toBe(
      "malformed",
    );
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "roll",
      atSeq: seq,
      action: { type: "Roll" },
    });
    const events = await inboxes[state.activeSeat].next("events");
    expect(events.fromSeq).toBe(seq + 1);
    const rolled = events.events.find((event) => event.type === "DiceRolled");
    expect(
      rolled?.type === "DiceRolled"
        ? rolled.dice.every((die) => die >= 1 && die <= 6)
        : false,
    ).toBe(true);
    expect(events.proofs?.[0].proof.mode).toBe("secure");
    expect(JSON.stringify(events)).not.toMatch(/rngState|"deck"|token_hash/);
  });

  it("uses fresh server entropy for a Chance draw from a previously saved seeded deck", async () => {
    const host = await create();
    const original = await connect(host);
    await original.next("welcome");
    original.send({
      type: "lobby",
      id: "start-chance-test",
      op: { type: "start", fillBots: true },
    });
    await original.next("events");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          activeSeat: host.seat,
          deck: CHANCE_CARDS,
          discard: [],
          players: saved.players.map((player) =>
            player.seat === host.seat
              ? { ...player, position: 24, travelPending: true }
              : player,
          ),
          pending: {
            kind: "travel",
            seat: host.seat,
            fee: 0,
            targets: [12],
            deadline: Date.now() + 60_000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const resumed = await connect(host);
    const welcome = await resumed.next("welcome");
    expect(welcome.snapshot?.pending?.kind).toBe("travel");
    const entropy = vi.spyOn(crypto, "getRandomValues").mockImplementation(((
      values: Uint32Array,
    ) => {
      expect(values).toBeInstanceOf(Uint32Array);
      values.fill(5);
      return values;
    }) as typeof crypto.getRandomValues);
    try {
      resumed.send({
        type: "intent",
        id: "secure-chance",
        atSeq: welcome.seq,
        action: { type: "Travel", tile: 12 },
      });
      const drawn = await resumed.next("events");
      expect(drawn.events).toContainEqual({
        type: "CardDrawn",
        seat: host.seat,
        card: CHANCE_CARDS[5],
        kept: false,
      });
      expect(entropy).toHaveBeenCalledOnce();
      expect(JSON.stringify(drawn)).not.toMatch(
        /chanceEntropy|rngState|"deck"/,
      );
      const stored = await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
      );
      expect(stored).not.toContain("chanceEntropy");
      expect((JSON.parse(stored) as GameState).deck).not.toContain(
        CHANCE_CARDS[5],
      );
    } finally {
      entropy.mockRestore();
    }
  });

  it("broadcasts a Power Cut and persists it across eviction", async () => {
    const host = await create();
    const original = await connect(host);
    await original.next("welcome");
    original.send({
      type: "lobby",
      id: "start-power-cut",
      op: { type: "start", fillBots: true },
    });
    await original.next("events");
    const rival = ((host.seat + 1) % 4) as Seat;
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          activeSeat: host.seat,
          deck: ["Power Cut"],
          discard: [],
          properties: saved.properties.map((property) =>
            property.tile === 13
              ? { ...property, owner: rival, level: 1 }
              : property,
          ),
          players: saved.players.map((player) =>
            player.seat === host.seat
              ? { ...player, position: 24, travelPending: true }
              : player.seat === rival
                ? { ...player, properties: [13] }
                : player,
          ),
          pending: {
            kind: "travel",
            seat: host.seat,
            fee: 0,
            targets: [12],
            deadline: Date.now() + 60_000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const resumed = await connect(host);
    const welcome = await resumed.next("welcome");
    resumed.send({
      type: "intent",
      id: "power-cut-draw",
      atSeq: welcome.seq,
      action: { type: "Travel", tile: 12 },
    });
    const drawn = await resumed.next("events");
    expect(drawn.events).toContainEqual(
      expect.objectContaining({
        type: "DecisionOpened",
        pending: expect.objectContaining({
          kind: "card-target",
          card: "Power Cut",
          targets: [13],
        }),
      }),
    );
    resumed.send({
      type: "intent",
      id: "power-cut-target",
      atSeq: drawn.toSeq,
      action: { type: "ChooseTarget", tile: 13 },
    });
    const cut = await resumed.next("events");
    expect(cut.events).toContainEqual({
      type: "PowerCut",
      seat: host.seat,
      tile: 13,
      untilLap: 3,
      untilRound: 4,
    });
    await evictDurableObject(stub);
    const persisted = await runInDurableObject(
      stub,
      (_instance, durableState) =>
        JSON.parse(
          durableState.storage.sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState,
    );
    expect(
      persisted.properties.find((property) => property.tile === 13),
    ).toMatchObject({ owner: rival, powerCutUntilLap: 3 });
    expect(propertyRent(persisted, 13)).toBe(0);
  });

  it("recovers persisted state after eviction and always welcomes before replay", async () => {
    const { credentials, inboxes, state, seq } = await startFour();
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "roll",
      atSeq: seq,
      action: { type: "Roll" },
    });
    const rolled = await inboxes[state.activeSeat].next("events");
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    await evictDurableObject(stub);
    const reconnect = await connect(credentials[0], seq);
    const welcome = await reconnect.next("welcome");
    expect(welcome.snapshot).toBeNull();
    expect(welcome.seq).toBe(rolled.toSeq);
    const replay = await reconnect.next("events");
    expect(replay.events).toEqual(rolled.events);
    expect(replay.proofs).toEqual(rolled.proofs);
    expect(reconnect.received[0]?.type).toBe("welcome");
    const fresh = await connect(credentials[1]);
    const snapshot = await fresh.next("welcome");
    expect(snapshot.snapshot?.lastRoll).not.toBeNull();
    expect(JSON.stringify(snapshot)).not.toMatch(/rngState|"deck"|token_hash/);
  });

  it("resumes every seat and its deadline after a deploy restarts a live match", async () => {
    const { credentials, inboxes, state, seq } = await startFour();
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "roll",
      atSeq: seq,
      action: { type: "Roll" },
    });
    const rolled = await Promise.all(
      inboxes.map((inbox) => inbox.next("events")),
    );
    const toSeq = rolled[0].toSeq;
    const played = rolled[0].events.reduce(applyEvent, state);
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    const readSchedule = () =>
      runInDurableObject(stub, async (_instance, durableState) => ({
        timers: durableState.storage.sql
          .exec<{ kind: string; fire_at: number }>(
            "SELECT kind,fire_at FROM timers ORDER BY kind",
          )
          .toArray(),
        alarm: await durableState.storage.getAlarm(),
      }));
    const before = await readSchedule();
    // Guard the comparison below against an empty table passing vacuously.
    expect(before.timers.map((timer) => timer.kind)).toContain("decision");

    // A deploy restarts every Durable Object and drops every socket at once.
    await evictDurableObject(stub);

    // Half resume from their last sequence and replay, half ask for a snapshot:
    // both recovery paths have to land on the same authoritative state.
    const resumed = await Promise.all(
      credentials.map((credential, seat) =>
        connect(credential, seat < 2 ? seq : null),
      ),
    );
    const welcomes = await Promise.all(
      resumed.map((inbox) => inbox.next("welcome")),
    );
    for (const [seat, welcome] of welcomes.entries()) {
      expect(resumed[seat].received[0]?.type).toBe("welcome");
      expect(welcome.you.seat).toBe(seat);
      expect(welcome.seq).toBe(toSeq);
      expect(welcome.lobby.status).toBe("playing");
      // A deploy reconnect is far shorter than the 60 s grace, so no seat
      // becomes a bot and nobody loses their turn to the restart.
      expect(welcome.lobby.seats.map((entry) => entry.control)).toEqual([
        "human",
        "human",
        "human",
        "human",
      ]);
    }
    for (const inbox of resumed.slice(0, 2)) {
      const replay = await inbox.next("events");
      expect(replay.events).toEqual(rolled[0].events);
      expect(replay.toSeq).toBe(toSeq);
    }
    for (const welcome of welcomes.slice(2))
      expect(welcome.snapshot).toEqual(played);
    expect(
      welcomes.slice(0, 2).every((welcome) => welcome.snapshot === null),
    ).toBe(true);
    // The restart lands on the same decision deadline and the same alarm, so a
    // deploy costs a reconnect and never a turn.
    expect(await readSchedule()).toEqual(before);
  });

  it("rejects a late human roll before a delayed decision alarm commits dice", async () => {
    const { credentials, inboxes, state, seq } = await startFour();
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      if (!saved.pending) throw new Error("Pending roll expected");
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          pending: { ...saved.pending, deadline: Date.now() - 1 },
        }),
      );
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='decision'",
        Date.now() - 1,
      );
    });
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "too-late",
      atSeq: seq,
      action: { type: "Roll" },
    });
    expect((await inboxes[state.activeSeat].next("reject")).reason).toBe(
      "decision-expired",
    );
    expect(
      await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT v FROM meta WHERE k='pendingDice'")
            .toArray().length,
      ),
    ).toBe(0);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const events = await inboxes[state.activeSeat].next("events");
    expect(events.events.some((event) => event.type === "DiceRolled")).toBe(
      true,
    );
    expect(events.proofs?.[0].proof.mode).toBe("secure");
  });

  it("isolates event logs and rejects a fifth human seat", async () => {
    const game = await startFour();
    const other = await create();
    const fifth = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${game.credentials[0].roomCode}/join`, {
        method: "POST",
        body: JSON.stringify({ name: "Five" }),
      }),
    );
    expect(fifth.status).toBe(409);
    const otherSocket = await connect(other);
    const welcome = await otherSocket.next("welcome");
    expect(welcome.seq).toBe(0);
    expect(welcome.snapshot).toBeNull();
    expect(
      welcome.lobby.seats.filter((seat) => seat.control === "human"),
    ).toHaveLength(1);
  });

  it.each(["bot", "decision"] as const)(
    "uses a durable %s alarm to advance the correct seat",
    async (kind) => {
      const host = await create();
      const inbox = await connect(host);
      await inbox.next("welcome");
      inbox.send({
        type: "lobby",
        id: "start",
        op: { type: "start", fillBots: true },
      });
      await inbox.next("events");
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      await runInDurableObject(stub, (_instance, durableState) => {
        const row = durableState.storage.sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0];
        const state = JSON.parse(row.json) as GameState;
        if (!state.pending) throw new Error("Pending decision expected");
        const targetSeat = kind === "bot" ? 1 : 0;
        durableState.storage.sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...state,
            activeSeat: targetSeat,
            // Force exactly one decision, even if the shuffled seat has a usable skill.
            players: state.players.map((player) =>
              player.seat === targetSeat
                ? { ...player, skillReadyRound: state.round + 1 }
                : player,
            ),
            pending: {
              ...state.pending,
              seat: targetSeat,
              deadline: Date.now() - 1,
            },
          }),
        );
        durableState.storage.sql.exec(
          "DELETE FROM timers WHERE kind IN ('decision','bot')",
        );
        durableState.storage.sql.exec(
          "INSERT INTO timers(kind,fire_at) VALUES(?,?)",
          kind,
          Date.now() - 1,
        );
      });
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      let events = await inbox.next("events");
      if (
        kind === "bot" &&
        events.events.some((event) => event.type === "SkillUsed")
      ) {
        await runInDurableObject(stub, (_instance, durableState) =>
          durableState.storage.sql.exec(
            "UPDATE timers SET fire_at=? WHERE kind='bot'",
            Date.now() - 1,
          ),
        );
        await runDurableObjectAlarm(stub);
        events = await inbox.next("events");
      }
      expect(events.events.some((event) => event.type === "DiceRolled")).toBe(
        true,
      );
      const count = await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT kind FROM timers WHERE kind IN ('decision','bot')")
            .toArray().length,
      );
      expect(count).toBe(1);
    },
  );

  it("ends a timed match while drand is pending and discards the unresolved commitment", async () => {
    const host = await create("drand");
    const inbox = await connect(host);
    await inbox.next("welcome");
    inbox.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: true },
    });
    await inbox.next("events");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const state = JSON.parse(row.json) as GameState;
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({ ...state, matchDeadline: Date.now() - 1 }),
      );
      durableState.storage.sql.exec(
        "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('match-end',?)",
        Date.now() - 1,
      );
      durableState.storage.sql.exec(
        "INSERT OR REPLACE INTO meta(k,v) VALUES('pendingDice',?)",
        JSON.stringify({
          commitment: {
            mode: "drand",
            context: "test",
            availableAt: Date.now() + 60_000,
          },
          seat: state.activeSeat,
          action: { type: "Roll" },
          intentId: "pending",
          atSeq: 1,
        }),
      );
      durableState.storage.sql.exec(
        "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('randomness',?)",
        Date.now() + 60_000,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const events = await inbox.next("events");
    expect(
      events.events.some(
        (event) => event.type === "GameOver" && event.kind === "time-limit",
      ),
    ).toBe(true);
    expect(
      await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT v FROM meta WHERE k='pendingDice'")
            .toArray().length,
      ),
    ).toBe(0);
  });

  it("reserves the starter reveal before scheduling the first bot and ignores an early alarm", async () => {
    const host = await create();
    const inbox = await connect(host);
    await inbox.next("welcome");
    const entropy = vi
      .spyOn(crypto, "getRandomValues")
      .mockImplementationOnce(((array: Uint32Array) => {
        array.fill(0);
        return array;
      }) as typeof crypto.getRandomValues);
    try {
      inbox.send({
        type: "lobby",
        id: "start",
        op: { type: "start", fillBots: true },
      });
      const batch = await inbox.next("events");
      const created = batch.events.find(
        (event) => event.type === "GameCreated",
      );
      if (created?.type !== "GameCreated")
        throw new Error("GameCreated expected");
      const state = created.state;
      expect(state.startingTurnOrder).toEqual([3, 0, 1, 2]);
      expect(state.pending?.deadline).toBe(
        state.startedAt +
          DECISION_TIMING.startAnimation +
          decisionWindow(state.config, "roll"),
      );
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      const timing = await runInDurableObject(
        stub,
        async (instance, durableState) => {
          const sql = durableState.storage.sql;
          const room = instance as unknown as { alarm(): Promise<void> };
          await room.alarm();
          return {
            seq: sql
              .exec<{ seq: number }>("SELECT seq FROM state WHERE id=1")
              .toArray()[0].seq,
            timers: sql
              .exec<{ kind: string; fire_at: number }>(
                "SELECT kind,fire_at FROM timers WHERE kind IN ('bot','decision')",
              )
              .toArray(),
          };
        },
      );
      expect(timing.seq).toBe(batch.toSeq);
      expect(timing.timers).toEqual([
        {
          kind: "bot",
          fire_at:
            state.startedAt + DECISION_TIMING.startAnimation + BOT_TIMING.roll,
        },
      ]);
      expect(
        inbox.received.some(
          (message) =>
            message.type === "events" &&
            message.events.some((event) => event.type === "DiceRolled"),
        ),
      ).toBe(false);
    } finally {
      entropy.mockRestore();
    }
  });
  it("starts saved version-10 lobbies with their original shuffle and keeps that order after eviction", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE meta SET v='10' WHERE k='rulesVersion'",
      );
    });
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby.turnOrderRule).toBe("shuffled");
    const entropy = vi
      .spyOn(crypto, "getRandomValues")
      .mockImplementationOnce(((array: Uint32Array) => {
        array.fill(0);
        return array;
      }) as typeof crypto.getRandomValues);
    let original: PublicState;
    try {
      inbox.send({
        type: "lobby",
        id: "start",
        op: { type: "start", fillBots: true },
      });
      const batch = await inbox.next("events");
      const created = batch.events.find(
        (event) => event.type === "GameCreated",
      );
      if (created?.type !== "GameCreated")
        throw new Error("GameCreated expected");
      original = created.state;
      expect(original.startingTurnOrder).toEqual([3, 2, 0, 1]);
      expect(original.config.turnOrderRule).toBe("shuffled");
      expect(original.pending?.deadline).toBe(
        original.startedAt + decisionWindow(original.config, "roll"),
      );
    } finally {
      entropy.mockRestore();
    }
    await evictDurableObject(stub);
    const resumed = await connect(host);
    const snapshot = (await resumed.next("welcome")).snapshot;
    expect(snapshot?.startingTurnOrder).toEqual(original.startingTurnOrder);
    expect(snapshot?.turnOrder).toEqual(original.turnOrder);
  });
  it("starts saved version-11 lobbies with the original random festivals and keeps them after eviction", async () => {
    const host = await create();
    await Promise.all(
      ["Bo", "Cam", "Dee"].map((name) => join(host.roomCode, name)),
    );
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE meta SET v='11' WHERE k='rulesVersion'",
      );
    });
    await evictDurableObject(stub);
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby).toMatchObject({
      festivalDistribution: "random",
      turnOrderRule: "clockwise",
    });
    const entropy = vi
      .spyOn(crypto, "getRandomValues")
      .mockImplementationOnce(((array: Uint32Array) => {
        array.fill(0);
        return array;
      }) as typeof crypto.getRandomValues);
    let original: PublicState;
    try {
      expect(
        await roomOp(inbox, "version-11-festivals-start", {
          type: "start",
          fillBots: false,
        }),
      ).toBe("ack");
      const batch = await eventsWith(inbox, "GameCreated");
      const created = batch.events.find(
        (event) => event.type === "GameCreated",
      );
      if (created?.type !== "GameCreated")
        throw new Error("GameCreated expected");
      original = created.state;
      expect(original.config.festivalDistribution).toBe("random");
      // The old seed-0 setup shuffles all cities before taking its prefix.
      expect(original.festivalTiles).toEqual([3, 21, 17]);
    } finally {
      entropy.mockRestore();
    }
    await evictDurableObject(stub);
    const resumed = await connect(host);
    const welcome = await resumed.next("welcome");
    expect(welcome.lobby.festivalDistribution).toBe("random");
    expect(welcome.snapshot?.config.festivalDistribution).toBe("random");
    expect(welcome.snapshot?.festivalTiles).toEqual(original.festivalTiles);
  });

  it("restores an unmarked version-11 active save without redistributing its festivals", async () => {
    const game = await startFour();
    const active = game.state.activeSeat;
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      const saved = JSON.parse(
        sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0].json,
      ) as GameState;
      const {
        activeSkills: _activeSkills,
        skillCards: _skillCards,
        auctionRule: _auctionRule,
        marketEvents: _marketEvents,
        sellBeyondDebt: _extraSales,
        festivalDistribution: _distribution,
        startLandingBonus: _bonus,
        ...config
      } = legacyConfig(saved.config);
      sql.exec("UPDATE meta SET v='11' WHERE k='rulesVersion'");
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          config,
          festivalTiles: [1, 2, 3],
          players: saved.players.map((player) =>
            player.seat === active ? { ...player, position: 5 } : player,
          ),
          pending: {
            kind: "buy",
            seat: active,
            tile: 5,
            maxLevel: 2,
            deadline: Date.now() + 30_000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const inbox = await connect(game.credentials[active]);
    const welcome = await inbox.next("welcome");
    expect(welcome.lobby.festivalDistribution).toBe("random");
    if (!welcome.snapshot) throw new Error("Expected saved match snapshot");
    expect(welcome.snapshot.config.festivalDistribution).toBeUndefined();
    expect(welcome.snapshot.festivalTiles).toEqual([1, 2, 3]);
    inbox.send({
      type: "intent",
      id: "unmarked-version-11-festivals",
      atSeq: welcome.seq,
      action: { type: "Decline" },
    });
    const events = await inbox.next("events");
    const next = events.events.reduce(applyEvent, welcome.snapshot);
    expect(next.festivalTiles).toEqual([1, 2, 3]);
    expect(next.config.festivalDistribution).toBeUndefined();
  });

  it.each([
    { version: 11, marker: "spread" },
    { version: 12, marker: "random" },
    { version: 12, marker: undefined },
  ])(
    "rejects version-$version saves with the incompatible festival marker $marker",
    async ({ version, marker }) => {
      const game = await startFour();
      const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
      await runInDurableObject(stub, (_instance, durableState) => {
        const sql = durableState.storage.sql;
        const saved = JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
        sql.exec(
          "UPDATE meta SET v=? WHERE k='rulesVersion'",
          JSON.stringify(version),
        );
        sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...saved,
            config: {
              ...saved.config,
              marketEvents: undefined,
              sellBeyondDebt: undefined,
              startLandingBonus: undefined,
              festivalDistribution: marker,
            },
          }),
        );
      });
      try {
        const response = await exports.default.fetch(
          new Request(`${origin}/api/rooms/${game.credentials[0].roomCode}`),
        );
        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({
          error: "incompatible-saved-match",
        });
      } finally {
        await runInDurableObject(stub, (_instance, durableState) => {
          const sql = durableState.storage.sql;
          const saved = JSON.parse(
            sql
              .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
              .toArray()[0].json,
          ) as GameState;
          sql.exec("UPDATE meta SET v='15' WHERE k='rulesVersion'");
          sql.exec(
            "UPDATE state SET json=? WHERE id=1",
            JSON.stringify({
              ...saved,
              config: {
                ...saved.config,
                marketEvents: true,
                sellBeyondDebt: true,
                startLandingBonus: true,
                festivalDistribution: "spread",
              },
            }),
          );
        });
      }
    },
  );

  it.each(["spread", "random"])(
    "rejects the server-owned festival distribution %s in room settings",
    async (marker) => {
      const host = await create();
      const inbox = await connect(host);
      const welcome = await inbox.next("welcome");
      inbox.send({
        type: "lobby",
        id: "override-festival-distribution",
        op: {
          type: "settings",
          config: { ...welcome.lobby.config, festivalDistribution: marker },
        },
      });
      expect(await inbox.next("reject")).toMatchObject({
        id: "invalid",
        reason: "malformed",
      });
      const lobby = await readLobby(host.roomCode);
      expect(lobby.config).toEqual(welcome.lobby.config);
      expect(lobby.festivalDistribution).toBe("spread");
    },
  );
  it("accepts a multi-property sale as one intent and rejects invalid batches atomically", async () => {
    const game = await startFour();
    const active = game.state.activeSeat;
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    await runInDurableObject(stub, (_instance, { storage: { sql } }) => {
      const saved = JSON.parse(
        sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0].json,
      ) as GameState;
      const other = saved.turnOrder[1];
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          phase: "resolve",
          players: saved.players.map((p) =>
            p.seat === active
              ? { ...p, cash: -110000, properties: [1, 2] }
              : p.seat === other
                ? { ...p, properties: [3] }
                : p,
          ),
          properties: saved.properties.map((p) =>
            [1, 2].includes(p.tile)
              ? { ...p, owner: active }
              : p.tile === 3
                ? { ...p, owner: other }
                : p,
          ),
          pending: {
            kind: "sell",
            seat: active,
            targets: [1, 2],
            creditor: null,
            deadline: Date.now() + 120000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const inbox = await connect(game.credentials[active]);
    const welcome = await inbox.next("welcome");
    if (!welcome.snapshot) throw Error("Missing snapshot");
    const sell = (id: string, additional: number[]) => {
      inbox.send({
        type: "intent",
        id,
        atSeq: welcome.seq,
        action: { type: "Sell", tile: 1, additional },
      });
      return answer(inbox, id);
    };
    expect(await sell("duplicate-lot", [1])).toBe("illegal-action");
    expect(await sell("foreign-lot", [2, 3])).toBe("illegal-action");
    expect(await sell("auto-sale", [2])).toBe("ack");
    const batch = await inbox.next("events");
    expect(
      batch.events.filter((e) => e.type === "PropertySold").map((e) => e.tile),
    ).toEqual([1, 2]);
    const after = batch.events.reduce(applyEvent, welcome.snapshot);
    expect(after.players[active]).toMatchObject({
      cash: 10000,
      properties: [],
    });
    expect(after.pending?.kind).not.toBe("sell");
    await closeInbox(inbox);
    await evictDurableObject(stub);
    const again = await connect(game.credentials[active]);
    expect(
      (await again.next("welcome")).snapshot?.players[active],
    ).toMatchObject({ cash: 10000, properties: [] });
  });
  it.each([13, 14])(
    "keeps version-%i forced-sale behavior after eviction",
    async (version) => {
      const game = await startFour();
      const active = game.state.activeSeat;
      const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
      await runInDurableObject(stub, (_instance, durableState) => {
        const sql = durableState.storage.sql;
        const saved = JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
        // Recreate the pre-troll lobby rules without newer room markers.
        const {
          activeSkills: _active,
          skillCards: _cards,
          auctionRule: _auction,
          marketEvents: _market,
          ...v14
        } = legacyConfig(saved.config);
        const { sellBeyondDebt: _extraSales, ...oldConfig } = v14;
        sql.exec("UPDATE meta SET v=? WHERE k='rulesVersion'", String(version));
        sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...saved,
            config: version === 14 ? v14 : oldConfig,
            phase: "resolve",
            players: saved.players.map((player) =>
              player.seat === active
                ? { ...player, cash: -1, properties: [1, 2] }
                : player,
            ),
            properties: saved.properties.map((property) =>
              [1, 2].includes(property.tile)
                ? { ...property, owner: active }
                : property,
            ),
            pending: {
              kind: "sell",
              seat: active,
              targets: [1, 2],
              creditor: null,
              deadline: Date.now() + 120_000,
            },
            resolutionQueue: [{ kind: "finish" }],
          }),
        );
      });
      await evictDurableObject(stub);
      const inbox = await connect(game.credentials[active]);
      const welcome = await inbox.next("welcome");
      if (!welcome.snapshot) throw new Error("Expected saved match snapshot");
      expect(welcome.snapshot.config.startLandingBonus).toBe(true);
      inbox.send({
        type: "intent",
        id: "settle-debt",
        atSeq: welcome.seq,
        action: { type: "Sell", tile: 1 },
      });
      const sold = await inbox.next("events");
      const settled = sold.events.reduce(applyEvent, welcome.snapshot);
      expect(settled.players[active].cash).toBeGreaterThanOrEqual(0);
      if (version === 13) {
        expect(settled.pending?.kind).not.toBe("sell");
      } else {
        expect(settled.pending).toMatchObject({ kind: "sell", targets: [2] });
        await closeInbox(inbox);
        await evictDurableObject(stub);
        const resumed = await connect(game.credentials[active]);
        const recovered = await resumed.next("welcome");
        expect(recovered.snapshot?.pending).toEqual(settled.pending);
        resumed.send({
          type: "intent",
          id: "finish-selling",
          atSeq: recovered.seq,
          action: { type: "Decline" },
        });
        const finished = await resumed.next("events");
        const next = finished.events.reduce(applyEvent, settled);
        expect(next.pending?.kind).not.toBe("sell");
        expect(next.players[active].properties).toEqual([2]);
      }
    },
  );

  it.each([6, 8])(
    "keeps spectators read-only on the %i-seat board",
    async (capacity) => {
      const response = await createRoom({
        name: "Host",
        config: { capacity },
        bots: capacity - 1,
      });
      const host = await response.json<RoomCredentials>();
      const a = await connect(host);
      expect((await a.next("welcome")).lobby.seats).toHaveLength(capacity);
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      expect(
        await roomOp(a, "pickColor", {
          type: "character",
          seat: 0,
          value: 2,
          color: 10,
        }),
      ).toBe("ack");
      expect(
        await roomOp(a, "duplicate", {
          type: "character",
          seat: 1,
          value: 2,
          color: 10,
        }),
      ).toBe("seat-taken");
      const viewer = await stub.join("Guest", true);
      if ("error" in viewer) throw new Error(viewer.error);
      const b = await connect(viewer);
      const welcome = await b.next("welcome");
      expect(welcome.you.seat).toBeNull();
      expect(welcome.lobby.seats[0].color).toBe(10);
      expect(new Set(welcome.lobby.seats.map((s) => s.color)).size).toBe(
        capacity,
      );
      expect(await roomOp(b, "try", { type: "start", fillBots: false })).toBe(
        "not-seated",
      );
      for (const seat of [0, capacity - 1])
        expect(
          await roomOp(a, `look${seat}`, {
            type: "character",
            seat,
            value: 13,
            skill: 6,
          }),
        ).toBe("ack");
      expect(await roomOp(a, "play", { type: "start", fillBots: false })).toBe(
        "ack",
      );
      const batch = await b.next("events");
      const created = batch.events.find((ev) => ev.type === "GameCreated");
      if (created?.type !== "GameCreated") throw new Error("No start");
      expect(created.state.players[capacity - 1].character).toBe(13);
      expect(created.state.players[0].character).toBe(13);
      expect(created.state.players[0].skill).toBe(6);
      expect(created.state.players[capacity - 1].skill).toBe(6);
      expect(getBoard(created.state.config)).toHaveLength(16 + 4 * capacity);
      const reconnect = await connect(viewer, batch.toSeq);
      expect((await reconnect.next("welcome")).you.seat).toBeNull();
    },
  );
  it("freezes new rooms on rules version 20 with open-ended sales, the Start landing bonus and the current economy", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    expect(game.state.config.hotelPurchaseRule).toBe("staged-hotels");
    expect(game.state.config.economyRule).toBe("reference");
    expect(game.state.config.boardRule).toBe("country");
    expect(game.state.config.sellBackPercent).toBe(100);
    expect(game.state.config.worldTourRule).toBe("free-and-own");
    expect(game.state.config.fourResortRent).toBe(true);
    expect(game.state.config.buildAfterBuyout).toBe(true);
    expect(game.state.config.chanceRule).toBe("reworked");
    expect(game.state.config.turnOrderRule).toBe("clockwise");
    expect(game.state.config.resortFestivals).toBe(false);
    expect(game.state.config.festivalDistribution).toBe("spread");
    expect(game.state.config.escapeCard).toBe(true);
    expect(game.state.config.sellBeyondDebt).toBe(true);
    expect(game.state.config.startLandingBonus).toBe(true);
    const cities = getBoard(game.state.config)
      .filter(isCityTile)
      .map((tile) => tile.index);
    expect(game.state.festivalTiles).toHaveLength(3);
    expect(
      game.state.festivalTiles.every((tile) => cities.includes(tile)),
    ).toBe(true);
    expect(game.state.properties.map((property) => property.tile)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 13, 14, 15, 17, 18, 19, 21, 22, 23, 25,
      26, 27, 29, 31,
    ]);
    const rules = await runInDurableObject(
      stub,
      (_instance, durableState) =>
        durableState.storage.sql
          .exec<{ v: string }>("SELECT v FROM meta WHERE k='rulesVersion'")
          .toArray()[0]?.v,
    );
    expect(rules).toBe("29");
    expect(game.state.config.tetGala).toBe(true);
    expect(game.state.config.marketEvents).toBe(true);
    expect(game.state.nextEventRound).toBeGreaterThanOrEqual(4);
    await evictDurableObject(stub);
    const resumed = await connect(game.credentials[0]);
    const welcome = await resumed.next("welcome");
    expect(welcome.lobby.resortFestivals).toBe(false);
    expect(welcome.lobby.festivalDistribution).toBe("spread");
    expect(welcome.snapshot?.config.festivalDistribution).toBe("spread");
    expect(welcome.snapshot?.config.resortFestivals).toBe(false);
    expect(welcome.lobby.escapeCard).toBe(true);
    expect(welcome.lobby.marketEvents).toBe(true);
    expect(welcome.snapshot?.nextEventRound).toBe(game.state.nextEventRound);
    expect(welcome.lobby.sellBeyondDebt).toBe(true);
    expect(welcome.snapshot?.config.escapeCard).toBe(true);
    expect(welcome.snapshot?.config.sellBeyondDebt).toBe(true);
    expect(welcome.snapshot?.config.startLandingBonus).toBe(true);
    expect(welcome.snapshot?.festivalTiles).toEqual(game.state.festivalTiles);
    expect(welcome.snapshot?.startingTurnOrder).toEqual(
      game.state.startingTurnOrder,
    );
  });

  it.each([
    // A version-5 save predates the marker: own properties only when none is free.
    { version: "5", marker: false, ownReachable: false },
    { version: "6", marker: true, ownReachable: true },
    { version: "7", marker: true, ownReachable: true },
    { version: "8", marker: true, ownReachable: true },
    { version: "9", marker: true, ownReachable: true },
    { version: "10", marker: true, ownReachable: true },
    { version: "11", marker: true, ownReachable: true },
    { version: "12", marker: true, ownReachable: true },
    { version: "13", marker: true, ownReachable: true },
    { version: "14", marker: true, ownReachable: true },
  ])(
    "opens a version-$version World Tour with the room's frozen destinations",
    async ({ version, marker, ownReachable }) => {
      const game = await startFour();
      const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
      const order = game.state.startingTurnOrder;
      const active = game.state.activeSeat;
      const traveller = order[(order.indexOf(active) + 1) % order.length];
      await runInDurableObject(stub, (_instance, durableState) => {
        const row = durableState.storage.sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0];
        const saved = JSON.parse(row.json) as GameState;
        const {
          activeSkills: _active,
          skillCards: _cards,
          auctionRule: _auction,
          marketEvents: _market,
          ...v14
        } = legacyConfig(saved.config);
        const { sellBeyondDebt: _extraSales, ...v13 } = v14;
        const { startLandingBonus: _bonus, ...v12 } = v13;
        const { festivalDistribution: _distribution, ...v11 } = v12;
        const { chanceRule: _chance, ...v9 } = v11;
        const { escapeCard: _escape, ...v8 } = v9;
        const {
          resortFestivals: _festival,
          worldTourRule: _tour,
          fourResortRent: _four,
          buildAfterBuyout: _build,
          ...bare
        } = v8;
        // Versions before 13 predate the Start landing marker; before 12 the
        // festival-distribution marker; before 10 the
        // Chance marker; before 9 the Escape card; before 8 the resort and
        // buyout markers; before 7 the festival marker, and before 6 the World
        // Tour marker.
        const config =
          version === "14"
            ? v14
            : version === "13"
              ? v13
              : version === "12"
                ? v12
                : version === "11" || version === "10"
                  ? v11
                  : version === "9"
                    ? v9
                    : version === "8"
                      ? v8
                      : version === "7"
                        ? {
                            ...bare,
                            resortFestivals: saved.config.resortFestivals,
                            worldTourRule: saved.config.worldTourRule,
                          }
                        : marker
                          ? {
                              ...bare,
                              worldTourRule: saved.config.worldTourRule,
                            }
                          : bare;
        durableState.storage.sql.exec(
          "UPDATE meta SET v=? WHERE k='rulesVersion'",
          version,
        );
        // The active player passes on tile 3; the next player waits on World
        // Tour and owns tile 2.
        durableState.storage.sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...saved,
            config,
            properties: saved.properties.map((property) =>
              property.tile === 2
                ? { ...property, owner: traveller }
                : property,
            ),
            players: saved.players.map((player) =>
              player.seat === active
                ? { ...player, position: 3 }
                : player.seat === traveller
                  ? {
                      ...player,
                      position: 24,
                      travelPending: true,
                      properties: [2],
                    }
                  : player,
            ),
            pending: {
              kind: "buy",
              seat: active,
              tile: 3,
              maxLevel: 2,
              deadline: Date.now() + 30_000,
            },
            resolutionQueue: [{ kind: "finish" }],
          }),
        );
      });
      await evictDurableObject(stub);
      const resumed = await connect(game.credentials[active]);
      const welcome = await resumed.next("welcome");
      expect(welcome.lobby.worldTourRule).toBe(
        marker ? "free-and-own" : "free-first",
      );
      expect(welcome.lobby.sellBeyondDebt).toBe(version === "14");
      expect(welcome.snapshot?.config.sellBeyondDebt).toBe(
        version === "14" ? true : undefined,
      );
      expect(welcome.lobby.startLandingBonus).toBe(Number(version) >= 13);
      expect(welcome.snapshot?.config.startLandingBonus).toBe(
        Number(version) >= 13 ? true : undefined,
      );
      resumed.send({
        type: "intent",
        id: `world-tour-v${version}`,
        atSeq: welcome.seq,
        action: { type: "Decline" },
      });
      const events = await resumed.next("events");
      const opened = events.events.find(
        (event) =>
          event.type === "DecisionOpened" && event.pending.kind === "travel",
      );
      if (opened?.type !== "DecisionOpened" || opened.pending.kind !== "travel")
        throw new Error("Expected the traveller's World Tour decision");
      expect(opened.pending.seat).toBe(traveller);
      expect(opened.pending.targets).toContain(3);
      expect(opened.pending.targets.includes(2)).toBe(ownReachable);
    },
  );

  it("keeps an unmarked version-8 saved deck without the Escape card after eviction", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE meta SET v='8' WHERE k='rulesVersion'",
      ),
    );
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby.escapeCard).toBe(false);
    expect(
      await roomOp(inbox, "legacy-deck-start", {
        type: "start",
        fillBots: true,
      }),
    ).toBe("ack");
    await inbox.next("events");
    const deck = await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      const {
        escapeCard: _escape,
        activeSkills: _activeSkills,
        skillCards: _skillCards,
        auctionRule: _auctionRule,
        marketEvents: _marketEvents,
        sellBeyondDebt: _extraSales,
        festivalDistribution: _distribution,
        chanceRule: _chance,
        startLandingBonus: _bonus,
        ...config
      } = legacyConfig(saved.config);
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({ ...saved, config }),
      );
      return saved.deck;
    });
    expect(deck).toHaveLength(16);
    expect(deck).not.toContain("Escape");
    await closeInbox(inbox);
    await evictDurableObject(stub);
    const resumed = await connect(host);
    const welcome = await resumed.next("welcome");
    expect(welcome.lobby.escapeCard).toBe(false);
    expect(welcome.snapshot?.config.escapeCard).toBeUndefined();
    expect(welcome.snapshot?.config.chanceRule).toBeUndefined();
    expect(
      await runInDurableObject(stub, (_instance, durableState) => {
        const row = durableState.storage.sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0];
        return (JSON.parse(row.json) as GameState).deck;
      }),
    ).toEqual(deck);
  });

  it("restores a held Escape card and broadcasts its authenticated use without charging island release", async () => {
    const game = await startFour();
    const active = game.state.activeSeat;
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          deck: saved.deck.filter((card) => card !== "Escape"),
          players: saved.players.map((player) =>
            player.seat === active
              ? {
                  ...player,
                  position: 8,
                  onIsland: true,
                  islandTurns: 1,
                  heldCards: ["Escape"],
                }
              : player,
          ),
          pending: {
            kind: "island",
            seat: active,
            fee: 200_000,
            deadline: Date.now() + 30_000,
          },
        }),
      );
    });
    await closeInbox(game.inboxes[active]);
    await evictDurableObject(stub);
    const resumed = await connect(game.credentials[active]);
    const welcome = await resumed.next("welcome");
    if (!welcome.snapshot) throw new Error("Saved island decision expected");
    expect(
      welcome.snapshot?.players.find((player) => player.seat === active),
    ).toMatchObject({
      onIsland: true,
      heldCards: ["Escape"],
    });
    resumed.send({
      type: "intent",
      id: "use-escape-card",
      atSeq: welcome.seq,
      action: { type: "UseEscapeCard" },
    });
    expect(await answer(resumed, "use-escape-card")).toBe("ack");
    const events = await resumed.next("events");
    expect(events.events).toContainEqual({
      type: "CardUsed",
      seat: active,
      card: "Escape",
    });
    expect(events.events).toContainEqual({
      type: "LeftIsland",
      seat: active,
      method: "card",
    });
    const observer = game.inboxes[(active + 1) % game.inboxes.length];
    expect((await observer.next("events")).events).toEqual(events.events);
    const next = events.events.reduce(applyEvent, welcome.snapshot);
    expect(next.players.find((player) => player.seat === active)).toMatchObject(
      {
        onIsland: false,
        heldCards: [],
        cash: game.state.players.find((player) => player.seat === active)?.cash,
      },
    );
    expect(next.pending).toMatchObject({ kind: "roll", seat: active });
    expect(
      await runInDurableObject(stub, (_instance, durableState) => {
        const row = durableState.storage.sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0];
        return (JSON.parse(row.json) as GameState).discard;
      }),
    ).toContain("Escape");
  });

  it("rejects client-supplied internal rule markers at room creation", async () => {
    for (const config of [
      { hotelPurchaseRule: "staged-hotels" },
      { hotelPurchaseRule: "legacy-lap" },
      { economyRule: "reference" },
      { economyRule: "prototype" },
      { boardRule: "country" },
      { boardRule: "legacy" },
      { sellBackPercent: 50 },
      { sellBackPercent: 100 },
      { worldTourRule: "free-and-own" },
      { worldTourRule: "free-first" },
      { fourResortRent: true },
      { fourResortRent: false },
      { buildAfterBuyout: true },
      { buildAfterBuyout: false },
      { resortFestivals: true },
      { resortFestivals: false },
      { escapeCard: true },
      { escapeCard: false },
      { chanceRule: "reworked" },
      { chanceRule: "original" },
      { festivalDistribution: "spread" },
      { festivalDistribution: "random" },
    ]) {
      const response = await exports.default.fetch(
        new Request(`${origin}/api/rooms`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: origin },
          body: JSON.stringify({ name: "Alex", config }),
        }),
      );
      expect(response.status).toBe(400);
    }
  });

  it("loads an existing version-3 active save without a marker on the prototype economy", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      const {
        economyRule: _marker,
        boardRule: _board,
        sellBackPercent: _sale,
        worldTourRule: _tour,
        fourResortRent: _four,
        buildAfterBuyout: _build,
        escapeCard: _escape,
        activeSkills: _activeSkills,
        skillCards: _skillCards,
        auctionRule: _auctionRule,
        marketEvents: _marketEvents,
        sellBeyondDebt: _extraSales,
        festivalDistribution: _distribution,
        chanceRule: _chance,
        startLandingBonus: _bonus,
        ...oldConfig
      } = legacyConfig(saved.config);
      durableState.storage.sql.exec(
        "UPDATE meta SET v='3' WHERE k='rulesVersion'",
      );
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          config: oldConfig,
          properties: getBoard("legacy")
            .filter((tile) => isCityTile(tile) || isResortTile(tile))
            .map((tile) => ({ tile: tile.index, owner: null, level: 0 })),
          players: saved.players.map((player) =>
            player.seat === saved.activeSeat
              ? { ...player, position: 4 }
              : player,
          ),
          pending: {
            kind: "buy",
            seat: saved.activeSeat,
            tile: 4,
            maxLevel: 3,
            deadline: Date.now() + 30_000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const resumed = await connect(game.credentials[game.state.activeSeat]);
    const welcome = await resumed.next("welcome");
    expect(welcome.snapshot?.config).not.toHaveProperty("economyRule");
    expect(welcome.snapshot?.config).not.toHaveProperty("boardRule");
    expect(welcome.snapshot?.config).not.toHaveProperty("sellBackPercent");
    expect(
      welcome.snapshot?.properties.map((property) => property.tile),
    ).toEqual([
      1, 2, 4, 5, 6, 7, 9, 10, 11, 12, 13, 15, 17, 18, 20, 21, 22, 23, 25, 26,
      27, 28, 30, 31,
    ]);
    expect(welcome.lobby).toMatchObject({
      boardRule: "legacy",
      economyRule: "prototype",
      sellBackPercent: 50,
    });
    resumed.send({
      type: "intent",
      id: "prototype-land-purchase",
      atSeq: welcome.seq,
      action: { type: "Buy", level: 0 },
    });
    const events = await resumed.next("events");
    // Prototype land on tile 4 costs 90 k; the reference grid charges 80 k.
    expect(events.events).toContainEqual(
      expect.objectContaining({
        type: "PropertyBought",
        tile: 4,
        level: 0,
        amount: 90_000,
      }),
    );
  });

  it.each([5, 6])(
    "starts preexisting version-%s lobbies with their original rules",
    async (version) => {
      const host = await create();
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      await runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql.exec(
          "UPDATE meta SET v=? WHERE k='rulesVersion'",
          JSON.stringify(version),
        ),
      );
      await evictDurableObject(stub);
      const inbox = await connect(host);
      expect((await inbox.next("welcome")).lobby).toMatchObject({
        boardRule: "country",
        economyRule: "reference",
        worldTourRule: version >= 6 ? "free-and-own" : "free-first",
        resortFestivals: true,
      });
      inbox.send({
        type: "lobby",
        id: `version-${version}-lobby-start`,
        op: { type: "start", fillBots: true },
      });
      const events = await inbox.next("events");
      const created = events.events.find(
        (event) => event.type === "GameCreated",
      );
      expect(
        created?.type === "GameCreated" ? created.state.config : null,
      ).toMatchObject({
        boardRule: "country",
        economyRule: "reference",
        worldTourRule: version >= 6 ? "free-and-own" : "free-first",
        resortFestivals: true,
      });
    },
  );

  it("keeps a saved version-6 beach festival and its rent after wake-up and an intent", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    const active = game.state.activeSeat;
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      const {
        resortFestivals: _marker,
        fourResortRent: _four,
        buildAfterBuyout: _build,
        escapeCard: _escape,
        activeSkills: _activeSkills,
        skillCards: _skillCards,
        auctionRule: _auctionRule,
        marketEvents: _marketEvents,
        sellBeyondDebt: _extraSales,
        festivalDistribution: _distribution,
        chanceRule: _chance,
        startLandingBonus: _bonus,
        ...oldConfig
      } = legacyConfig(saved.config);
      durableState.storage.sql.exec(
        "UPDATE meta SET v='6' WHERE k='rulesVersion'",
      );
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          config: oldConfig,
          festivalTiles: [4],
          properties: saved.properties.map((property) =>
            property.tile === 4 ? { ...property, owner: active } : property,
          ),
          players: saved.players.map((player) =>
            player.seat === active
              ? { ...player, position: 1, properties: [4] }
              : player,
          ),
          pending: {
            kind: "buy",
            seat: active,
            tile: 1,
            maxLevel: 2,
            deadline: Date.now() + 30_000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const inbox = await connect(game.credentials[active]);
    const welcome = await inbox.next("welcome");
    expect(welcome.lobby.resortFestivals).toBe(true);
    if (!welcome.snapshot) throw new Error("Expected saved match snapshot");
    expect(welcome.snapshot.config.resortFestivals).toBeUndefined();
    expect(welcome.snapshot.festivalTiles).toEqual([4]);
    expect(propertyRent(welcome.snapshot, 4)).toBe(50_000);
    inbox.send({
      type: "intent",
      id: "keep-v6-festival",
      atSeq: welcome.seq,
      action: { type: "Decline" },
    });
    const events = await inbox.next("events");
    const next = events.events.reduce(applyEvent, welcome.snapshot);
    expect(next.festivalTiles).toEqual([4]);
    expect(propertyRent(next, 4)).toBe(50_000);
  });

  it("starts preexisting version-9 lobbies with the Escape card but the original deck", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE meta SET v='9' WHERE k='rulesVersion'",
      ),
    );
    await evictDurableObject(stub);
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby).toMatchObject({
      escapeCard: true,
      chanceRule: "original",
    });
    expect(
      await roomOp(inbox, "version-9-lobby-start", {
        type: "start",
        fillBots: true,
      }),
    ).toBe("ack");
    const events = await inbox.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    expect(
      created?.type === "GameCreated" ? created.state.config : null,
    ).toMatchObject({ escapeCard: true, chanceRule: "original" });
    const deck = await runInDurableObject(
      stub,
      (_instance, durableState) =>
        (
          JSON.parse(
            durableState.storage.sql
              .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
              .toArray()[0].json,
          ) as GameState
        ).deck,
    );
    expect(deck).toHaveLength(17);
    expect(deck).toContain("Escape");
    expect(deck).not.toContain("Power Cut");
  });

  it("starts preexisting version-7 lobbies without the version-8 and version-9 rules", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE meta SET v='7' WHERE k='rulesVersion'",
      ),
    );
    await evictDurableObject(stub);
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby).toMatchObject({
      worldTourRule: "free-and-own",
      resortFestivals: false,
      fourResortRent: false,
      buildAfterBuyout: false,
      chanceRule: "original",
    });
    inbox.send({
      type: "lobby",
      id: "version-7-lobby-start",
      op: { type: "start", fillBots: true },
    });
    const events = await inbox.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    expect(
      created?.type === "GameCreated" ? created.state.config : null,
    ).toMatchObject({
      fourResortRent: false,
      buildAfterBuyout: false,
      chanceRule: "original",
    });
  });

  it("starts preexisting version-3 lobbies with the prototype economy", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE meta SET v='3' WHERE k='rulesVersion'",
      ),
    );
    await evictDurableObject(stub);
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby).toMatchObject({
      boardRule: "legacy",
      economyRule: "prototype",
      hotelPurchaseRule: "staged-hotels",
      sellBackPercent: 50,
    });
    inbox.send({
      type: "lobby",
      id: "prototype-lobby-start",
      op: { type: "start", fillBots: true },
    });
    const events = await inbox.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    expect(
      created?.type === "GameCreated" ? created.state.config : null,
    ).toMatchObject({
      hotelPurchaseRule: "staged-hotels",
      economyRule: "prototype",
      boardRule: "legacy",
      sellBackPercent: 50,
    });
  });

  it("loads an existing version-2 active save without changing its legal Hotel purchase", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      // A real version-2 save predates both rule markers.
      const {
        hotelPurchaseRule: _marker,
        economyRule: _economy,
        boardRule: _board,
        sellBackPercent: _sale,
        worldTourRule: _tour,
        fourResortRent: _four,
        buildAfterBuyout: _build,
        escapeCard: _escape,
        activeSkills: _activeSkills,
        skillCards: _skillCards,
        auctionRule: _auctionRule,
        marketEvents: _marketEvents,
        sellBeyondDebt: _extraSales,
        festivalDistribution: _distribution,
        chanceRule: _chance,
        startLandingBonus: _bonus,
        ...oldConfig
      } = legacyConfig(saved.config);
      durableState.storage.sql.exec(
        "UPDATE meta SET v='2' WHERE k='rulesVersion'",
      );
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          config: oldConfig,
          properties: getBoard("legacy")
            .filter((tile) => isCityTile(tile) || isResortTile(tile))
            .map((tile) => ({ tile: tile.index, owner: null, level: 0 })),
          players: saved.players.map((player) =>
            player.seat === saved.activeSeat
              ? { ...player, laps: 1, position: 6 }
              : player,
          ),
          pending: {
            kind: "buy",
            seat: saved.activeSeat,
            tile: 6,
            maxLevel: 4,
            deadline: Date.now() + 30_000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const resumed = await connect(game.credentials[game.state.activeSeat]);
    const welcome = await resumed.next("welcome");
    expect(welcome.snapshot?.config).not.toHaveProperty("hotelPurchaseRule");
    expect(welcome.snapshot?.config).not.toHaveProperty("boardRule");
    expect(welcome.snapshot?.config).not.toHaveProperty("sellBackPercent");
    resumed.send({
      type: "intent",
      id: "legacy-hotel-purchase",
      atSeq: welcome.seq,
      action: { type: "Buy", level: 4 },
    });
    const events = await resumed.next("events");
    expect(
      events.events.some(
        (event) =>
          event.type === "PropertyBought" &&
          event.tile === 6 &&
          event.level === 4,
      ),
    ).toBe(true);
    expect(events.events).toContainEqual(
      expect.objectContaining({
        type: "PropertyBought",
        tile: 6,
        level: 4,
        amount: 460_000,
      }),
    );
    const persisted = await runInDurableObject(
      stub,
      (_instance, durableState) => {
        const row = durableState.storage.sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0];
        return JSON.parse(row.json) as GameState;
      },
    );
    expect(persisted.config).not.toHaveProperty("hotelPurchaseRule");
    expect(
      persisted.properties.find((property) => property.tile === 6),
    ).toMatchObject({ owner: game.state.activeSeat, level: 4 });
  });

  it("starts preexisting version-2 lobbies with their original lap-only hotel rule", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE meta SET v='2' WHERE k='rulesVersion'",
      ),
    );
    await evictDurableObject(stub);
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby).toMatchObject({
      boardRule: "legacy",
      economyRule: "prototype",
      hotelPurchaseRule: "legacy-lap",
      sellBackPercent: 50,
    });
    inbox.send({
      type: "lobby",
      id: "legacy-lobby-start",
      op: { type: "start", fillBots: true },
    });
    const events = await inbox.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    expect(
      created?.type === "GameCreated" ? created.state.config : null,
    ).toMatchObject({
      hotelPurchaseRule: "legacy-lap",
      economyRule: "prototype",
      boardRule: "legacy",
      sellBackPercent: 50,
    });
    const rules = await runInDurableObject(
      stub,
      (_instance, durableState) =>
        durableState.storage.sql
          .exec<{ v: string }>("SELECT v FROM meta WHERE k='rulesVersion'")
          .toArray()[0]?.v,
    );
    expect(rules).toBe("2");
  });

  it("rejects saved games with unsupported or inconsistent frozen rules versions", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    for (const rulesVersion of [2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 999]) {
      // Versions 2 and 3 cannot use this new match's reference markers, version 5
      // cannot carry its World Tour marker, version 6 cannot exclude resort
      // festivals, version 7 the version-8 markers, version 8 the Escape card,
      // version 9 the reworked Chance deck, versions 10-12 the Start landing
      // bonus, version 11 the spread marker, version 13 the open-ended
      // sale marker, version 14 the market marker, and 999 is unknown.
      await runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql.exec(
          "UPDATE meta SET v=? WHERE k='rulesVersion'",
          JSON.stringify(rulesVersion),
        ),
      );
      const response = await exports.default.fetch(
        new Request(`${origin}/api/rooms/${game.credentials[0].roomCode}`),
      );
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: "incompatible-saved-match",
      });
    }
    // Restore to let normal socket close callbacks finish under the supported rules.
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE meta SET v='15' WHERE k='rulesVersion'",
      ),
    );
  });

  it.each(["stateVersion", "rulesVersion"])(
    "refuses unknown lobby %s before connections, settings or start can mutate it",
    async (versionKey) => {
      const host = await create();
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      const inbox = await connect(host);
      const welcome = await inbox.next("welcome");
      const readPersisted = () =>
        runInDurableObject(stub, (_instance, durableState) => {
          const sql = durableState.storage.sql;
          return {
            meta: sql.exec("SELECT k,v FROM meta ORDER BY k").toArray(),
            seats: sql
              .exec("SELECT seat,name,control FROM seats ORDER BY seat")
              .toArray(),
            state: sql.exec("SELECT id,seq FROM state").toArray(),
            events: sql.exec("SELECT seq FROM events").toArray(),
            commands: sql
              .exec("SELECT seat,id FROM commands ORDER BY seat,id")
              .toArray(),
            timers: sql
              .exec("SELECT kind,fire_at FROM timers ORDER BY kind")
              .toArray(),
          };
        });
      await runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql.exec(
          "UPDATE meta SET v='999' WHERE k=?",
          versionKey,
        ),
      );
      try {
        const before = await readPersisted();
        expect(before.state).toHaveLength(0);
        const response = await exports.default.fetch(
          new Request(`${origin}/ws/room/${host.roomCode}`, {
            headers: {
              Upgrade: "websocket",
              Origin: origin,
              "Sec-WebSocket-Protocol": `polytour, seat.${host.token}`,
            },
          }),
        );
        if (response.webSocket) {
          response.webSocket.accept();
          activeSockets.push(response.webSocket);
        }
        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({
          error: "incompatible-saved-match",
        });
        inbox.send({
          type: "lobby",
          id: "incompatible-settings",
          op: {
            type: "settings",
            config: { ...welcome.lobby.config, startingCash: 3_000_000 },
          },
        });
        expect(await inbox.next("reject")).toMatchObject({
          id: "incompatible-settings",
          reason: "incompatible-saved-match",
        });
        expect(await readPersisted()).toEqual(before);
        inbox.send({
          type: "lobby",
          id: "incompatible-start",
          op: { type: "start", fillBots: true },
        });
        expect(await inbox.next("reject")).toMatchObject({
          id: "incompatible-start",
          reason: "incompatible-saved-match",
        });
        expect(await readPersisted()).toEqual(before);
      } finally {
        await runInDurableObject(stub, (_instance, durableState) =>
          durableState.storage.sql.exec(
            "UPDATE meta SET v=? WHERE k=?",
            versionKey === "stateVersion" ? "1" : "5",
            versionKey,
          ),
        );
      }
    },
  );

  it("persists a future drand commitment, blocks actions and retries the identical round", async () => {
    const host = await create("drand");
    const credentials = [
      host,
      await join(host.roomCode, "Bo"),
      await join(host.roomCode, "Cam"),
      await join(host.roomCode, "Dee"),
    ];
    const inboxes = await Promise.all(
      credentials.map((credential) => connect(credential)),
    );
    await Promise.all(inboxes.map((inbox) => inbox.next("welcome")));
    inboxes[0].send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: false },
    });
    const started = await inboxes[0].next("events");
    const created = started.events.find(
      (event) => event.type === "GameCreated",
    );
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    const seat = created.state.activeSeat;
    inboxes[seat].send({
      type: "intent",
      id: "roll",
      atSeq: started.toSeq,
      action: { type: "Roll" },
    });
    const committed = await inboxes[seat].next("randomness");
    expect(committed.status).toBe("committed");
    expect(committed.commitment?.availableAt).toBeGreaterThan(
      committed.commitment?.committedAt ?? 0,
    );
    inboxes[seat].send({
      type: "intent",
      id: "again",
      atSeq: started.toSeq,
      action: { type: "Roll" },
    });
    expect((await inboxes[seat].next("reject")).reason).toBe(
      "randomness-pending",
    );
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const readPending = () =>
      runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec<{ v: string }>("SELECT v FROM meta WHERE k='pendingDice'")
            .toArray()[0].v,
      );
    const before = await readPending();
    await runInDurableObject(stub, async (instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='randomness'",
        Date.now() - 1,
      );
      // Simulate an interrupted resolver: it leaves the persisted commitment
      // untouched. The alarm must retain the durable retry through that await.
      const resolver = instance as unknown as {
        finishDice(): Promise<void>;
        alarm(): Promise<void>;
      };
      const original = resolver.finishDice;
      resolver.finishDice = async () => {
        expect(
          durableState.storage.sql
            .exec("SELECT kind FROM timers WHERE kind='randomness'")
            .toArray(),
        ).toHaveLength(1);
      };
      try {
        await resolver.alarm();
      } finally {
        resolver.finishDice = original;
      }
      expect(
        durableState.storage.sql
          .exec("SELECT kind FROM timers WHERE kind='randomness'")
          .toArray(),
      ).toHaveLength(1);
      // The retained retry was due, so the room re-armed its alarm for the next
      // millisecond. Keep it from firing on its own (and starting a real relay
      // request) while the test evicts the room; the test runs it below.
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='randomness'",
        Date.now() + 60_000,
      );
      await durableState.storage.setAlarm(Date.now() + 60_000);
    });
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new Error("Relay unavailable"),
    );
    await evictDurableObject(stub);
    expect(await readPending()).toBe(before);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='randomness'",
        Date.now() - 1,
      ),
    );
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const failed = await inboxes[seat].next("randomness");
    expect(failed.status).toBe("error");
    expect(await readPending()).toBe(before);
    expect(failed.commitment).toEqual(committed.commitment);
  });
});

describe("Room leader, waiting room and shared screens", () => {
  it("releases a departing device's local players and transfers leadership to another independent device", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "host-local", {
        type: "add-local",
        seat: 1,
        name: "Sam",
      }),
    ).toBe("ack");
    const guest = await joinSeated(host.roomCode, "Bo");
    expect(guest.seat).toBe(2);
    const guestSocket = await connect(guest);
    await guestSocket.next("welcome");
    const guestTab = await connect(guest);
    await guestTab.next("welcome");
    expect(
      await roomOp(guestSocket, "guest-local", {
        type: "add-local",
        seat: 3,
        name: "Kim",
      }),
    ).toBe("ack");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      for (const seat of [0, 1]) {
        durableState.storage.sql.exec(
          "INSERT OR REPLACE INTO commands(seat,id) VALUES(?,'old-command')",
          seat,
        );
        durableState.storage.sql.exec(
          "INSERT OR REPLACE INTO meta(k,v) VALUES(?, 'true')",
          `takeover:${seat}`,
        );
        durableState.storage.sql.exec(
          "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES(?,?)",
          `grace:${seat}`,
          Date.now() + 60_000,
        );
      }
    });
    const closed = waitForClose(hostSocket);
    expect((await leave(host)).status).toBe(200);
    expect(await closed).toEqual({ code: 1008, reason: "Left room" });
    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.hostSeat).toBe(0);
    for (const inbox of [guestSocket, guestTab]) {
      const shifted = await inbox.next("welcome");
      expect(shifted.you).toEqual({ seat: 0, member: null });
      expect(
        shifted.lobby.seats.slice(0, 2).map((seat) => seat.online),
      ).toEqual([true, true]);
    }
    expect(
      lobby.seats.map((seat) => [seat.control, seat.controller, seat.online]),
    ).toEqual([
      ["human", null, true],
      ["human", 0, true],
      [null, null, false],
      [null, null, false],
    ]);
    expect(
      await runInDurableObject(stub, (_instance, durableState) => ({
        locals: durableState.storage.sql
          .exec("SELECT seat,controller FROM local_seats ORDER BY seat")
          .toArray(),
        commands: durableState.storage.sql
          .exec("SELECT seat,id FROM commands WHERE id='old-command'")
          .toArray(),
        takeover: durableState.storage.sql
          .exec("SELECT k FROM meta WHERE k IN ('takeover:0','takeover:1')")
          .toArray(),
        grace: durableState.storage.sql
          .exec("SELECT kind FROM timers WHERE kind IN ('grace:0','grace:1')")
          .toArray(),
      })),
    ).toEqual({
      locals: [{ seat: 1, controller: 0 }],
      commands: [],
      takeover: [],
      grace: [],
    });
    expect(
      await roomOp(guestSocket, "new-leader-lock", {
        type: "lock",
        locked: true,
      }),
    ).toBe("ack");
    expect(
      await roomOp(guestTab, "guest-local", {
        type: "add-local",
        seat: 2,
        name: "Duplicate",
      }),
    ).toBe("duplicate");
    await closeInbox(guestSocket);
    await closeInbox(guestTab);
    await evictDurableObject(stub);
    const resumed = await connect(guest);
    const welcome = await resumed.next("welcome");
    expect(welcome.you).toEqual({ seat: 0, member: null });
    expect(welcome.lobby.seats[1]).toMatchObject({
      name: "Kim",
      controller: 0,
      online: true,
    });
    await expectRevoked(host);
    const guestClosed = waitForClose(resumed);
    expect((await leave(guest)).status).toBe(200);
    await guestClosed;
    expect(
      (await lobbyOf(host.roomCode)).seats.every((seat) => !seat.control),
    ).toBe(true);
    await expectRevoked(guest);
  });

  it("compacts a removed local place and keeps the shifted device authorized for its local player", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "first-local", {
        type: "add-local",
        seat: 2,
        name: "Gap",
      }),
    ).toBe("seat-order");
    expect(
      await roomOp(hostSocket, "host-local", {
        type: "add-local",
        seat: 1,
        name: "Sam",
      }),
    ).toBe("ack");
    const guest = await joinSeated(host.roomCode, "Bo");
    const guestSocket = await connect(guest);
    await guestSocket.next("welcome");
    expect(
      await roomOp(guestSocket, "guest-local", {
        type: "add-local",
        seat: 3,
        name: "Kim",
      }),
    ).toBe("ack");
    expect(
      await roomOp(hostSocket, "remove-sam", { type: "remove-local", seat: 1 }),
    ).toBe("ack");
    const shifted = await guestSocket.next("welcome");
    expect(shifted.you).toEqual({ seat: 1, member: null });
    expect(
      shifted.lobby.seats.map((seat) => [seat.name, seat.controller]),
    ).toEqual([
      ["Alex", null],
      ["Bo", null],
      ["Kim", 1],
      ["Place libre", null],
    ]);
    expect(
      await roomOp(guestSocket, "guest-local", {
        type: "add-local",
        seat: 3,
        name: "Duplicate",
      }),
    ).toBe("duplicate");
    expect(
      await roomOp(hostSocket, "start-compacted", {
        type: "start",
        fillBots: false,
      }),
    ).toBe("ack");
    const started = await guestSocket.next("events");
    const created = started.events.find(
      (event) => event.type === "GameCreated",
    );
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    const state = started.events.reduce(applyEvent, created.state);
    guestSocket.send({
      type: "intent",
      id: "shifted-local-roll",
      atSeq: started.toSeq,
      seat: 2,
      action: { type: "Roll" },
    });
    expect(await answer(guestSocket, "shifted-local-roll")).toBe(
      state.activeSeat === 2 ? "ack" : "not-your-turn",
    );
  });

  it("removes a departing waiting member and closes both of their connections", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "lock-for-waiter", {
        type: "lock",
        locked: true,
      }),
    ).toBe("ack");
    const waiter = await join(host.roomCode, "Waiting guest");
    expect(waiter.seat).toBeNull();
    const waitingSockets = [await connect(waiter), await connect(waiter)];
    const welcomes = await Promise.all(
      waitingSockets.map((inbox) => inbox.next("welcome")),
    );
    expect(welcomes[0].you.member).not.toBeNull();
    expect(welcomes[1].you).toEqual(welcomes[0].you);
    const closes = waitingSockets.map(waitForClose);
    expect((await leave(waiter)).status).toBe(200);
    expect(await Promise.all(closes)).toEqual([
      { code: 1008, reason: "Left room" },
      { code: 1008, reason: "Left room" },
    ]);
    expect(await lobbyOf(host.roomCode)).toMatchObject({
      hostSeat: 0,
      locked: true,
      waiting: [],
    });
    expect(
      await runInDurableObject(
        env.GAME_ROOM.getByName(host.roomCode),
        (_instance, durableState) =>
          durableState.storage.sql.exec("SELECT id FROM members").toArray(),
      ),
    ).toEqual([]);
    await expectRevoked(waiter);
  });

  it("closes a promoted waiting member's connections using attachments despite their original member tags", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "lock-for-promotion", {
        type: "lock",
        locked: true,
      }),
    ).toBe("ack");
    const waiter = await join(host.roomCode, "Promoted guest");
    const waitingSockets = [await connect(waiter), await connect(waiter)];
    const welcomes = await Promise.all(
      waitingSockets.map((inbox) => inbox.next("welcome")),
    );
    const member = welcomes[0].you.member;
    if (member === null) throw new Error("Waiting member expected");
    expect(
      await roomOp(hostSocket, "admit-promoted", { type: "admit", member }),
    ).toBe("ack");
    for (const inbox of waitingSockets)
      expect((await inbox.next("welcome")).you).toEqual({
        seat: 1,
        member: null,
      });
    expect(
      await runInDurableObject(
        env.GAME_ROOM.getByName(host.roomCode),
        (_instance, durableState) => ({
          originalTags: durableState.getWebSockets(`member:${member}`).length,
          seatTags: durableState.getWebSockets("seat:1").length,
        }),
      ),
    ).toEqual({ originalTags: 2, seatTags: 0 });
    const closes = waitingSockets.map(waitForClose);
    expect((await leave(waiter)).status).toBe(200);
    expect(await Promise.all(closes)).toEqual([
      { code: 1008, reason: "Left room" },
      { code: 1008, reason: "Left room" },
    ]);
    const lobby = await lobbyOf(host.roomCode);
    expect(lobby).toMatchObject({ hostSeat: 0, waiting: [] });
    expect(lobby.seats[1]).toMatchObject({
      control: null,
      online: false,
      controller: null,
    });
    await expectRevoked(waiter);
  });

  it.each([false, true])(
    "unlocks a lobby after its last device leaves and promotes a connected waiter (previous approval: %s)",
    async (approved) => {
      const host = await create();
      const hostSocket = await connect(host);
      await hostSocket.next("welcome");
      expect(
        await roomOp(hostSocket, "lock-before-departure", {
          type: "lock",
          locked: true,
        }),
      ).toBe("ack");
      const waiter = await join(host.roomCode, "Next leader");
      const member = (await lobbyOf(host.roomCode)).waiting[0].id;
      if (approved)
        expect(
          await roomOp(hostSocket, "admit-offline-waiter", {
            type: "admit",
            member,
          }),
        ).toBe("ack");
      for (const seat of [1, 2, 3])
        expect(
          await roomOp(hostSocket, `fill-local-${seat}`, {
            type: "add-local",
            seat,
            name: `Local ${seat}`,
          }),
        ).toBe("ack");
      const waitingSocket = await connect(waiter);
      expect((await waitingSocket.next("welcome")).you).toEqual({
        seat: null,
        member,
      });
      const closed = waitForClose(hostSocket);
      expect((await leave(host)).status).toBe(200);
      await closed;
      const promoted = await waitingSocket.next("welcome");
      expect(promoted.you).toEqual({ seat: 0, member: null });
      expect(promoted.lobby).toMatchObject({
        hostSeat: 0,
        locked: false,
        waiting: [],
      });
      expect(promoted.lobby.seats.map((seat) => seat.control)).toEqual([
        "human",
        null,
        null,
        null,
      ]);
      expect(promoted.lobby.seats[0]).toMatchObject({
        name: "Next leader",
        controller: null,
        online: true,
      });
      expect(
        await roomOp(waitingSocket, "promoted-leader-settings", {
          type: "settings",
          config: promoted.lobby.config,
        }),
      ).toBe("ack");
      await expectRevoked(host);
      const resumed = await connect(waiter);
      expect((await resumed.next("welcome")).you).toEqual({
        seat: 0,
        member: null,
      });
    },
  );

  it("opens a lobby with the bots Play asks for and seats friends in their places", async () => {
    const host = await create(undefined, 3);
    const lobby = await lobbyOf(host.roomCode);
    expect(lobby).toMatchObject({ hostSeat: 0, locked: false, waiting: [] });
    expect(lobby.seats.map((seat) => [seat.name, seat.control])).toEqual([
      ["Alex", "human"],
      ["Milo", "bot"],
      ["Nova", "bot"],
      ["Atlas", "bot"],
    ]);
    // Each friend takes the next bot's place, in seat order.
    for (const [name, seat] of [
      ["Bo", 1],
      ["Cam", 2],
      ["Dee", 3],
    ] as const)
      expect((await join(host.roomCode, name)).seat).toBe(seat);
    const full = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${host.roomCode}/join`, {
        method: "POST",
        body: JSON.stringify({ name: "Eve" }),
      }),
    );
    expect(full.status).toBe(409);
    expect(await full.json()).toEqual({ error: "room-full" });
    expect(
      (await lobbyOf(host.roomCode)).seats.map((seat) => [
        seat.name,
        seat.control,
      ]),
    ).toEqual([
      ["Alex", "human"],
      ["Bo", "human"],
      ["Cam", "human"],
      ["Dee", "human"],
    ]);
    for (const bots of [4, -1, 1.5])
      expect((await createRoom({ name: "Alex", bots })).status).toBe(400);
  });

  it("gives a room saved before the waiting room its new tables when it wakes", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    // A room created by the previous build has neither people table.
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec("DROP TABLE members");
      durableState.storage.sql.exec("DROP TABLE local_seats");
    });
    await evictDurableObject(stub);
    expect(await lobbyOf(host.roomCode)).toMatchObject({
      hostSeat: 0,
      locked: false,
      waiting: [],
    });
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "lock", { type: "lock", locked: true }),
    ).toBe("ack");
    expect((await join(host.roomCode, "Bo")).seat).toBeNull();
    expect(
      await roomOp(hostSocket, "sam", {
        type: "add-local",
        seat: 1,
        name: "Sam",
      }),
    ).toBe("ack");
    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.waiting.map((member) => member.name)).toEqual(["Bo"]);
    expect(lobby.seats[1]).toMatchObject({ name: "Sam", controller: 0 });
  });

  it("hands the leader role to another person, who then runs the room", async () => {
    const host = await create();
    const bo = await join(host.roomCode, "Bo");
    const hostSocket = await connect(host);
    const boSocket = await connect(bo);
    await hostSocket.next("welcome");
    await boSocket.next("welcome");
    expect(
      await roomOp(boSocket, "bo-lock", { type: "lock", locked: true }),
    ).toBe("host-only");
    // Only another person with a device of their own can lead.
    expect(
      await roomOp(hostSocket, "self", { type: "transfer-host", seat: 0 }),
    ).toBe("not-transferable");
    expect(
      await roomOp(hostSocket, "empty", { type: "transfer-host", seat: 2 }),
    ).toBe("not-transferable");
    expect(await roomOp(hostSocket, "bot", { type: "add-bot", seat: 2 })).toBe(
      "ack",
    );
    expect(
      await roomOp(hostSocket, "to-bot", { type: "transfer-host", seat: 2 }),
    ).toBe("not-transferable");
    expect(
      await roomOp(hostSocket, "to-bo", { type: "transfer-host", seat: 1 }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).hostSeat).toBe(1);
    expect(
      await roomOp(hostSocket, "old-start", {
        type: "start",
        fillBots: false,
      }),
    ).toBe("host-only");
    expect(
      await roomOp(boSocket, "start", { type: "start", fillBots: false }),
    ).toBe("ack");
    // The role carries into the match: only the leader can end it.
    expect(
      await roomOp(hostSocket, "old-return", { type: "return-to-lobby" }),
    ).toBe("host-only");
    expect(
      await roomOp(boSocket, "back", { type: "transfer-host", seat: 0 }),
    ).toBe("ack");
    expect(await lobbyOf(host.roomCode)).toMatchObject({
      hostSeat: 0,
      status: "playing",
    });
  });

  it("holds newcomers to a locked room until the leader admits or turns them away", async () => {
    const host = await create(undefined, 2);
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "lock", { type: "lock", locked: true }),
    ).toBe("ack");
    const bo = await join(host.roomCode, "Bo");
    expect(bo.seat).toBeNull();
    let lobby = await lobbyOf(host.roomCode);
    expect(lobby.locked).toBe(true);
    expect(lobby.waiting).toEqual([
      { id: expect.any(String), name: "Bo", approved: false, online: false },
    ]);
    const boSocket = await connect(bo);
    const waiting = await boSocket.next("welcome");
    expect(waiting.you).toEqual({ seat: null, member: lobby.waiting[0].id });
    expect(
      await roomOp(boSocket, "self-admit", {
        type: "admit",
        member: lobby.waiting[0].id,
      }),
    ).toBe("not-seated");
    expect(
      await roomOp(hostSocket, "admit", {
        type: "admit",
        member: lobby.waiting[0].id,
      }),
    ).toBe("ack");
    // The open place comes before a bot's place.
    expect((await boSocket.next("welcome")).you).toEqual({
      seat: 3,
      member: null,
    });
    lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats[3]).toMatchObject({
      name: "Bo",
      control: "human",
      online: true,
    });
    expect(lobby.waiting).toEqual([]);

    // Turned away: the socket closes and the capability stops working.
    const cam = await join(host.roomCode, "Cam");
    const camSocket = await connect(cam);
    const camWaiting = await camSocket.next("welcome");
    const closed = new Promise<number>((resolve) =>
      camSocket.socket.addEventListener("close", (event) =>
        resolve(event.code),
      ),
    );
    expect(
      await roomOp(hostSocket, "deny", {
        type: "deny",
        member: camWaiting.you.member,
      }),
    ).toBe("ack");
    expect(await closed).toBe(4003);
    const refused = await exports.default.fetch(
      new Request(`${origin}/ws/room/${cam.roomCode}`, {
        headers: {
          Upgrade: "websocket",
          Origin: origin,
          "Sec-WebSocket-Protocol": `polytour, seat.${cam.token}`,
        },
      }),
    );
    expect(refused.status).toBe(401);

    // Opening the door admits whoever still waited at it.
    const dee = await join(host.roomCode, "Dee");
    const deeSocket = await connect(dee);
    await deeSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "unlock", { type: "lock", locked: false }),
    ).toBe("ack");
    expect((await deeSocket.next("welcome")).you.seat).toBe(1);
    lobby = await lobbyOf(host.roomCode);
    expect(lobby.locked).toBe(false);
    expect(lobby.seats.map((seat) => [seat.name, seat.control])).toEqual([
      ["Alex", "human"],
      ["Dee", "human"],
      ["Nova", "bot"],
      ["Bo", "human"],
    ]);
  });

  it("lets a late arrival watch, take a bot's place, and seats the rest for the next game", async () => {
    const host = await create();
    const bo = await join(host.roomCode, "Bo");
    const hostSocket = await connect(host);
    const boSocket = await connect(bo);
    await hostSocket.next("welcome");
    await boSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "start", { type: "start", fillBots: true }),
    ).toBe("ack");
    await hostSocket.next("events");
    const late = await join(host.roomCode, "Late");
    expect(late.seat).toBeNull();
    const lateSocket = await connect(late);
    const watching = await lateSocket.next("welcome");
    expect(watching.snapshot?.players).toHaveLength(4);
    const member = watching.you.member;
    expect(watching.you.seat).toBeNull();
    expect(member).toMatch(/^[a-f0-9]{16}$/);
    lateSocket.send({
      type: "intent",
      id: "peek",
      atSeq: watching.seq,
      action: { type: "Roll" },
    });
    expect(await answer(lateSocket, "peek")).toBe("not-seated");
    const next = await join(host.roomCode, "Next");
    const nextSocket = await connect(next);
    await nextSocket.next("welcome");

    // Only the leader hands out a place, and only a bot's place.
    expect(
      await roomOp(boSocket, "bo-replace", {
        type: "replace-bot",
        member,
        seat: 2,
      }),
    ).toBe("host-only");
    expect(
      await roomOp(hostSocket, "human", {
        type: "replace-bot",
        member,
        seat: 1,
      }),
    ).toBe("not-a-bot");
    expect(
      await roomOp(hostSocket, "nobody", {
        type: "replace-bot",
        member: "0000000000000000",
        seat: 2,
      }),
    ).toBe("member-not-found");
    expect(
      await roomOp(hostSocket, "replace", {
        type: "replace-bot",
        member,
        seat: 2,
      }),
    ).toBe("ack");
    const handed = await eventsWith(boSocket, "PlayerControlChanged");
    expect(handed.events).toContainEqual({
      type: "PlayerControlChanged",
      seat: 2,
      control: "human",
      name: "Late",
    });
    // The same socket is welcomed again, now in the bot's old seat.
    const seated = await lateSocket.next("welcome");
    expect(seated.you).toEqual({ seat: 2, member: null });
    expect(
      seated.snapshot?.players.find((player) => player.seat === 2),
    ).toMatchObject({ name: "Late", control: "human" });
    let lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats[2]).toMatchObject({
      name: "Late",
      control: "human",
      online: true,
    });
    expect(lobby.waiting.map((entry) => entry.name)).toEqual(["Next"]);

    // Back to the lobby: the match is discarded, places and bots remain, and
    // whoever waited takes the next bot's place.
    expect(
      await roomOp(boSocket, "bo-return", { type: "return-to-lobby" }),
    ).toBe("host-only");
    expect(
      await roomOp(hostSocket, "return", { type: "return-to-lobby" }),
    ).toBe("ack");
    for (const inbox of [hostSocket, boSocket, lateSocket]) {
      const back = await inbox.next("welcome");
      expect(back).toMatchObject({ seq: 0, snapshot: null });
      expect(back.lobby.status).toBe("lobby");
    }
    expect((await nextSocket.next("welcome")).you).toEqual({
      seat: 3,
      member: null,
    });
    lobby = await lobbyOf(host.roomCode);
    expect(lobby.status).toBe("lobby");
    expect(lobby.waiting).toEqual([]);
    expect(lobby.seats.map((seat) => [seat.name, seat.control])).toEqual([
      ["Alex", "human"],
      ["Bo", "human"],
      ["Late", "human"],
      ["Next", "human"],
    ]);
    const storage = await runInDurableObject(
      env.GAME_ROOM.getByName(host.roomCode),
      (_instance, durableState) => {
        const sql = durableState.storage.sql;
        return {
          state: sql.exec("SELECT id FROM state").toArray().length,
          events: sql.exec("SELECT seq FROM events").toArray().length,
          timers: sql
            .exec<{ kind: string }>("SELECT kind FROM timers")
            .toArray()
            .map((timer) => timer.kind),
        };
      },
    );
    expect(storage).toEqual({ state: 0, events: 0, timers: ["cleanup"] });
    expect(
      await roomOp(hostSocket, "again", { type: "start", fillBots: false }),
    ).toBe("ack");
    const again = await eventsWith(hostSocket, "GameCreated");
    const created = again.events.find((event) => event.type === "GameCreated");
    expect(again.fromSeq).toBe(1);
    expect(
      created?.type === "GameCreated" &&
        created.state.players.map((player) => player.name),
    ).toEqual(["Alex", "Bo", "Late", "Next"]);
  });

  it("seats a player who shares a device and lets only that device act for them", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "sam", {
        type: "add-local",
        seat: 1,
        name: "Sam",
      }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).seats[1]).toEqual({
      seat: 1,
      character: 1,
      skill: 0,
      color: 1,
      name: "Sam",
      control: "human",
      online: true,
      controller: 0,
    });
    for (const seat of [0, 1])
      expect(
        await roomOp(hostSocket, `taken-${seat}`, {
          type: "add-local",
          seat,
          name: "Twin",
        }),
      ).toBe("seat-taken");
    const bo = await join(host.roomCode, "Bo");
    expect(bo.seat).toBe(2);
    const boSocket = await connect(bo);
    await boSocket.next("welcome");
    // Any player may seat someone at their own screen; only that screen or
    // the leader removes them.
    expect(
      await roomOp(boSocket, "not-mine", { type: "remove-local", seat: 1 }),
    ).toBe("host-only");
    expect(
      await roomOp(boSocket, "kim", {
        type: "add-local",
        seat: 3,
        name: "Kim",
      }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).seats[3].controller).toBe(2);
    expect(
      await roomOp(hostSocket, "drop-kim", { type: "remove-local", seat: 3 }),
    ).toBe("ack");
    expect(
      await roomOp(hostSocket, "not-local", { type: "remove-local", seat: 2 }),
    ).toBe("not-local");
    expect(
      await roomOp(hostSocket, "lead-sam", { type: "transfer-host", seat: 1 }),
    ).toBe("not-transferable");
    expect(
      await roomOp(hostSocket, "start", { type: "start", fillBots: false }),
    ).toBe("ack");
    const started = await hostSocket.next("events");
    const created = started.events.find(
      (event) => event.type === "GameCreated",
    );
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(
      created.state.players.map((player) => [player.name, player.control]),
    ).toEqual([
      ["Alex", "human"],
      ["Sam", "human"],
      ["Bo", "human"],
    ]);
    const state = started.events.reduce(applyEvent, created.state);
    // The host's screen may act for Sam; Bo's screen may not.
    boSocket.send({
      type: "intent",
      id: "steal",
      atSeq: started.toSeq,
      action: { type: "Roll" },
      seat: 1,
    });
    expect(await answer(boSocket, "steal")).toBe("not-your-seat");
    hostSocket.send({
      type: "intent",
      id: "sam-roll",
      atSeq: started.toSeq,
      action: { type: "Roll" },
      seat: 1,
    });
    expect(await answer(hostSocket, "sam-roll")).toBe(
      state.activeSeat === 1 ? "ack" : "not-your-turn",
    );
    // Sam leaves with the screen Sam shares, so both seats get their grace.
    await closeInbox(hostSocket);
    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats.map((seat) => seat.online)).toEqual([
      false,
      false,
      true,
      false,
    ]);
    const timers = await runInDurableObject(
      env.GAME_ROOM.getByName(host.roomCode),
      (_instance, durableState) =>
        durableState.storage.sql
          .exec<{ kind: string }>(
            "SELECT kind FROM timers WHERE kind LIKE 'grace:%' ORDER BY kind",
          )
          .toArray()
          .map((timer) => timer.kind),
    );
    expect(timers).toEqual(["grace:0", "grace:1"]);
  });
});

describe("Lobby kick and GLB character selection", () => {
  it("allows only the host to kick a human player in lobby, closes socket with 4003, and rejects invalid targets", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "add-bot", { type: "add-bot", seat: 1 }),
    ).toBe("ack");
    const guest = await joinSeated(host.roomCode, "Bo");
    expect(guest.seat).toBe(2);
    const guestSocket = await connect(guest);
    await guestSocket.next("welcome");
    await hostSocket.next("lobby");

    expect(
      await roomOp(guestSocket, "guest-kick", { type: "kick", seat: 0 }),
    ).toBe("host-only");
    expect(
      await roomOp(hostSocket, "self-kick", { type: "kick", seat: 0 }),
    ).toBe("not-kickable");
    expect(
      await roomOp(hostSocket, "bot-kick", { type: "kick", seat: 1 }),
    ).toBe("not-kickable");
    expect(
      await roomOp(hostSocket, "empty-kick", { type: "kick", seat: 3 }),
    ).toBe("not-kickable");

    const closed = waitForClose(guestSocket);
    expect(
      await roomOp(hostSocket, "kick-guest", { type: "kick", seat: 2 }),
    ).toBe("ack");
    expect(await closed).toEqual({ code: 4003, reason: "Removed from room" });
    await expectRevoked(guest);

    const after = await lobbyOf(host.roomCode);
    expect(after.seats.map((s) => [s.seat, s.name, s.control])).toEqual([
      [0, "Alex", "human"],
      [1, "Milo", "bot"],
      [2, "Place libre", null],
      [3, "Place libre", null],
    ]);
  });

  it.each([6, 8] as const)(
    "supports kicking seats on a %i-seat lobby and compacts remaining seats",
    async (capacity) => {
      const response = await createRoom({
        name: "Alex",
        config: { capacity },
      });
      expect(response.status).toBe(201);
      const host = await response.json<RoomCredentials>();
      const hostSocket = await connect(host);
      await hostSocket.next("welcome");

      const players: { creds: RoomCredentials; socket: Inbox }[] = [];
      for (let i = 1; i < capacity; i += 1) {
        const creds = await joinSeated(host.roomCode, `P${i}`);
        const socket = await connect(creds);
        await socket.next("welcome");
        players.push({ creds, socket });
      }

      const targetIndex = capacity - 2;
      const kicked = players[targetIndex - 1];
      const trailing = players[players.length - 1];
      const closed = waitForClose(kicked.socket);

      expect(
        await roomOp(hostSocket, `kick-${capacity}`, {
          type: "kick",
          seat: targetIndex as Seat,
        }),
      ).toBe("ack");
      expect(await closed).toEqual({ code: 4003, reason: "Removed from room" });
      await expectRevoked(kicked.creds);

      const shiftedWelcome = await trailing.socket.next("welcome");
      expect(shiftedWelcome.you.seat).toBe(targetIndex);
      const after = await lobbyOf(host.roomCode);
      expect(after.seats).toHaveLength(capacity);
      expect(after.seats[targetIndex].name).toBe(`P${capacity - 1}`);
      expect(after.seats[capacity - 1].control).toBeNull();
    },
  );

  it("kicks a player together with their local seats, or kicks only another player's local seat without closing controller", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");

    expect(
      await roomOp(hostSocket, "host-local", {
        type: "add-local",
        seat: 1,
        name: "HostLocal",
      }),
    ).toBe("ack");
    expect(
      await roomOp(hostSocket, "kick-own-local", { type: "kick", seat: 1 }),
    ).toBe("not-kickable");

    const guest = await joinSeated(host.roomCode, "Bo");
    const guestSocket = await connect(guest);
    await guestSocket.next("welcome");
    expect(
      await roomOp(guestSocket, "guest-local", {
        type: "add-local",
        seat: 3,
        name: "BoLocal",
      }),
    ).toBe("ack");

    expect(
      await roomOp(hostSocket, "kick-guest-local", { type: "kick", seat: 3 }),
    ).toBe("ack");
    let lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats.map((s) => [s.seat, s.name, s.control])).toEqual([
      [0, "Alex", "human"],
      [1, "HostLocal", "human"],
      [2, "Bo", "human"],
      [3, "Place libre", null],
    ]);

    expect(
      await roomOp(guestSocket, "guest-local-2", {
        type: "add-local",
        seat: 3,
        name: "BoLocal2",
      }),
    ).toBe("ack");
    const closed = waitForClose(guestSocket);
    expect(
      await roomOp(hostSocket, "kick-guest-and-local", {
        type: "kick",
        seat: 2,
      }),
    ).toBe("ack");
    expect(await closed).toEqual({ code: 4003, reason: "Removed from room" });
    await expectRevoked(guest);
    lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats.map((s) => [s.seat, s.name, s.control])).toEqual([
      [0, "Alex", "human"],
      [1, "HostLocal", "human"],
      [2, "Place libre", null],
      [3, "Place libre", null],
    ]);
  });

  it("shifts hostSeat and sends updated welcome when host sits in a later seat and kicks an earlier seat", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    const guest = await joinSeated(host.roomCode, "Bo");
    const guestSocket = await connect(guest);
    await guestSocket.next("welcome");
    const third = await joinSeated(host.roomCode, "Cam");
    const thirdSocket = await connect(third);
    await thirdSocket.next("welcome");

    expect(
      await roomOp(hostSocket, "promote-bo", {
        type: "transfer-host",
        seat: 1,
      }),
    ).toBe("ack");

    const hostKicked = waitForClose(hostSocket);
    expect(
      await roomOp(guestSocket, "kick-alex", { type: "kick", seat: 0 }),
    ).toBe("ack");
    expect(await hostKicked).toEqual({
      code: 4003,
      reason: "Removed from room",
    });

    const boWelcome = await guestSocket.next("welcome");
    expect(boWelcome.you.seat).toBe(0);
    expect(boWelcome.lobby.hostSeat).toBe(0);
    expect(
      boWelcome.lobby.seats.map((s) => [s.seat, s.name, s.control]),
    ).toEqual([
      [0, "Bo", "human"],
      [1, "Cam", "human"],
      [2, "Place libre", null],
      [3, "Place libre", null],
    ]);
    const camWelcome = await thirdSocket.next("welcome");
    expect(camWelcome.you.seat).toBe(1);
    expect(camWelcome.lobby.hostSeat).toBe(0);
  });

  it("seats an approved waiting player when kicking in lobby, keeps spectators watching, and rejects after match start", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    const p1 = await joinSeated(host.roomCode, "P1");
    const p1Socket = await connect(p1);
    await p1Socket.next("welcome");
    await joinSeated(host.roomCode, "P2");

    const specResponse = await exports.default.fetch(
      new Request(`${origin}/ws/room/${host.roomCode}`, {
        headers: {
          Upgrade: "websocket",
          Origin: origin,
          "Sec-WebSocket-Protocol": "polytour, spectator",
        },
      }),
    );
    expect(specResponse.status).toBe(101);
    if (!specResponse.webSocket)
      throw new Error("Spectator WebSocket expected");
    const specSocket = new Inbox(specResponse.webSocket);
    specSocket.send({ type: "sync", lastSeq: null });
    await specSocket.next("welcome");

    expect(
      await roomOp(hostSocket, "lock-room", { type: "lock", locked: true }),
    ).toBe("ack");
    const waiter = await join(host.roomCode, "Waiter");
    expect(waiter.seat).toBeNull();
    const waiterSocket = await connect(waiter);
    const waiterFirstWelcome = await waiterSocket.next("welcome");
    expect(waiterFirstWelcome.you.member).toBeTruthy();

    expect(
      await roomOp(hostSocket, "fill-seat3", {
        type: "add-local",
        seat: 3,
        name: "Local",
      }),
    ).toBe("ack");
    expect(
      await roomOp(hostSocket, "admit-waiter", {
        type: "admit",
        member: waiterFirstWelcome.you.member,
      }),
    ).toBe("ack");

    const p1Closed = waitForClose(p1Socket);
    expect(await roomOp(hostSocket, "kick-p1", { type: "kick", seat: 1 })).toBe(
      "ack",
    );
    expect(await p1Closed).toEqual({ code: 4003, reason: "Removed from room" });

    const waiterWelcome = await waiterSocket.next("welcome");
    expect(waiterWelcome.you.seat).toBe(3);

    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats.map((s) => [s.seat, s.name, s.control])).toEqual([
      [0, "Alex", "human"],
      [1, "P2", "human"],
      [2, "Local", "human"],
      [3, "Waiter", "human"],
    ]);
    expect(lobby.waiting).toEqual([]);
    expect(lobby.spectators).toEqual({ enabled: true, count: 1 });

    expect(
      await roomOp(hostSocket, "start-after-kick", {
        type: "start",
        fillBots: false,
      }),
    ).toBe("ack");
    expect(
      await roomOp(hostSocket, "kick-in-match", { type: "kick", seat: 1 }),
    ).toBe("game-already-started");
  });

  it("clears kicked seat chat rate-limit and remaps remaining seats on compactLobbySeats", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    const p1 = await joinSeated(host.roomCode, "P1");
    const p1Socket = await connect(p1);
    await p1Socket.next("welcome");
    const p2 = await joinSeated(host.roomCode, "P2");
    const p2Socket = await connect(p2);
    await p2Socket.next("welcome");

    for (let i = 0; i < 5; i += 1)
      p1Socket.send({ type: "chat", text: `p1-${i}` });
    p1Socket.send({ type: "chat", text: "p1-limit" });
    expect(await p1Socket.next("chat-limited")).toEqual({
      type: "chat-limited",
    });

    for (let i = 0; i < 4; i += 1)
      p2Socket.send({ type: "chat", text: `p2-${i}` });
    let p2Seen = 0;
    while (p2Seen < 4) {
      const msg = await hostSocket.next("chat");
      if (msg.text.startsWith("p2-")) p2Seen += 1;
    }

    const p1Closed = waitForClose(p1Socket);
    expect(
      await roomOp(hostSocket, "kick-p1-chat", { type: "kick", seat: 1 }),
    ).toBe("ack");
    expect(await p1Closed).toEqual({ code: 4003, reason: "Removed from room" });
    await p2Socket.next("welcome");

    // P2 shifted from seat 2 to seat 1 and kept their 4 timestamps: 5th passes, 6th limits.
    p2Socket.send({ type: "chat", text: "p2-5th" });
    for (;;) {
      const msg = await p2Socket.next("chat");
      if (msg.text === "p2-5th") {
        expect(msg).toMatchObject({ seat: 1, text: "p2-5th" });
        break;
      }
    }
    p2Socket.send({ type: "chat", text: "p2-6th" });
    expect(await p2Socket.next("chat-limited")).toEqual({
      type: "chat-limited",
    });

    // A newly joined player at seat 2 starts with an empty chat rate limit.
    const p3 = await joinSeated(host.roomCode, "P3");
    const p3Socket = await connect(p3);
    await p3Socket.next("welcome");
    p3Socket.send({ type: "chat", text: "p3-hello" });
    expect(await p3Socket.next("chat")).toMatchObject({
      seat: 2,
      text: "p3-hello",
    });
  });
});

describe("GLB character selection", () => {
  const readMetaGlbIds = (roomCode: string) =>
    runInDurableObject(
      env.GAME_ROOM.getByName(roomCode),
      (_instance, durableState) => {
        const row = durableState.storage.sql
          .exec<{ v: string }>("SELECT v FROM meta WHERE k='glbIds'")
          .toArray()[0];
        return row ? (JSON.parse(row.v) as unknown[]) : null;
      },
    );

  const joinRoom = (roomCode: string, payload: Record<string, unknown>) =>
    exports.default.fetch(
      new Request(`${origin}/api/rooms/${roomCode}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify(payload),
      }),
    );

  const emptyGlbSlots = (...assigned: (string | null)[]) => [
    ...assigned,
    ...Array<null>(8 - assigned.length).fill(null),
  ];

  it("synchronizes optional glbId via init, character op, and compactLobbySeats", async () => {
    const stub = env.GAME_ROOM.getByName("GLB234");
    const host = await stub.init(
      "GLB234",
      "Alex",
      {
        startingCash: 2_000_000,
        startSalary: 400_000,
        roundLimit: 10_000,
        timeLimitMinutes: 120,
        festivalCount: 3,
        lineMonopoly: true,
        tripleMonopoly: true,
        resortMonopoly: false,
        hotelsDirectly: false,
        extraRollOnDouble: true,
        tripleDoubleToIsland: true,
        botCanBuild: true,
        botDifficulty: "medium",
        giftCanBankrupt: true,
        auctions: true,
        decisionSeconds: 30,
        randomnessMode: "secure",
      },
      0,
      [4, 1, 10, 15],
      ["yasuo", null, null, null],
    );
    if (!host) throw new Error("Expected room initialization");
    const hostSocket = await connect(host);
    const welcome = await hostSocket.next("welcome");
    expect(welcome.lobby.seats[0].glbId).toBe("yasuo");
    expect(welcome.lobby.seats[1].glbId).toBeUndefined();

    const p1 = await stub.join("Bo");
    if ("error" in p1) throw new Error(p1.error);
    const p1Socket = await connect(p1);
    await p1Socket.next("welcome");

    const p2 = await stub.join("Cam");
    if ("error" in p2) throw new Error(p2.error);
    const p2Socket = await connect(p2);
    await p2Socket.next("welcome");

    expect(
      await roomOp(p2Socket, "cam-glb", {
        type: "character",
        seat: 2,
        value: 10,
        glbId: "ahri-chibi",
      }),
    ).toBe("ack");
    expect((await lobbyOf("GLB234")).seats[2].glbId).toBe("ahri-chibi");

    // Leaving seat 1 shifts seat 2 ("ahri-chibi") to seat 1 and leaves seat 2 without glbId.
    const p1Closed = waitForClose(p1Socket);
    const leaveRes = await leave(p1);
    expect(leaveRes.status).toBe(200);
    await p1Closed;
    const camWelcome = await p2Socket.next("welcome");
    expect(camWelcome.you.seat).toBe(1);
    expect(camWelcome.lobby.seats[1].glbId).toBe("ahri-chibi");
    expect(camWelcome.lobby.seats[2].glbId).toBeUndefined();

    // Clearing glbId with null returns seat 0 to procedural selection.
    expect(
      await roomOp(hostSocket, "clear-host-glb", {
        type: "character",
        seat: 0,
        value: 4,
        glbId: null,
      }),
    ).toBe("ack");
    const afterClear = await lobbyOf("GLB234");
    expect(afterClear.seats[0].glbId).toBeUndefined();
    expect(afterClear.seats[1].glbId).toBe("ahri-chibi");
  });

  it("shifts glbId when the host kicks a seated player in lobby", async () => {
    const response = await createRoom({
      name: "Alex",
      looks: [4, 1, 10, 15],
      glbIds: ["yasuo", null, null, null],
    });
    expect(response.status).toBe(201);
    const host = await response.json<RoomCredentials>();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");

    const p1 = await joinSeated(host.roomCode, "Bo");
    const p1Socket = await connect(p1);
    await p1Socket.next("welcome");

    const p2 = await joinSeated(host.roomCode, "Cam");
    const p2Socket = await connect(p2);
    await p2Socket.next("welcome");

    expect(
      await roomOp(p2Socket, "cam-glb-kick", {
        type: "character",
        seat: 2,
        value: 10,
        glbId: "ahri-chibi",
      }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).seats[2].glbId).toBe("ahri-chibi");

    const p1Closed = waitForClose(p1Socket);
    expect(
      await roomOp(hostSocket, "kick-bo-glb", { type: "kick", seat: 1 }),
    ).toBe("ack");
    await p1Closed;
    const camWelcome = await p2Socket.next("welcome");
    expect(camWelcome.you.seat).toBe(1);
    expect(camWelcome.lobby.seats[1].glbId).toBe("ahri-chibi");
    expect(camWelcome.lobby.seats[2].glbId).toBeUndefined();
  });

  it("preserves updated glbId across match start and WebSocket reconnect", async () => {
    const createRes = await createRoom({
      name: "Alex",
      looks: [4, 1, 10, 15],
      glbIds: ["gojo", null, null, null],
    });
    expect(createRes.status).toBe(201);
    const host = await createRes.json<RoomCredentials>();
    const hostSocket = await connect(host);
    const firstWelcome = await hostSocket.next("welcome");
    expect(firstWelcome.lobby.seats[0].glbId).toBe("gojo");

    expect(
      await roomOp(hostSocket, "change-glb", {
        type: "character",
        seat: 0,
        value: 4,
        glbId: "yasuo",
      }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).seats[0].glbId).toBe("yasuo");

    expect(
      await roomOp(hostSocket, "start-with-glb", {
        type: "start",
        fillBots: true,
      }),
    ).toBe("ack");
    const created = await eventsWith(hostSocket, "GameCreated");
    expect((await lobbyOf(host.roomCode)).seats[0].glbId).toBe("yasuo");

    await closeInbox(hostSocket);
    const reconnected = await connect(host, created.toSeq);
    const reconnectedWelcome = await reconnected.next("welcome");
    expect(reconnectedWelcome.lobby.status).toBe("playing");
    expect(reconnectedWelcome.lobby.seats[0].glbId).toBe("yasuo");
  });

  it("applies look and glbId on join without overwriting existing seats", async () => {
    const createRes = await createRoom({
      name: "Alex",
      looks: [12, 1, 10, 15],
      glbIds: ["gojo", null, null, null],
    });
    expect(createRes.status).toBe(201);
    const host = await createRes.json<RoomCredentials>();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");

    const joinRes = await joinRoom(host.roomCode, {
      name: "Bo",
      look: 77,
      glbId: "yasuo",
    });
    expect(joinRes.status).toBe(200);
    const guest = await joinRes.json<RoomCredentials>();
    expect(guest.seat).toBe(1);

    let lobbyBroadcast = await hostSocket.next("lobby");
    for (
      let attempt = 1;
      attempt < 5 && lobbyBroadcast.lobby.seats[1].control !== "human";
      attempt += 1
    ) {
      lobbyBroadcast = await hostSocket.next("lobby");
    }
    expect(lobbyBroadcast.lobby.seats[1].control).toBe("human");
    expect(lobbyBroadcast.lobby.seats[0]).toMatchObject({
      character: 12,
      glbId: "gojo",
    });
    expect(lobbyBroadcast.lobby.seats[1]).toMatchObject({
      character: 77,
      glbId: "yasuo",
    });

    const guestSocket = await connect(guest);
    const guestWelcome = await guestSocket.next("welcome");
    expect(guestWelcome.lobby.seats[0]).toMatchObject({
      character: 12,
      glbId: "gojo",
    });
    expect(guestWelcome.lobby.seats[1]).toMatchObject({
      character: 77,
      glbId: "yasuo",
    });
  });

  it("persists look and glbId in locked waiting rooms and applies them when admitted", async () => {
    const createRes = await createRoom({
      name: "Alex",
      looks: [4, 1, 10, 15],
      glbIds: ["gojo", null, null, null],
    });
    expect(createRes.status).toBe(201);
    const host = await createRes.json<RoomCredentials>();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "lock", { type: "lock", locked: true }),
    ).toBe("ack");

    const joinRes = await joinRoom(host.roomCode, {
      name: "Bo",
      look: 77,
      glbId: "yasuo",
    });
    expect(joinRes.status).toBe(200);
    const bo = await joinRes.json<RoomCredentials>();
    expect(bo.seat).toBeNull();

    const storedMember = await runInDurableObject(
      env.GAME_ROOM.getByName(host.roomCode),
      (_instance, durableState) =>
        durableState.storage.sql
          .exec<{ look: number | null; glb_id: string | null }>(
            "SELECT look,glb_id FROM members",
          )
          .toArray()[0],
    );
    expect(storedMember).toEqual({ look: 77, glb_id: "yasuo" });

    const boSocket = await connect(bo);
    const waiting = await boSocket.next("welcome");
    expect(waiting.you.seat).toBeNull();
    if (!waiting.you.member) throw new Error("Waiting member id expected");

    expect(
      await roomOp(hostSocket, "admit-bo", {
        type: "admit",
        member: waiting.you.member,
      }),
    ).toBe("ack");

    const seatedWelcome = await boSocket.next("welcome");
    expect(seatedWelcome.you).toEqual({ seat: 1, member: null });
    expect(seatedWelcome.lobby.seats[0]).toMatchObject({
      name: "Alex",
      character: 4,
      glbId: "gojo",
    });
    expect(seatedWelcome.lobby.seats[1]).toMatchObject({
      name: "Bo",
      control: "human",
      character: 77,
      glbId: "yasuo",
    });

    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats[1]).toMatchObject({
      name: "Bo",
      control: "human",
      character: 77,
      glbId: "yasuo",
    });
  });

  it("applies waiting-room look and glbId on replace-bot and clears stale bot glbId", async () => {
    const createRes = await createRoom({
      name: "Alex",
      bots: 2,
      looks: [4, 1, 10, 15],
      glbIds: ["gojo", "yasuo", "ahri-chibi", null],
    });
    expect(createRes.status).toBe(201);
    const host = await createRes.json<RoomCredentials>();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");

    expect(
      await roomOp(hostSocket, "start", { type: "start", fillBots: true }),
    ).toBe("ack");
    await eventsWith(hostSocket, "GameCreated");

    const camRes = await joinRoom(host.roomCode, {
      name: "Cam",
      look: 88,
      glbId: "ahri-chibi",
    });
    expect(camRes.status).toBe(200);
    const cam = await camRes.json<RoomCredentials>();
    expect(cam.seat).toBeNull();

    const deeRes = await joinRoom(host.roomCode, { name: "Dee", look: 99 });
    expect(deeRes.status).toBe(200);
    const dee = await deeRes.json<RoomCredentials>();
    expect(dee.seat).toBeNull();

    const camSocket = await connect(cam);
    const camWaiting = await camSocket.next("welcome");
    if (!camWaiting.you.member) throw new Error("Cam member id expected");

    const deeSocket = await connect(dee);
    const deeWaiting = await deeSocket.next("welcome");
    if (!deeWaiting.you.member) throw new Error("Dee member id expected");

    expect(
      await roomOp(hostSocket, "replace-plain", {
        type: "replace-bot",
        member: deeWaiting.you.member,
        seat: 2,
      }),
    ).toBe("ack");
    expect((await deeSocket.next("welcome")).you).toEqual({
      seat: 2,
      member: null,
    });

    expect(
      await roomOp(hostSocket, "replace-glb", {
        type: "replace-bot",
        member: camWaiting.you.member,
        seat: 3,
      }),
    ).toBe("ack");
    expect((await camSocket.next("welcome")).you).toEqual({
      seat: 3,
      member: null,
    });

    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats[0]).toMatchObject({
      name: "Alex",
      character: 4,
      glbId: "gojo",
    });
    expect(lobby.seats[1]).toMatchObject({
      control: "bot",
      character: 1,
      glbId: "yasuo",
    });
    expect(lobby.seats[2]).toMatchObject({
      name: "Dee",
      control: "human",
      character: 99,
    });
    expect(lobby.seats[2].glbId).toBeUndefined();
    expect(lobby.seats[3]).toMatchObject({
      name: "Cam",
      control: "human",
      character: 88,
      glbId: "ahri-chibi",
    });
  });

  it("clears glbIds above index 3 without sparse holes and omits glbId for empty seats", async () => {
    const createRes = await createRoom({
      name: "Alex",
      config: { capacity: 6 },
      looks: [4, 1, 10, 15],
      glbIds: ["gojo", "yasuo", null, null],
    });
    expect(createRes.status).toBe(201);
    const host = await createRes.json<RoomCredentials>();
    const hostSocket = await connect(host);
    const initialWelcome = await hostSocket.next("welcome");
    expect(initialWelcome.lobby.seats[0].glbId).toBe("gojo");
    expect(initialWelcome.lobby.seats[1].control).toBeNull();
    expect(initialWelcome.lobby.seats[1].glbId).toBeUndefined();

    for (const seat of [1, 2, 3, 4] as const) {
      expect(
        await roomOp(hostSocket, `add-bot-${seat}`, { type: "add-bot", seat }),
      ).toBe("ack");
    }
    expect(
      await roomOp(hostSocket, "add-local-5", {
        type: "add-local",
        seat: 5,
        name: "Sam",
      }),
    ).toBe("ack");
    expect(
      await roomOp(hostSocket, "remove-local-5", {
        type: "remove-local",
        seat: 5,
      }),
    ).toBe("ack");

    let storedGlbIds = await readMetaGlbIds(host.roomCode);
    expect(storedGlbIds).toHaveLength(8);
    expect(
      storedGlbIds?.every(
        (entry) => entry === null || typeof entry === "string",
      ),
    ).toBe(true);
    expect(storedGlbIds?.[4]).toBeNull();
    expect(storedGlbIds?.[5]).toBeNull();

    expect(
      await roomOp(hostSocket, "char-4", {
        type: "character",
        seat: 4,
        value: 5,
        glbId: "yasuo",
      }),
    ).toBe("ack");
    expect(
      await roomOp(hostSocket, "remove-bot-4", {
        type: "remove-bot",
        seat: 4,
      }),
    ).toBe("ack");

    storedGlbIds = await readMetaGlbIds(host.roomCode);
    expect(storedGlbIds).toHaveLength(8);
    expect(
      storedGlbIds?.every(
        (entry) => entry === null || typeof entry === "string",
      ),
    ).toBe(true);
    expect(storedGlbIds?.[4]).toBeNull();

    const patRes = await joinRoom(host.roomCode, {
      name: "Pat",
      look: 20,
      glbId: "ahri-chibi",
    });
    expect(patRes.status).toBe(200);
    const pat = await patRes.json<RoomCredentials>();
    expect(pat.seat).toBe(4);
    const patSocket = await connect(pat);
    await patSocket.next("welcome");
    const patClosed = waitForClose(patSocket);
    expect((await leave(pat)).status).toBe(200);
    await patClosed;

    storedGlbIds = await readMetaGlbIds(host.roomCode);
    expect(storedGlbIds).toHaveLength(8);
    expect(
      storedGlbIds?.every(
        (entry) => entry === null || typeof entry === "string",
      ),
    ).toBe(true);
    expect(storedGlbIds?.[4]).toBeNull();

    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats[4].control).toBeNull();
    expect(lobby.seats[4].glbId).toBeUndefined();
    expect(lobby.seats[5].control).toBeNull();
    expect(lobby.seats[5].glbId).toBeUndefined();
  });

  it("migrates legacy members tables missing look and glb_id columns on wake and write", async () => {
    const createRes = await createRoom({
      name: "Alex",
      looks: [4, 1, 10, 15],
      glbIds: ["gojo", null, null, null],
    });
    expect(createRes.status).toBe(201);
    const host = await createRes.json<RoomCredentials>();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "lock-legacy-members", {
        type: "lock",
        locked: true,
      }),
    ).toBe("ack");
    await closeInbox(hostSocket);

    const bo = await join(host.roomCode, "Bo");
    expect(bo.seat).toBeNull();

    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      sql.exec("ALTER TABLE members DROP COLUMN look");
      sql.exec("ALTER TABLE members DROP COLUMN glb_id");
      const columns = sql
        .exec<{ name: string }>("PRAGMA table_info(members)")
        .toArray()
        .map((column) => column.name);
      expect(columns).not.toContain("look");
      expect(columns).not.toContain("glb_id");
    });

    await evictDurableObject(stub);

    const camRes = await joinRoom(host.roomCode, {
      name: "Cam",
      look: 77,
      glbId: "yasuo",
    });
    expect(camRes.status).toBe(200);
    const cam = await camRes.json<RoomCredentials>();
    expect(cam.seat).toBeNull();

    const migrated = await runInDurableObject(
      stub,
      (_instance, durableState) => {
        const sql = durableState.storage.sql;
        const columns = sql
          .exec<{ name: string }>("PRAGMA table_info(members)")
          .toArray()
          .map((column) => column.name);
        const rows = sql
          .exec<{
            name: string;
            look: number | null;
            glb_id: string | null;
          }>("SELECT name,look,glb_id FROM members ORDER BY name")
          .toArray();
        return { columns, rows };
      },
    );
    expect(migrated.columns).toContain("look");
    expect(migrated.columns).toContain("glb_id");
    expect(migrated.rows).toEqual([
      { name: "Bo", look: null, glb_id: null },
      { name: "Cam", look: 77, glb_id: "yasuo" },
    ]);

    const resumedHost = await connect(host);
    await resumedHost.next("welcome");
    const boSocket = await connect(bo);
    const boWaiting = await boSocket.next("welcome");
    if (!boWaiting.you.member) throw new Error("Bo member id expected");
    const camSocket = await connect(cam);
    const camWaiting = await camSocket.next("welcome");
    if (!camWaiting.you.member) throw new Error("Cam member id expected");

    expect(
      await roomOp(resumedHost, "admit-bo-legacy", {
        type: "admit",
        member: boWaiting.you.member,
      }),
    ).toBe("ack");
    expect((await boSocket.next("welcome")).you).toEqual({
      seat: 1,
      member: null,
    });

    expect(
      await roomOp(resumedHost, "admit-cam-migrated", {
        type: "admit",
        member: camWaiting.you.member,
      }),
    ).toBe("ack");
    expect((await camSocket.next("welcome")).you).toEqual({
      seat: 2,
      member: null,
    });

    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats[1]).toMatchObject({
      name: "Bo",
      control: "human",
    });
    expect(lobby.seats[1].glbId).toBeUndefined();
    expect(lobby.seats[2]).toMatchObject({
      name: "Cam",
      control: "human",
      character: 77,
      glbId: "yasuo",
    });
  });

  it("resets stale bot glbId to null when join replaces a bot seat without glbId", async () => {
    const createRes = await createRoom({
      name: "Alex",
      config: { capacity: 4 },
      bots: 3,
      looks: [4, 1, 10, 15],
      glbIds: ["gojo", "yasuo", "ahri-chibi", null],
    });
    expect(createRes.status).toBe(201);
    const host = await createRes.json<RoomCredentials>();
    const hostSocket = await connect(host);
    const initialWelcome = await hostSocket.next("welcome");
    expect(initialWelcome.lobby.seats[1]).toMatchObject({
      control: "bot",
      glbId: "yasuo",
    });

    const guest = await join(host.roomCode, "Bo");
    expect(guest.seat).toBe(1);

    const guestSocket = await connect(guest);
    const guestWelcome = await guestSocket.next("welcome");
    expect(guestWelcome.lobby.seats[0]).toMatchObject({
      name: "Alex",
      control: "human",
      glbId: "gojo",
    });
    expect(guestWelcome.lobby.seats[1]).toMatchObject({
      name: "Bo",
      control: "human",
    });
    expect(guestWelcome.lobby.seats[1].glbId).toBeUndefined();
    expect(guestWelcome.lobby.seats[2]).toMatchObject({
      control: "bot",
      glbId: "ahri-chibi",
    });

    const storedGlbIds = await readMetaGlbIds(host.roomCode);
    expect(storedGlbIds).toEqual(emptyGlbSlots("gojo", null, "ahri-chibi"));
  });

  it("clears stale glbIds on init for unseeded seats and on add-bot and add-local", async () => {
    const createRes = await createRoom({
      name: "Alex",
      looks: [4, 1, 10, 15],
      glbIds: ["gojo", "yasuo", null, null],
    });
    expect(createRes.status).toBe(201);
    const host = await createRes.json<RoomCredentials>();
    const stub = env.GAME_ROOM.getByName(host.roomCode);

    expect(await readMetaGlbIds(host.roomCode)).toEqual(emptyGlbSlots("gojo"));

    const hostSocket = await connect(host);
    await hostSocket.next("welcome");

    expect(
      await roomOp(hostSocket, "add-bot-1", { type: "add-bot", seat: 1 }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).seats[1].glbId).toBeUndefined();

    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec(
        "INSERT OR REPLACE INTO meta(k,v) VALUES('glbIds',?)",
        JSON.stringify(emptyGlbSlots("gojo", null, "ahri-chibi", "yasuo")),
      );
    });

    expect(
      await roomOp(hostSocket, "add-bot-2", { type: "add-bot", seat: 2 }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).seats[2]).toMatchObject({
      control: "bot",
    });
    expect((await lobbyOf(host.roomCode)).seats[2].glbId).toBeUndefined();
    expect(await readMetaGlbIds(host.roomCode)).toEqual(
      emptyGlbSlots("gojo", null, null, "yasuo"),
    );

    expect(
      await roomOp(hostSocket, "add-local-3", {
        type: "add-local",
        seat: 3,
        name: "Sam",
      }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).seats[3]).toMatchObject({
      name: "Sam",
      control: "human",
      controller: 0,
    });
    expect((await lobbyOf(host.roomCode)).seats[3].glbId).toBeUndefined();
    expect(await readMetaGlbIds(host.roomCode)).toEqual(emptyGlbSlots("gojo"));
  });

  it("compacts remaining seats and glbIds cleanly when remove-local or remove-bot removes a middle seat", async () => {
    const createRes = await createRoom({
      name: "Alex",
      looks: [4, 1, 10, 15],
      glbIds: ["gojo", null, null, null],
    });
    expect(createRes.status).toBe(201);
    const host = await createRes.json<RoomCredentials>();

    const hostSocket = await connect(host);
    await hostSocket.next("welcome");

    expect(
      await roomOp(hostSocket, "add-local-1", {
        type: "add-local",
        seat: 1,
        name: "Sam",
      }),
    ).toBe("ack");
    expect(
      await roomOp(hostSocket, "char-local-1", {
        type: "character",
        seat: 1,
        value: 1,
        glbId: "yasuo",
      }),
    ).toBe("ack");

    expect(
      await roomOp(hostSocket, "add-bot-2", { type: "add-bot", seat: 2 }),
    ).toBe("ack");
    expect(
      await roomOp(hostSocket, "char-bot-2", {
        type: "character",
        seat: 2,
        value: 10,
        glbId: "ahri-chibi",
      }),
    ).toBe("ack");

    const camRes = await joinRoom(host.roomCode, {
      name: "Cam",
      look: 15,
      glbId: "jinx",
    });
    expect(camRes.status).toBe(200);
    const cam = await camRes.json<RoomCredentials>();
    expect(cam.seat).toBe(3);
    const camSocket = await connect(cam);
    await camSocket.next("welcome");

    // Removing middle local seat 1 shifts bot seat 2 -> 1 and human seat 3 -> 2.
    expect(
      await roomOp(hostSocket, "remove-middle-local", {
        type: "remove-local",
        seat: 1,
      }),
    ).toBe("ack");
    const camWelcomeAfterLocal = await camSocket.next("welcome");
    expect(camWelcomeAfterLocal.you).toEqual({ seat: 2, member: null });
    expect(camWelcomeAfterLocal.lobby.seats[0]).toMatchObject({
      name: "Alex",
      control: "human",
      glbId: "gojo",
    });
    expect(camWelcomeAfterLocal.lobby.seats[1]).toMatchObject({
      control: "bot",
      glbId: "ahri-chibi",
    });
    expect(camWelcomeAfterLocal.lobby.seats[2]).toMatchObject({
      name: "Cam",
      control: "human",
      glbId: "jinx",
    });
    expect(camWelcomeAfterLocal.lobby.seats[3].control).toBeNull();
    expect(camWelcomeAfterLocal.lobby.seats[3].glbId).toBeUndefined();
    expect(await readMetaGlbIds(host.roomCode)).toEqual(
      emptyGlbSlots("gojo", "ahri-chibi", "jinx"),
    );

    // Removing middle bot seat 1 shifts human seat 2 -> 1 without leaking stale glbIds.
    expect(
      await roomOp(hostSocket, "remove-middle-bot", {
        type: "remove-bot",
        seat: 1,
      }),
    ).toBe("ack");
    const camWelcomeAfterBot = await camSocket.next("welcome");
    expect(camWelcomeAfterBot.you).toEqual({ seat: 1, member: null });
    expect(camWelcomeAfterBot.lobby.seats[0]).toMatchObject({
      name: "Alex",
      control: "human",
      glbId: "gojo",
    });
    expect(camWelcomeAfterBot.lobby.seats[1]).toMatchObject({
      name: "Cam",
      control: "human",
      glbId: "jinx",
    });
    expect(camWelcomeAfterBot.lobby.seats[2].control).toBeNull();
    expect(camWelcomeAfterBot.lobby.seats[2].glbId).toBeUndefined();
    expect(camWelcomeAfterBot.lobby.seats[3].control).toBeNull();
    expect(camWelcomeAfterBot.lobby.seats[3].glbId).toBeUndefined();
    expect(await readMetaGlbIds(host.roomCode)).toEqual(
      emptyGlbSlots("gojo", "jinx"),
    );

    // Adding a new bot at seat 2 must not inherit any stale glbId from earlier occupants.
    expect(
      await roomOp(hostSocket, "add-bot-after-compact", {
        type: "add-bot",
        seat: 2,
      }),
    ).toBe("ack");
    const finalLobby = await lobbyOf(host.roomCode);
    expect(finalLobby.seats[2]).toMatchObject({ control: "bot" });
    expect(finalLobby.seats[2].glbId).toBeUndefined();
  });
});
