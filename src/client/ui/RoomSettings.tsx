import type { CSSProperties } from "react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { BotDifficulty } from "../../shared/engine/index.js";
import type { RoomConfig } from "../../shared/protocol/index.js";
import { useLocale } from "../i18n.js";
import { money } from "./board-display.js";
import { botDifficultyName } from "./bot-display.js";
import "./RoomSettings.css";

export type RoomSettingsProps = {
  config: RoomConfig;
  onChange: (config: RoomConfig) => void;
  disabled?: boolean;
  save?: { dirty: boolean; onSave: () => void };
};

const TOGGLES = [
  [
    "wantedMode",
    "Chasse aux primes",
    "Bounty hunt",
    "🚔 Truy nã đại gia · 3 vòng",
  ],
  ["partyThrows", "Farces", "Pranks", "Tương tác troll và khiên"],
  ["vietnamEvents", "Fêtes du Vietnam", "Vietnam events", "Sự kiện Việt Nam"],
  [
    "partyEffects",
    "Effets plein écran",
    "Fullscreen effects",
    "Hiệu ứng toàn màn hình",
  ],
  [
    "lineMonopoly",
    "Victoire par ligne complète",
    "Win with a full side",
    "Thắng khi sở hữu trọn một cạnh",
  ],
  [
    "tripleMonopoly",
    "Victoire par trois collections",
    "Win with three complete sets",
    "Thắng khi đủ ba nhóm",
  ],
  [
    "resortMonopoly",
    "Victoire par les quatre plages",
    "Win with all four beaches",
    "Thắng khi sở hữu cả bốn bãi biển",
  ],
  [
    "hotelsDirectly",
    "Hôtels directement achetables",
    "Buy hotels directly",
    "Mua thẳng khách sạn",
  ],
  [
    "extraRollOnDouble",
    "Rejouer après un double",
    "Roll again on doubles",
    "Gieo đôi được thêm lượt",
  ],
  [
    "tripleDoubleToIsland",
    "Troisième double : direction l'île",
    "Third double goes to the island",
    "Gieo đôi lần thứ ba phải ra đảo",
  ],
  [
    "botCanBuild",
    "Les bots peuvent construire",
    "Bots can build",
    "Máy có thể xây nhà",
  ],
  [
    "giftCanBankrupt",
    "Les cadeaux peuvent causer une faillite",
    "Gifts can cause bankruptcy",
    "Tặng quà có thể gây phá sản",
  ],
] as const;

