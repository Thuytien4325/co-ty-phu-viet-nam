import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { Seat } from "../../shared/engine/index.js";
import type { LobbyState } from "../../shared/protocol/index.js";
import { useLocale } from "../i18n.js";
import {
  clearCustomGlb,
  copyPortrait,
  getGlbDisplayName,
  setCustomGlbFile,
  setSeatGlbId,
  useCustomGlbInfo,
  useGlbCatalog,
  useSeatGlbId,
  validateCustomGlbFile,
} from "../scene/glb-registry.js";
import { PALETTE, PLAYER_COLORS } from "./board-display.js";
import {
  Portrait,
  PreviewErrorBoundary,
  proceduralCharacterNames,
  setFacePhoto,
  useCharacter,
  useFacePhoto,
} from "./Characters.js";
import "./PlayerAvatar.css";
import { SkillCardArt } from "./SkillCardArt.js";
import { skillDetail, skillName, skillRestLabel } from "./skill-cards.js";

const ModelStage = lazy(() => import("../scene/ModelStage.js"));

function revokeStagedUrl(url: string | null) {
  if (!url) return;
  try {
    URL.revokeObjectURL(url);
  } catch {}
}

type LocalizedCopy = readonly [string, string, string];

type SkillCardSpec = {
  cd: number;
  scaled: boolean;
  name: LocalizedCopy;
  detail: LocalizedCopy;
  how: LocalizedCopy;
};

