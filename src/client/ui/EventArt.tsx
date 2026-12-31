import type { WorldEvent } from "../../shared/engine/index.js";

export type EventSymbol =
  | WorldEvent["kind"]
  | "gate"
  | "boat"
  | "finish"
  | "drum";
export function EventArt({ kind }: { kind: EventSymbol }) {
  return (
    <img
      className="event-art"
      alt=""
      draggable={false}
      src={`/art/party/${kind}.svg`}
    />
  );
}
