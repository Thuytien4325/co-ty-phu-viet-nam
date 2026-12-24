import { motion } from "motion/react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  type BuildLevel,
  ECONOMY,
  getBoard,
  getTileBaseRent,
  getTileBuildCost,
  ruleEconomy,
  startLandingSalary,
} from "../../shared/board/index.js";
import {
  boardRule,
  buyoutPrice,
  economyRule,
  getProperty,
  islandTurnsRemaining,
  type PublicState,
  previewPropertyRent,
  propertyRent,
  propertyRentAt,
  type RentBoost,
  rentBoost,
  resortCount,
  resortFestivals,
  type Seat,
  worldTourRule,
} from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import { isVietnamBoard, translate as t, useLocale } from "../i18n.js";
import { soundUi } from "../sound.js";
import {
  displayedPowerCutRemaining,
  levelName,
  money,
  PLAYER_COLORS,
  REGION_COLORS,
  TILE_ICONS,
  tileColor,
  tileName,
  tilePrice,
} from "./board-display.js";
import CityIllustration from "./CityIllustration.js";
import Icon from "./Icon.js";
import ModelGallery from "./ModelGallery.js";
import { sites } from "./vietnam-sites.js";
import "./CityCard.css";

const LEVELS: readonly BuildLevel[] = [0, 1, 2, 3, 4, 5];
const RESORT_COUNTS = [1, 2, 3, 4] as const;

