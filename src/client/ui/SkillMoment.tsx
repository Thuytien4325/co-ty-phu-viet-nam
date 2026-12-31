import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { director, useDirector } from "../director/director.js";
import { translate as t } from "../i18n.js";
import { PLAYER_COLORS } from "./board-display.js";
import { SkillCardArt } from "./SkillCardArt.js";
import {
  skillIcon,
  skillName,
  skillPlay,
  skillResult,
  skillVictims,
} from "./skill-cards.js";
import { placeSkill } from "./skillPlacement.js";

/** Long enough to read who was hit and for how much. */
const SHOW_MS = 4000;

type Point = { x: number; y: number };
type Moment = {
  id: number;
  actorName: string;
  actorColor: string;
  card: number;
  icon: string;
  title: string;
  result: string;
  from?: Point;
  to: { seat: Seat; at: Point }[];
};

function seatCenter(seat: Seat): Point | undefined {
  const el = document.querySelector(`.player-card[data-seat="${seat}"]`);
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Announces a skill card: who used it, on whom, and what it did. */
export function SkillMoment() {
  const { reducedMotion } = useDirector();
  const [queue, setQueue] = useState<Moment[]>([]);
  const moment = queue[0] ?? null;
  useEffect(() => {
    if (!moment) return;
    const timer = window.setTimeout(
      () => setQueue((items) => items.slice(1)),
      SHOW_MS,
    );
    return () => window.clearTimeout(timer);
  }, [moment]);
  const layer = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const showing = moment?.id;
  useLayoutEffect(() => {
    if (showing && layer.current) return placeSkill(layer.current);
  }, [showing]);
  useEffect(() => {
    // The banner opens on a card's first effect, before its own event plays.
    let announced = false;
    const clear = () => {
      announced = false;
      setQueue([]);
    };
    const unregister = director.registerPresenter({
      async animate(event, context) {
        if (context.next.config.trollSkills !== true) return;
        if (announced) {
          if (event.type === "SkillUsed") announced = false;
          return;
        }
        const play = skillPlay(event, context.upcoming);
        if (!play) return;
        announced = event.type !== "SkillUsed";
        const { seat, skill, copied } = play.used;
        const title =
          copied === undefined
            ? skillName(skill)
            : `${skillName(skill)} (${skillName(copied)})`;
        seq.current += 1;
        const card: Moment = {
          id: seq.current,
          actorName:
            context.next.players.find((p) => p.seat === seat)?.name ?? "",
          actorColor: PLAYER_COLORS[seat],
          card: copied ?? skill,
          icon: skillIcon(copied ?? skill) ?? "✦",
          title,
          result: skillResult(play, context.next),
          from: seatCenter(seat),
          to: skillVictims(play, context.next).flatMap((victim) => {
            const at = seatCenter(victim);
            return at ? [{ seat: victim, at }] : [];
          }),
        };
        setQueue((items) => [...items, card]);
      },
      snap: clear,
      cancel: clear,
    });
    return () => {
      unregister();
    };
  }, []);
  // The live region stays mounted so screen readers catch the first card too.
  return (
    <div
      ref={layer}
      className="skill-moment-layer"
      aria-live="polite"
      aria-atomic="true"
    >
      {moment && (
        <motion.div
          key={moment.id}
          className="skill-moment-banner"
          initial={reducedMotion ? false : { opacity: 0, y: 6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 360, damping: 26 }}
        >
          <SkillCardArt index={moment.card} />
          <span className="skill-moment-copy">
            <span className="skill-moment-title">
              <strong style={{ color: moment.actorColor }}>
                {moment.actorName}
              </strong>{" "}
              {t("utilise", "uses", "dùng")} {moment.title}
            </span>
            <span className="skill-moment-result">{moment.result}</span>
          </span>
        </motion.div>
      )}
      {moment?.from &&
        !reducedMotion &&
        moment.to.map(({ seat, at }) => (
          <motion.span
            key={`fly-${moment.id}-${seat}`}
            className="skill-fly-object"
            aria-hidden="true"
            initial={{ ...moment.from, scale: 0.7, opacity: 1 }}
            animate={{
              x: at.x,
              y: at.y,
              scale: [0.8, 1.45, 0.9],
              opacity: [1, 1, 0],
            }}
            transition={{ duration: 0.95, ease: "easeInOut" }}
          >
            {moment.icon}
          </motion.span>
        ))}
    </div>
  );
}
