import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

function stubDocument() {
  vi.stubGlobal("document", {
    hidden: false,
    addEventListener: () => {},
    documentElement: { dataset: {} },
    title: "",
    querySelector: () => null,
  });
}

let roomMod: typeof import("./room.js");

beforeAll(async () => {
  stubDocument();
  vi.stubGlobal("location", { search: "" });
  roomMod = await import("./room.js");
}, 20_000);

describe("enterRoom request payloads", () => {
  beforeEach(() => {
    stubDocument();
    vi.stubGlobal("location", { search: "" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stubEnterRoomTransport(
    seatForCall: (callIndex: number) => number | null,
  ) {
    const calls: { url: string; body: unknown }[] = [];
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({
          url: String(input),
          body: JSON.parse(String(init?.body ?? "null")),
        });
        return Response.json({
          roomCode: "ABCD23",
          seat: seatForCall(calls.length),
          token: "capability-token-test",
        });
      }),
    );
    return calls;
  }

  it("omits watch on normal join, sends watch: true when spectating, and sends glbIds when creating", async () => {
    const calls = stubEnterRoomTransport((callIndex) =>
      callIndex === 2 ? null : 0,
    );

    await roomMod.enterRoom("Player", undefined, "ABCD23");
    await roomMod.enterRoom("Watcher", undefined, "ABCD23", 0, true);
    await roomMod.enterRoom(
      "Host",
      undefined,
      undefined,
      0,
      false,
      [4, 1, 10, 15],
      ["yasuo", null, null, null],
    );

    expect(calls).toEqual([
      { url: "/api/rooms/ABCD23/join", body: { name: "Player" } },
      {
        url: "/api/rooms/ABCD23/join",
        body: { name: "Watcher", watch: true },
      },
      {
        url: "/api/rooms",
        body: {
          name: "Host",
          bots: 0,
          looks: [4, 1, 10, 15],
          glbIds: ["yasuo", null, null, null],
        },
      },
    ]);
  });

  it("sends look and glbId on normal join when provided and omits them when watch is true", async () => {
    const calls = stubEnterRoomTransport((callIndex) =>
      callIndex === 3 ? null : 1,
    );

    await roomMod.enterRoom(
      "Guest1",
      undefined,
      "ABCD23",
      0,
      false,
      [42, 1, 10, 15],
      ["yasuo", null, null, null],
    );
    await roomMod.enterRoom(
      "Guest2",
      undefined,
      "ABCD23",
      0,
      false,
      [7, 1, 10, 15],
      [null, null, null, null],
    );
    await roomMod.enterRoom(
      "Watcher",
      undefined,
      "ABCD23",
      0,
      true,
      [42, 1, 10, 15],
      ["yasuo", null, null, null],
    );

    expect(calls).toEqual([
      {
        url: "/api/rooms/ABCD23/join",
        body: { name: "Guest1", look: 42, glbId: "yasuo" },
      },
      {
        url: "/api/rooms/ABCD23/join",
        body: { name: "Guest2", look: 7, glbId: null },
      },
      {
        url: "/api/rooms/ABCD23/join",
        body: { name: "Watcher", watch: true },
      },
    ]);
  });
});

describe("handleRoomSocketClose", () => {
  beforeEach(() => {
    stubDocument();
    vi.stubGlobal("location", { search: "" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("clears sessionStorage and calls onRemoved when kicked with 4003 Removed from room", () => {
    const store = new Map<string, string>([
      [
        "polytour-room-v1",
        JSON.stringify({ roomCode: "ABCD23", seat: 1, token: "tok" }),
      ],
    ]);
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });

    const updateConnection = vi.fn();
    const setError = vi.fn();
    const onRemoved = vi.fn();

    const handled = roomMod.handleRoomSocketClose(
      { code: 4003, reason: "Removed from room" },
      {
        leavingRequest: false,
        updateConnection,
        setError,
        onRemoved,
      },
    );

    expect(handled).toBe(true);
    expect(store.has("polytour-room-v1")).toBe(false);
    expect(updateConnection).toHaveBeenCalledWith("offline");
    expect(onRemoved).toHaveBeenCalledTimes(1);
    expect(onRemoved.mock.calls[0][0]).toMatch(
      /chef de salle|room leader|chủ phòng/i,
    );
    expect(setError).not.toHaveBeenCalled();
  });

  it("keeps Not admitted 4003, Watching closed, Left room, and Room expired handling", () => {
    const store = new Map<string, string>([
      [
        "polytour-room-v1",
        JSON.stringify({ roomCode: "ABCD23", seat: null, token: "tok" }),
      ],
    ]);
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });

    for (const closeEvent of [
      { code: 4003, reason: "Not admitted" },
      { code: 1000, reason: "Watching closed" },
      { code: 1008, reason: "Left room" },
      { code: 1000, reason: "Room expired" },
    ]) {
      const updateConnection = vi.fn();
      const setError = vi.fn();
      const onRemoved = vi.fn();

      const handled = roomMod.handleRoomSocketClose(closeEvent, {
        leavingRequest: false,
        updateConnection,
        setError,
        onRemoved,
      });

      expect(handled).toBe(true);
      expect(store.has("polytour-room-v1")).toBe(true);
      expect(updateConnection).toHaveBeenCalledWith("offline");
      expect(onRemoved).not.toHaveBeenCalled();
      expect(setError).toHaveBeenCalledTimes(1);
    }
  });
});

describe("reduceKickNotice", () => {
  const openLobby = {
    status: "lobby" as const,
    locked: false,
    hostSeat: 0 as const,
  };
  const lockedLobby = {
    status: "lobby" as const,
    locked: true,
    hostSeat: 0 as const,
  };
  const playingLobby = {
    status: "playing" as const,
    locked: false,
    hostSeat: 0 as const,
  };

  it("shows notice only on matching ack for a remote kick in an unlocked lobby", () => {
    const sent = roomMod.reduceKickNotice(roomMod.INITIAL_KICK_NOTICE, {
      type: "sent",
      id: "k1",
      remote: true,
    });
    expect(sent.visible).toBe(false);

    // Mismatched ack is ignored.
    const wrongAck = roomMod.reduceKickNotice(sent, {
      type: "ack",
      id: "other",
      lobby: openLobby,
    });
    expect(wrongAck.visible).toBe(false);
    expect(wrongAck.pendingId).toBe("k1");

    const acked = roomMod.reduceKickNotice(wrongAck, {
      type: "ack",
      id: "k1",
      lobby: openLobby,
    });
    expect(acked).toEqual({
      pendingId: null,
      pendingRemote: false,
      visible: true,
    });

    // Lock sent does not hide notice; only lobby update with locked: true hides it.
    expect(
      roomMod.reduceKickNotice(acked, {
        type: "lobby",
        lobby: openLobby,
        ownSeat: 0,
      }).visible,
    ).toBe(true);
    expect(
      roomMod.reduceKickNotice(acked, {
        type: "lobby",
        lobby: lockedLobby,
        ownSeat: 0,
      }).visible,
    ).toBe(false);
  });

  it("suppresses notice for local seats, locked rooms, and non-lobby states", () => {
    const localSent = roomMod.reduceKickNotice(roomMod.INITIAL_KICK_NOTICE, {
      type: "sent",
      id: "k-local",
      remote: false,
    });
    expect(
      roomMod.reduceKickNotice(localSent, {
        type: "ack",
        id: "k-local",
        lobby: openLobby,
      }).visible,
    ).toBe(false);

    const remoteSent = roomMod.reduceKickNotice(roomMod.INITIAL_KICK_NOTICE, {
      type: "sent",
      id: "k-locked",
      remote: true,
    });
    expect(
      roomMod.reduceKickNotice(remoteSent, {
        type: "ack",
        id: "k-locked",
        lobby: lockedLobby,
      }).visible,
    ).toBe(false);
    expect(
      roomMod.reduceKickNotice(remoteSent, {
        type: "ack",
        id: "k-locked",
        lobby: playingLobby,
      }).visible,
    ).toBe(false);
  });

  it("clears pending kick without showing notice on reject, timeout, or reconnect reset", () => {
    const sent = roomMod.reduceKickNotice(roomMod.INITIAL_KICK_NOTICE, {
      type: "sent",
      id: "k2",
      remote: true,
    });
    expect(
      roomMod.reduceKickNotice(sent, { type: "reject", id: "k2" }),
    ).toEqual(roomMod.INITIAL_KICK_NOTICE);
    expect(roomMod.reduceKickNotice(sent, { type: "timeout" })).toEqual(
      roomMod.INITIAL_KICK_NOTICE,
    );

    const shown = roomMod.reduceKickNotice(sent, {
      type: "ack",
      id: "k2",
      lobby: openLobby,
    });
    expect(shown.visible).toBe(true);
    expect(roomMod.reduceKickNotice(shown, { type: "reset" })).toEqual(
      roomMod.INITIAL_KICK_NOTICE,
    );
    expect(roomMod.reduceKickNotice(shown, { type: "dismiss" }).visible).toBe(
      false,
    );
  });

  it("hides notice when losing host and keeps it hidden if host is returned or seat compacts", () => {
    const sent = roomMod.reduceKickNotice(roomMod.INITIAL_KICK_NOTICE, {
      type: "sent",
      id: "k-host",
      remote: true,
    });
    const shown = roomMod.reduceKickNotice(sent, {
      type: "ack",
      id: "k-host",
      lobby: { status: "lobby", locked: false },
    });
    expect(shown.visible).toBe(true);

    // Host transferred to seat 1 while our seat is 0.
    const lostHost = roomMod.reduceKickNotice(shown, {
      type: "lobby",
      lobby: { status: "lobby", locked: false, hostSeat: 1 },
      ownSeat: 0,
    });
    expect(lostHost.visible).toBe(false);

    // Host transferred back to seat 0: old notice must NOT reappear.
    const regainedHost = roomMod.reduceKickNotice(lostHost, {
      type: "lobby",
      lobby: { status: "lobby", locked: false, hostSeat: 0 },
      ownSeat: 0,
    });
    expect(regainedHost.visible).toBe(false);

    // After seat compaction (welcome updated ownSeat to 0 while hostSeat is 1).
    const shownAsSeat1 = roomMod.reduceKickNotice(sent, {
      type: "ack",
      id: "k-host",
      lobby: { status: "lobby", locked: false },
    });
    expect(shownAsSeat1.visible).toBe(true);
    const compactedNonHost = roomMod.reduceKickNotice(shownAsSeat1, {
      type: "lobby",
      lobby: { status: "lobby", locked: false, hostSeat: 1 },
      ownSeat: 0,
    });
    expect(compactedNonHost.visible).toBe(false);
  });

  it("preserves pending kick across mid-session welcome compaction and resets on resync welcome", () => {
    const compactedLobby = {
      status: "lobby" as const,
      locked: false,
      hostSeat: 0 as const,
    };
    const sent = roomMod.reduceKickNotice(roomMod.INITIAL_KICK_NOTICE, {
      type: "sent",
      id: "k-compact",
      remote: true,
    });

    // Mid-session welcome on same socket (welcomed === true && syncing === false -> resynced === false):
    // host compacted from seat 1 to seat 0 before ack arrives.
    const afterMidWelcome = roomMod.reduceKickNotice(
      sent,
      roomMod.kickNoticeEventForWelcome(false, compactedLobby, 0),
    );
    const afterLobby = roomMod.reduceKickNotice(afterMidWelcome, {
      type: "lobby",
      lobby: compactedLobby,
      ownSeat: 0,
    });
    const afterAck = roomMod.reduceKickNotice(afterLobby, {
      type: "ack",
      id: "k-compact",
      lobby: { status: "lobby", locked: false },
    });
    expect(afterAck.visible).toBe(true);

    // Welcome after reconnect or resync (!welcomed || syncing -> resynced === true):
    // pending kick is cleared and late ack does not show the notice.
    const afterResyncWelcome = roomMod.reduceKickNotice(
      sent,
      roomMod.kickNoticeEventForWelcome(true, compactedLobby, 0),
    );
    const afterResyncAck = roomMod.reduceKickNotice(afterResyncWelcome, {
      type: "ack",
      id: "k-compact",
      lobby: { status: "lobby", locked: false },
    });
    expect(afterResyncAck.visible).toBe(false);
  });
});