// Inspecting a space answers what it costs to land there. A property opens as
// a large title deed: who owns it, the rent due now, and every rent and price
// by building level, with the bonus that multiplies it.
export default function CityCard({
  state,
  seat,
  selected,
  onClose,
}: {
  state: PublicState;
  /** Null for someone watching the match without a seat. */
  seat: Seat | null;
  selected: number | null;
  onClose: () => void;
}) {
  // Subscribing here re-renders the whole card when the language changes.
  useLocale();
  const { reducedMotion } = useDirector();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialog.showModal();
    soundUi("card-open");
    return () => {
      dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  const index =
    selected ??
    state.players.find((player) => player.seat === state.activeSeat)
      ?.position ??
    0;
  const tile = getBoard(state.config)[index];
  const landmark = sites[tileName(index, state.config)];
  const property = getProperty(state, index);
  const owner =
    property?.owner != null
      ? state.players.find((player) => player.seat === property.owner)
      : null;
  const ownerColor = owner ? PLAYER_COLORS[owner.seat] : "#8fa38c";
  const kind =
    tile.kind === "city"
      ? t("Ville", "City", "Thành phố")
      : tile.kind === "resort"
        ? t("Plage", "Beach", "Bãi biển")
        : t("Case spéciale", "Special space", "Ô đặc biệt");

  return createPortal(
    // biome-ignore lint/a11y/useKeyWithClickEvents: the backdrop click is a mouse shortcut; Escape and the close button cover the keyboard.
    <dialog
      ref={dialogRef}
      className="city-card-dialog"
      aria-labelledby="city-card-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="city-card-ribbon">
        <h2 id="city-card-title">{tileName(index, state.config)}</h2>
      </div>
      <motion.section
        className="city-card"
        data-space={index}
        data-kind={tile.kind}
        initial={reducedMotion ? false : { opacity: 0.7, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.24 }}
      >
        <div className="city-card-topline">
          <div className="city-card-space">
            <span className="city-card-place">
              <span
                className="city-card-kind"
                style={{ backgroundColor: tileColor(index, state.config) }}
                aria-hidden="true"
              >
                {TILE_ICONS[tile.kind]}
              </span>
              {t(
                `Case ${index + 1} / ${getBoard(state.config).length}`,
                `Space ${index + 1} / ${getBoard(state.config).length}`,
                `Ô ${index + 1} / ${getBoard(state.config).length}`,
              )}
            </span>
            <span className="city-card-kind-name">{kind}</span>
          </div>
          <button
            type="button"
            className="icon-button city-card-close"
            aria-label={t(
              "Fermer l’inspection",
              "Close inspection",
              "Đóng chi tiết",
            )}
            onClick={onClose}
          >
            <Icon name="close" size={17} />
          </button>
        </div>

        {property ? (
          <div className="city-card-columns">
            <div className="city-card-visual">
              <CityIllustration
                level={property.level}
                color={ownerColor}
                resort={tile.kind === "resort"}
                flag={Boolean(owner)}
              />
              {landmark && (
                <strong style={{ textAlign: "center", fontSize: "15px" }}>
                  {landmark}
                </strong>
              )}
              {landmark && (
                <ModelGallery
                  key={index}
                  place={tileName(index, state.config)}
                />
              )}
              <p className="city-card-owner" data-owned={Boolean(owner)}>
                {owner ? (
                  <>
                    <span
                      className="city-card-pawn"
                      style={{ backgroundColor: ownerColor }}
                      aria-hidden="true"
                    />
                    <span>
                      <strong>
                        {owner.seat === seat
                          ? t(
                              `${owner.name} (vous)`,
                              `${owner.name} (you)`,
                              `${owner.name} (bạn)`,
                            )
                          : owner.name}
                      </strong>
                      <small>
                        {tile.kind === "resort"
                          ? resortTotal(resortCount(state, owner.seat))
                          : levelName(property.level)}
                      </small>
                    </span>
                  </>
                ) : (
                  <>
                    <span className="city-card-pawn" aria-hidden="true">
                      {TILE_ICONS[tile.kind]}
                    </span>
                    <span>
                      <strong>
                        {t("Sans propriétaire", "No owner yet", "Chưa có chủ")}
                      </strong>
                      <small>
                        {t(
                          "Disponible à l’achat",
                          "Available to buy",
                          "Có thể mua",
                        )}
                      </small>
                    </span>
                  </>
                )}
              </p>
              <BoostBadge boost={rentBoost(state, index)} />
            </div>
            {tile.kind === "city" ? (
              <CityDeed state={state} seat={seat} index={index} />
            ) : (
              <ResortDeed state={state} seat={seat} index={index} />
            )}
          </div>
        ) : (
          <SpaceRule state={state} index={index} />
        )}
      </motion.section>
    </dialog>,
    document.body,
  );
}

function resortTotal(count: number) {
  return count === 1
    ? t("1 plage en tout", "1 beach in all", "Tổng cộng 1 bãi biển")
    : t(
        `${count} plages en tout`,
        `${count} beaches in all`,
        `Tổng cộng ${count} bãi biển`,
      );
}

function boostLabel(boost: RentBoost) {
  const source =
    boost.source === "country"
      ? t("Pays complet", "Full country", "Trọn nhóm")
      : boost.source === "championship"
        ? t(
            "Championnat",
            "Championship",
            isVietnamBoard() ? "Concert" : "Giải đấu",
          )
        : boost.source === "combined"
          ? t("Bonus cumulés", "Combined bonuses", "Thưởng cộng dồn")
          : t("Festival", "Festival", "Lễ hội");
  return `${source} · ×${boost.multiplier}`;
}

function BoostBadge({ boost }: { boost: RentBoost | null }) {
  if (!boost) return null;
  return (
    <p className="city-card-boost" data-source={boost.source}>
      <span aria-hidden="true">{boost.source === "country" ? "⚑" : "★"}</span>
      {boostLabel(boost)}
    </p>
  );
}

/** The figures that matter now: what landing here costs, or what buying does. */
function Ledger({
  items,
}: {
  items: readonly { label: string; value: string; main?: boolean }[];
}) {
  return (
    <dl className="city-card-ledger">
      {items.map((item) => (
        <div key={item.label} className={item.main ? "ledger-main" : undefined}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function rentLabel(owner: Seat | null, seat: Seat | null) {
  return owner !== null && owner === seat
    ? t("Loyer que vous touchez", "Rent you collect", "Tiền thuê bạn thu")
    : t("Loyer à payer ici", "Rent due here", "Tiền thuê phải trả");
}

function CityDeed({
  state,
  seat,
  index,
}: {
  state: PublicState;
  seat: Seat | null;
  index: number;
}) {
  const tile = getBoard(state.config)[index];
  const property = getProperty(state, index);
  const powerCut = property
    ? displayedPowerCutRemaining(state, property)
    : null;
  const owner = property?.owner ?? null;
  const boost = rentBoost(state, index);
  const buyout = buyoutPrice(state, index);
  const rule = economyRule(state.config);
  const board = boardRule(state.config);
  const rules = ruleEconomy(rule);
  const items =
    owner === null
      ? [
          {
            label: t("Prix d’achat du terrain", "Land price", "Giá đất"),
            value: money(tilePrice(index, state) ?? 0),
            main: true,
          },
          {
            label: t(
              "Loyer juste après l’achat",
              "Rent right after buying",
              "Tiền thuê sau khi mua",
            ),
            value: money(
              previewPropertyRent(state, index, seat ?? state.activeSeat, 0),
            ),
          },
        ]
      : [
          {
            label: rentLabel(owner, seat),
            value: money(propertyRent(state, index)),
            main: true,
          },
          {
            label:
              owner === seat
                ? t(
                    "Rachat par un adversaire",
                    "Buyout by a rival",
                    "Đối thủ mua lại",
                  )
                : t("Prix de rachat", "Buyout price", "Giá mua lại"),
            value:
              buyout === null
                ? t("Impossible", "Not allowed", "Không cho phép")
                : money(buyout),
          },
        ];
  return (
    <div className="city-card-deed">
      {state.worldEvent?.tiles.includes(index) &&
        state.worldEvent.kind === "quake" && (
          <strong>
            🫨{" "}
            {t(
              "Séisme -75 % ce tour",
              "Earthquake -75% this round",
              "Động đất · Giảm 75% tiền thuê hết vòng",
            )}
          </strong>
        )}
      {state.worldEvent?.tiles.includes(index) &&
        state.worldEvent.kind === "hail" && (
          <strong>
            🧊{" "}
            {t(
              "Grêle -50 % ce tour",
              "Hail -50% this round",
              "Mưa đá · Giảm 50% tiền thuê hết vòng",
            )}
          </strong>
        )}
      {state.worldEvent?.tiles.includes(index) &&
        state.worldEvent.kind === "lightning" && (
          <strong>
            ⚡{" "}
            {t(
              "Foudre · Sans loyer ce tour",
              "Lightning · No rent this round",
              "Sét đánh · Miễn tiền thuê hết vòng",
            )}
          </strong>
        )}
      {powerCut && (
        <div className="city-card-power-cut" role="status">
          <strong className="city-card-power-cut-title">
            <span aria-hidden="true">
              {powerCut.reason === "silenced" ? "🔇" : "⚡"}
            </span>
            {powerCut.reason === "silenced"
              ? t("Loyer bloqué", "Rent locked", "Khóa thuê")
              : t("Coupure", "Power cut", "Cúp điện")}{" "}
            ·{" "}
            {powerCut.unit === "round"
              ? powerCut.reason === "power-cut" &&
                powerCut.lapRemaining !== undefined
                ? t(
                    `encore ${powerCut.remaining} ${powerCut.remaining === 1 ? "manche" : "manches"} ou ${powerCut.lapRemaining} ${powerCut.lapRemaining === 1 ? "passage" : "passages"}`,
                    `${powerCut.remaining} ${powerCut.remaining === 1 ? "round" : "rounds"} or ${powerCut.lapRemaining} ${powerCut.lapRemaining === 1 ? "lap" : "laps"} left`,
                    `còn ${powerCut.remaining} vòng hoặc ${powerCut.lapRemaining} lượt qua Xuất phát`,
                  )
                : t(
                    `encore ${powerCut.remaining} ${powerCut.remaining === 1 ? "manche" : "manches"}`,
                    `${powerCut.remaining} ${powerCut.remaining === 1 ? "round" : "rounds"} left`,
                    `còn ${powerCut.remaining} vòng`,
                  )
              : t(
                  `encore ${powerCut.remaining} ${powerCut.remaining === 1 ? "passage" : "passages"}`,
                  `${powerCut.remaining} ${powerCut.remaining === 1 ? "lap" : "laps"} left`,
                  `còn ${powerCut.remaining} lượt qua Xuất phát`,
                )}
          </strong>
          <small className="city-card-power-cut-note">
            {powerCut.unit === "round"
              ? powerCut.reason === "silenced"
                ? t(
                    `Loyer = 0 pendant encore ${powerCut.remaining} ${powerCut.remaining === 1 ? "manche" : "manches"}.`,
                    `Rent = 0 for ${powerCut.remaining} more ${powerCut.remaining === 1 ? "round" : "rounds"}.`,
                    `Tiền thuê = 0 trong ${powerCut.remaining} vòng nữa.`,
                  )
                : powerCut.lapRemaining !== undefined
                  ? t(
                      `Loyer = 0 pendant encore ${powerCut.remaining} ${powerCut.remaining === 1 ? "manche" : "manches"} ou jusqu’à ${powerCut.lapRemaining} ${powerCut.lapRemaining === 1 ? "passage" : "passages"} du propriétaire par le Départ (selon la première échéance), ou jusqu’au changement de propriétaire.`,
                      `Rent = 0 for ${powerCut.remaining} more ${powerCut.remaining === 1 ? "round" : "rounds"} or until the owner passes Start ${powerCut.lapRemaining} ${powerCut.lapRemaining === 1 ? "time" : "times"} (whichever comes first), or until ownership changes.`,
                      `Tiền thuê = 0 trong ${powerCut.remaining} vòng nữa hoặc đến khi chủ qua Xuất phát ${powerCut.lapRemaining} lần (tùy điều kiện nào đến trước), hoặc đến khi đổi chủ.`,
                    )
                  : t(
                      `Loyer = 0 pendant encore ${powerCut.remaining} ${powerCut.remaining === 1 ? "manche" : "manches"} ou jusqu’au changement de propriétaire.`,
                      `Rent = 0 for ${powerCut.remaining} more ${powerCut.remaining === 1 ? "round" : "rounds"} or until ownership changes.`,
                      `Tiền thuê = 0 trong ${powerCut.remaining} vòng nữa hoặc đến khi đổi chủ.`,
                    )
              : t(
                  `Loyer = 0 jusqu’à ${powerCut.remaining} ${powerCut.remaining === 1 ? "passage" : "passages"} du propriétaire par le Départ ou changement de propriétaire.`,
                  `Rent = 0 until the owner passes Start ${powerCut.remaining} ${powerCut.remaining === 1 ? "time" : "times"} or ownership changes.`,
                  `Tiền thuê = 0 cho tới khi chủ qua Xuất phát ${powerCut.remaining} lần hoặc đổi chủ.`,
                )}
          </small>
        </div>
      )}
      <Ledger items={items} />
      <table
        className="city-card-table"
        style={{
          borderTopColor:
            tile.kind === "city" ? REGION_COLORS[tile.country] : undefined,
        }}
      >
        <caption>
          {t(
            "Loyer selon les constructions",
            "Rent by building level",
            "Tiền thuê theo cấp",
          )}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("Construction", "Building", "Công trình")}</th>
            <th scope="col">{t("Coût", "Cost", "Chi phí")}</th>
            <th scope="col">
              {t("Loyer de base", "Base rent", "Tiền thuê gốc")}
            </th>
            <th scope="col" className="city-card-boosted">
              {owner === null
                ? t("Après achat", "After buying", "Sau khi mua")
                : boost
                  ? boostLabel(boost)
                  : t("Loyer actuel", "Current rent", "Tiền thuê hiện tại")}
            </th>
          </tr>
        </thead>
        <tbody>
          {LEVELS.filter((level) => level <= rules.topLevel).map((level) => {
            const current = owner !== null && property?.level === level;
            const cost = getTileBuildCost(index, level, rule, board);
            return (
              <tr
                key={level}
                data-current={current}
                aria-current={current ? "true" : undefined}
              >
                <th scope="row">
                  {levelName(level)}
                  {current && (
                    <span className="city-card-now">
                      {t("actuel", "now", "hiện tại")}
                    </span>
                  )}
                </th>
                <td>{level === 0 ? money(cost) : `+${money(cost)}`}</td>
                <td data-muted={boost !== null && level < 5}>
                  {money(getTileBaseRent(index, level, rule, board))}
                </td>
                <td className="city-card-boosted">
                  {money(
                    owner === null
                      ? previewPropertyRent(
                          state,
                          index,
                          seat ?? state.activeSeat,
                          level,
                        )
                      : propertyRentAt(state, index, level),
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="city-card-note">
        {rules.rentModifiers === "additive"
          ? t(
              `Rachat : deux fois l’investissement, sauf les hôtels protégés. Festival, pays complet et championnat additionnent leurs bonus, jusqu’à ×${rules.maxRentMultiplier}.`,
              `Buyout: twice the investment, except protected Hotels. Festival, full-country and Championship bonuses add together, up to ×${rules.maxRentMultiplier}.`,
              isVietnamBoard()
                ? `Giá mua lại gấp đôi vốn đầu tư, trừ khách sạn được bảo vệ. Thưởng lễ hội, trọn nhóm và Concert cộng dồn tối đa ×${rules.maxRentMultiplier}.`
                : `Giá mua lại gấp đôi vốn đầu tư, trừ khách sạn được bảo vệ. Thưởng lễ hội, trọn nhóm và giải đấu cộng dồn tối đa ×${rules.maxRentMultiplier}.`,
            )
          : t(
              "Rachat : deux fois l’investissement. Seul le plus grand bonus de festival, de pays complet ou de championnat s’applique. Les monuments sont protégés et ne reçoivent aucun bonus.",
              "Buyout: twice the investment. Only the largest Festival, full-country or Championship bonus applies. Landmarks are protected and receive no bonus.",
              isVietnamBoard()
                ? "Giá mua lại gấp đôi vốn. Chỉ tính thưởng cao nhất giữa lễ hội, trọn nhóm và Concert. Công trình biểu tượng được bảo vệ và không nhận thưởng."
                : "Giá mua lại gấp đôi vốn. Chỉ tính thưởng cao nhất giữa lễ hội, trọn nhóm và giải đấu. Công trình biểu tượng được bảo vệ và không nhận thưởng.",
            )}
      </p>
    </div>
  );
}

function ResortDeed({
  state,
  seat,
  index,
}: {
  state: PublicState;
  seat: Seat | null;
  index: number;
}) {
  const owner = getProperty(state, index)?.owner ?? null;
  const rules = ruleEconomy(economyRule(state.config));
  const boost = rentBoost(state, index);
  // Rooms from rules version 8 pay a fourth resort more; older ones stop at three.
  const top = state.config.fourResortRent === true ? 4 : 3;
  const count =
    owner === null
      ? null
      : Math.min(top, Math.max(1, resortCount(state, owner)));
  const items =
    owner === null
      ? [
          {
            label: t("Prix d’achat", "Price", "Giá"),
            value: money(tilePrice(index, state) ?? 0),
            main: true,
          },
          {
            label: t(
              "Loyer juste après l’achat",
              "Rent right after buying",
              "Tiền thuê sau khi mua",
            ),
            value: money(
              previewPropertyRent(state, index, seat ?? state.activeSeat, 0),
            ),
          },
        ]
      : [
          {
            label: rentLabel(owner, seat),
            value: money(propertyRent(state, index)),
            main: true,
          },
          {
            label: t("Prix de rachat", "Buyout price", "Giá mua lại"),
            value: t("Impossible", "Not allowed", "Không cho phép"),
          },
        ];
  return (
    <div className="city-card-deed">
      <Ledger items={items} />
      <table className="city-card-table" style={{ borderTopColor: "#52aab8" }}>
        <caption>
          {t(
            "Loyer selon les plages du propriétaire",
            "Rent by beaches the owner holds",
            "Tiền thuê theo số bãi biển",
          )}
        </caption>
        <thead>
          <tr>
            <th scope="col">
              {t("Plages possédées", "Beaches owned", "Bãi biển sở hữu")}
            </th>
            <th scope="col">
              {t("Loyer de base", "Base rent", "Tiền thuê gốc")}
            </th>
            {boost && (
              <th scope="col" className="city-card-boosted">
                {boostLabel(boost)}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {RESORT_COUNTS.filter((resorts) => resorts <= top).map((resorts) => {
            const current = count === resorts;
            return (
              <tr
                key={resorts}
                data-current={current}
                aria-current={current ? "true" : undefined}
              >
                <th scope="row">
                  {resorts === 1
                    ? t("1 plage", "1 beach", "1 bãi biển")
                    : resorts === 2
                      ? t("2 plages", "2 beaches", "2 bãi biển")
                      : resorts === 3 && top === 3
                        ? t(
                            "3 plages ou plus",
                            "3 beaches or more",
                            "Từ 3 bãi biển",
                          )
                        : resorts === 3
                          ? t("3 plages", "3 beaches", "3 bãi biển")
                          : t("4 plages", "4 beaches", "4 bãi biển")}
                  {current && (
                    <span className="city-card-now">
                      {t("actuel", "now", "hiện tại")}
                    </span>
                  )}
                </th>
                <td>{money(rules.resortRents[resorts])}</td>
                {boost && (
                  <td className="city-card-boosted">
                    {money(rules.resortRents[resorts] * boost.multiplier)}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="city-card-note">
        {resortFestivals(state.config)
          ? t(
              "Les plages n’ont ni constructions ni rachat. Leur loyer dépend du nombre de plages du propriétaire ; un festival peut le multiplier.",
              "Beaches have no buildings or buyout. Rent depends on the owner’s beach count; a Festival can multiply it.",
              "Bãi biển không thể xây dựng hay mua lại.",
            )
          : t(
              "Les plages n’ont ni constructions, ni festival, ni rachat. Leur loyer dépend du nombre de plages du propriétaire.",
              "Beaches have no buildings, Festival or buyout. Rent depends on the owner’s beach count.",
              "Bãi biển không thể xây dựng, tổ chức lễ hội hay mua lại.",
            )}
      </p>
    </div>
  );
}

function SpaceRule({ state, index }: { state: PublicState; index: number }) {
  const host = state.championshipHost;
  const rules = ruleEconomy(economyRule(state.config));
  const tileKind = getBoard(state.config)[index].kind;
  const prisoners =
    tileKind === "island"
      ? state.players
          .map((player) => ({
            player,
            turnsLeft: islandTurnsRemaining(state, player),
          }))
          .filter(
            (
              entry,
            ): entry is {
              player: (typeof state.players)[number];
              turnsLeft: number;
            } => entry.turnsLeft !== null,
          )
      : [];
  const text = (() => {
    switch (tileKind) {
      case "start":
        return state.config.startLandingBonus === true
          ? t(
              `Recevez ${money(state.config.startSalary)} en passant par le départ, et ${money(startLandingSalary(state.config.startSalary))} en vous y arrêtant.`,
              `Receive ${money(state.config.startSalary)} when passing Start, and ${money(startLandingSalary(state.config.startSalary))} for landing on it.`,
              `Qua Xuất phát nhận ${money(state.config.startSalary)}, dừng đúng ô nhận ${money(startLandingSalary(state.config.startSalary))}.`,
            )
          : t(
              `Recevez ${money(state.config.startSalary)} en passant par le départ.`,
              `Receive ${money(state.config.startSalary)} when passing Start.`,
              `Nhận ${money(state.config.startSalary)} khi qua ô Xuất phát.`,
            );
      case "island":
        return state.config.escapeCard === true
          ? t(
              `Faites un double, utilisez votre carte d’évasion ou payez ${money(rules.islandReleaseFee)} pour repartir. Vous êtes libéré après ${rules.islandMaxFailedEscapes} lancers ratés.`,
              `Roll doubles, use your escape card or pay ${money(rules.islandReleaseFee)} to leave. You are released after ${rules.islandMaxFailedEscapes} failed rolls.`,
              isVietnamBoard()
                ? `Gieo đôi, dùng thẻ ra tù hoặc trả ${money(rules.islandReleaseFee)}. Bạn được thả sau ${rules.islandMaxFailedEscapes} lần gieo hụt.`
                : `Gieo đôi, dùng thẻ thoát đảo hoặc trả ${money(rules.islandReleaseFee)}. Bạn được thả sau ${rules.islandMaxFailedEscapes} lần gieo hụt.`,
            )
          : t(
              `Un double ou le paiement de ${money(rules.islandReleaseFee)} vous permet de repartir. Vous êtes libéré après ${rules.islandMaxFailedEscapes} lancers ratés.`,
              `Roll doubles or pay ${money(rules.islandReleaseFee)} to leave. You are released after ${rules.islandMaxFailedEscapes} failed rolls.`,
              `Gieo đôi hoặc trả ${money(rules.islandReleaseFee)}. Bạn được thả sau ${rules.islandMaxFailedEscapes} lần gieo hụt.`,
            );
      case "championship":
        return rules.championshipFee > 0
          ? t(
              `Organisez le championnat dans une de vos villes : ${money(rules.championshipFee)} pour le déplacer, gratuit pour le renouveler. Chaque édition augmente son multiplicateur, jusqu’à ×${rules.maxHostMultiplier}.`,
              `Host the Championship in one of your cities: ${money(rules.championshipFee)} to move it, free to renew. Each edition increases its multiplier, up to ×${rules.maxHostMultiplier}.`,
              isVietnamBoard()
                ? `Tổ chức tại thành phố của bạn. Chuyển địa điểm tốn ${money(rules.championshipFee)}, gia hạn miễn phí. Hệ số tăng mỗi kỳ, tối đa ×${rules.maxHostMultiplier}.`
                : `Đăng cai tại thành phố của bạn. Chuyển địa điểm tốn ${money(rules.championshipFee)}, gia hạn miễn phí. Hệ số tăng mỗi kỳ, tối đa ×${rules.maxHostMultiplier}.`,
            )
          : t(
              `Organisez gratuitement le championnat dans une de vos villes éligibles pour multiplier son loyer jusqu’à ×${rules.maxHostMultiplier}.`,
              `Host the Championship for free in an eligible city to multiply its rent up to ×${rules.maxHostMultiplier}.`,
              isVietnamBoard()
                ? `Tổ chức miễn phí tại thành phố hợp lệ để tăng tiền thuê tối đa ×${rules.maxHostMultiplier}.`
                : `Đăng cai miễn phí tại thành phố hợp lệ để tăng tiền thuê tối đa ×${rules.maxHostMultiplier}.`,
            );
      case "world-tour":
        if (!rules.travelToFreeProperties)
          return t(
            `Au prochain tour, voyagez pour ${money(ECONOMY.worldTourFee)} vers une case libre, une de vos propriétés ou le départ, ou lancez les dés gratuitement.`,
            `On your next turn, travel for ${money(ECONOMY.worldTourFee)} to an unowned space, one of your properties or Start, or roll for free.`,
            `Lượt sau trả ${money(ECONOMY.worldTourFee)} để đến ô vô chủ, đất của bạn hoặc Xuất phát, hoặc gieo miễn phí.`,
          );
        return worldTourRule(state.config) === "free-and-own"
          ? t(
              `Au prochain tour, voyagez pour ${money(ECONOMY.worldTourFee)} vers une propriété libre ou l’une des vôtres. Vous pouvez aussi lancer les dés gratuitement.`,
              `On your next turn, travel for ${money(ECONOMY.worldTourFee)} to an unowned property or one of your own. You may also roll for free.`,
              `Lượt sau trả ${money(ECONOMY.worldTourFee)} để đến đất vô chủ hoặc đất của bạn, hoặc gieo miễn phí.`,
            )
          : t(
              `Au prochain tour, voyagez pour ${money(ECONOMY.worldTourFee)} vers une propriété libre, ou vers vos propriétés si aucune n’est libre. Vous pouvez aussi lancer les dés gratuitement.`,
              `On your next turn, travel for ${money(ECONOMY.worldTourFee)} to an unowned property, or one of your properties when none is free. You may also roll for free.`,
              `Lượt sau trả ${money(ECONOMY.worldTourFee)} để đến đất vô chủ. Nếu hết đất trống, chọn đất của bạn. Bạn cũng có thể gieo miễn phí.`,
            );
      case "chance":
        return t(
          "Piochez une carte. Fortune, voyage ou surprise au programme.",
          "Draw a card and follow its instructions.",
          "Rút thẻ và làm theo hướng dẫn.",
        );
      case "tai-xiu":
        return t(
          "Pariez sur 3 dés : Petit (4-10) ou Grand (11-17) pour doubler votre mise. Les triples reviennent à la banque.",
          "Bet on 3 dice: Under (4-10) or Over (11-17) to double your bet. Triples go to the bank.",
          "Đặt cược 3 xúc xắc: Xỉu (4-10) hoặc Tài (11-17) để nhận x2 tiền cược. Ra Bão (3 mặt giống nhau) nhà cái ăn.",
        );
      default:
        return t(
          `La taxe représente ${ECONOMY.taxPercent} % du montant investi dans vos propriétés${rules.minimumTax > 0 ? `, avec un minimum de ${money(rules.minimumTax)}` : ""}.`,
          `Tax is ${ECONOMY.taxPercent}% of the amount invested in your properties${rules.minimumTax > 0 ? `, with a ${money(rules.minimumTax)} minimum` : ""}.`,
          `Thuế bằng ${ECONOMY.taxPercent}% vốn đầu tư vào tài sản${rules.minimumTax > 0 ? `, with a ${money(rules.minimumTax)} minimum` : ""}.`,
        );
    }
  })();
  return (
    <div className="city-card-rule">
      <span
        className="city-card-rule-icon"
        style={{ backgroundColor: tileColor(index, state.config) }}
        aria-hidden="true"
      >
        {TILE_ICONS[tileKind]}
      </span>
      <p className="tile-rule">{text}</p>
      {prisoners.length > 0 && (
        <div className="city-card-prisoners">
          <strong className="city-card-prisoners-title">
            {t(
              isVietnamBoard()
                ? "Détenus actuellement (Hoa Lo) :"
                : "Actuellement sur l’île :",
              isVietnamBoard()
                ? "Currently detained:"
                : "Currently on the Island:",
              isVietnamBoard()
                ? "Đang bị giam tại Nhà tù Hỏa Lò:"
                : "Đang ở đảo:",
            )}
          </strong>
          <ul className="city-card-prisoners-list">
            {prisoners.map(({ player, turnsLeft }) => (
              <li key={player.seat} className="city-card-prisoner-row">
                <span
                  className="city-card-prisoner-dot"
                  style={{ backgroundColor: PLAYER_COLORS[player.seat] }}
                  aria-hidden="true"
                />
                <span>{player.name}</span>
                <span className="city-card-prisoner-turns">
                  {t(
                    `${turnsLeft} ${turnsLeft === 1 ? "tour restant" : "tours restants"}`,
                    `${turnsLeft} ${turnsLeft === 1 ? "turn" : "turns"} left`,
                    `còn ${turnsLeft} lượt`,
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {tileKind === "championship" && host && (
        <p className="city-card-boost" data-source="championship">
          <span aria-hidden="true">★</span>
          {t(
            `En ce moment : ${tileName(host.tile, state.config)} · loyer ×${host.multiplier}`,
            `Now hosting: ${tileName(host.tile, state.config)} · rent ×${host.multiplier}`,
            isVietnamBoard()
              ? `Đang tổ chức Concert · ${tileName(host.tile, state.config)} · tiền thuê ×${host.multiplier}`
              : `Đang đăng cai · ${tileName(host.tile, state.config)} · tiền thuê ×${host.multiplier}`,
          )}
        </p>
      )}
    </div>
  );
}
