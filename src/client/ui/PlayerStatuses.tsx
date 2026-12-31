import { useId } from "react";
import { getTile } from "../../shared/board/index.js";
import {
  armedShield,
  type PlayerState,
  type PublicState,
  type Seat,
  skillCooldownRemaining,
} from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import { tileName } from "./board-display.js";

/** Effects waiting on a player: what each one does, how much, and from whom. */
export function PlayerStatuses({
  state,
  player,
}: {
  state: PublicState;
  player: PlayerState;
}) {
  const id = useId();
  const from = (seat: Seat | undefined) => {
    const name = state.players.find((p) => p.seat === seat)?.name;
    return name === undefined
      ? ""
      : ` · ${t(`par ${name}`, `by ${name}`, `do ${name}`)}`;
  };
  const pills: {
    key: string;
    tone: "good" | "bad" | "cooldown";
    text: string;
  }[] = [];
  const add = (key: string, tone: "good" | "bad" | "cooldown", text: string) =>
    pills.push({ key, tone, text });
  if (player.skipNextTurn)
    add(
      "skip",
      "bad",
      `🍚 ${t("Passe 1 tour", "Skips 1 turn", "Mất 1 lượt")}${from(player.skipNextTurnBy)}`,
    );
  if (player.rollPenalty === -1)
    add(
      "pump",
      "good",
      `🚲 +1 ${t("case", "step", "bước")}${from(player.rollPenaltyBy)}`,
    );
  if ((player.rollPenalty ?? 0) > 0)
    add(
      "roll",
      "bad",
      `🛵 -${player.rollPenalty} ${t("cases", "steps", "bước")}${from(player.rollPenaltyBy)}`,
    );
  if (player.buySurcharge)
    add(
      "buy",
      "bad",
      `🏷️ +25% ${t("achat", "buy/build", "mua/xây")}${from(player.buySurchargeBy)}`,
    );
  const locked = state.properties.filter(
    (prop) =>
      prop.owner === player.seat &&
      getTile(prop.tile, state.config)?.kind === "city" &&
      prop.silencedUntilRound !== undefined &&
      state.round < prop.silencedUntilRound,
  );
  const lockLabel = t("Sans loyer", "No rent", "Khóa thuê");
  if (locked.length) {
    const count = locked.length;
    const label =
      count === 1
        ? tileName(locked[0].tile, state.config)
        : t(`${count} cases`, `${count} tiles`, `${count} ô`);
    add("silent", "bad", `🎤 ${lockLabel} · ${label}`);
  }
  if (player.skillArmed) {
    const shield = armedShield(state, player.seat);
    add(
      "shield",
      "good",
      `🛡️ ${
        shield === 4
          ? t("Loyer -50%", "Rent -50%", "Giảm 50% tiền thuê")
          : shield === 11
            ? t("Paie 30% du loyer", "Pays 30% rent", "Chỉ trả 30% tiền thuê")
            : t("Bouclier", "Shield", "Khiên")
      }`,
    );
  }
  if (player.freeNextRent)
    add("free", "good", `🍽️ ${t("Loyer gratuit", "Free rent", "Miễn thuê")}`);
  if (player.chosenRoll)
    add("roll-pick", "good", `🔮 ${t("Dés 2-12", "Pick 2-12", "Chọn 2-12")}`);
  const skillCooldown = skillCooldownRemaining(state, player);
  const hasActiveSkill =
    player.skill !== undefined &&
    ((state.config.trollSkills === true &&
      player.skill >= 0 &&
      player.skill <= 11) ||
      (state.config.activeSkills === true &&
        player.skill >= 8 &&
        player.skill <= 11));
  if (!player.bankrupt && hasActiveSkill && skillCooldown > 0)
    add(
      "cooldown",
      "cooldown",
      `⏳ ${t(`Recharge ${skillCooldown}m`, `CD ${skillCooldown}r`, `Hồi ${skillCooldown}v`)}`,
    );
  if (!pills.length) return null;
  const first = pills.find((pill) => pill.tone === "bad") ?? pills[0];
  const label = t("Effets", "Effects", "Hiệu ứng");
  const total = pills.length + Math.max(0, locked.length - 1);
  return (
    <div className="player-statuses">
      <button
        type="button"
        className="player-status-pill"
        data-tone={first.tone}
        popoverTarget={id}
        aria-label={`${player.name} · ${label} (${total}) · ${first.text}`}
      >
        <span className="status-summary">{first.text}</span>
        {pills.length > 1 && (
          <span className="status-more">+{pills.length - 1}</span>
        )}
        <span className="status-count">{total}</span>
        <span aria-hidden="true">▾</span>
      </button>
      <section
        id={id}
        popover="auto"
        className="status-details"
        aria-label={label}
      >
        <header>
          <strong>
            {player.name} · {label}
          </strong>
          <button
            type="button"
            popoverTarget={id}
            popoverTargetAction="hide"
            aria-label={t("Fermer", "Close", "Đóng")}
          >
            ×
          </button>
        </header>
        <ul>
          {pills.map((pill) => (
            <li key={pill.key} data-tone={pill.tone}>
              {pill.key === "silent" ? (
                <>
                  <strong>
                    🎤 {lockLabel} ({locked.length})
                  </strong>
                  <ul>
                    {locked.map((prop) => (
                      <li key={prop.tile}>
                        {tileName(prop.tile, state.config)}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                pill.text
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