function NumberSetting({
  label,
  value,
  max,
  step,
  disabled,
  onChange,
  monetary = false,
  wide = false,
  compact = false,
}: {
  label: string;
  value: number;
  max: number;
  step: number;
  disabled: boolean;
  onChange: (value: number) => void;
  monetary?: boolean;
  wide?: boolean;
  compact?: boolean;
}) {
  const { t, locale } = useLocale();
  const id = useId();
  const [draft, setDraft] = useState(String(value));
  const editing = useRef(false);
  useLayoutEffect(() => {
    if (disabled) editing.current = false;
    // Sync before the next input event; focused text belongs to the player.
    if (!editing.current) setDraft(String(value));
  }, [value, disabled]);
  const commit = (text: string) => {
    editing.current = false;
    if (disabled) return;
    const entered = Number(text);
    const next =
      text.trim() !== "" && Number.isFinite(entered)
        ? Math.max(0, Math.min(max, Math.round(entered)))
        : value;
    setDraft(String(next));
    if (next !== value) onChange(next);
  };
  return (
    <div className={`room-setting${wide ? " room-setting--wide" : ""}`}>
      <div className="room-setting-heading">
        <span className="room-setting-label">
          <label htmlFor={`${id}-range`}>{label}</label>
        </span>
        <output htmlFor={`${id}-range`}>
          {monetary ? money(value) : value}
        </output>
      </div>
      <input
        className="room-setting-range"
        id={`${id}-range`}
        type="range"
        min={0}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-describedby={compact ? undefined : `${id}-bounds`}
        aria-valuetext={new Intl.NumberFormat(
          locale === "vi" ? "vi-VN" : locale === "fr" ? "fr-CH" : "en-GB",
        ).format(value)}
        style={
          { "--setting-progress": `${(value / max) * 100}%` } as CSSProperties
        }
        onChange={(event) => {
          if (!disabled) onChange(Number(event.currentTarget.value));
        }}
      />
      {!compact && (
        <div className="room-setting-bounds" id={`${id}-bounds`}>
          <span>0</span>
          <span>{monetary ? money(max) : max}</span>
        </div>
      )}
      {!compact && (
        <label className="room-setting-precise" htmlFor={`${id}-number`}>
          {t("Valeur exacte", "Exact value", "Giá trị chính xác")}
          <input
            id={`${id}-number`}
            type="number"
            min={0}
            max={max}
            step={1}
            inputMode="numeric"
            value={draft}
            disabled={disabled}
            aria-label={t(
              `${label} : valeur exacte`,
              `${label}: exact value`,
              `${label} · giá trị chính xác`,
            )}
            onFocus={() => {
              editing.current = true;
            }}
            onBlur={(event) => commit(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
            onChange={(event) => {
              if (disabled) return;
              const nextDraft = event.currentTarget.value;
              setDraft(nextDraft);
              const next = Number(nextDraft);
              if (
                nextDraft !== "" &&
                Number.isInteger(next) &&
                next >= 0 &&
                next <= max
              )
                onChange(next);
            }}
          />
        </label>
      )}
    </div>
  );
}

function botDifficultyHelp(
  config: RoomConfig,
  difficulty: BotDifficulty,
  t: (fr: string, en: string, vi?: string) => string,
) {
  const description =
    difficulty === "easy"
      ? t(
          config.botCanBuild
            ? "Construit et rachète, mais profite moins bien de certaines occasions."
            : "Achète des terrains et rachète, mais manque certaines occasions.",
          config.botCanBuild
            ? "Builds and buys out cities, but occasionally misses opportunities."
            : "Buys land and takes buyouts, but occasionally misses opportunities.",
          config.botCanBuild
            ? "Xây nhà và mua lại thành phố nhưng đôi khi bỏ lỡ cơ hội."
            : "Mua đất và mua lại thành phố nhưng đôi khi bỏ lỡ cơ hội.",
        )
      : difficulty === "hard"
        ? t(
            "Vise les collections, bloque vos victoires et garde une réserve pour les loyers.",
            "Targets collections, blocks your wins and keeps cash for rent.",
            "Ưu tiên gom nhóm thành phố và chặn đường thắng của bạn.",
          )
        : t(
            config.botCanBuild
              ? "Construit et rachète en gardant une petite réserve d’argent."
              : "Achète des terrains nus et rachète les villes abordables.",
            config.botCanBuild
              ? "Builds and buys out while keeping a small cash reserve."
              : "Buys bare land and affordable cities.",
            config.botCanBuild
              ? "Xây nhà, mua lại và giữ một ít tiền dự phòng."
              : "Mua đất trống và thành phố vừa túi tiền.",
          );
  return [
    t(
      "Niveau utilisé pour les nouveaux bots. Cliquez sur le niveau d’un bot dans sa carte pour le changer individuellement.",
      "The level used for new bots. Click a bot’s level on its card to change it individually.",
      "Độ khó cho máy mới. Nhấn vào máy để đổi riêng.",
    ),
    description,
    !config.botCanBuild
      ? t(
          "Construction désactivée pour tous les niveaux.",
          "Building is disabled at every level.",
          "Không được xây ở bất kỳ cấp nào.",
        )
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function BotDifficultySetting({
  config,
  onChange,
  disabled = false,
  compact = false,
}: RoomSettingsProps & { compact?: boolean }) {
  const { t } = useLocale();
  const id = useId();
  const difficulty = config.botDifficulty ?? "medium";
  return (
    <fieldset
      className={`room-setting-choice room-setting-bots${compact ? " room-setting-bots--compact" : ""}`}
      aria-labelledby={`${id}-label`}
    >
      <legend>
        <span className="room-setting-label">
          <span id={`${id}-label`}>
            {t(
              "Niveau par défaut",
              "Default bot difficulty",
              "Độ khó mặc định của máy",
            )}
          </span>
        </span>
      </legend>
      <div className="room-setting-pills">
        {(["easy", "medium", "hard"] as const).map((option: BotDifficulty) => (
          <div className="room-setting-bot-option" key={option}>
            <label
              className="room-setting-pill"
              data-help-title={botDifficultyName(option)}
              data-help-message={botDifficultyHelp(config, option, t)}
              data-help-pin="false"
              tabIndex={disabled ? 0 : undefined}
            >
              <input
                type="radio"
                name={id}
                value={option}
                checked={option === difficulty}
                disabled={disabled}
                onChange={() => {
                  if (!disabled) onChange({ ...config, botDifficulty: option });
                }}
              />
              <span>{botDifficultyName(option)}</span>
            </label>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

/** Quick economy and bot choices before opening a room. */
export function WeatherSetting({
  config,
  onChange,
  disabled,
}: RoomSettingsProps) {
  const { t } = useLocale();
  const options = [
    ["clear", t("Soleil", "Sunny", "Trời nắng")],
    ["cloudy", t("Nuageux", "Cloudy", "Nhiều mây")],
    ["rain", t("Pluie", "Rain", "Mưa")],
    ["storm", t("Orage", "Storm", "Mưa bão")],
    ["snow", t("Neige", "Snow", "Tuyết rơi")],
  ] as const;
  const all = options.map(([key]) => key);
  const enabled = config.weather ?? all;
  return (
    <fieldset className="room-weather-choice" disabled={disabled}>
      <legend>{t("Météo", "Weather", "Thời tiết")}</legend>
      <div>
        {options.map(([key, text]) => (
          <label key={key}>
            <input
              type="checkbox"
              value={key}
              checked={enabled.includes(key)}
              onChange={(e) => {
                const checked = e.currentTarget.checked;
                if (!disabled)
                  onChange({
                    ...config,
                    weather: all.filter((k) =>
                      k === key ? checked : enabled.includes(k),
                    ),
                  });
              }}
            />
            {text}
          </label>
        ))}
      </div>
      <small>
        {enabled.length === 0
          ? t("Météo désactivée", "Weather off", "Đã tắt thời tiết")
          : enabled.length === 1
            ? t(
                "Fixe pour la partie",
                "Fixed for the match",
                "Giữ nguyên suốt trận",
              )
            : enabled.length === all.length
              ? t("Cycle saisonnier", "Seasonal cycle", "Tự đổi theo mùa")
              : t(
                  "Alternance tous les 2 tours",
                  "Changes every 2 rounds",
                  "Đổi giữa các loại đã bật sau mỗi 2 vòng",
                )}
      </small>
    </fieldset>
  );
}
export function QuickSettings({
  config,
  onChange,
  disabled = false,
}: RoomSettingsProps) {
  const { t } = useLocale();
  const update = (patch: Partial<RoomConfig>) => {
    if (!disabled) onChange({ ...config, ...patch });
  };
  return (
    <div className="room-settings">
      <div className="room-settings-main">
        <NumberSetting
          label={t("Capital de départ", "Starting cash", "Vốn ban đầu")}
          value={config.startingCash}
          max={10_000_000}
          step={10_000}
          disabled={disabled}
          onChange={(startingCash) => update({ startingCash })}
          monetary
          compact
        />
        <NumberSetting
          label={t("Salaire au départ", "Salary per lap", "Lương mỗi vòng")}
          value={config.startSalary}
          max={1_000_000}
          step={10_000}
          disabled={disabled}
          onChange={(startSalary) => update({ startSalary })}
          monetary
          compact
        />
        <NumberSetting
          label={t(
            "Festivals initiaux",
            "Starting festivals",
            "Lễ hội ban đầu",
          )}
          value={config.festivalCount}
          max={20}
          step={1}
          disabled={disabled}
          onChange={(festivalCount) => update({ festivalCount })}
          compact
        />
        <BotDifficultySetting
          config={config}
          onChange={onChange}
          disabled={disabled}
          compact
        />
      </div>
    </div>
  );
}

function TimeSetting({
  label,
  value,
  choices,
  min,
  max,
  suffix,
  unlimitedLabel,
  disabled,
  onChange,
}: {
  label: string;
  value: number | null;
  choices: readonly (number | null)[];
  min: number;
  max: number;
  suffix: string;
  unlimitedLabel?: string;
  disabled: boolean;
  onChange: (value: number | null) => void;
}) {
  const id = useId();
  const { t } = useLocale();
  const [draft, setDraft] = useState(String(value ?? ""));
  const editing = useRef(false);
  useLayoutEffect(() => {
    if (disabled) editing.current = false;
    if (!editing.current) setDraft(String(value ?? ""));
  }, [value, disabled]);
  const finiteMax = unlimitedLabel ? Math.max(max, value ?? max) : max;
  const sliderMax = finiteMax + (unlimitedLabel ? 1 : 0);
  const sliderValue = value ?? sliderMax;
  const commit = () => {
    editing.current = false;
    if (disabled) return;
    const entered = Math.round(Number(draft));
    const next =
      draft.trim() !== "" && Number.isSafeInteger(entered)
        ? Math.max(min, unlimitedLabel ? entered : Math.min(max, entered))
        : value;
    setDraft(String(next ?? ""));
    if (next !== value) onChange(next);
  };
  return (
    <fieldset
      className="room-setting-choice room-setting-choice--time"
      aria-labelledby={`${id}-label`}
    >
      <legend>
        <span className="room-setting-label">
          <span id={`${id}-label`}>{label}</span>
        </span>
      </legend>
      <div className="room-setting-time-row">
        <input
          className="room-setting-range"
          type="range"
          min={min}
          max={sliderMax}
          step={1}
          value={sliderValue}
          disabled={disabled}
          aria-label={label}
          aria-valuetext={
            value === null ? unlimitedLabel : `${value} ${suffix}`
          }
          style={
            {
              "--setting-progress": `${((sliderValue - min) / (sliderMax - min)) * 100}%`,
            } as CSSProperties
          }
          onChange={(event) => {
            const entered = Number(event.currentTarget.value);
            if (!disabled) onChange(entered > finiteMax ? null : entered);
          }}
        />
        <div className="room-setting-time-value">
          <input
            type="number"
            min={min}
            max={unlimitedLabel ? undefined : max}
            step={1}
            value={draft}
            placeholder={value === null ? "∞" : undefined}
            disabled={disabled}
            aria-label={t(
              `${label} : valeur exacte`,
              `${label}: exact value`,
              `${label} · giá trị chính xác`,
            )}
            onFocus={() => {
              editing.current = true;
            }}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
            onChange={(event) => {
              if (disabled) return;
              const text = event.currentTarget.value;
              setDraft(text);
              const entered = Number(text);
              if (
                text !== "" &&
                Number.isSafeInteger(entered) &&
                entered >= min &&
                (unlimitedLabel || entered <= max)
              )
                onChange(entered);
            }}
          />
          <span>{suffix}</span>
        </div>
      </div>
      <div className="room-setting-pills">
        {choices.map((option) => (
          <label className="room-setting-pill" key={option ?? "unlimited"}>
            <input
              type="radio"
              name={id}
              value={option ?? "unlimited"}
              aria-label={option === null ? unlimitedLabel : undefined}
              checked={option === value}
              disabled={disabled}
              onChange={() => {
                if (!disabled) onChange(option);
              }}
            />
            <span>
              {option === null ? (
                "∞"
              ) : (
                <>
                  {option} <span>{suffix}</span>
                </>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The caller owns the settings popup and the host's draft/save lifecycle. */
export function RoomSettings({
  config,
  onChange,
  disabled = false,
}: RoomSettingsProps) {
  const { t } = useLocale();
  const winsHeadingId = useId();
  const update = (patch: Partial<RoomConfig>) => {
    if (!disabled) onChange({ ...config, ...patch });
  };
  return (
    <div
      className="room-settings"
      data-readonly={disabled}
      data-disabled-reason={
        disabled
          ? t(
              "Seul le chef de salle peut modifier les réglages avant la partie, une fois connecté.",
              "Only the room leader can change settings before the game, while connected.",
              "Chỉ chủ phòng được đổi cài đặt.",
            )
          : undefined
      }
    >
      <div className="room-settings-main">
        <NumberSetting
          label={t("Capital de départ", "Starting cash", "Vốn ban đầu")}
          value={config.startingCash}
          max={10_000_000}
          step={10_000}
          disabled={disabled}
          onChange={(startingCash) => update({ startingCash })}
          monetary
        />
        <NumberSetting
          label={t("Salaire au départ", "Salary per lap", "Lương mỗi vòng")}
          value={config.startSalary}
          max={1_000_000}
          step={10_000}
          disabled={disabled}
          onChange={(startSalary) => update({ startSalary })}
          monetary
        />
        <NumberSetting
          label={t(
            "Festivals initiaux",
            "Starting festivals",
            "Lễ hội ban đầu",
          )}
          value={config.festivalCount}
          max={20}
          step={1}
          disabled={disabled}
          onChange={(festivalCount) => update({ festivalCount })}
          wide
        />
        <TimeSetting
          label={t("Durée de partie", "Game duration", "Thời gian ván chơi")}
          value={config.timeLimitMinutes}
          choices={[20, 60, 120, null]}
          min={15}
          max={120}
          suffix="min"
          unlimitedLabel={t(
            "Durée illimitée",
            "Unlimited duration",
            "Không giới hạn",
          )}
          disabled={disabled}
          onChange={(timeLimitMinutes) => update({ timeLimitMinutes })}
        />
        <TimeSetting
          label={t(
            "Temps de décision",
            "Decision timer",
            "Thời gian quyết định",
          )}
          value={config.decisionSeconds}
          choices={[15, 30, 45, 60]}
          min={10}
          max={60}
          suffix="s"
          disabled={disabled}
          onChange={(decisionSeconds) => {
            if (decisionSeconds !== null) update({ decisionSeconds });
          }}
        />
        <BotDifficultySetting
          config={config}
          onChange={onChange}
          disabled={disabled}
        />
      </div>
      <fieldset className="room-settings-rules">
        <legend>
          {t("Règles personnalisées", "Custom rules", "Luật tùy chỉnh")}
        </legend>
        <WeatherSetting
          config={config}
          disabled={disabled}
          onChange={onChange}
        />
        <div className="room-settings-toggles">
          {(["partyCooldown", "partyFrequency"] as const).map((k) => (
            <label className="room-setting-toggle-row" key={k}>
              {k === "partyCooldown"
                ? t("Recharge", "Cooldown", "Hồi tương tác")
                : t("Événements", "Event interval", "Tần suất sự kiện")}
              <select
                disabled={disabled}
                value={config[k] ?? 3}
                onChange={(e) =>
                  onChange({ ...config, [k]: Number(e.target.value) })
                }
              >
                {[1, 3, 5].map((n) => (
                  <option key={n} value={n}>
                    {k === "partyCooldown"
                      ? n + " s"
                      : n + "-" + (n + 2) + t(" tours", " rounds", " vòng")}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {TOGGLES.map(([key, fr, en, vi]) => (
            <div className="room-setting-toggle-row" key={key}>
              <label className="room-setting-toggle">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={config[key] ?? true}
                  onChange={(event) =>
                    update({ [key]: event.currentTarget.checked })
                  }
                />
                <span>{t(fr, en, vi)}</span>
              </label>
            </div>
          ))}
        </div>
      </fieldset>
      {config.randomnessMode === "drand" && (
        <details className="room-settings-fairness">
          <summary>
            {t("Source des dés", "Dice source", "Nguồn xúc xắc")}
          </summary>
          <p>
            {t(
              "Cette ancienne salle conserve ses dés drand : chaque lancer attend un signal public et sa signature vérifiée.",
              "This older room keeps its drand dice: each roll waits for a public beacon and a verified signature.",
              "Phòng cũ dùng drand. Mỗi lần gieo cần đợi tín hiệu công khai và xác minh chữ ký.",
            )}
          </p>
        </details>
      )}
      <section
        className="room-settings-wins"
        aria-labelledby={winsHeadingId}
        aria-live="polite"
      >
        <h3 id={winsHeadingId}>
          {t(
            "Comment gagner avec ces réglages",
            "How to win with these settings",
            "Cách thắng với luật này",
          )}
        </h3>
        <ul>
          <li>
            {t(
              "Rester le dernier joueur en jeu après la faillite de tous les autres. Zéro en espèces ne suffit pas : les propriétés peuvent couvrir une dette.",
              "Be the last player left after everyone else goes bankrupt. Zero cash alone is not bankruptcy: properties can cover a debt.",
              "Trụ lại cuối cùng khi các đối thủ phá sản.",
            )}
          </li>
          {config.resortMonopoly !== false && (
            <li>
              {t(
                "Posséder les quatre plages.",
                "Own all four beaches.",
                "Sở hữu cả bốn bãi biển.",
              )}
            </li>
          )}
          {config.lineMonopoly && (
            <li>
              {t(
                "Posséder toutes les villes et plages d’un même côté du plateau.",
                "Own every city and beach on one side of the board.",
                "Sở hữu mọi thành phố và bãi biển trên một cạnh bàn cờ.",
              )}
            </li>
          )}
          {config.tripleMonopoly && (
            <li>
              {t(
                "Posséder trois collections de pays complètes.",
                "Own three complete country sets.",
                "Sở hữu trọn ba nhóm thành phố.",
              )}
            </li>
          )}
          {config.timeLimitMinutes !== null && (
            <>
              <li>
                {t(
                  `Avoir le patrimoine le plus élevé après ${config.timeLimitMinutes} min : argent + valeur investie dans les propriétés.`,
                  `Have the highest net worth after ${config.timeLimitMinutes} min: cash + invested property value.`,
                  `Có tổng tài sản cao nhất sau ${config.timeLimitMinutes} phút, gồm tiền mặt và vốn đầu tư vào đất và công trình.`,
                )}
              </li>
              <li>
                {t(
                  `Si la limite de ${config.roundLimit} tours de table est atteinte avant, le patrimoine le plus élevé gagne.`,
                  `If the ${config.roundLimit}-round limit is reached first, highest net worth wins.`,
                  `Nếu đạt giới hạn ${config.roundLimit} vòng trước, người nhiều tài sản nhất thắng.`,
                )}
              </li>
            </>
          )}
        </ul>
        <p>
          {config.timeLimitMinutes === null
            ? t(
                "Durée illimitée : aucune limite de temps ou de tours. Seules les conditions de victoire ci-dessus terminent la partie.",
                "Unlimited duration: no time or round limit. Only the win conditions above end the game.",
                "Không giới hạn thời gian hay số vòng.",
              )
            : t(
                "À égalité de patrimoine : argent disponible, puis nombre de plages, puis ordre de jeu initial.",
                "Net-worth ties: most cash, then most beaches, then original turn order.",
                "Nếu hòa, ưu tiên tiền mặt, sau đó số bãi biển rồi thứ tự đi ban đầu.",
              )}
        </p>
      </section>
    </div>
  );
}

export default RoomSettings;
