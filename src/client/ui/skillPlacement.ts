// Find the free space between the left-hand seats without measuring the scene.
export function placeSkill(layer: HTMLElement) {
  const shell = layer.closest(".game-shell");
  if (!shell) return;
  const cards = shell.querySelectorAll<HTMLElement>(".player-card");
  const place = () => {
    if (window.innerWidth <= 1050) return;
    const banner = layer.querySelector<HTMLElement>(".skill-moment-banner");
    if (!banner) return;
    const occupied = Array.from(cards)
      .flatMap((card) => {
        const box = card.getBoundingClientRect();
        if (box.left > window.innerWidth / 2) return [];
        const slot = card.querySelector(".skill-slot")?.getBoundingClientRect();
        return [
          {
            top: Math.min(box.top, slot?.top ?? box.top),
            bottom: Math.max(box.bottom, slot?.bottom ?? box.bottom),
          },
        ];
      })
      .sort((a, b) => a.top - b.top);
    let start = 12,
      best = 12,
      space = 0;
    for (const box of [
      ...occupied,
      { top: window.innerHeight, bottom: window.innerHeight },
    ]) {
      if (box.top - start > space) {
        best = start;
        space = box.top - start;
      }
      start = Math.max(start, box.bottom + 12);
    }
    layer.style.setProperty(
      "--skill-top",
      Math.round(best + Math.max(0, space - banner.offsetHeight - 12) * 0.28) +
        "px",
    );
  };
  place();
  const observer = new ResizeObserver(place);
  for (const card of cards) observer.observe(card);
  window.addEventListener("resize", place);
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", place);
  };
}
