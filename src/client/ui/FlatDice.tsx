import { motion } from "motion/react";
import { useEffect, useState } from "react";
import type { DiceRolledEvent } from "../../shared/engine/index.js";
import { diceThrow, jolt, lift, travel } from "../dice-throw.js";
import { director } from "../director/director.js";
import { useSettings } from "../settings/store.js";
import { PLAYER_COLORS } from "./board-display.js";
import "./FlatDice.css";

const pips = [
  [],
  [4],
  [0, 8],
  [0, 4, 8],
  [0, 2, 6, 8],
  [0, 2, 4, 6, 8],
  [0, 2, 3, 5, 6, 8],
];

// The lightweight board has no WebGL scene. Follow the same event clock and
// show the server's faces to both the roller and everyone else in the room.
export default function FlatDice() {
  const { tetTheme = true } = useSettings();
  const [roll, setRoll] = useState<{
    event: DiceRolledEvent;
    rate: number;
    still: boolean;
  } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let finish: (() => void) | undefined;
    const clear = () => {
      clearTimeout(timer);
      setRoll(null);
      finish?.();
      finish = undefined;
    };
    return director.registerPresenter({
      animate(event, context) {
        if (event.type !== "DiceRolled") return Promise.resolve();
        clear();
        const { playbackRate: rate, reducedMotion: still } = context;
        setRoll({ event, rate, still });
        return new Promise<void>((resolve) => {
          finish = resolve;
          timer = setTimeout(
            clear,
            (1000 * (still ? 0.65 : diceThrow(event.power).duration)) / rate,
          );
        });
      },
      snap: clear,
      cancel: clear,
    });
  }, []);
  if (!roll) return null;
  const { event, rate, still } = roll;
  const timing = diceThrow(event.power);
  return (
    <div
      className="flat-dice"
      data-tier={timing.tier}
      data-power={timing.percent}
      role="status"
      aria-label={event.dice.join(" + ")}
    >
      {event.dice.map((face, i) => {
        const side = i === 0 ? -1 : 1;
        const delay = (timing.windUp + timing.stagger * i) / rate;
        const duration = timing.flight / rate;
        const frames = Array.from({ length: 51 }, (_, k) => k / 50);
        const x = (t: number) =>
          side *
          36 *
          (timing.reach * (1 - travel(t)) -
            timing.landingShift * travel(t) +
            jolt(t, timing));
        const y = (t: number) => -44 * lift(t, timing);
        return (
          <div key={side} style={{ position: "relative" }}>
            {!still &&
              timing.trail &&
              Array.from({ length: 8 }, (_, j) => j + 1).map((j) => (
                <motion.i
                  key={j}
                  className="die-trace"
                  initial={{ opacity: 0 }}
                  animate={{
                    x: frames.map((t) => x(Math.max(0, t - j * 0.03))),
                    y: frames.map((t) => y(Math.max(0, t - j * 0.03))),
                    opacity: frames.map((t) =>
                      t > j * 0.03 && t < 0.85 ? 0.9 - j * 0.08 : 0,
                    ),
                    scale: 1 - j * 0.085,
                  }}
                  transition={{ delay, duration, ease: "linear" }}
                />
              ))}
            {!still &&
              timing.impact &&
              Array.from({ length: 12 }, (_, j) => (j * Math.PI) / 6).map(
                (a) => (
                  <motion.i
                    key={a}
                    className="die-spark"
                    initial={{ opacity: 0 }}
                    animate={{
                      x: [x(0.6), x(0.6) + Math.cos(a) * 65],
                      y: [0, Math.sin(a) * 65],
                      opacity: [1, 1, 0],
                    }}
                    transition={{
                      delay: delay + 0.6 * duration,
                      duration: 0.4 * duration,
                    }}
                  />
                ),
              )}
            <motion.div
              initial={still ? false : { x: x(0), y: y(0), rotate: 0 }}
              animate={
                still
                  ? {}
                  : {
                      x: frames.map(x),
                      y: frames.map(y),
                      rotate: frames.map(
                        (t) => side * 360 * timing.turns * travel(t),
                      ),
                    }
              }
              transition={{ delay, duration, ease: "linear" }}
            >
              <svg viewBox="0 0 60 60" aria-hidden="true">
                <rect
                  width="60"
                  height="60"
                  rx="12"
                  fill={tetTheme ? "#bd1126" : PLAYER_COLORS[event.seat]}
                  stroke={tetTheme ? "#ffdb62" : undefined}
                  strokeWidth="3"
                />
                {pips[face].map((pip) =>
                  tetTheme ? (
                    <path
                      key={pip}
                      fill="#ffdf65"
                      transform={`translate(${15 + 15 * (pip % 3)} ${15 + 15 * Math.floor(pip / 3)})`}
                      d="M-2 -3 Q0 -9 2 -3 Q9 -3 3 2 Q5 8 0 4 Q-5 8 -3 2 Q-9 -3 -2 -3Z"
                    />
                  ) : (
                    <circle
                      key={pip}
                      cx={15 + 15 * (pip % 3)}
                      cy={15 + 15 * Math.floor(pip / 3)}
                      r="5"
                      fill="#fffdf4"
                    />
                  ),
                )}
              </svg>
            </motion.div>
          </div>
        );
      })}
    </div>
  );
}
