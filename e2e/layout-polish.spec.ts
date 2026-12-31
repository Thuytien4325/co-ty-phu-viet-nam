import { expect, type Locator, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

type Viewport = { width: number; height: number };

type Box = {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
};

async function maybeScreenshot(page: Page, name: string) {
  if (process.env.LAYOUT_SCREENSHOTS === "1") {
    await page.screenshot({ path: `/tmp/layout-check-${name}.png` });
  }
}

async function expectNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
}

async function expectContainedInViewport(
  locator: Locator,
  vp: Viewport,
  options: { allowScrollY?: boolean } = {},
) {
  const count = await locator.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const item = locator.nth(i);
    if (!(await item.isVisible())) continue;
    const box = await item.boundingBox();
    expect(
      box,
      `Expected boundingBox for ${await item.innerHTML().catch(() => "element")}`,
    ).not.toBeNull();
    if (!box) continue;
    expect(box.x).toBeGreaterThanOrEqual(-0.5);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 0.5);
    expect(box.y).toBeGreaterThanOrEqual(-0.5);
    if (!options.allowScrollY) {
      expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 0.5);
    }
  }
}

async function collectVisibleBoxes(
  inputs: Locator | readonly Locator[],
): Promise<Box[]> {
  const list = Array.isArray(inputs) ? inputs : [inputs];
  const boxes: Box[] = [];
  for (const loc of list) {
    const count = await loc.count();
    for (let i = 0; i < count; i++) {
      const item = loc.nth(i);
      if (!(await item.isVisible())) continue;
      const box = await item.boundingBox();
      if (!box || box.width <= 0 || box.height <= 0) continue;
      const label = await item.evaluate((el: Element) => {
        const tag = el.tagName.toLowerCase();
        const cls =
          typeof el.className === "string"
            ? el.className.trim().split(/\s+/).slice(0, 2).join(".")
            : "";
        const txt = (el.textContent ?? "")
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 24);
        return `${tag}${cls ? `.${cls}` : ""}${txt ? `(${txt})` : ""}`;
      });
      boxes.push({ ...box, label });
    }
  }
  return boxes;
}

function measureGap(a: Box, b: Box) {
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapY =
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  const dx = Math.max(0, -overlapX);
  const dy = Math.max(0, -overlapY);
  const gap = dx === 0 ? dy : dy === 0 ? dx : Math.hypot(dx, dy);
  return { overlapX, overlapY, gap };
}

async function expectNoOverlap(
  inputs: Locator | readonly Locator[],
  minGapPx = 0,
) {
  const boxes = await collectVisibleBoxes(inputs);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const { overlapX, overlapY, gap } = measureGap(a, b);
      expect(
        overlapX > 0.5 && overlapY > 0.5,
        `Unexpected overlap between ${a.label} and ${b.label} (${overlapX.toFixed(1)}x${overlapY.toFixed(1)})`,
      ).toBe(false);
      if (minGapPx > 0) {
        expect(
          gap,
          `Expected >= ${minGapPx}px gap between ${a.label} and ${b.label}, got ${gap.toFixed(2)}px`,
        ).toBeGreaterThanOrEqual(minGapPx - 0.5);
      }
    }
  }
}

async function switchToVietnamese(page: Page) {
  if ((await page.locator("html").getAttribute("lang")) === "vi") return;
  await page.locator(".personal-settings-trigger").click();
  const dialog = page.locator(".pause-dialog");
  await expect(dialog).toBeVisible();
  const general = dialog.getByRole("tab", {
    name: /^(Général|General|Chung)$/,
  });
  if (await general.isVisible()) await general.click();
  await dialog.getByLabel(/^(Langue|Language|Ngôn ngữ)$/).selectOption("vi");
  await page.keyboard.press("Escape");
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
}