const SKILL_CARD_TABLE = `
4|1|Voisin emprunteur|Borrowing Neighbor|Mượn muối|Prend 30k (15k-120k selon la table) à l'adversaire de votre choix.|Take 30k (15k-120k as the table grows) from an opponent you pick.|Lấy 30k của một đối thủ do bạn chọn (không phải trả lại).|Base 30k, ajustée de 15k à 120k selon le patrimoine moyen de la table.|Starts at 30k base and automatically adjusts between 15k and 120k.|Mức lấy tự điều chỉnh từ 15k đến 120k theo độ giàu của cả bàn.
6|1|Mariage de l'ex|Ex's Wedding|Đám cưới người yêu cũ|Chaque adversaire doit vous offrir 20k.|Each opponent must gift you 20k.|Mỗi đối thủ phải mừng bạn 20k.|Base 20k par joueur, ajustée entre 10k et 80k selon la richesse de la table.|Each opponent gifts 10k-80k depending on how rich the table is.|Mỗi người mừng từ 10k đến 80k tùy độ giàu trung bình của bàn.
5|1|Faux jackpot|Fake Jackpot|Trúng số (giả)|Pile ou face 50/50 : recevez 80k ou perdez 40k.|50/50 chance: gain 80k or lose 40k.|May rủi 50/50: bạn nhận 80k hoặc mất 40k.|Gain entre 40k et 320k ou perte entre 20k et 160k selon la table.|Win 40k-320k or lose 20k-160k automatically scaled to the match.|Nhận 40k-320k hoặc mất 20k-160k tùy độ giàu hiện tại của bàn.
5|1|Colis COD piégé|COD Prank|Shipper bom hàng|L'adversaire avec le plus de cash verse 40k à la banque.|The opponent with the most cash pays 40k to the bank.|Đối thủ nhiều tiền mặt nhất phải nộp 40k cho ngân hàng.|Cible toujours le plus riche en cash (20k-160k selon la table).|Always hits the richest cash opponent for 20k-160k.|Luôn trừ đối thủ nhiều tiền mặt nhất từ 20k đến 160k.
5|1|Offrande aux esprits|Ghost Offering|Cúng cô hồn|Partagez 30k aux adversaires. Prochain loyer réduit de moitié (max 60k).|Share 30k with opponents. Next rent is halved (max 60k off).|Bạn chia 30k cho các đối thủ. Lần trả thuê kế tiếp được giảm một nửa.|Partage 15k-120k et réduit le prochain loyer de 50% (plafond 30k-240k).|Share 15k-120k total; your next rent is 50% off (up to 30k-240k off).|Chia 15k-120k cho mọi người; lần thuê sau giảm 50%, tối đa 30k-240k.
5|0|Course égarée|Lost Grab Ride|Grab đi lạc|Le joueur choisi perd 2 cases au prochain lancer (min 1 case).|The player you pick loses 2 steps on their next roll (min 1 step).|Người bạn chọn bị bớt 2 bước ở lượt tới (luôn đi ít nhất 1 bước).|Réduit son prochain total de dés de 2 pas.|Subtracts 2 from their next dice movement total.|Trừ 2 bước vào tổng điểm xúc xắc lượt kế tiếp của họ.
7|0|Sandales échangées|Wrong Slippers|Đổi dép nhầm|Échangez votre position avec celle de l'adversaire de votre choix.|Swap your board position with an opponent you pick.|Đổi chỗ đứng của bạn với một đối thủ do bạn chọn.|Permute immédiatement les cases des deux joueurs.|Immediately swaps tiles between you and that opponent.|Hoán đổi ngay vị trí hiện tại trên bàn cờ giữa hai người.
6|0|Karaoké du quartier|Neighborhood Karaoke|Karaoke xóm|La ville la plus haute d'un adversaire ne perçoit aucun loyer pendant 1 tour.|An opponent's highest-level city collects no rent for 1 round.|Thành phố cấp cao nhất của đối thủ không thu được tiền thuê trong 1 vòng.|Aucun loyer n'est payé sur cette ville jusqu'au tour suivant.|Anyone landing on that city pays 0 rent for 1 round.|Tạm khóa thu tiền thuê tại thành phố đó đến hết vòng kế tiếp.
6|1|Contrefaçon|Fake Goods|Hàng giả|Le prochain achat ou construction du joueur choisi coûte +25% (max 80k).|Next buy or build by the player you pick costs +25% (max 80k).|Lần mua đất hoặc xây nhà kế tiếp của người bạn chọn đắt thêm 25%.|Surcharge de 25% plafonnée entre 40k et 320k selon la table.|Adds +25% surcharge, capped between 40k and 320k as the match progresses.|Phụ thu thêm 25% chi phí, tối đa từ 40k đến 320k tùy độ giàu bàn.
10|0|Maman appelle à table|Mom Calls for Dinner|Mẹ gọi về ăn cơm|Le joueur choisi perd un tour.|The player you pick loses one turn.|Người bạn chọn mất một lượt.|Saute son prochain lancer, puis ne peut plus être visé pendant 4 tours.|Skips their next dice roll, then cannot be picked again for 4 rounds.|Bỏ qua hoàn toàn lượt gieo kế tiếp, sau đó 4 vòng không ai gọi về được nữa.
6|0|Vol de talent|Copy Vibe|Xin vía|Utilisez immédiatement la carte d'un adversaire au hasard.|Immediately use the card of a random opponent.|Dùng ngay thẻ kỹ năng của một đối thủ ngẫu nhiên.|Copie et déclenche la carte selon la richesse actuelle de la table.|Copies and triggers their card using current table amounts.|Sao chép và kích hoạt ngay thẻ đó với mức tiền hiện tại của bàn.
9|0|Faux pauvre|Play Poor|Giả nghèo|Lors du prochain loyer à payer, vous ne payez que 30%.|On your next rent payment, you only pay 30%.|Lần trả tiền thuê kế tiếp, bạn chỉ trả 30%.|Montant arrondi à l'entier supérieur, sans plafond fixe.|Rounded up to the nearest integer, with no fixed cap.|Làm tròn lên số nguyên, áp dụng cho mọi mức tiền thuê.
`.trim();

const SKILL_CARDS: readonly SkillCardSpec[] = SKILL_CARD_TABLE.split("\n").map(
  (line) => {
    const [
      cdRaw = "0",
      scaledRaw = "0",
      nameFr = "",
      nameEn = "",
      nameVi = "",
      detailFr = "",
      detailEn = "",
      detailVi = "",
      howFr = "",
      howEn = "",
      howVi = "",
    ] = line.split("|");
    return {
      cd: Number(cdRaw),
      scaled: scaledRaw === "1",
      name: [nameFr, nameEn, nameVi],
      detail: [detailFr, detailEn, detailVi],
      how: [howFr, howEn, howVi],
    };
  },
);

