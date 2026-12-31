import { useId, useLayoutEffect, useRef } from "react";
import type { Seat } from "../../shared/engine/index.js";
import {
  type Reaction,
  type ReactionEvent,
  ReactionSchema,
} from "../../shared/protocol/index.js";
import { translate as t } from "../i18n.js";
import { partyDuration, partyIcon } from "../party.js";
import { soundReaction } from "../sound.js";
import { PLAYER_COLORS } from "./board-display.js";
import PlayerAvatar from "./PlayerAvatar.js";
import { ReactionHit } from "./ReactionHit.js";
import "./Reactions.css";

function label(kind: Reaction) {
  return {
    ufo: "UFO bắt cóc",
    buffalo: "Trâu đuổi",
    bees: "Ong chích",
    pit: "Sập bẫy",
    magnet: "Nam châm",
    rocket: "Bắn tên lửa",
    slipper: "Ném dép tổ ong",
    stink: "Thả bom thối",
    frog: "Hóa ếch · 10s",
    bolt: "Thiên lôi",
    chickens: "Thả gà",
    ice: "Đóng băng",
    dance: "Ép nhảy",
    shield: "Phản đòn · 5s",
    tomato: t("Tomate", "Throw tomato", "Quăng cà chua"),
    bomb: t("Bombe", "Throw bomb", "Ném bom"),
    egg: t("Œuf", "Throw egg", "Chọi trứng"),
    water: t("Eau", "Splash water", "Tạt nước"),
    beer: t("Santé !", "Cheers", "Cụng bia"),
    kiss: t("Bisou", "Send kiss", "Gửi nụ hôn"),
    flowers: t("Bouquet", "Send flowers", "Tặng hoa"),
    brick: t("Brique", "Throw brick", "Quăng gạch ống"),
  }[kind];
}

