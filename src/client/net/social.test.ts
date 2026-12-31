import { expect, it } from "vitest";
import {
  ClientMessageSchema,
  ReactionSchema,
} from "../../shared/protocol/index.js";
import { nightAt } from "../settings/store.js";
import { parseServerMessage } from "./server-message.js";

it("trims plain text and rejects blank, multiline, overlong or spoofed messages", () => {
  expect(
    ClientMessageSchema.parse({
      type: "chat",
      text: "  Tới lượt bạn rồi 👋  ",
    }),
  ).toEqual({ type: "chat", text: "Tới lượt bạn rồi 👋" });
  for (const text of [" ", "a\nb", "a".repeat(241), "abc\u202ehello"])
    expect(ClientMessageSchema.safeParse({ type: "chat", text }).success).toBe(
      false,
    );
  expect(
    ClientMessageSchema.safeParse({ type: "chat", text: "Xin chào", seat: 2 })
      .success,
  ).toBe(false);
  const echo = {
    type: "chat",
    id: "demo",
    seat: 1,
    text: "Chào",
    name: "Lan",
    mine: false,
  };
  expect(parseServerMessage(JSON.stringify(echo))).toEqual(echo);
});
it("allows all player reactions without client-selectable senders", () => {
  expect(ReactionSchema.options).toHaveLength(22);
  for (const kind of ReactionSchema.options) {
    const action = { type: "reaction", kind, target: 2 };
    expect(ClientMessageSchema.parse(action)).toEqual(action);
    const echo = { ...action, id: "demo", seat: 1 };
    expect(parseServerMessage(JSON.stringify(echo))).toEqual(echo);
    expect(ClientMessageSchema.safeParse(echo).success).toBe(false);
  }
  for (const target of [8, -1, 2.5, null])
    expect(
      ClientMessageSchema.safeParse({ type: "reaction", target, kind: "egg" })
        .success,
    ).toBe(false);
  expect(
    ClientMessageSchema.safeParse({
      type: "reaction",
      target: 2,
      kind: "unknown",
    }).success,
  ).toBe(false);
});
it("alternates lighting every three rounds unless fixed locally", () => {
  expect([1, 3, 4, 6, 7, 10].map((round) => nightAt(undefined, round))).toEqual(
    [false, false, true, true, false, true],
  );
  expect(nightAt("night", 2)).toBe(true);
  expect(nightAt("day", 5)).toBe(false);
});

it("bounds the cosmetic strength separately from the authoritative dice roll", () => {
  const intent = {
    type: "intent",
    id: "demo",
    atSeq: 1,
    action: { type: "Roll" },
  };
  for (const power of [0, 50, 100])
    expect(ClientMessageSchema.safeParse({ ...intent, power }).success).toBe(
      true,
    );
  for (const power of [-1, 101, 0.2, "strong"])
    expect(ClientMessageSchema.safeParse({ ...intent, power }).success).toBe(
      false,
    );
});