export function ChooseLookDialog({
  extended,
  seats,
  seat,
  value,
  disabled,
  isDeviceSeat,
  save,
  onClose,
}: {
  seats: LobbyState["seats"];
  seat: Seat;
  value: number;
  disabled: boolean;
  extended: boolean;
  isDeviceSeat?: boolean;
  save: (
    seat: Seat,
    value: number,
    color: number,
    skill: number,
    glbId?: string | null,
  ) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const closedRef = useRef(false);
  const [draft, setDraft] = useState(value);
  const draftLook = useCharacter(seat, draft);
  const currentSeat = seats.find((s) => s.seat === seat);
  const current = currentSeat?.color ?? seat;
  const [color, setColor] = useState<number>(current);
  const currentGlb = currentSeat?.glbId ?? null;
  const [glbId, setGlbId] = useState<string | null>(currentGlb);
  const [stagedCustom, setStagedCustom] = useState<{
    file: File;
    url: string;
    name: string;
    size: number;
  } | null>(null);
  const [clearStoredCustom, setClearStoredCustom] = useState(false);
  const stagedUrlRef = useRef<string | null>(null);
  function resetStaged() {
    revokeStagedUrl(stagedUrlRef.current);
    stagedUrlRef.current = null;
    setStagedCustom(null);
    setClearStoredCustom(false);
  }
  useEffect(() => {
    if (isDeviceSeat) return;
    revokeStagedUrl(stagedUrlRef.current);
    stagedUrlRef.current = null;
    setStagedCustom(null);
    setClearStoredCustom(false);
  }, [isDeviceSeat]);
  function handleClose() {
    // Ignore a queued close event from StrictMode's cleanup after remounting.
    if (closedRef.current || ref.current?.open) return;
    closedRef.current = true;
    resetStaged();
    onClose();
  }
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!el.open) el.showModal();
    return () => {
      revokeStagedUrl(stagedUrlRef.current);
      stagedUrlRef.current = null;
      if (el.open) el.close();
    };
  }, []);
  function stageCustomFile(file: File) {
    if (!isDeviceSeat) return;
    revokeStagedUrl(stagedUrlRef.current);
    const url = URL.createObjectURL(file);
    stagedUrlRef.current = url;
    setStagedCustom({ file, url, name: file.name, size: file.size });
    setClearStoredCustom(false);
    setGlbId(null);
  }
  function clearCustomChoice() {
    if (!isDeviceSeat) return;
    revokeStagedUrl(stagedUrlRef.current);
    stagedUrlRef.current = null;
    setStagedCustom(null);
    setClearStoredCustom(true);
  }
  const owner = (i: number) =>
    seats.find(
      (s) => s.control && s.seat !== seat && (s.color ?? s.seat) === i,
    );
  const labels = [
    t("Rouge", "Red", "Đỏ"),
    t("Bleu", "Blue", "Xanh dương"),
    t("Violet", "Purple", "Tím"),
    t("Vert", "Green", "Xanh lá"),
    t("Orange", "Orange", "Cam"),
    t("Rose", "Pink", "Hồng"),
    t("Sarcelle", "Teal", "Xanh cổ vịt"),
    t("Taupe", "Taupe", "Nâu xám"),
    t("Or", "Gold", "Vàng"),
    t("Indigo", "Indigo", "Chàm"),
    t("Olive", "Olive", "Xanh ô liu"),
    t("Brique", "Brick", "Đỏ gạch"),
  ];
  const selected = seats.find((s) => s.seat === seat)?.skill ?? 0;
  const [skill, setSkill] = useState(selected);
  const [cards, setCards] = useState(false);
  const title = t("Cartes de talent", "Skill cards", "Thẻ kỹ năng");
  const cd = (n: number, scaled = false) =>
    scaled
      ? t(
          `Repos ${n} tours · selon richesse`,
          `${n}-round CD · scales with table`,
          `Hồi ${n} vòng · tăng theo độ giàu bàn`,
        )
      : t(`Repos ${n} tours`, `${n}-round CD`, `Hồi ${n} vòng`);
  const skills: readonly [string, string, string, string][] = [
    ...SKILL_CARDS.map((card): [string, string, string, string] => [
      t(...card.name),
      cd(card.cd, card.scaled),
      t(...card.detail),
      t(...card.how),
    ]),
    ...(extended
      ? [12, 13, 14].map((id): [string, string, string, string] => [
          skillName(id),
          skillRestLabel(id),
          skillDetail(id, 100, true),
          t(
            "La cible est protégée de ces trois cartes pendant 2 tours.",
            "Target is safe from all three new cards for 2 rounds.",
            "Người vừa bị nhắm được bảo vệ khỏi cả 3 thẻ mới trong vòng này và vòng sau.",
          ),
        ])
      : []),
  ];
  return (
    <dialog
      className="look-dialog"
      ref={ref}
      onClose={handleClose}
      aria-label={t("Personnage", "Character", "Nhân vật")}
    >
      <div className="customize-tabs">
        <button
          type="button"
          aria-pressed={!cards}
          onClick={() => setCards(false)}
        >
          {t("Personnage", "Character", "Nhân vật & màu")}
        </button>
        <button
          type="button"
          aria-pressed={cards}
          onClick={() => setCards(true)}
        >
          {title}
        </button>
      </div>
      {cards ? (
        <section className="skill-cards">
          <h3>
            {t("Cartes de talent", "Troll Skill Cards", "Thẻ kỹ năng troll")}
          </h3>
          <p>
            {t(
              "Cliquez sur la carte à votre tour, avant de lancer les dés. Après usage, attendez les tours de repos.",
              "Press the card on your turn before rolling dice. After use, wait the cooldown rounds to reuse.",
              "Bấm thẻ trong lượt của bạn, trước khi gieo xúc xắc. Dùng xong phải chờ đủ số vòng mới dùng lại được.",
            )}
          </p>
          <p>
            {t(
              "Les montants s'ajustent automatiquement selon la richesse du plateau : de moitié (x0,5) au début jusqu'à 4 fois (x4) quand la table est riche.",
              "Card cash amounts adjust automatically to the table's wealth: from half (x0.5) early on up to 4x when players build up.",
              "Số tiền trên thẻ tự động điều chỉnh theo độ giàu của cả bàn: từ một nửa (x0,5) khi bàn ít tiền đến tối đa gấp 4 lần (x4) khi mọi người xây nhiều nhà.",
            )}
          </p>
          {skills.map(([name, kindTag, detail, how], i) => (
            <button
              key={name}
              type="button"
              className="skill-card-item"
              aria-pressed={skill === i}
              onClick={() => setSkill(i)}
            >
              <SkillCardArt index={i} />
              <div className="skill-card-copy">
                <div className="skill-card-head">
                  <b>
                    {skill === i ? "✓ " : ""}
                    {name}
                  </b>
                  <em className="skill-kind-tag">{kindTag}</em>
                </div>
                <span className="skill-card-detail">{detail}</span>
                <small className="skill-card-how">{how}</small>
              </div>
            </button>
          ))}
          <p>
            {t(
              "Maximum 70 k par passage.",
              "Up to 70 k per crossing.",
              "Tối đa 70.000 mỗi lần qua Xuất phát.",
            )}
          </p>
        </section>
      ) : (
        <>
          <PreviewErrorBoundary
            resetKey={`${seat}:${glbId ?? ""}:${isDeviceSeat && stagedCustom ? stagedCustom.url : ""}`}
            fallback={
              <Portrait
                seat={seat}
                glbId={glbId}
                allowCustom={Boolean(isDeviceSeat)}
                previewColor={PALETTE[color]}
                {...draftLook}
              />
            }
          >
            <WardrobeEditor
              seat={seat}
              value={draft}
              onChange={setDraft}
              previewColor={PALETTE[color]}
              glbId={glbId}
              onGlbChange={setGlbId}
              allowCustom={Boolean(isDeviceSeat)}
              stagedCustomGlb={isDeviceSeat ? stagedCustom : null}
              hideStoredCustomGlb={isDeviceSeat ? clearStoredCustom : false}
              onStageCustomGlb={isDeviceSeat ? stageCustomFile : undefined}
              onClearCustomGlb={isDeviceSeat ? clearCustomChoice : undefined}
            />
          </PreviewErrorBoundary>
          <fieldset className="ownership-colors">
            <legend>
              {t("Couleur", "Property color", "Màu sở hữu")} · {labels[color]}
            </legend>
            {PALETTE.map((hex, i) => {
              const taken = owner(i);
              const label = labels[i] + (taken ? ` · ${taken.name}` : "");
              return (
                <button
                  key={hex}
                  type="button"
                  title={label}
                  aria-label={label}
                  aria-pressed={color === i}
                  disabled={!!taken}
                  style={{ backgroundColor: hex }}
                  onClick={() => setColor(i)}
                >
                  {taken ? "×" : color === i ? "✓" : ""}
                </button>
              );
            })}
          </fieldset>
        </>
      )}
      {owner(color) && (
        <p role="alert">
          {t("Couleur prise", "Color taken", "Màu đã có người chọn")} ·{" "}
          {owner(color)?.name}
        </p>
      )}
      <footer>
        <button
          type="button"
          onClick={() => {
            if (ref.current?.open) {
              ref.current.close();
            } else {
              handleClose();
            }
          }}
        >
          {t("Annuler", "Cancel", "Hủy")}
        </button>
        <button
          className="button primary"
          type="button"
          disabled={disabled || !!owner(color)}
          onClick={() => {
            if (isDeviceSeat && stagedCustom) {
              copyPortrait(
                stagedCustom.url,
                setCustomGlbFile(seat, stagedCustom.file),
              );
              setSeatGlbId(seat, null);
              save(seat, draft, color, skill, null);
            } else if (isDeviceSeat && clearStoredCustom) {
              clearCustomGlb(seat);
              setSeatGlbId(seat, glbId);
              save(seat, draft, color, skill, glbId);
            } else {
              if (isDeviceSeat) setSeatGlbId(seat, glbId);
              save(seat, draft, color, skill, glbId);
            }
            if (ref.current?.open) {
              ref.current.close();
            } else {
              handleClose();
            }
          }}
        >
          {t("Choisir", "Select", "Chọn")}
        </button>
      </footer>
    </dialog>
  );
}

