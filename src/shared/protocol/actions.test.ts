import { describe, expect, it } from "vitest";
import {
  ActionSchema,
  ClientMessageSchema,
  CreateRoomSchema,
  GlbIdSchema,
  JoinRoomSchema,
  PROTOCOL_VERSION,
  RoomConfigSchema,
} from "./index.js";

describe("Game duration settings", () => {
  it("defaults to 120 minutes and accepts exact durations or explicit unlimited duration", () => {
    expect(RoomConfigSchema.parse({}).timeLimitMinutes).toBe(120);
    for (const timeLimitMinutes of [15, 20, 45, 60, 73, 120, 200, 240, null]) {
      expect(
        RoomConfigSchema.parse({ timeLimitMinutes }).timeLimitMinutes,
      ).toBe(timeLimitMinutes);
    }
    for (const timeLimitMinutes of [0, -1, 14, 20.5, "infinite"]) {
      expect(RoomConfigSchema.safeParse({ timeLimitMinutes }).success).toBe(
        false,
      );
    }
  });
});

describe("Escape card intents", () => {
  it("accepts an island escape intent without trusting client card or fee data", () => {
    expect(ActionSchema.parse({ type: "UseEscapeCard" })).toEqual({
      type: "UseEscapeCard",
    });
    expect(
      ActionSchema.safeParse({ type: "UseEscapeCard", fee: 0 }).success,
    ).toBe(false);
    expect(
      ActionSchema.safeParse({ type: "UseRentCard", card: "Escape" }).success,
    ).toBe(false);
    expect(RoomConfigSchema.safeParse({ escapeCard: true }).success).toBe(
      false,
    );
  });
});

describe("Character looks and skill cards in the lobby", () => {
  const lobby = (op: Record<string, unknown>) =>
    ClientMessageSchema.safeParse({ type: "lobby", id: "a1", op }).success;
  it("accepts every wardrobe look and nothing above it", () => {
    for (const value of [0, 47, 74843])
      expect(lobby({ type: "character", seat: 0, value })).toBe(true);
    expect(lobby({ type: "character", seat: 0, value: 74844 })).toBe(false);
  });
  it("accepts skill cards 0 to 11 only", () => {
    expect(lobby({ type: "character", seat: 0, value: 0, skill: 11 })).toBe(
      true,
    );
    expect(lobby({ type: "character", seat: 0, value: 0, skill: 12 })).toBe(
      false,
    );
  });
  itValidatesCharacterModelFields();
});

// Registered both with the lobby looks and with the protocol version that added them.
function itValidatesCharacterModelFields() {
  it("validates GlbIdSchema and character op glbId values", () => {
    expect(GlbIdSchema.safeParse("yasuo").success).toBe(true);
    expect(GlbIdSchema.safeParse("a_b-1").success).toBe(true);
    expect(GlbIdSchema.safeParse("../evil").success).toBe(false);
    expect(GlbIdSchema.safeParse("-leading-dash").success).toBe(false);
    expect(GlbIdSchema.safeParse("").success).toBe(false);

    expect(
      ClientMessageSchema.parse({
        type: "lobby",
        id: "char-glb",
        op: { type: "character", seat: 0, value: 4, glbId: "yasuo" },
      }),
    ).toEqual({
      type: "lobby",
      id: "char-glb",
      op: { type: "character", seat: 0, value: 4, glbId: "yasuo" },
    });

    expect(
      ClientMessageSchema.parse({
        type: "lobby",
        id: "char-clear-glb",
        op: { type: "character", seat: 0, value: 4, glbId: null },
      }),
    ).toEqual({
      type: "lobby",
      id: "char-clear-glb",
      op: { type: "character", seat: 0, value: 4, glbId: null },
    });

    expect(
      ClientMessageSchema.safeParse({
        type: "lobby",
        id: "char-bad-glb",
        op: { type: "character", seat: 0, value: 4, glbId: "../evil" },
      }).success,
    ).toBe(false);
  });

  it("accepts optional glbIds array in CreateRoomSchema and rejects invalid entries", () => {
    expect(
      CreateRoomSchema.safeParse({
        name: "Host",
        glbIds: ["yasuo", null, "ahri_01", null],
      }).success,
    ).toBe(true);
    expect(
      CreateRoomSchema.safeParse({
        name: "Host",
        glbIds: ["../evil", null, null, null],
      }).success,
    ).toBe(false);
    expect(
      CreateRoomSchema.safeParse({
        name: "Host",
        glbIds: ["yasuo"],
      }).success,
    ).toBe(false);
  });

  it("accepts optional look and glbId in JoinRoomSchema and rejects invalid values", () => {
    expect(JoinRoomSchema.parse({ name: "Guest" })).toEqual({ name: "Guest" });
    expect(
      JoinRoomSchema.parse({ name: "Guest", look: 42, glbId: "yasuo" }),
    ).toEqual({ name: "Guest", look: 42, glbId: "yasuo" });
    expect(
      JoinRoomSchema.parse({ name: "Guest", look: 0, glbId: null }),
    ).toEqual({ name: "Guest", look: 0, glbId: null });
    expect(JoinRoomSchema.parse({ name: "Guest", look: 74843 })).toEqual({
      name: "Guest",
      look: 74843,
    });

    expect(JoinRoomSchema.safeParse({ name: "Guest", look: -1 }).success).toBe(
      false,
    );
    expect(
      JoinRoomSchema.safeParse({ name: "Guest", look: 74844 }).success,
    ).toBe(false);
    expect(
      JoinRoomSchema.safeParse({ name: "Guest", glbId: "../evil" }).success,
    ).toBe(false);
    expect(JoinRoomSchema.safeParse({ name: "Guest", glbId: "" }).success).toBe(
      false,
    );
    expect(
      JoinRoomSchema.safeParse({ name: "Guest", extra: true }).success,
    ).toBe(false);
  });
}

describe("Protocol v14: lobby kick and GLB character selection", () => {
  it("bumps PROTOCOL_VERSION to 14", () => {
    expect(PROTOCOL_VERSION).toBe(14);
  });

  it("accepts a valid lobby kick operation for seats 0..7 and rejects invalid seats or extra fields", () => {
    for (const seat of [0, 1, 5, 7]) {
      expect(
        ClientMessageSchema.parse({
          type: "lobby",
          id: `kick-${seat}`,
          op: { type: "kick", seat },
        }),
      ).toEqual({
        type: "lobby",
        id: `kick-${seat}`,
        op: { type: "kick", seat },
      });
    }
    expect(
      ClientMessageSchema.safeParse({
        type: "lobby",
        id: "kick-bad-seat",
        op: { type: "kick", seat: 8 },
      }).success,
    ).toBe(false);
    expect(
      ClientMessageSchema.safeParse({
        type: "lobby",
        id: "kick-extra",
        op: { type: "kick", seat: 1, extra: true },
      }).success,
    ).toBe(false);
  });

  itValidatesCharacterModelFields();
});
