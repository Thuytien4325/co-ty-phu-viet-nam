import type { PlayerState, PublicState } from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import { money } from "./board-display.js";

export function TetAwards({ game }: { game: PublicState }) {
  const { players, result, eliminated } = game;
  if (!result) return null;
  const prizes: [string, (p: PlayerState) => number, boolean?][] = [
    [
      t("Dieu de la fortune", "God of Fortune", "Thần Tài"),
      (p) => result.standings.find((row) => row.seat === p.seat)?.netWorth ?? 0,
      true,
    ],
    [
      t("Bailleur du printemps", "Spring landlord", "Địa chủ đầu xuân"),
      (p) => p.properties.length,
    ],
    [
      t("Généreux locataire", "Biggest rent payer", "Đại gia lì xì"),
      (p) => p.rentSpent ?? 0,
      true,
    ],
    [t("Farceur", "Prankster", "Thánh báo"), (p) => p.pranksLanded ?? 0],
    [
      t("Habitué de la prison", "Jail regular", "Khách quen Hỏa Lò"),
      (p) => p.jailVisits ?? 0,
    ],
    [
      t("Porte-bonheur", "Lucky star", "Con cưng ông trời"),
      (p) => p.luckyDraws ?? 0,
    ],
  ];
  return (
    <details className="tet-awards">
      <summary>{t("Prix du Têt", "Tết awards", "Danh hiệu đầu xuân")}</summary>
      {prizes.map(([title, score, cash]) => {
        const high = Math.max(...players.map(score));
        if (high <= 0) return null;
        return (
          <div key={title}>
            <b>{title}</b>
            <span>
              {players
                .filter((p) => score(p) === high)
                .map((p) => p.name)
                .join(", ")}{" "}
              · {cash ? money(high) : high}
            </span>
          </div>
        );
      })}
      {eliminated.length > 0 && (
        <div>
          <b>
            {t("Première faillite", "First bankruptcy", "Tết này con hết tiền")}
          </b>
          <span>{players.find((p) => p.seat === eliminated[0])?.name}</span>
        </div>
      )}
    </details>
  );
}