async function cropFacePhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const size = 192;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas context");
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL("image/jpeg", 0.78);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function WardrobeEditor({
  seat,
  value,
  onChange,
  previewColor,
  glbId,
  onGlbChange,
  allowCustom,
  stagedCustomGlb,
  hideStoredCustomGlb,
  onStageCustomGlb,
  onClearCustomGlb,
}: {
  seat: Seat;
  value: number;
  onChange: (value: number) => void;
  previewColor?: string;
  glbId?: string | null;
  onGlbChange?: (glbId: string | null) => void;
  allowCustom?: boolean;
  stagedCustomGlb?: { url: string; name: string; size: number } | null;
  hideStoredCustomGlb?: boolean;
  onStageCustomGlb?: (file: File) => void;
  onClearCustomGlb?: () => void;
}) {
  const { locale, t } = useLocale();
  const [angle, setAngle] = useState(-20);
  const dragX = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const glbFileInputRef = useRef<HTMLInputElement>(null);
  const [glbError, setGlbError] = useState<string | null>(null);
  const [facePhotoError, setFacePhotoError] = useState<string | null>(null);
  const facePhoto = useFacePhoto(seat);
  const catalog = useGlbCatalog();
  const activeGlbId = useSeatGlbId(seat, glbId);
  const effectiveAllowCustom = allowCustom ?? glbId === undefined;
  const storedCustomGlb = useCustomGlbInfo(seat);
  const rawStoredCustom =
    effectiveAllowCustom && !hideStoredCustomGlb && !activeGlbId
      ? storedCustomGlb
      : null;
  const effectiveStagedCustomGlb = effectiveAllowCustom
    ? (stagedCustomGlb ?? null)
    : null;
  const isStagedMode = effectiveAllowCustom && onStageCustomGlb !== undefined;
  const customGlb = effectiveAllowCustom
    ? (effectiveStagedCustomGlb ?? rawStoredCustom)
    : null;
  useEffect(() => {
    if (!effectiveAllowCustom) {
      setGlbError(null);
    }
  }, [effectiveAllowCustom]);
  const look = useCharacter(seat, value);
  const { kind, hat, mood, outfit, tone, hair } = look;
  const badgeColor = previewColor ?? PLAYER_COLORS[seat];
  const stageFallback = (
    <Portrait
      seat={seat}
      glbId={activeGlbId}
      allowCustom={
        effectiveAllowCustom &&
        !hideStoredCustomGlb &&
        !effectiveStagedCustomGlb
      }
      previewColor={badgeColor}
      {...look}
    />
  );
  function clearGlbSelection() {
    setGlbError(null);
    if (effectiveAllowCustom) {
      if (isStagedMode) {
        onClearCustomGlb?.();
      } else {
        clearCustomGlb(seat);
      }
    }
    if (onGlbChange) {
      onGlbChange(null);
    } else {
      setSeatGlbId(seat, null);
    }
  }
  function selectGlbEntry(id: string) {
    setGlbError(null);
    if (effectiveAllowCustom) {
      if (isStagedMode) {
        onClearCustomGlb?.();
      } else {
        clearCustomGlb(seat);
      }
    }
    if (onGlbChange) {
      onGlbChange(id);
    } else {
      setSeatGlbId(seat, id);
    }
  }
  const rows = [
    [
      t("Personnage", "Character", "Nhân vật"),
      proceduralCharacterNames(t),
      kind,
      1,
    ],
    [
      t("Chapeau", "Headwear", "Phụ kiện"),
      [
        t("Aucun", "None", "Không mũ"),
        t("Nón lá", "Nón lá", "Nón lá"),
        t("Couronne", "Crown", "Vương miện"),
        t("Bonnet", "Beanie", "Mũ len"),
        t("Bandeau", "Bandana", "Băng đô"),
        t("Aviateur", "Aviator", "Kính ngầu"),
      ],
      hat,
      11,
    ],
    [
      t("Coiffure", "Hairstyle", "Kiểu tóc"),
      [
        t("Défaut", "Default", "Mặc định"),
        t("Court", "Short", "Tóc ngắn"),
        t("Blanc hérissé", "White Spikes", "Tóc Gojo"),
        t("Flamme", "Orange Spikes", "Tóc gai cam"),
        t("Couettes", "Twin-tails", "Tóc 2 chùm"),
        t("Brume", "Mist Long", "Tóc Muichiro"),
        t("Frieren", "Frieren Twin-tails", "Tóc Frieren"),
      ],
      hair,
      10692,
    ],
    [
      t("Tenue", "Outfit", "Trang phục"),
      [
        t("Classique", "Classic", "Mặc định"),
        t("Blouson", "Jacket", "Áo khoác"),
        t("Marin", "Sailor", "Thủy thủ"),
        t("Costume", "Tycoon Suit", "Vest Tỷ Phú"),
        t("Áo dài", "Áo dài", "Áo dài"),
        t("Armure", "Cyber Armor", "Giáp công nghệ"),
        t("Jujutsu", "Jujutsu", "Chú Thuật"),
        t("Pourfendeur", "Slayer", "Diệt Quỷ"),
        t("Mage", "Mage", "Pháp Sư"),
      ],
      outfit,
      198,
    ],
    [
      t("Teint", "Skin tone", "Màu da"),
      [
        t("Défaut", "Default", "Mặc định"),
        t("Clair", "Porcelain", "Trắng sứ"),
        t("Pêche", "Peach", "Tự nhiên"),
        t("Miel", "Honey", "Mật ong"),
        t("Caramel", "Warm Tan", "Nâu ấm"),
        t("Jade", "Mint", "Ngọc bích"),
      ],
      tone,
      1782,
    ],
    [
      t("Expression", "Expression", "Biểu cảm"),
      [
        t("Sourire", "Smile", "Mỉm cười"),
        t("Clin d’œil", "Wink", "Nháy mắt"),
        t("Rire", "Laugh", "Cười tít mắt"),
      ],
      mood,
      66,
    ],
  ] as const;
  return (
    <div className="style-body">
      <div className="style-stage-col">
        <div
          className="style-face"
          style={{
            background: `radial-gradient(circle at 50% 35%, #fffaf0 0%, ${badgeColor}24 100%)`,
            borderColor: `${badgeColor}66`,
          }}
          onPointerDown={(e) => {
            dragX.current = e.clientX;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (dragX.current === null) return;
            const delta = e.clientX - dragX.current;
            dragX.current = e.clientX;
            setAngle((prev) => prev + delta * 0.9);
          }}
          onPointerUp={() => {
            dragX.current = null;
          }}
          onPointerCancel={() => {
            dragX.current = null;
          }}
        >
          <PreviewErrorBoundary
            resetKey={`${seat}:${customGlb?.url ?? activeGlbId ?? "procedural"}`}
            fallback={stageFallback}
          >
            <Suspense fallback={stageFallback}>
              <ModelStage
                seat={seat}
                place="Hà Nội"
                angle={angle}
                zoom={1.18}
                look={value}
                color={badgeColor}
                glbId={activeGlbId}
                allowCustom={effectiveAllowCustom}
                customGlbUrl={
                  effectiveAllowCustom
                    ? effectiveStagedCustomGlb
                      ? effectiveStagedCustomGlb.url
                      : isStagedMode || hideStoredCustomGlb
                        ? (rawStoredCustom?.url ?? null)
                        : undefined
                    : null
                }
                onGlbError={(failedUrl) => {
                  if (
                    effectiveAllowCustom &&
                    customGlb &&
                    failedUrl === customGlb.url
                  ) {
                    if (isStagedMode) {
                      onClearCustomGlb?.();
                    } else {
                      clearCustomGlb(seat);
                    }
                    setGlbError(
                      t(
                        "Impossible de charger ce fichier .glb (corrompu ou non pris en charge).",
                        "Could not load this .glb file (corrupted or unsupported).",
                        "Không thể tải file .glb này (hỏng hoặc không hỗ trợ).",
                      ),
                    );
                  }
                }}
              />
            </Suspense>
          </PreviewErrorBoundary>
          <span className="style-rotate-hint" aria-hidden="true">
            ↻ 360°
          </span>
        </div>
        <button
          type="button"
          className="shuffle-style"
          onClick={() => {
            clearGlbSelection();
            onChange(
              (look.value + 1 + Math.floor(Math.random() * 74843)) % 74844,
            );
          }}
        >
          🎲 {t("Au hasard", "Randomize", "Phối ngẫu nhiên")}
        </button>
      </div>
      <div className="wardrobe-groups">
        <div className="wardrobe-group">
          <span className="wardrobe-label">
            {t("Modèle 3D (.glb)", "3D Model (.glb)", "Mô hình 3D (.glb)")}
          </span>
          <div className="wardrobe-chips">
            <button
              type="button"
              className="wardrobe-chip"
              aria-pressed={activeGlbId === null && customGlb === null}
              onClick={clearGlbSelection}
            >
              {t(
                "Personnage normal",
                "Standard character",
                "Quay về nhân vật thường",
              )}
            </button>
            {catalog.map((entry) => {
              const selected = customGlb === null && activeGlbId === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  className="wardrobe-chip"
                  aria-pressed={selected}
                  style={
                    entry.accent && !selected
                      ? { borderColor: entry.accent }
                      : undefined
                  }
                  onClick={() => selectGlbEntry(entry.id)}
                >
                  {getGlbDisplayName(entry, locale)}
                </button>
              );
            })}
            {effectiveAllowCustom && (
              <>
                <input
                  ref={glbFileInputRef}
                  type="file"
                  accept=".glb"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file || !effectiveAllowCustom) return;
                    const validation = validateCustomGlbFile(file);
                    if (!validation.ok) {
                      setGlbError(
                        validation.reason === "extension"
                          ? t(
                              "Fichier .glb uniquement.",
                              "Please choose a .glb file.",
                              "Chỉ hỗ trợ file đuôi .glb.",
                            )
                          : t(
                              "Taille maximale 25 Mo.",
                              "File must be 25 MB or smaller.",
                              "Dung lượng tối đa 25 MB.",
                            ),
                      );
                      return;
                    }
                    setGlbError(null);
                    if (onStageCustomGlb) {
                      onStageCustomGlb(file);
                    } else {
                      const url = setCustomGlbFile(seat, file);
                      if (url) {
                        // A catalog ID takes precedence over the local file in the preview.
                        if (onGlbChange) onGlbChange(null);
                        else setSeatGlbId(seat, null);
                      } else {
                        setGlbError(
                          t(
                            "Impossible de lire ce fichier .glb.",
                            "Could not load this .glb file.",
                            "Không thể đọc file .glb này.",
                          ),
                        );
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  className="wardrobe-chip"
                  aria-pressed={customGlb !== null}
                  onClick={() => glbFileInputRef.current?.click()}
                >
                  📦{" "}
                  {t(
                    "Tester un .glb local",
                    "Try local .glb",
                    "Thử file .glb từ máy",
                  )}
                </button>
                {customGlb && (
                  <button
                    type="button"
                    className="wardrobe-chip"
                    onClick={() => {
                      setGlbError(null);
                      if (isStagedMode) {
                        onClearCustomGlb?.();
                      } else {
                        clearCustomGlb(seat);
                      }
                    }}
                  >
                    ✕ {customGlb.name}
                  </button>
                )}
              </>
            )}
          </div>
          {effectiveAllowCustom && glbError && (
            <small role="alert" style={{ color: "#b91c1c", fontWeight: 700 }}>
              {glbError}
            </small>
          )}
        </div>
        <div className="wardrobe-group">
          <span className="wardrobe-label">
            {t("Photo visage", "Custom face photo", "Ảnh mặt từ máy")}
          </span>
          <div className="wardrobe-chips">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setFacePhotoError(null);
                void cropFacePhoto(file)
                  .then((dataUrl) => {
                    setFacePhoto(seat, dataUrl);
                    clearGlbSelection();
                  })
                  .catch(() => {
                    setFacePhotoError(
                      t(
                        "Impossible de lire cette image.",
                        "Could not read this image.",
                        "Không thể đọc ảnh này.",
                      ),
                    );
                  });
              }}
            />
            <button
              type="button"
              className="wardrobe-chip"
              aria-pressed={facePhoto !== null}
              onClick={() => fileInputRef.current?.click()}
            >
              📷 {t("Choisir une photo", "Upload photo", "Chọn ảnh mặt")}
            </button>
            {facePhoto && (
              <button
                type="button"
                className="wardrobe-chip"
                onClick={() => setFacePhoto(seat, null)}
              >
                ✕ {t("Retirer", "Remove", "Xoá ảnh")}
              </button>
            )}
          </div>
          {facePhotoError && (
            <small role="alert" style={{ color: "#b91c1c", fontWeight: 700 }}>
              {facePhotoError}
            </small>
          )}
        </div>
        {rows.map(([label, options, current, weight]) => (
          <div key={label} className="wardrobe-group">
            <span className="wardrobe-label">{label}</span>
            <div className="wardrobe-chips">
              {options.map((v, i) => (
                <button
                  key={v}
                  type="button"
                  className="wardrobe-chip"
                  aria-pressed={i === current}
                  onClick={() => {
                    clearGlbSelection();
                    onChange(look.value + (i - current) * weight);
                  }}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
