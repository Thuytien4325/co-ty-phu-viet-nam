import { useEffect, useId, useState } from "react";
import {
  type PlayerState,
  type PublicState,
  skillTargets,
} from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import { SkillCardArt } from "./SkillCardArt.js";
import {
  skillDetail,
  skillName,
  skillRestLabel,
  skillScale,
} from "./skill-cards.js";
import "./SkillSlot.css";

/** The player's own skill card, on show for the whole match, resting or not. */
export function SkillSlot({
  state,
  player,
}: {
  state: PublicState;
  player: PlayerState;
}) {
  const tip = useId();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => setOpen(false), 5000);
    return () => window.clearTimeout(timer);
  }, [open]);
  if (state.config.trollSkills !== true || player.skill === undefined)
    return null;
  const skill = player.skill;
  const rest = Math.max(0, (player.skillReadyRound ?? 0) - state.round);
  const targets = skillTargets(state, player.seat);
  const ready = !player.skillArmed && rest === 0 && targets?.length !== 0;
  const status = player.skillArmed
    ? t("Prochain loyer", "Next rent", "Chờ lần thuê tới")
    : rest > 0
      ? t(
          `Encore ${rest} manche${rest > 1 ? "s" : ""}`,
          `${rest} round${rest > 1 ? "s" : ""} left`,
          `Còn ${rest} vòng`,
        )
      : targets?.length === 0
        ? t("Aucune cible", "No target", "Chưa có ai để dùng")
        : t("Prête", "Ready", "Sẵn sàng");
  return (
    <div className="skill-slot" data-ready={ready}>
      <button
        type="button"
        className="skill-slot-card"
        aria-describedby={tip}
        data-tip-open={open}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") setOpen(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setOpen(false);
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          if (
            e.nativeEvent instanceof PointerEvent &&
            e.nativeEvent.pointerType === "touch"
          )
            setOpen((v) => !v);
          else setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
      >
        <SkillCardArt index={skill} />
        <span className="skill-slot-copy">
          <strong>{skillName(skill)}</strong>
          <small>{status}</small>
        </span>
        {rest > 0 && (
          <span className="skill-slot-rest" aria-hidden="true">
            {rest}
          </span>
        )}
      </button>
      <div className="skill-slot-tip" id={tip} role="tooltip">
        <strong>{skillName(skill)}</strong>
        <p>
          {skillDetail(
            skill,
            skillScale(state),
            state.config.skillTargets === true,
          )}
        </p>
        {targets !== null && targets.length > 0 && (
          <p>
            {t("Cibles possibles : ", "Can hit: ", "Có thể chọn: ")}
            {targets
              .map((seat) => state.players.find((p) => p.seat === seat)?.name)
              .join(", ")}
          </p>
        )}
        <small>{skillRestLabel(skill)}</small>
      </div>
    </div>
  );
}
