import { lazy, Suspense, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  type Action,
  BANK_TERMS,
  type PlayerState,
  type PublicState,
  type WorldEvent,
  worldEventTurnsRemaining,
} from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import { nightAt, useSettings } from "../settings/store.js";
import { boardSeason, skyFor } from "../weather.js";
import { money, PLAYER_COLORS, tileName } from "./board-display.js";
import { EventArt } from "./EventArt.js";

const CardArt = lazy(() => import("./CardArt.js"));

import "./Market.css";

export function eventCopy(event: WorldEvent, state: PublicState) {
  const places = event.tiles
    .map((tile) => tileName(tile, state.config))
    .join(", ");
  const payouts = event.transfers
    .map(({ seat, amount }) =>
      [
        state.players.find((p) => p.seat === seat)?.name,
        amount > 0 ? "+" : "",
        money(amount),
      ]
        .join(" ")
        .replace("+ ", "+"),
    )
    .join(" · ");
  switch (event.kind) {
    case "police":
      return ["CSGT kiểm tra", "Gieo cao nhất vòng trước · " + payouts];
    case "victory":
      return ["Việt Nam vô địch!", "Cả bàn cùng đi bão!"];
    case "lion":
      return ["Múa lân đón lộc", payouts];
    case "danang":
      return ["Festival pháo hoa Đà Nẵng", places + " · Tiền thuê ×2"];
    case "race":
      return [
        "Đua xe ôm",
        event.racers
          ?.map((s) => state.players.find((p) => p.seat === s)?.name)
          .join(" vs ") +
          " · " +
          payouts,
      ];
    case "tornado":
      return [
        "Lốc xoáy",
        "Đổi vị trí người chơi ngoài tù, không tính tiền qua ô xuất phát",
      ];
    case "tet":
      if (event.midnight)
        return [t("Réveillon", "New Year’s Eve", "Giao thừa"), payouts];
      return [
        t("Nouvel An lunaire", "Lunar New Year", "Tết Nguyên Đán"),
        payouts,
      ];
    case "tax":
      return [
        t("Jour des impôts", "Tax day", "Ngày thu thuế"),
        t(
          "10 % du liquide de la plus grande fortune",
          "Wealthiest player pays 10% of their cash",
          "Người giàu nhất nộp 10% tiền mặt",
        ) +
          " · " +
          payouts,
      ];
    case "lightning":
      return [
        t("Foudre", "Lightning strike", "Sét đánh") + " · " + places,
        t(
          "Sans loyer ce tour",
          "No rent this round",
          "Mất điện, miễn thuê hết vòng",
        ) +
          (payouts
            ? " · " + t("Réparations", "Repairs", "Sửa điện") + " " + payouts
            : ""),
      ];
    case "quake":
      return [
        t("Séisme", "Earthquake", "Động đất"),
        places +
          " · " +
          t(
            "Loyers -75 % ce tour",
            "Rent -75% this round",
            "Giảm 75% tiền thuê hết vòng",
          ),
      ];
    case "hail":
      return [
        t("Grêle", "Hailstorm", "Mưa đá"),
        places +
          " · " +
          t(
            "Loyers -50 % ce tour",
            "Rent -50% this round",
            "Giảm 50% tiền thuê hết vòng",
          ),
      ];
    case "storm":
      return [
        t("Tempête", "Central coast storm", "Bão miền Trung"),
        t("Loyers divisés par deux", "Half rent", "Giảm 50% tiền thuê") +
          " · " +
          places,
      ];
    case "tourism":
      return [
        t("Haute saison", "Tourist season", "Mùa du lịch"),
        t(
          "Loyers des plages +50 %",
          "Beach rent +50%",
          "Tiền thuê biển đảo tăng 50%",
        ),
      ];
    case "concert":
      return [
        t("Grand concert", "Music festival", "Đại nhạc hội"),
        `${places} · ${t("Loyer ×2", "Double rent", "Tiền thuê gấp đôi")}`,
      ];
    case "boom":
      return [
        t("Boom immobilier", "Property boom", "Sốt đất"),
        `${t("Loyers ×2", "Double rent", "Tiền thuê gấp đôi")} · ${places}`,
      ];
    case "crisis":
      return [
        t("Crise économique", "Economic crisis", "Khủng hoảng kinh tế"),
        t(
          "Terrains libres à -30 %",
          "Unowned land costs 30% less",
          "Giảm 30% giá mua đất trống",
        ),
      ];
    case "traffic":
      return [
        t("Embouteillage", "Rush hour gridlock", "Kẹt xe giờ cao điểm"),
        `${t("Loyers +50 %", "Rent +50%", "Tiền thuê tăng 50%")} · ${places}`,
      ];
    case "blackout":
      return [
        t("Coupure tournante", "Rolling blackout", "Cắt điện luân phiên"),
        `${t("Aucun loyer", "0 rent", "Miễn tiền thuê")} · ${places}`,
      ];
    case "inflation":
      return [
        t("Inflation galopante", "Runaway inflation", "Lạm phát phi mã"),
        t(
          "Terrains libres à +25 %",
          "Unowned land costs 25% more",
          "Giá mua đất trống tăng 25%",
        ),
      ];
    case "subsidy":
      return [
        t("Aide sociale", "Relief grant", "Trợ cấp bất ngờ"),
        `${t("Le moins riche reçoit 100k", "Poorest player gets 100k", "Người nghèo nhất nhận 100k")} · ${payouts}`,
      ];
    case "golden_hour":
      return [
        t("Heure dorée", "Golden hour", "Giờ vàng săn sale"),
        `${places} · ${t("Loyer ×3", "Triple rent", "Tiền thuê gấp 3")}`,
      ];
    case "flood":
      return [
        t("Inondation urbaine", "Urban flooding", "Ngập lụt đô thị"),
        `${t("Loyers à 25 %", "Rent drops to 25%", "Tiền thuê còn 25%")} · ${places}`,
      ];
    case "food_fest":
      return [
        t("Festival culinaire", "Street food festival", "Lễ hội ẩm thực"),
        `${t("Chacun paie jusqu'à 20k", "Everyone pays up to 20k", "Mỗi người góp ăn uống tối đa 20k")} · ${payouts}`,
      ];
    case "shark_tank":
      return [
        t("Vague d'investissement", "Investor wave", "Sóng đầu tư"),
        `${t("+30k par propriété (max 150k)", "+30k per property (max 150k)", "+30k mỗi đất (tối đa 150k)")} · ${payouts}`,
      ];
    case "land_grab":
      return [
        t("Fièvre foncière", "Land fever", "Sốt đất ảo"),
        `${t("Loyer ×2,5", "Rent ×2.5", "Tiền thuê ×2,5")} · ${places}`,
      ];
    case "tax_refund":
      return [
        t("Remboursement d'impôt", "Tax refund", "Hoàn thuế cuối năm"),
        `${t("Chacun reçoit 40k", "Everyone gets 40k", "Mỗi người nhận 40k")} · ${payouts}`,
      ];
    case "charity_day":
      return [
        t("Journée solidarité", "Charity day", "Ngày thiện nguyện"),
        `${t("Le plus riche verse 50k au plus pauvre", "Richest gives 50k to poorest", "Giàu nhất chia 50k cho nghèo nhất")} · ${payouts}`,
      ];
    case "free_parking":
      return [
        t("Plages gratuites", "Free resorts", "Biển đảo miễn phí"),
        `${t("Aucun loyer sur les plages", "0 rent on resorts", "Miễn tiền thuê toàn bộ biển đảo")}`,
      ];
    case "night_owl":
      return [
        t("Marché nocturne", "Midnight market", "Cú đêm đi chợ"),
        `${t("Loyers +75 %", "Rent +75%", "Tiền thuê tăng 75%")} · ${places}`,
      ];
  }
}
export function Weather({ state }: { state: PublicState }) {
  const { lighting, tetTheme = true } = useSettings();
  const night = nightAt(
    lighting,
    state.round,
    tetTheme && state.worldEvent?.midnight,
  );
  if (state.config.weather?.length === 0)
    return (
      <div className="weather" data-night={night} aria-hidden="true">
        <div className="tet-trim" />
      </div>
    );
  const sky = skyFor(state);
  const season = boardSeason(state);
  const label = {
    spring: t("Printemps", "Spring", "Xuân"),
    summer: t("Été", "Summer", "Hạ"),
    autumn: t("Automne", "Autumn", "Thu"),
    winter: t("Hiver", "Winter", "Đông"),
  }[season];
  const snow = season === "winter";
  const title = {
    clear: night
      ? t("Nuit claire", "Clear night", "Trời quang")
      : t("Soleil", "Sunny", "Trời nắng"),
    cloudy: t("Nuageux", "Cloudy", "Nhiều mây"),
    rain: t("Pluie", "Rain", "Mưa"),
    storm: t("Orage", "Storm", "Mưa bão"),
  }[sky];
  return (
    <>
      <div
        className="weather"
        data-season={season}
        data-sky={sky}
        data-night={night}
        aria-hidden="true"
      >
        <div className="sky-orb" />
        <div className="season-air" />
        <div className="sky-bank">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <div className="tet-trim" />
        {!snow && (sky === "rain" || sky === "storm") && (
          <div className="sky-rain" />
        )}
        {sky === "storm" && !snow && (
          <svg className="sky-bolt" viewBox="0 0 90 180" aria-hidden="true">
            <path
              d="M64 0 26 72 52 65 16 130 41 123 18 179 56 114 30 120 70 54 41 61Z"
              fill="#fffde9"
            />
          </svg>
        )}
      </div>
      <div className="weather-label" data-sky={sky}>
        <svg width="23" height="22" viewBox="0 0 28 26" aria-hidden="true">
          {snow ? (
            <path
              stroke="#d6f6ff"
              strokeWidth="2"
              strokeLinecap="round"
              d="M14 2v22M4 7l20 12M4 19 24 7M10 5l4 4 4-4m-8 16 4-4 4 4"
            />
          ) : sky === "clear" && night ? (
            <path
              fill="#ffeebe"
              d="M20 21A11 11 0 0 1 10 2a10 10 0 0 0 10 19"
            />
          ) : (
            <>
              {(sky === "clear" || sky === "cloudy") && (
                <g
                  fill="#ffd053"
                  stroke="#ffb128"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <circle cx="13" cy="12" r="6" />
                  <path d="M13 1v2m0 18v2M2 12h2m18 0h2M5 4l2 2m12 12 2 2M5 20l2-2M19 6l2-2" />
                </g>
              )}
              {sky !== "clear" && (
                <path
                  fill="#ecf9ff"
                  stroke="#86b4d1"
                  strokeWidth="1.3"
                  d="M6 18a5 5 0 0 1 0-10 8 8 0 0 1 15 1 4.5 4.5 0 0 1 0 9Z"
                />
              )}
              {sky === "rain" && (
                <path
                  d="M8 20l-2 4m9-4-2 4m9-4-2 4"
                  stroke="#48caff"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              )}
              {sky === "storm" && !snow && (
                <path d="M14 12h5l-4 6h4l-9 8 3-6H9Z" fill="#ffbc28" />
              )}
            </>
          )}
        </svg>
        {label} ·{" "}
        {snow
          ? sky === "storm"
            ? t("Blizzard", "Blizzard", "Bão tuyết")
            : t("Neige", "Snow", "Tuyết rơi")
          : title}
      </div>
    </>
  );
}
function TetWishes({ amount }: { amount: number }) {
  const [wish, pick] = useState<string>();
  const wishes = [
    [
      "Phúc",
      t(
        "Bonheur en famille",
        "Joy at home",
        "Gia đình sum vầy, niềm vui đầy nhà!",
      ),
    ],
    [
      "Lộc",
      t(
        "Bonne fortune",
        "Fortune awaits",
        "Đất vàng đầy tay, phát tài cả năm!",
      ),
    ],
    [
      "Thọ",
      t("Bonne santé", "Good health", "Năm mới khỏe vui, trăm điều như ý!"),
    ],
  ];
  return (
    <section className="tet-wishes">
      {wish ? (
        <strong role="status">
          {wish} +{money(amount)}
        </strong>
      ) : (
        <>
          <strong>
            {t(
              "Choisissez un vœu",
              "Pick a blessing",
              "Chọn bao nhận lời chúc",
            )}
          </strong>
          <div>
            {wishes.map(([name, message]) => (
              <button key={name} type="button" onClick={() => pick(message)}>
                {name}
              </button>
            ))}
          </div>
          <small>
            {t(
              "Somme déjà créditée",
              "Already credited",
              "Lì xì đã tự cộng vào ví",
            )}
          </small>
        </>
      )}
    </section>
  );
}
export function WorldNotice({
  state,
  own,
}: {
  state: PublicState;
  own?: number | null;
}) {
  const event = state.worldEvent;
  if (!event || state.status !== "active") return null;
  const [title, description] = eventCopy(event, state);
  const tet = event.kind === "tet";
  const mine = event.transfers.find((row) => row.seat === own);
  const turnsLeft = worldEventTurnsRemaining(state) ?? 1;
  return (
    <details
      className="event-chip"
      data-tet={tet}
      data-midnight={event.midnight}
      data-event={event.kind}
      key={state.round}
      onKeyDown={(e) => {
        if (e.key === "Escape" && e.currentTarget.open) {
          e.stopPropagation();
          e.currentTarget.open = false;
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget))
          e.currentTarget.open = false;
      }}
    >
      <summary title={title}>
        <EventArt kind={event.kind} />
        <strong>
          {tet ? (
            <>
              <span className="tet-full">{title}</span>
              <span className="tet-short">
                {event.midnight ? title : t("Cadeau", "Gift", "Lì xì")}
              </span>
            </>
          ) : (
            title
          )}
        </strong>
        {event.midnight ? (
          <b className="tet-clock" aria-hidden="true">
            <i>3</i>
            <i>2</i>
            <i>1</i>
            <i>✦</i>
          </b>
        ) : (
          tet && mine && <b>+{money(mine.amount)}</b>
        )}
      </summary>
      <div>
        <b className="event-heading">
          <EventArt kind={event.kind} />
          <span>{title}</span>
        </b>
        <div className="world-notice-meta">
          {t(
            `Manche ${state.round} · 1 manche · ${turnsLeft} ${turnsLeft === 1 ? "tour restant" : "tours restants"}`,
            `Round ${state.round} · 1 round · ${turnsLeft} ${turnsLeft === 1 ? "turn" : "turns"} left`,
            `Vòng ${state.round} · hiệu lực 1 vòng · còn ${turnsLeft} lượt`,
          )}
        </div>
        {event.midnight && mine && (
          <TetWishes key={mine.seat} amount={mine.amount} />
        )}
        {tet ? (
          <ul>
            {event.transfers.map(({ seat, amount }) => (
              <li key={seat} data-own={seat === own}>
                <i style={{ backgroundColor: PLAYER_COLORS[seat] }} />
                <span>{state.players.find((p) => p.seat === seat)?.name}</span>
                {seat === own && <small>{t("Vous", "You", "Bạn")}</small>}
                <strong>+{money(amount)}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p>{description}</p>
        )}
      </div>
    </details>
  );
}
export function BankOffer({
  player,
  actions,
  act,
  blocked,
  urgency,
  countdown,
}: {
  player: PlayerState;
  actions: Action[];
  act: (action: Action) => void;
  blocked: boolean;
  urgency?: "warning" | "critical";
  countdown: number;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [confirmLoss, setConfirmLoss] = useState(false);
  const bank = t("Banque", "Bank", "Ngân hàng");
  const saving = t("Épargner", "Save", "Gửi tiết kiệm");
  const loan = t("Emprunter", "Borrow", "Vay nhanh");
  const due = t(
    "Au prochain passage par le départ",
    "Next time you pass Start",
    "Khi qua ô Xuất phát lần tới",
  );
  const send = (action: Action) => {
    ref.current?.close();
    act(action);
  };
  const principal = money(BANK_TERMS.principal);
  return (
    <>
      <button
        className="bank-trigger"
        type="button"
        disabled={blocked}
        onClick={() => ref.current?.showModal()}
        aria-haspopup="dialog"
      >
        <span aria-hidden="true">🏦</span>{" "}
        {player.account === "savings"
          ? t("Épargne", "Savings", "Tiết kiệm")
          : player.account === "loan"
            ? t("Emprunt", "Loan", "Khoản vay")
            : bank}
      </button>
      {createPortal(
        <dialog
          ref={ref}
          className="market-dialog"
          onClose={() => setConfirmLoss(false)}
          aria-labelledby="bank-title"
        >
          <header>
            <Suspense fallback={null}>
              <CardArt card="Bank Dividend" />
            </Suspense>
            <div>
              <small data-urgency={urgency}>
                {player.name} · {countdown}s
              </small>
              <h2 id="bank-title">{bank}</h2>
            </div>
            <button
              type="button"
              aria-label={t("Fermer", "Close", "Đóng")}
              onClick={() => ref.current?.close()}
            >
              ×
            </button>
          </header>
          {confirmLoss ? (
            <div className="market-body">
              <strong>
                {t(
                  "Déclarer faillite ?",
                  "Declare bankruptcy?",
                  "Tuyên bố phá sản?",
                )}
              </strong>
              <p>
                {t(
                  `Vous perdez votre argent et vos propriétés (${player.properties.length}). Vous ne pourrez plus jouer cette partie.`,
                  `You will lose all cash and properties (${player.properties.length}) and cannot rejoin this match as a player.`,
                  `Bạn sẽ mất ${money(player.cash)} tiền mặt, toàn bộ nhà đất (${player.properties.length} ô) và thẻ. Bạn không thể chơi tiếp ván này.`,
                )}
              </p>
              <button
                type="button"
                className="market-option"
                onClick={() => setConfirmLoss(false)}
              >
                {t("Annuler", "Cancel", "Quay lại")}
              </button>
              <button
                type="button"
                className="market-option confirm-loss"
                disabled={blocked || countdown === 0}
                onClick={() => send({ type: "DeclareBankruptcy" })}
              >
                {t(
                  "Confirmer la faillite",
                  "Confirm bankruptcy",
                  "Xác nhận phá sản",
                )}
              </button>
            </div>
          ) : (
            <div className="market-body">
              <div className="market-total">
                {t("Solde", "Cash", "Tiền mặt")} <b>{money(player.cash)}</b>
              </div>
              {player.account ? (
                <p>
                  {due},{" "}
                  {player.account === "savings"
                    ? t("crédit", "receive", "nhận") +
                      " " +
                      money(BANK_TERMS.maturity)
                    : t("remboursement", "repay", "trả") +
                      " " +
                      money(BANK_TERMS.repayment)}
                  .
                </p>
              ) : (
                <>
                  <p>{due}</p>
                  <button
                    type="button"
                    className="market-option"
                    disabled={
                      blocked || !actions.some((a) => a.type === "Deposit")
                    }
                    onClick={() => send({ type: "Deposit" })}
                  >
                    <b>
                      {saving} · {principal}
                    </b>
                    <span>
                      {t("Recevez", "Receive", "Nhận")}{" "}
                      {money(BANK_TERMS.maturity)}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="market-option"
                    disabled={
                      blocked || !actions.some((a) => a.type === "Borrow")
                    }
                    onClick={() => send({ type: "Borrow" })}
                  >
                    <b>
                      {loan} · {principal}
                    </b>
                    <span>
                      {t("Rendez", "Repay", "Trả")}{" "}
                      {money(BANK_TERMS.repayment)}
                    </span>
                  </button>
                </>
              )}
              <small>
                {t(
                  "Un seul contrat. En cas de déficit, l’épargne est retirée sans intérêts.",
                  "One contract at a time. A deficit automatically releases savings without interest.",
                  "Mỗi lần chỉ được gửi hoặc vay. Nếu thiếu tiền trả nợ, ngân hàng tự hoàn tiền gửi gốc, không tính lãi.",
                )}
              </small>
              {actions.some((a) => a.type === "DeclareBankruptcy") && (
                <button
                  className="declare-loss"
                  type="button"
                  disabled={blocked || countdown === 0}
                  onClick={() => setConfirmLoss(true)}
                >
                  {t(
                    "Déclarer faillite",
                    "Declare bankruptcy",
                    "Tuyên bố phá sản",
                  )}
                </button>
              )}
            </div>
          )}
        </dialog>,
        document.body,
      )}
    </>
  );
}