async function verifyWelcomeScreen(page: Page, vp: Viewport) {
  await expectNoHorizontalOverflow(page);
  await expectNoOverlap(page.locator(".topbar-right button"), 4);
  await expectContainedInViewport(page.locator(".topbar-right button"), vp);

  const mapRow = page.locator(".welcome-copy > div.map-choice");
  const seatRow = page.locator(".welcome-copy > fieldset.map-choice");
  await expect(mapRow).toBeVisible();
  await expect(seatRow).toBeVisible();

  const mapBox = await mapRow.boundingBox();
  const seatBox = await seatRow.boundingBox();
  expect(mapBox).not.toBeNull();
  expect(seatBox).not.toBeNull();
  if (mapBox && seatBox) {
    expect(Math.abs(mapBox.x - seatBox.x)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(mapBox.width - seatBox.width)).toBeLessThanOrEqual(1.5);
    expect(seatBox.y - (mapBox.y + mapBox.height)).toBeGreaterThanOrEqual(6);
  }
  await expectNoOverlap(
    [mapRow.locator("button"), seatRow.locator("button")],
    6,
  );

  const nameInput = page.locator("#player-name");
  const charBtn = page.locator(".welcome-character-btn");
  await expectNoOverlap([nameInput, charBtn], 8);
  const nameBox = await nameInput.boundingBox();
  const charBox = await charBtn.boundingBox();
  expect(nameBox).not.toBeNull();
  expect(charBox).not.toBeNull();
  if (nameBox && charBox) {
    expect(
      Math.abs(nameBox.y + nameBox.height - (charBox.y + charBox.height)),
    ).toBeLessThanOrEqual(2);
  }

  await expectNoOverlap(
    [page.locator(".welcome-play"), page.locator(".join-form")],
    8,
  );

  const isDesktop = vp.width >= 1051;
  await expectContainedInViewport(page.locator(".welcome-copy"), vp, {
    allowScrollY: !isDesktop,
  });
  await expectContainedInViewport(page.locator(".welcome-quick-settings"), vp, {
    allowScrollY: !isDesktop,
  });
  await expectNoOverlap(
    page.locator(
      ".welcome-quick-settings .room-setting, .welcome-quick-settings .room-setting-bots--compact",
    ),
    8,
  );
  await expectNoOverlap(
    page.locator(".welcome-quick-settings .room-setting-pill"),
    4,
  );
  await maybeScreenshot(page, `welcome-${vp.width}x${vp.height}`);
}

async function expectWardrobeUncrowded(dialog: Locator) {
  await expectNoOverlap(
    [dialog.locator(".style-stage-col"), dialog.locator(".wardrobe-groups")],
    8,
  );
  const hasNestedScroll = await dialog
    .locator(".wardrobe-groups")
    .evaluate((el: Element) => {
      const style = getComputedStyle(el);
      return (
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        el.scrollHeight > el.clientHeight + 1
      );
    });
  expect(hasNestedScroll).toBe(false);
}

async function verifyWelcomeCharacterDialog(page: Page, vp: Viewport) {
  await page.locator(".welcome-character-btn").click();
  const dialog = page.locator("dialog.welcome-character-dialog[open]");
  await expect(dialog).toBeVisible();
  await expectContainedInViewport(dialog, vp);
  await expectNoOverlap(dialog.locator(".seat-looks button"), 4);
  await expectWardrobeUncrowded(dialog);
  await expectNoOverlap(dialog.locator(".wardrobe-chip"), 4);
  await expectContainedInViewport(
    dialog.locator(".welcome-character-footer .button"),
    vp,
  );
  await maybeScreenshot(page, `welcome-char-${vp.width}x${vp.height}`);
  await dialog.locator(".welcome-character-footer .button").click();
  await expect(dialog).toHaveCount(0);
}

/** Compact layouts float the chat trigger over the lobby, so it must not cover anything. */
async function expectChatTriggerClear(
  page: Page,
  vp: Viewport,
  extraNeighbours: readonly Locator[] = [],
) {
  if (vp.width > 1050) return;
  const chatTrigger = page.locator(".lobby-shell .room-chat .chat-trigger");
  await expect(chatTrigger).toBeVisible();
  await expectContainedInViewport(chatTrigger, vp);
  await expectNoOverlap(
    [
      chatTrigger,
      page.locator(".room-lobby-main .travel-stamp"),
      page.locator(".room-lobby-main h1"),
      page.locator(".lobby-seats"),
      ...extraNeighbours,
    ],
    4,
  );
}

