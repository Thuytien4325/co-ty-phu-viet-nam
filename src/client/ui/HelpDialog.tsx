import { useEffect, useRef } from "react";
import { chanceDeck, type GameConfig } from "../../shared/engine/index.js";
import type { RoomConfig } from "../../shared/protocol/index.js";
import { translate as t } from "../i18n.js";
import DiceExplanation from "./DiceExplanation.js";
import { buildHelpSections } from "./help-sections.js";
import Icon from "./Icon.js";
import LuckCardHelp from "./LuckCardHelp.js";
import "./HelpDialog.css";

export default function HelpDialog({
  open,
  onClose,
  mode,
  config,
}: {
  open: boolean;
  onClose: () => void;
  mode: RoomConfig["randomnessMode"];
  config: GameConfig;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  const deckCount = new Set(chanceDeck(config)).size;
  const sections = buildHelpSections(config);

  return (
    <dialog
      ref={dialog}
      className="help-dialog"
      aria-labelledby="help-heading"
      onCancel={onClose}
      onClose={onClose}
    >
      <div className="help-top">
        <h2 id="help-heading">
          {t("Comment jouer", "How to play", "Cách chơi")}
        </h2>
        <button
          type="button"
          className="icon-button"
          aria-label={t("Fermer les règles", "Close rules", "Đóng luật chơi")}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="help-body">
        <p className="help-lead">
          {t(
            "Polytour se joue de 2 à 8 joueurs, avec des amis ou des bots.",
            "Polytour supports 2 to 8 players, with friends or bots.",
            "Polytour hỗ trợ 2 đến 8 người chơi, cùng bạn bè hoặc máy.",
          )}
        </p>
        <button
          type="button"
          className="text-button help-card-shortcut"
          onClick={() =>
            dialog.current
              ?.querySelector<HTMLElement>(".help-cards h3")
              ?.focus()
          }
        >
          {t(
            `Voir les ${deckCount} cartes Surprise`,
            `View all ${deckCount} luck cards`,
            `Xem cả ${deckCount} thẻ cơ hội`,
          )}
          <Icon name="arrow" size={15} />
        </button>
        <ol className="rules-list">
          {sections.map((section) => (
            <li key={section.id} data-section={section.id}>
              <b>{section.title}</b>
              {section.summary && <span>{section.summary}</span>}
              {section.items && (
                <ul className="help-bullets">
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
        <p className="help-note">
          {t(
            "La baleine céleste et les décors du village sont purement décoratifs.",
            "The orbiting space whale and village scenery are purely decorative.",
            "Cá voi không gian và cảnh làng xung quanh bàn cờ chỉ để ngắm, không ảnh hưởng luật chơi.",
          )}
        </p>
        {open && <LuckCardHelp config={config} />}
        <section className="help-dice" aria-labelledby="help-dice-heading">
          <h3 id="help-dice-heading">
            {t("Le tirage des dés", "How dice are rolled", "Cách gieo xúc xắc")}
          </h3>
          {mode === "secure" ? (
            <DiceExplanation />
          ) : (
            <p>
              {t(
                "Cette ancienne salle conserve ses dés drand : chaque lancer attend un signal public et sa signature vérifiée.",
                "This older room keeps its drand dice: each roll waits for a public beacon and a verified signature.",
                "Phòng cũ dùng drand. Mỗi lần gieo cần đợi tín hiệu công khai và xác minh chữ ký.",
              )}
            </p>
          )}
        </section>
        <div className="help-footer">
          <button type="button" className="button primary" onClick={onClose}>
            {t("C’est parti", "Got it", "Đã hiểu")}
            <Icon name="arrow" />
          </button>
        </div>
      </div>
    </dialog>
  );
}