function Sticker({ kind }: { kind: Reaction }) {
  if (["ufo", "buffalo", "bees", "pit", "magnet", "rocket"].includes(kind))
    return (
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <image href={`/art/party/${kind}.svg`} width="64" height="64" />
      </svg>
    );
  if (partyIcon[kind])
    return (
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <text x="32" y="51" textAnchor="middle" fontSize="49">
          {partyIcon[kind]}
        </text>
      </svg>
    );
  const heart = "M32 55 9 32C-7 11 20 0 32 18 44 0 71 11 55 32Z";
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      stroke="#3d2c42"
      strokeWidth="2.5"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {kind === "tomato" ? (
        <>
          <path
            d="M31 15C5 3-6 46 17 55C28 62 55 46 59 37C64 17 47 7 31 15Z"
            fill="#f34430"
          />
          <path
            fill="#51ba58"
            d="m28 15-8-8 11 3 6-7 2 9 12 2-11 5 2 8-12-7-13 5 6-8-8-3Z"
          />
          <path
            d="M13 35q0-6 6-8"
            stroke="#ffb490"
            strokeWidth="5"
            fill="none"
          />
          <path
            d="M39 51q10-2 13-10"
            stroke="#c52721"
            strokeWidth="4"
            fill="none"
          />
        </>
      ) : kind === "bomb" ? (
        <>
          <path d="M32 17Q37 0 48 11" strokeWidth="4" fill="none" />
          <path
            fill="#ffbc29"
            d="m47 8 4-6 2 6 8-1-5 6 4 6-8-2-5 5 1-8-7-3Z"
            stroke="#eb6717"
          />
          <path d="M22 20l4-9 13 4-3 9" fill="#60758a" />
          <circle cx="28" cy="38" r="21" fill="#39415f" />
          <path stroke="#a3c5dd" strokeWidth="5" d="M14 34q2-6 9-9" />
          <path d="m24 39 4 3-5 2m16-5-4 3 5 2" stroke="white" fill="none" />
        </>
      ) : kind === "egg" ? (
        <g transform="rotate(21 32 32)">
          <path fill="#fff4d0" d="M32 5C12 5-3 58 32 58S52 5 32 5Z" />
          <path
            fill="#f8c083"
            d="M13 37l10-6 9 8 6-10 13 6Q54 58 32 58T13 37Z"
          />
          <path d="M22 25q2-7 7-10" stroke="white" strokeWidth="5" />
        </g>
      ) : kind === "water" ? (
        <>
          <path
            fill="#34bffd"
            d="M7 39Q0 15 21 31 11-10 35 23 57 2 49 30 77 21 52 45 30 70 7 39Z"
            stroke="#1267ad"
          />
          <path
            fill="none"
            stroke="#d6ffff"
            strokeWidth="5"
            d="M14 36q12 17 26 6"
          />
          <circle cx="9" cy="15" r="4" fill="#8dedff" stroke="#1267ad" />
        </>
      ) : kind === "beer" ? (
        <>
          {[-1, 1].map((s) => (
            <g
              key={s}
              transform={`translate(32 0) scale(${s} 1) rotate(15 0 24)`}
            >
              <rect
                x="13"
                y="24"
                width="15"
                height="20"
                rx="6"
                fill="#fff6cc"
              />
              <rect x="1" y="18" width="20" height="34" rx="4" fill="#ffb31d" />
              <path d="M7 30v14m7-14v14" stroke="#ffec8a" />
              <path
                fill="#fff9e7"
                d="M1 24Q-2 15 5 15 10 8 17 15 26 14 22 25Q20 28 16 24V31Q12 35 10 25Z"
              />
            </g>
          ))}
          <path
            d="m32 10 1-7m-8 8-4-6m17 6 5-6"
            stroke="#dd8119"
            strokeWidth="3"
          />
        </>
      ) : kind === "kiss" ? (
        <>
          <path d={heart} fill="#ff4774" stroke="#ab214e" />
          <path d="M14 24q0-6 6-7" stroke="white" strokeWidth="4" />
          <path
            d="M25 31q6-6 12 0l7 1q-10 17-25 0Z"
            fill="#be1948"
            stroke="#fff0da"
          />
          <path d="M22 33h19" stroke="#ffe1cc" />
        </>
      ) : kind === "flowers" ? (
        <>
          <path d="M13 25 30 59 41 56 53 22 30 39Z" fill="#ffc08a" />
          <path
            d="M32 45Q4 39 4 20q21 2 28 25M35 45Q60 40 60 17q-21 6-25 28"
            fill="#50c681"
          />
          {[
            [19, 25, "#ff6995"],
            [34, 15, "#ff455a"],
            [46, 27, "#ff9ada"],
          ].map(([x, y, c]) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <path
                d="M0-9C6-16 12-7 9-3 16 2 10 9 6 8 4 17-6 14-6 8-15 8-16-2-9-4-10-11-3-13 0-9Z"
                fill={String(c)}
              />
              <circle r="4" fill="#ffdd4e" />
            </g>
          ))}
          <path d="M25 48h16" stroke="#c62866" strokeWidth="6" />
        </>
      ) : (
        <>
          <path d="M4 24 40 9 60 20 25 37Z" fill="#ffab6c" />
          <path fill="#d66938" d="m4 24 21 13v20L4 44Z" />
          <path d="M25 37 60 20v20L25 57Z" fill="#e88044" />
          <path stroke="#a94322" d="m31 40 23-11M31 47l23-11" />
          {[0, 1, 2, 3].map((i) => (
            <ellipse
              key={i}
              fill="#743522"
              stroke="none"
              cx={10 + (i % 2) * 9}
              cy={33 + (i % 2) * 5 + Math.floor(i / 2) * 8}
              rx="3"
              ry="3.7"
            />
          ))}
        </>
      )}
    </svg>
  );
}
export function ReactionPicker({
  self = false,
  look,
  glbId,
  allowCustom = false,
  seat,
  name,
  disabled,
  send,
}: {
  self?: boolean;
  look?: number;
  glbId?: string | null;
  allowCustom?: boolean;
  seat: Seat;
  name: string;
  disabled: boolean;
  send: (seat: Seat, kind: Reaction) => void;
}) {
  const id = useId(),
    menu = useRef<HTMLDivElement>(null);
  const title = self
    ? label("shield")
    : `${t("Interagir avec", "Interact with", "Tương tác với")} ${name}`;
  return (
    <>
      <button
        type="button"
        aria-label={title}
        title={title}
        className="reaction-avatar"
        popoverTarget={self ? undefined : id}
        onClick={self ? () => send(seat, "shield") : undefined}
        disabled={disabled}
      >
        <PlayerAvatar
          seat={seat}
          look={look}
          glbId={glbId}
          allowCustom={allowCustom}
        />
        <span aria-hidden="true">{self ? "🛡️" : "+"}</span>
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="reaction-menu"
        data-target={seat}
      >
        <strong>{title}</strong>
        <div>
          {ReactionSchema.options
            .filter((k) => k !== "shield")
            .map((kind) => (
              <button
                type="button"
                key={kind}
                data-reaction={kind}
                disabled={disabled}
                onClick={() => {
                  try {
                    menu.current?.hidePopover?.();
                  } catch {}
                  send(seat, kind);
                }}
              >
                <Sticker kind={kind} />
                {label(kind)}
              </button>
            ))}
        </div>
      </div>
    </>
  );
}

