import { afterEach, describe, expect, it } from "vitest";
import { BOARD_SIZE, getBoard } from "../../shared/board/board.js";
import { ECONOMY, TROLL_CARDS } from "../../shared/board/economy.js";
import { DECISION_TIMING } from "../../shared/board/timing.js";
import { FINES, HUNT_ROUNDS } from "../../shared/board/wanted.js";
import {
  DEFAULT_GAME_CONFIG,
  DISASTERS,
  VIETNAM_EVENTS,
  WORLD_EVENTS,
} from "../../shared/engine/index.js";
import { setLocale } from "../i18n.js";
import { money, PALETTE } from "./board-display.js";
import { buildHelpSections } from "./help-sections.js";

const INTERNAL_TERMS = [
  "CheerBurst",
  "WorldNotice",
  "FacePhotoHead",
  "ChanceDeckSummary",
  "Signature Moments",
  "legacy",
  "Blackout Hood",
];

afterEach(() => setLocale("fr"));

describe("buildHelpSections", () => {
  it.each(["fr", "en", "vi"] as const)(
    "covers all gameplay sections in %s without internal names",
    (locale) => {
      setLocale(locale);
      const sections = buildHelpSections({
        ...DEFAULT_GAME_CONFIG,
        taiXiuTile: true,
        disasterRules: true,
        marketEvents: true,
        partyRules: true,
        vietnamEvents: true,
        huntRules: true,
        skillTargets: true,
        sellBeyondDebt: true,
        wantedMode: true,
        partyThrows: true,
        partyEffects: true,
        trollSkills: true,
      });
      const ids = sections.map((section) => section.id);
      expect(ids).toEqual([
        "boards-dice",
        "buy-build-bank",
        "reserve-selling",
        "winning",
        "skills",
        "events-vietnam",
        "disasters",
        "wanted",
        "taixiu",
        "auctions-settings",
        "pranks-spectators-lobby",
        "wardrobe",
      ]);

      const joined = sections
        .flatMap((s) => [s.title, s.summary ?? "", ...(s.items ?? [])])
        .join("\n");

      // Zero leaked internal identifiers
      for (const term of INTERNAL_TERMS) {
        expect(joined.toLowerCase()).not.toContain(term.toLowerCase());
      }

      // Constant-derived values present in all 3 languages
      expect(joined).toContain(String(BOARD_SIZE));
      expect(joined).toContain(String(getBoard("six").length));
      expect(joined).toContain(String(getBoard("eight").length));
      expect(joined).toContain(String(WORLD_EVENTS.length));
      expect(joined).toContain(String(VIETNAM_EVENTS.length));
      expect(joined).toContain(String(DISASTERS.length));
      expect(joined).toContain(String(TROLL_CARDS.momSafeRounds));
      expect(joined).toContain(String(HUNT_ROUNDS));
      expect(joined).toContain(String(PALETTE.length));
      expect(joined).toContain(money(ECONOMY.resortPrice));
      expect(joined).toContain(money(TROLL_CARDS.scaleBase));
      expect(joined).toContain(money(FINES[0]));
      expect(joined).toContain(money(FINES[FINES.length - 1]));
      // Tai Xiu bets & dice range parity across FR / EN / VI
      expect(joined).toContain(money(100_000));
      expect(joined).toContain(money(200_000));
      expect(joined).toContain("11-17");
      expect(joined).toContain("4-10");
      expect(joined).not.toContain("55%");
      expect(joined).not.toContain("55 %");
      const rulesOnly = sections
        .filter((s) => s.id === "disasters" || s.id === "skills")
        .flatMap((s) => [s.title, s.summary ?? "", ...(s.items ?? [])])
        .join("\n");
      expect(rulesOnly).not.toContain("nếu phòng bật");
      expect(rulesOnly).not.toContain("if enabled in room settings");
      expect(rulesOnly).not.toContain("si activées dans la salle");
      expect(rulesOnly).not.toContain("selon le salon");
      if (locale === "fr") expect(joined).toContain("Aucune cible");
    },
  );

  it("distinguishes old and new room rules, auction caps, Tai Xiu maps, and skill tiers", () => {
    setLocale("vi");
    const oldRoom = buildHelpSections({
      ...DEFAULT_GAME_CONFIG,
      auctionRule: "classic",
      auctions: true,
      decisionSeconds: 35,
      boardRule: "legacy",
      taiXiuTile: true,
      marketEvents: false,
      partyRules: false,
      huntRules: false,
      disasterRules: false,
      skillTargets: false,
      trollSkills: false,
      activeSkills: false,
      skillCards: false,
      sellBeyondDebt: false,
    });
    const oldIds = oldRoom.map((s) => s.id);
    expect(oldIds).not.toContain("events-vietnam");
    expect(oldIds).not.toContain("disasters");
    expect(oldIds).not.toContain("wanted");
    expect(oldIds).not.toContain("skills");
    expect(oldIds).not.toContain("taixiu");
    const classicAuctionText =
      oldRoom.find((s) => s.id === "auctions-settings")?.items?.join(" ") ?? "";
    expect(classicAuctionText).toContain("80%");
    expect(classicAuctionText).toContain("60%");
    expect(classicAuctionText).toContain("150%");
    expect(classicAuctionText).toContain("35 giây");
    expect(classicAuctionText).toContain("vẫn được tham gia");
    expect(classicAuctionText).not.toContain("110%");
    expect(classicAuctionText).not.toContain("10 giây");

    const passiveOnly = buildHelpSections({
      ...DEFAULT_GAME_CONFIG,
      trollSkills: false,
      activeSkills: false,
      skillCards: true,
      skillTargets: false,
    });
    const passiveText =
      passiveOnly.find((s) => s.id === "skills")?.items?.join(" ") ?? "";
    expect(passiveText).not.toContain("12 thẻ kỹ năng");
    expect(passiveText).not.toContain("nút Kỹ năng");

    const activeMix = buildHelpSections({
      ...DEFAULT_GAME_CONFIG,
      trollSkills: false,
      activeSkills: true,
      skillCards: true,
      skillTargets: false,
    });
    const activeText =
      activeMix.find((s) => s.id === "skills")?.items?.join(" ") ?? "";
    expect(activeText).not.toContain("12 thẻ kỹ năng");
    expect(activeText).toContain("Kỹ năng");

    const newRoom = buildHelpSections({
      ...DEFAULT_GAME_CONFIG,
      auctionRule: "quick",
      decisionSeconds: 35,
      taiXiuTile: true,
      marketEvents: true,
      partyRules: true,
      huntRules: true,
      wantedMode: true,
      disasterRules: true,
      skillTargets: true,
      trollSkills: true,
      trollScaleRule: "50-400",
    });
    const newIds = newRoom.map((s) => s.id);
    expect(newIds).toContain("events-vietnam");
    expect(newIds).toContain("disasters");
    expect(newIds).toContain("wanted");
    expect(newIds).toContain("skills");
    expect(newIds).toContain("taixiu");
    const quickAuctionText =
      newRoom.find((s) => s.id === "auctions-settings")?.items?.join(" ") ?? "";
    expect(quickAuctionText).not.toContain("80%");
    expect(quickAuctionText).toContain("60%");
    expect(quickAuctionText).toContain("110%");
    expect(quickAuctionText).toContain("10 giây");
    expect(quickAuctionText).toContain("đất vẫn chưa có chủ");
    expect(quickAuctionText).not.toContain("150%");
    expect(newRoom.find((s) => s.id === "taixiu")?.items?.join(" ")).toContain(
      "Thế giới",
    );
    expect(newRoom.find((s) => s.id === "taixiu")?.items?.join(" ")).toContain(
      "Việt Nam",
    );
    expect(newRoom.find((s) => s.id === "skills")?.items?.join(" ")).toContain(
      "tự chọn đối thủ",
    );
  });

  it("reflects enabled vs disabled room config options", () => {
    setLocale("vi");
    const offSections = buildHelpSections({
      ...DEFAULT_GAME_CONFIG,
      sellBeyondDebt: false,
      marketEvents: true,
      partyRules: true,
      vietnamEvents: false,
      huntRules: true,
      wantedMode: false,
      auctions: false,
      partyThrows: false,
      partyEffects: false,
      trollSkills: true,
    });
    const byId = new Map(offSections.map((s) => [s.id, s]));
    expect(byId.get("reserve-selling")?.items?.join(" ")).toContain(
      "dừng lại ngay khi đủ tiền trả nợ",
    );
    expect(byId.get("events-vietnam")?.title).toContain(
      String(WORLD_EVENTS.length),
    );
    expect(byId.get("events-vietnam")?.title).not.toContain(
      `+ ${VIETNAM_EVENTS.length}`,
    );
    expect(byId.has("wanted")).toBe(false);
    expect(byId.get("auctions-settings")?.items?.join(" ")).toContain(
      "đất vẫn chưa có chủ",
    );
    expect(byId.get("pranks-spectators-lobby")?.items?.join(" ")).toContain(
      "đang tắt",
    );

    const onSections = buildHelpSections({
      ...DEFAULT_GAME_CONFIG,
      sellBeyondDebt: true,
      marketEvents: true,
      partyRules: true,
      vietnamEvents: true,
      huntRules: true,
      wantedMode: true,
      disasterRules: true,
      skillTargets: true,
      trollSkills: true,
      partyCooldown: 5,
      partyFrequency: 5,
    });
    const onById = new Map(onSections.map((s) => [s.id, s]));
    expect(onById.get("reserve-selling")?.items?.join(" ")).toContain(
      "vẫn có thể bán tiếp",
    );
    expect(onById.get("events-vietnam")?.summary).toContain("5-7");
    expect(onById.get("disasters")?.summary).toContain("tự phục hồi");
    expect(onById.get("skills")?.items?.join(" ")).toContain("tự chọn đối thủ");
    expect(onById.get("pranks-spectators-lobby")?.items?.join(" ")).toContain(
      "5 giây",
    );
  });

  it("hides disasters without marketEvents and uses DECISION_TIMING.choice as fallback", () => {
    setLocale("vi");
    const sections = buildHelpSections({
      ...DEFAULT_GAME_CONFIG,
      marketEvents: false,
      disasterRules: true,
      auctionRule: "classic",
      decisionSeconds: undefined,
    });
    expect(sections.map((s) => s.id)).not.toContain("disasters");
    const classicAuctionText =
      sections.find((s) => s.id === "auctions-settings")?.items?.join(" ") ??
      "";
    expect(classicAuctionText).toContain(
      `${DECISION_TIMING.choice / 1_000} giây`,
    );
    expect(classicAuctionText).not.toContain("30 giây");
  });
});
