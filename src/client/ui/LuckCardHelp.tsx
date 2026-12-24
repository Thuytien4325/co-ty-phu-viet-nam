import { motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  type ChanceCard,
  chanceDeck,
  type GameConfig,
} from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import CardArt from "./CardArt.js";
import {
  chanceDeckSummary,
  describeChanceCard,
  describeChanceCardDetails,
} from "./chance-display.js";
import Icon from "./Icon.js";
import "./LuckCardHelp.css";

function searchKey(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d")
    .trim();
}
/** A reference catalogue: browsing cards never draws or plays one. */
export default function LuckCardHelp({ config }: { config: GameConfig }) {
  const { t } = useLocale();
  const { reducedMotion } = useDirector();
  const id = useId();
  const [selected, setSelected] = useState<{
    card: ChanceCard;
    trigger: HTMLButtonElement;
  } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!selected || !dialog.current) return;
    const element = dialog.current;
    element.showModal();
    heading.current?.focus();
    return () => {
      element.close();
      if (selected.trigger.isConnected) selected.trigger.focus();
    };
  }, [selected]);

  const deckSummary = chanceDeckSummary(config);
  const barWidth = (count: number) =>
    deckSummary.total > 0 ? `${(count / deckSummary.total) * 100}%` : "0%";
  const [query, setQuery] = useState("");
  const needle = searchKey(query);
  const cards = [...new Set(chanceDeck(config))];
  const matches = needle
    ? cards.filter((entry) =>
        searchKey(describeChanceCard(entry, config).title).includes(needle),
      )
    : cards;
  const card = selected && describeChanceCard(selected.card, config);
  return (
    <>
      <section className="help-cards" aria-labelledby={`${id}-catalogue`}>
        <h3 id={`${id}-catalogue`} tabIndex={-1}>
          {t("Cartes Surprise", "Luck cards", "Thẻ cơ hội")}
        </h3>
        <p>
          {t(
            "Sur une case Surprise, piochez une de ces cartes. Sélectionnez une carte pour lire son effet.",
            "Draw one of these cards when you land on a Chance space. Select a card to read its effect.",
            "Rút một trong các thẻ này khi dừng ở ô Cơ hội.",
          )}
        </p>
        <div className="luck-deck-summary">
          <p className="luck-deck-summary-line">
            {t(
              `Paquet actif : ${deckSummary.total} cartes (${deckSummary.unique} types) - ${deckSummary.beneficial} favorables (${deckSummary.beneficialPct}%) / ${deckSummary.chaotic} chaotiques (${deckSummary.chaoticPct}%) / ${deckSummary.adverse} pénalisantes (${deckSummary.adversePct}%)`,
              `Active deck: ${deckSummary.total} cards (${deckSummary.unique} types) - ${deckSummary.beneficial} beneficial (${deckSummary.beneficialPct}%) / ${deckSummary.chaotic} chaotic (${deckSummary.chaoticPct}%) / ${deckSummary.adverse} adverse (${deckSummary.adversePct}%)`,
              `Bộ thẻ hiện tại: ${deckSummary.total} lá (${deckSummary.unique} loại) - ${deckSummary.beneficial} có lợi (${deckSummary.beneficialPct}%) / ${deckSummary.chaotic} hỗn loạn (${deckSummary.chaoticPct}%) / ${deckSummary.adverse} bất lợi (${deckSummary.adversePct}%)`,
            )}
          </p>
          <div className="luck-deck-summary-bar" aria-hidden="true">
            <span
              className="luck-deck-summary-beneficial"
              style={{ width: barWidth(deckSummary.beneficial) }}
            />
            <span
              className="luck-deck-summary-chaotic"
              style={{ width: barWidth(deckSummary.chaotic) }}
            />
            <span
              className="luck-deck-summary-adverse"
              style={{ width: barWidth(deckSummary.adverse) }}
            />
          </div>
          <div className="luck-deck-summary-legend" aria-hidden="true">
            <span className="luck-deck-summary-item">
              <span className="luck-deck-summary-swatch luck-deck-summary-beneficial" />
              {t("Favorables", "Beneficial", "Có lợi")}
            </span>
            <span className="luck-deck-summary-item">
              <span className="luck-deck-summary-swatch luck-deck-summary-chaotic" />
              {t("Chaotiques", "Chaotic", "Hỗn loạn")}
            </span>
            <span className="luck-deck-summary-item">
              <span className="luck-deck-summary-swatch luck-deck-summary-adverse" />
              {t("Pénalisantes", "Adverse", "Bất lợi")}
            </span>
          </div>
        </div>
        <div className="luck-search">
          <input
            type="search"
            aria-label={t(
              "Rechercher une carte",
              "Search cards",
              "Tìm thẻ theo tên",
            )}
            placeholder={t(
              "Rechercher une carte…",
              "Search cards…",
              "Tìm thẻ theo tên…",
            )}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          <span role="status">
            {matches.length}/{cards.length}
          </span>
        </div>
        {!matches.length && (
          <p>
            {t(
              "Aucune carte trouvée.",
              "No matching cards.",
              "Không tìm thấy thẻ phù hợp.",
            )}
          </p>
        )}
        <ul className="luck-card-list">
          {matches.map((entry) => {
            const presentation = describeChanceCard(entry, config);
            return (
              <li key={entry}>
                <button
                  type="button"
                  className="luck-card-button"
                  data-tone={presentation.tone}
                  aria-haspopup="dialog"
                  aria-expanded={selected?.card === entry}
                  aria-controls={`${id}-detail`}
                  onClick={(event) =>
                    setSelected({ card: entry, trigger: event.currentTarget })
                  }
                >
                  <CardArt className="luck-card-thumb" card={entry} />
                  <span>
                    <strong>{presentation.title}</strong>
                    <span className="luck-card-summary">
                      {presentation.badge}
                    </span>
                  </span>
                  <Icon name="arrow" size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      {selected &&
        card &&
        createPortal(
          <dialog
            ref={dialog}
            id={`${id}-detail`}
            className="luck-card-dialog"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-description`}
            onCancel={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setSelected(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Tab") {
                const buttons = event.currentTarget.querySelectorAll("button");
                const first = buttons[0];
                const last = buttons[buttons.length - 1];
                if (!event.shiftKey && document.activeElement === last) {
                  event.preventDefault();
                  first?.focus();
                } else if (event.shiftKey && document.activeElement === first) {
                  event.preventDefault();
                  last?.focus();
                }
              }
              if (event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              setSelected(null);
            }}
            onClose={(event) => event.stopPropagation()}
          >
            <motion.article
              className="luck-card-detail"
              data-tone={card.tone}
              initial={reducedMotion ? false : { opacity: 0.8, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reducedMotion ? 0 : 0.24 }}
            >
              <header>
                <span>{t("Carte Surprise", "Luck card", "Thẻ cơ hội")}</span>
                <button
                  type="button"
                  className="icon-button luck-card-close"
                  aria-label={t(
                    "Retour aux cartes",
                    "Back to cards",
                    "Quay lại bộ thẻ",
                  )}
                  onClick={() => setSelected(null)}
                >
                  <Icon name="close" />
                </button>
              </header>
              <CardArt className="luck-card-art" card={selected.card} />
              <div className="luck-card-copy">
                <h2 ref={heading} id={`${id}-title`} tabIndex={-1}>
                  {card.title}
                </h2>
                <strong className="luck-card-impact">{card.badge}</strong>
                <p id={`${id}-description`} className="luck-card-description">
                  {card.text}
                </p>
                <ul className="luck-card-notes">
                  {describeChanceCardDetails(selected.card, config).map(
                    (note) => (
                      <li key={note}>{note}</li>
                    ),
                  )}
                </ul>
                <button
                  type="button"
                  className="button blue luck-card-back"
                  onClick={() => setSelected(null)}
                >
                  {t("Retour aux cartes", "Back to cards", "Quay lại bộ thẻ")}
                </button>
              </div>
            </motion.article>
          </dialog>,
          document.body,
        )}
    </>
  );
}
