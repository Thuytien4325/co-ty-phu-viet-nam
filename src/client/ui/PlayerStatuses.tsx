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
  for (const prop of state.properties)
    if (
      prop.owner === player.seat &&
      getTile(prop.tile, state.config)?.kind === "city" &&
      prop.silencedUntilRound !== undefined &&
      state.round < prop.silencedUntilRound
    )
      add(
        `silent-${prop.tile}`,
        "bad",
        `🎤 ${t("Sans loyer", "No rent", "Khóa thuê")} · ${tileName(prop.tile, state.config)}`,
      );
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
  return (
    <div className="player-statuses">
      {pills.map((pill) => (
        <span
          key={pill.key}
          className="player-status-pill"
          data-tone={pill.tone}
          title={pill.text}
        >
          {pill.text}
        </span>
      ))}
    </div>
  );
}
