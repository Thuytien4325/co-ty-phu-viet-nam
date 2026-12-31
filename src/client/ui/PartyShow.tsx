import { useLayoutEffect, useRef } from "react";
import type { PublicState, WorldEvent } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "./board-display.js";
import { EventArt, type EventSymbol } from "./EventArt.js";
import "./PartyShow.css";

export function PartyShow({
  game,
  event,
}: {
  game: PublicState;
  event: WorldEvent;
}) {
  const el = useRef<HTMLDivElement>(null);
  // Freeze the original recipients so a balance change cannot restart the show.
  const initial = useRef({ game, event }).current;
  const kind = initial.event.kind;
  const seat = initial.event.transfers[0]?.seat;
  useLayoutEffect(() => {
    const root = el.current;
    if (!root) return;
    const actions: Animation[] = [];
    const card = (s: number) =>
      document.querySelector<HTMLElement>(
        `.player-card[data-seat="${s}"] .player-avatar`,
      );
    if (kind === "police" && seat !== undefined) {
      const rect = card(seat)?.getBoundingClientRect();
      if (rect)
        actions.push(
          root.animate(
            [
              { transform: "translate(50vw,50vh)" },
              { transform: `translate(${rect.x}px,${rect.y}px)`, offset: 0.65 },
              { transform: `translate(${rect.x}px,${rect.y}px)` },
            ],
            { duration: 2400 },
          ),
        );
    }
    if (kind === "tornado" || kind === "lion")
      for (const t of initial.event.transfers.length
        ? initial.event.transfers
        : initial.game.players.filter((p) => !p.bankrupt && !p.onIsland)) {
        const dest = card(t.seat)?.getBoundingClientRect();
        if (!dest) continue;
        const item = document.createElement("span");
        const art = document.createElement("img");
        art.alt = "";
        art.className = "event-art";
        art.src =
          kind === "lion" ? "/art/party/tet.svg" : "/art/party/tornado.svg";
        item.append(art);
        root.append(item);
        const pos = `translate(${dest.x}px,${dest.y}px)`,
          mid = "translate(48vw,45vh) rotate(720deg)";
        actions.push(
          item.animate(
            kind === "lion"
              ? [{ transform: mid }, { transform: pos }]
              : [{ transform: pos }, { transform: mid }, { transform: pos }],
            { duration: 1900, delay: 300, fill: "both" },
          ),
        );
      }
    return () => {
      for (const a of actions) a.cancel();
      for (const item of root.querySelectorAll("span")) item.remove();
    };
  }, [kind, seat, initial]);
  const parade: EventSymbol[] =
    kind === "victory"
      ? ["victory", "race", "victory", "race", "victory", "race", "victory"]
      : kind === "lion"
        ? ["lion", "tet", "drum", "lion", "tet"]
        : [];
  if (
    !event.midnight &&
    !parade.length &&
    !["police", "tornado", "danang", "race"].includes(kind)
  )
    return null;
  return (
    <div className="party-show" ref={el} data-show={kind} aria-hidden="true">
      {kind === "police" && <EventArt kind="police" />}
      {kind === "tornado" && (
        <b>
          <EventArt kind="tornado" />
        </b>
      )}
      {parade.map((icon, i) => (
        <i key={String(i * 37)} style={{ animationDelay: i * 0.2 + "s" }}>
          <EventArt kind={icon} />
        </i>
      ))}
      {(event.midnight || kind === "victory" || kind === "danang") &&
        (event.midnight ? [12, 88, 19, 81] : [15, 35, 60, 82]).map((x, i) => (
          <em
            key={x}
            style={{
              left: x + "%",
              top: 22 + (i % 2) * 19 + "%",
              animationDelay: (event.midnight ? 3 : 0) + i * 0.44 + "s",
              color: ["#ffea71", "#64ffef", "#ff78b0", "#fff"][i],
            }}
          />
        ))}
      {kind === "race" && (
        <div className="party-track">
          {event.racers?.map((s) => (
            <div key={s} style={{ borderColor: PLAYER_COLORS[s] }}>
              <strong
                style={{
                  background: PLAYER_COLORS[s],
                  animationDuration: s === seat ? "2.6s" : "3.45s",
                }}
              >
                <EventArt kind="race" />{" "}
                {game.players.find((p) => p.seat === s)?.name}
              </strong>
              <EventArt kind="finish" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