export function ReactionFlight({
  event,
  reduced,
  finish,
}: {
  event: ReactionEvent;
  reduced: boolean;
  finish: (id: string) => void;
}) {
  const flight = useRef<HTMLDivElement>(null),
    impact = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const targetElement = (n: Seat): HTMLElement | null => {
      const avatar = document.querySelector<HTMLElement>(
        `.player-card[data-seat="${n}"] .player-avatar`,
      );
      if (avatar) {
        const rect = avatar.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) return avatar;
      }
      const card = document.querySelector<HTMLElement>(
        `.player-card[data-seat="${n}"]`,
      );
      if (card) {
        const rect = card.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) return card;
      }
      return null;
    };
    const fromEl = targetElement(event.seat),
      portrait = targetElement(event.target),
      a = fromEl?.getBoundingClientRect(),
      b = portrait?.getBoundingClientRect(),
      node = flight.current,
      hit = impact.current;
    const mark = hit?.querySelector<SVGElement>(".reaction-hit-art");
    if (
      !a ||
      !b ||
      a.width === 0 ||
      a.height === 0 ||
      b.width === 0 ||
      b.height === 0 ||
      !node ||
      !hit ||
      !mark ||
      !fromEl ||
      !portrait
    ) {
      finish(event.id);
      return;
    }
    const x = a.x + a.width / 2,
      y = a.y + a.height / 2,
      u = b.x + b.width / 2,
      v = b.y + b.height / 2;
    const playful = [
      "slipper",
      "stink",
      "bomb",
      "egg",
      "brick",
      "tomato",
    ].includes(event.kind);
    const path = Array.from({ length: 25 }, (_, i) => {
      const f = i / 24,
        arc = Math.sin(f * Math.PI);
      const px =
        x +
        (u - x) * f +
        arc * (Math.abs(x - u) < 120 ? (x < innerWidth / 2 ? 115 : -115) : 0);
      const py =
        y +
        (v - y) * f +
        arc *
          (Math.min(y, v) < 130 && Math.abs(v - y) < 130
            ? 115
            : -Math.min(120, (y + v) * 0.22));
      return {
        transform: `translate(${px}px,${py}px) rotate(${playful ? f * 680 : arc * 18}deg) scale(${0.68 + arc * 0.68 + f * 0.36})`,
      };
    });
    if (event.reflected) path.push(...path.slice(0, -1).reverse());
    const endX = event.reflected ? x : u,
      endY = event.reflected ? y : v;
    const recipient = event.reflected ? event.seat : event.target;
    const victim = event.reflected
      ? (document.querySelector<HTMLElement>(
          `.player-card[data-seat="${event.seat}"] .player-avatar`,
        ) ?? fromEl)
      : portrait;
    const ms = partyDuration(event.kind);
    const duration =
      reduced || event.kind === "shield"
        ? 0
        : (event.reflected ? 2 : 1) *
          Math.min(880, 400 + Math.hypot(x - u, y - v) * 0.32);
    node.style.transform = `translate(${endX}px,${endY}px)`;
    const animations: Animation[] = [];
    if (!reduced)
      animations.push(
        node.animate(path, {
          duration,
          easing: event.reflected ? "linear" : "cubic-bezier(.22,.55,.52,.98)",
        }),
      );
    if (!reduced) {
      hit.querySelectorAll(".throw-trail").forEach((dot, i) => {
        animations.push(
          dot.animate(
            path.map((frame, n) => ({
              transform: `translate(${-endX}px,${-endY}px) ${frame.transform}`,
              opacity:
                Math.sin((n * Math.PI) / (path.length - 1)) * (1 - i / 8),
            })),
            {
              duration,
              delay: 18 * (i + 1),
              easing: event.reflected
                ? "linear"
                : "cubic-bezier(.22,.55,.52,.98)",
            },
          ),
        );
      });
    }
    animations.push(
      node.animate(
        [{ opacity: 1 }, { opacity: 1, offset: 0.64 }, { opacity: 0 }],
        {
          delay: duration,
          duration: ["beer", "flowers"].includes(event.kind) ? 780 : 90,
          fill: "forwards",
        },
      ),
    );
    hit.style.transform = `translate(${endX}px,${endY}px)`;
    const extent =
      Math.max(60, Math.min(b.width, 92)) *
      (event.kind === "bomb" ? 1.5 : 1.18);
    mark.style.width = mark.style.height = `${extent}px`;
    mark.style.left = mark.style.top = `${-extent / 2}px`;
    const hard = event.kind === "brick" || event.kind === "bomb";
    const contact = ["egg", "water", "tomato"].includes(event.kind);
    animations.push(
      mark.animate(
        reduced
          ? [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
          : [
              { opacity: 0, transform: "scale(.2)" },
              { opacity: 1, transform: "scale(1.1)", offset: 0.085 },
              { opacity: 1, transform: "scale(1)", offset: 0.18 },
              {
                opacity: 1,
                transform: contact ? "translateY(6px)" : "scale(1)",
                offset: 0.79,
              },
              {
                opacity: 0,
                transform: contact ? "translateY(15px)" : "translateY(-7px)",
              },
            ],
        { duration: ms, delay: duration, fill: "both" },
      ),
    );
    if (!reduced) {
      const recoil = hard ? 9 : 4;
      animations.push(
        victim.animate(
          hard || contact
            ? [
                "none",
                `translateX(-${recoil}px) rotate(-9deg)`,
                `translateX(${recoil}px) rotate(8deg)`,
                "translateX(-4px) rotate(-5deg)",
                "translateX(2px)",
                "none",
              ].map((transform) => ({ transform }))
            : [
                { transform: "scale(1)" },
                { transform: "scale(1.12) rotate(5deg)" },
                { transform: "scale(1)" },
              ],
          { duration: hard ? 490 : 340, delay: duration },
        ),
      );
      const animatePart = (
        selector: string,
        frames: Keyframe[],
        ms: number,
        lag = 0,
      ) => {
        const el = mark.querySelector(selector);
        if (el)
          animations.push(
            el.animate(frames, {
              duration: ms,
              delay: duration + lag,
              fill: "both",
              easing: "ease-out",
            }),
          );
      };
      animatePart(
        ".bomb-flash",
        [
          { transform: "scale(.4)", opacity: 1 },
          { transform: "scale(1.18)", offset: 0.45, opacity: 1 },
          { transform: "scale(1.34)", opacity: 0 },
        ],
        550,
      );
      animatePart(
        ".bomb-cloud",
        [
          { opacity: 0, transform: "scale(.55)" },
          { opacity: 1, transform: "scale(.91)", offset: 0.26 },
          { opacity: 0, transform: "translateY(-17px) scale(1.05)" },
        ],
        1350,
        260,
      );
      animatePart(".brick-crack", [{ opacity: 1 }, { opacity: 0 }], 700);
      animatePart(
        ".splash-drips",
        [{ transform: "scaleY(.2)" }, { transform: "scaleY(1.24)" }],
        1200,
      );
      mark.querySelectorAll(".orbit-star").forEach((star, i) => {
        animations.push(
          star.animate(
            Array.from({ length: 35 }, (_, n) => {
              const a = 2 * Math.PI * (n / 17 + i / 3);
              return {
                transform: `translate(${50 + 39 * Math.cos(a)}px,${23 + 10 * Math.sin(a)}px) rotate(${n * 19}deg) scale(${0.82 + 0.21 * Math.sin(a)})`,
              };
            }),
            { duration: 1650, delay: duration, fill: "both" },
          ),
        );
      });
    }
    if (!reduced)
      for (const [index, particle] of Array.from(
        hit.querySelectorAll("i"),
      ).entries()) {
        const angle = (index * Math.PI) / 5,
          r = (hard ? 63 : 40) + (index % 3) * 13;
        animations.push(
          particle.animate(
            [
              { transform: "scale(.35)", opacity: 0 },
              {
                opacity: 1,
                offset: 0.35,
                transform: `translate(${Math.cos(angle) * r * 0.74}px,${Math.sin(angle) * r * 0.74 - 14}px) rotate(${index * 26}deg) scale(1.12)`,
              },
              {
                transform: `translate(${Math.cos(angle) * r}px,${Math.sin(angle) * r + (hard ? 45 : 15)}px) rotate(${index * 55}deg) scale(1.3)`,
                opacity: 0,
              },
            ],
            { duration: 670, delay: duration, easing: "ease-out" },
          ),
        );
      }
    const reflectionTimer = event.reflected
      ? setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent("party-hit", { detail: { seat: event.target } }),
          );
          if (!reduced)
            animations.push(
              portrait.animate(
                [
                  { filter: "brightness(1)" },
                  { filter: "brightness(2) drop-shadow(0 0 10px cyan)" },
                  { filter: "none" },
                ],
                { duration: 420 },
              ),
            );
        }, duration / 2)
      : undefined;
    const impactTimer = setTimeout(() => {
      soundReaction(event.kind);
      window.dispatchEvent(
        new CustomEvent("party-hit", {
          detail: {
            seat: recipient,
            source: event.reflected ? event.target : event.seat,
            kind: event.kind,
            reduced,
          },
        }),
      );
      if (!reduced && partyIcon[event.kind]) {
        const frames: Keyframe[] =
          event.kind === "slipper"
            ? [
                { transform: "rotate(0)" },
                { transform: "rotate(-85deg) translateX(-8px)" },
                { transform: "rotate(0)" },
              ]
            : event.kind === "dance"
              ? [-20, 20, -20].map((d) => ({
                  transform: `translateY(${d / 4}px) rotate(${d}deg)`,
                }))
              : [
                  { filter: "none" },
                  {
                    filter:
                      event.kind === "bolt"
                        ? "brightness(.12)"
                        : event.kind === "stink"
                          ? "sepia(1) hue-rotate(55deg)"
                          : "brightness(1.4)",
                  },
                  { filter: "none" },
                ];
        animations.push(
          victim.animate(frames, {
            duration: event.kind === "dance" ? 400 : ms,
            iterations: event.kind === "dance" ? 10 : 1,
          }),
        );
      }
    }, duration);
    const timer = setTimeout(() => finish(event.id), duration + ms + 30);
    return () => {
      clearTimeout(reflectionTimer);
      clearTimeout(impactTimer);
      clearTimeout(timer);
      for (const animation of animations) animation.cancel();
    };
  }, [event, finish, reduced]);
  const symbol = {
    ufo: "✦",
    buffalo: "✦",
    bees: "✦",
    pit: "✦",
    magnet: "✦",
    rocket: "✦",
    slipper: "✦",
    stink: "🟢",
    frog: "✦",
    bolt: "⚡",
    chickens: "🐥",
    ice: "❄",
    dance: "♫",
    shield: "✦",
    tomato: "●",
    bomb: "✹",
    egg: "●",
    water: "●",
    beer: "✦",
    kiss: "♥",
    flowers: "✿",
    brick: "",
  }[event.kind];
  return (
    <>
      <div
        className="reaction-flight"
        data-kind={event.kind}
        ref={flight}
        role="img"
        aria-label={label(event.kind)}
      >
        <Sticker kind={event.kind} />
      </div>
      <div
        className="reaction-impact"
        data-kind={event.kind}
        data-target={event.reflected ? event.seat : event.target}
        ref={impact}
        aria-hidden="true"
      >
        <ReactionHit kind={event.kind} />
        {[12, 10, 8, 6, 4, 2].map((size) => (
          <span
            key={size}
            className="throw-trail"
            style={{
              width: size,
              height: size,
              background: PLAYER_COLORS[event.seat],
            }}
          />
        ))}
        {Array.from({ length: 10 }, (_, i) => (
          <i key={String(i * Math.PI)}>{symbol}</i>
        ))}
      </div>
    </>
  );
}