async function verifyRoomLobby(page: Page, vp: Viewport) {
  await page.locator("#player-name").fill("An Khang");
  await page.locator(".welcome-play").click();
  await expect(page.locator(".room-lobby")).toBeVisible();
  await expect(page.locator(".lobby-seats .lobby-seat")).toHaveCount(4);
  await expect(
    page.locator('.lobby-connection .connection-dot[data-state="online"]'),
  ).toBeVisible({ timeout: 30_000 });

  // Enable watching if disabled so both "Link xem trận" and "Tắt xem trận" render above seats.
  const watchEnableBtn = page.locator(
    '.spectator-controls .button[aria-pressed="false"]',
  );
  if (await watchEnableBtn.isVisible()) {
    await watchEnableBtn.click();
  }
  await expect(page.locator(".spectator-controls .button")).toHaveCount(2);

  await expectNoHorizontalOverflow(page);
  await expectNoOverlap(
    [page.locator(".spectator-controls"), page.locator(".lobby-seats")],
    8,
  );
  await expectContainedInViewport(
    page.locator(".room-code-block .button"),
    vp,
    {
      allowScrollY: true,
    },
  );
  await expectNoOverlap(page.locator(".lobby-seat"), 8);

  const filledSeats = page.locator(".lobby-seat.filled");
  const seatCount = await filledSeats.count();
  expect(seatCount).toBe(4);
  for (let i = 0; i < seatCount; i++) {
    const seat = filledSeats.nth(i);
    await expectNoOverlap(
      [
        seat.locator(".player-avatar"),
        seat.locator(".seat-choice"),
        seat.locator("> strong"),
        seat.locator(".seat-status"),
      ],
      4,
    );
    await expectNoOverlap(
      [
        seat.locator(".player-avatar"),
        seat.locator(".host-label"),
        seat.locator(".seat-remove"),
        seat.locator(".seat-choice"),
      ],
      0,
    );
  }

  if (vp.width >= 1051) {
    await expectContainedInViewport(page.locator(".seat-bot-difficulty"), vp);
  }

  await expectNoOverlap(
    [
      page.locator(".room-lobby-main .welcome-play"),
      page.locator(".settings-trigger"),
    ],
    8,
  );

  await expectChatTriggerClear(page, vp, [
    page.locator(".room-code-block"),
    page.locator(".room-lobby-main .welcome-play"),
    page.locator(".settings-trigger"),
  ]);
  await maybeScreenshot(page, `lobby-${vp.width}x${vp.height}`);
}

async function verifyLobbyChooseLook(page: Page, vp: Viewport) {
  await page.locator('.lobby-seat.filled[data-seat="0"] .seat-choice').click();
  const dialog = page.locator("dialog.look-dialog[open]");
  await expect(dialog).toBeVisible();
  await expectContainedInViewport(dialog, vp);
  await expectNoOverlap(dialog.locator(".customize-tabs button"), 4);
  await expectWardrobeUncrowded(dialog);
  await expectNoOverlap(dialog.locator(".ownership-colors button"), 4);
  await expectNoOverlap(dialog.locator("footer button"), 6);
  await expectContainedInViewport(dialog.locator("footer button"), vp);
  await maybeScreenshot(page, `choose-look-${vp.width}x${vp.height}`);
  await dialog.locator("footer button").first().click();
  await expect(dialog).not.toBeVisible();
}

async function dismissMatchIntros(page: Page) {
  const rotateSkip = page.locator(".mobile-rotate-gate button.secondary");
  if (await rotateSkip.isVisible().catch(() => false)) {
    await rotateSkip.click();
  }
  const startContinue = page.locator(
    ".start-order-dialog .start-order-continue",
  );
  if (await startContinue.isVisible().catch(() => false)) {
    // The countdown can dismiss the dialog between the visibility check and click.
    await startContinue.click({ timeout: 2000 }).catch(async (error) => {
      if (await startContinue.isVisible()) throw error;
    });
  }
}

async function startMatchAndAwaitTurn(page: Page) {
  await page.locator(".room-lobby-main .welcome-play").click();
  await expect(page.locator(".game-shell")).toBeVisible();
  await expect(page.locator(".player-card")).toHaveCount(4);

  await dismissMatchIntros(page);
  // Wait for player 0's turn so Roll/Skill/Bank controls are rendered and measurable.
  await expect
    .poll(
      async () => {
        await dismissMatchIntros(page);
        return page
          .locator(".roll-button")
          .isVisible()
          .catch(() => false);
      },
      { timeout: 75_000 },
    )
    .toBe(true);
}

