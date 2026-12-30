import { isBoardTheme, sceneFor, themes } from "../board-themes.js";
import { translate as t } from "../i18n.js";
import { updateSettings, useSettings } from "../settings/store.js";

export function ThemeChoice({ tiles }: { tiles: number }) {
  const { boardTheme, boardMap } = useSettings();
  const vietnam = boardMap === "vietnam";
  const names = {
    miniature: t("Vietnam miniature", "Miniature Vietnam", "Việt Nam thu nhỏ"),
    island: t("Île de jade", "Jade Island", "Đảo Ngọc"),
    lantern: t("Rue des lanternes", "Lantern Street", "Phố Đèn Lồng"),
    neon: "Sài Gòn 2080",
    cloud: t("Village des nuages", "Cloud Village", "Làng Mây"),
  };
  return (
    <label className="theme-choice">
      <span>{t("Décor", "Scenery", "Cảnh bàn cờ")}</span>
      <select
        value={sceneFor(boardTheme, vietnam, tiles) ?? "classic"}
        onChange={(e) =>
          updateSettings({
            boardTheme: isBoardTheme(e.target.value)
              ? e.target.value
              : undefined,
          })
        }
      >
        <option value="classic">{t("Classique", "Classic", "Cổ điển")}</option>
        {Object.keys(themes)
          .filter(isBoardTheme)
          .filter((key) => sceneFor(key, vietnam, tiles))
          .map((key) => (
            <option key={key} value={key}>
              {names[key]}
            </option>
          ))}
      </select>
    </label>
  );
}
