import { useEffect, useRef, useState } from "react";
import type { Seat } from "../../shared/engine/index.js";
import type { HouseStyle } from "../../shared/protocol/index.js";
import { translate as t } from "../i18n.js";
import type { Model } from "../scene/house-models.js";
import { useSettings } from "../settings/store.js";
import { PLAYER_COLORS } from "./board-display.js";

function Thumbnail({
  model,
  level,
  color,
}: {
  model: Model;
  level: number;
  color: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let closed = false;
    void import("../scene/house-thumbnail.js").then(({ drawHouse }) => {
      if (!closed) drawHouse(canvas, model, color, level);
    });
    return () => {
      closed = true;
    };
  }, [model, color, level]);
  return <canvas ref={ref} width={320} height={352} />;
}

export function HouseChoice({
  value,
  onChange,
  disabled,
  seat = 0,
  label,
}: {
  value: HouseStyle;
  onChange: (style: HouseStyle) => void;
  disabled: boolean;
  seat?: Seat;
  label?: string;
}) {
  const vietnam = useSettings().boardMap === "vietnam";
  const names = {
    auto: t("Selon le plateau", "Board default", "Theo bản đồ"),
    hoian: t("Maison de Hội An", "Hội An townhouse", "Phố Hội An"),
    stilt: t("Maison sur pilotis", "Stilt house", "Nhà sàn gỗ"),
    garden: t("Maison-jardin", "Garden house", "Nhà vườn ba gian"),
    villa: t("Villa côtière", "Seaside villa", "Biệt thự biển"),
  };
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [model, setModel] = useState<Model>("hoian");
  const title = t("Style de maison", "House style", "Kiểu nhà");
  return (
    <>
      <button
        type="button"
        className="theme-choice house-open"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => {
          setModel(value === "auto" ? "hoian" : value);
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <span>
          {title}
          {label && " · " + label}
        </span>
        <strong>{names[value]} ›</strong>
      </button>
      <dialog
        ref={dialog}
        aria-label={title}
        className="house-dialog"
        onClose={() => setOpen(false)}
      >
        {open && (
          <>
            <header>
              <h2>
                {t("Choisir une maison", "Choose a house style", "Chọn bộ nhà")}
              </h2>
              <button
                type="button"
                aria-label={t("Fermer", "Close", "Đóng")}
                onClick={() => dialog.current?.close()}
              >
                ×
              </button>
            </header>
            <div className="house-tabs">
              {(["hoian", "stilt", "garden", "villa"] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  data-model={style}
                  aria-pressed={model === style}
                  onClick={() => setModel(style)}
                >
                  {names[style]}
                </button>
              ))}
            </div>
            <div className="house-levels">
              {(vietnam ? [1, 2, 3, 4] : [1, 2, 3]).map((level) => (
                <figure key={level}>
                  <Thumbnail
                    color={PLAYER_COLORS[seat]}
                    model={model}
                    level={level}
                  />
                  <figcaption>
                    {t("Niveau", "Level", "Cấp")} {level}
                    {level === 4 ? " · Hà Nội" : ""}
                  </figcaption>
                </figure>
              ))}
            </div>
            <p>
              {vietnam
                ? t(
                    "Niveaux 1 à 3 au choix. Au niveau 4, chaque ville révèle son monument. Les îles le montrent dès l’achat.",
                    "Choose levels 1-3. Each city reveals its landmark at level 4. Islands show theirs upon purchase.",
                    "Kiểu nhà áp dụng cho cấp 1-3. Cấp 4 hiện địa danh từng tỉnh, thành. Đảo hiện địa danh ngay khi mua.",
                  )
                : t(
                    "Le style est fixé au début de la partie.",
                    "Your choice is locked when the match starts.",
                    "Bạn chọn kiểu nhà cho cấp 1-3. Cấp 4 theo bản đồ thế giới.",
                  )}
            </p>
            <footer>
              {(["auto", model] as const).map((style) => (
                <button
                  type="button"
                  key={style}
                  disabled={disabled}
                  onClick={() => {
                    onChange(style);
                    dialog.current?.close();
                  }}
                >
                  {style === "auto"
                    ? names.auto
                    : t("Choisir", "Choose", "Chọn") + " " + names[style]}
                </button>
              ))}
            </footer>
          </>
        )}
      </dialog>
    </>
  );
}