async function verifyInGame(page: Page, vp: Viewport) {
  await startMatchAndAwaitTurn(page);

  await expectNoHorizontalOverflow(page);
  await expectContainedInViewport(page.locator(".player-card"), vp);
  await expectNoOverlap(page.locator(".player-card"), 4);

  const topCluster: Locator[] = [
    page.locator(".match-topbar"),
    page.locator(".game-tools"),
    page.locator(".room-chat"),
  ];
  if (await page.locator(".weather-label").isVisible()) {
    topCluster.push(page.locator(".weather-label"));
  }
  await expectNoOverlap(topCluster, 4);
  await expectNoOverlap(page.locator(".game-tools .game-tool-button"), 2);

  const actionControls: Locator[] = [page.locator(".roll-button")];
  if (await page.locator(".skill-button").isVisible()) {
    actionControls.push(page.locator(".skill-button"));
  }
  if (await page.locator(".bank-trigger").isVisible()) {
    actionControls.push(page.locator(".bank-trigger"));
  }
  await expectNoOverlap(actionControls, 4);
  await expectContainedInViewport(page.locator(".contextual-action"), vp);

  const hudAndActions: Locator[] = [
    page.locator(".player-card"),
    page.locator(".contextual-action"),
  ];
  if (await page.locator(".room-chat").isVisible()) {
    hudAndActions.push(page.locator(".room-chat"));
  }
  await expectNoOverlap(hudAndActions, 4);

  // Open Reactions menu on the first opponent card.
  const reactionTrigger = page
    .locator(".reaction-avatar[popovertarget]")
    .first();
  await reactionTrigger.click();
  const reactionMenu = page.locator(".reaction-menu:popover-open");
  await expect(reactionMenu).toBeVisible();
  await expectContainedInViewport(reactionMenu, vp);
  await expectNoOverlap(reactionMenu.locator("button"), 4);
  await page.keyboard.press("Escape");
  await expect(reactionMenu).not.toBeVisible();

  // Open HelpDialog from the game tools bar.
  await page.locator('.game-tools button[aria-label="Cách chơi"]').click();
  const helpDialog = page.locator("dialog.help-dialog[open]");
  await expect(helpDialog).toBeVisible();
  await expectContainedInViewport(helpDialog, vp);
  await expectNoOverlap(
    [
      helpDialog.locator(".help-top h2"),
      helpDialog.locator(".help-top .icon-button"),
    ],
    8,
  );
  await expectNoOverlap(
    [helpDialog.locator(".help-top"), helpDialog.locator(".help-body")],
    0,
  );
  await expectContainedInViewport(
    helpDialog.locator(".help-footer .button"),
    vp,
  );
  await maybeScreenshot(page, `ingame-${vp.width}x${vp.height}`);
  await page.keyboard.press("Escape");
  await expect(helpDialog).toHaveCount(0);
}

for (const vp of [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
] as const) {
  test(`layout polish across welcome, lobby, dialogs, and match at ${vp.width}x${vp.height}`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(vp);
    await page.goto("/");
    await switchToVietnamese(page);

    await verifyWelcomeScreen(page, vp);
    await verifyWelcomeCharacterDialog(page, vp);
    await verifyRoomLobby(page, vp);
    await verifyLobbyChooseLook(page, vp);
    await verifyInGame(page, vp);
  });
}

test("6-seat room lobby grid has no overlap on desktop and mobile", async ({
  page,
}) => {
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ] as const) {
    await page.setViewportSize(vp);
    await page.goto("/");
    await switchToVietnamese(page);
    await page
      .locator(".welcome-copy > fieldset.map-choice button")
      .nth(1)
      .click();
    await page.locator("#player-name").fill("Sáu Ghế");
    await page.locator(".welcome-play").click();
    await expect(page.locator(".lobby-seats .lobby-seat")).toHaveCount(6);
    await expectNoHorizontalOverflow(page);
    await expectNoOverlap(page.locator(".lobby-seat"), 6);
    await expectContainedInViewport(page.locator(".lobby-seat"), vp, {
      allowScrollY: vp.width < 1051 || vp.height < 780,
    });
    await expectChatTriggerClear(page, vp);
    await maybeScreenshot(page, `lobby-6seat-${vp.width}x${vp.height}`);
    // Clear saved credentials before testing the next viewport.
    await page.evaluate(() => sessionStorage.clear());
  }
});

test("landscape 844x390 layout keeps welcome and match controls clean", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const vp = { width: 844, height: 390 };
  await page.setViewportSize(vp);
  await page.goto("/");
  await switchToVietnamese(page);

  await expectNoHorizontalOverflow(page);
  await expectNoOverlap(
    [
      page.locator(".welcome-copy > div.map-choice button"),
      page.locator(".welcome-copy > fieldset.map-choice button"),
    ],
    6,
  );
  await expectNoOverlap(
    [page.locator("#player-name"), page.locator(".welcome-character-btn")],
    8,
  );

  await page.locator("#player-name").fill("Ngang");
  await page.locator(".welcome-play").click();
  await expect(page.locator(".lobby-seats .lobby-seat")).toHaveCount(4);
  await startMatchAndAwaitTurn(page);

  await expectNoHorizontalOverflow(page);
  await expectContainedInViewport(page.locator(".player-card"), vp);
  await expectNoOverlap(page.locator(".player-card"), 4);
  await expectNoOverlap(
    [
      page.locator(".match-topbar"),
      page.locator(".game-tools"),
      page.locator(".room-chat"),
    ],
    4,
  );
  await expectContainedInViewport(page.locator(".contextual-action"), vp);
  await expectNoOverlap(
    [page.locator(".player-card"), page.locator(".contextual-action")],
    4,
  );

  await page.locator('.game-tools button[aria-label="Cách chơi"]').click();
  const helpDialog = page.locator("dialog.help-dialog[open]");
  await expect(helpDialog).toBeVisible();
  await expectContainedInViewport(helpDialog, vp);
  await page.keyboard.press("Escape");
  await maybeScreenshot(page, `ingame-${vp.width}x${vp.height}`);
});
