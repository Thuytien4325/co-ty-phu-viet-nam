// The bottom-right HUD scales independently from the chat dock.
export function reserveChatSpace(body: HTMLDivElement | null) {
  const card = body?.closest<HTMLElement>(".player-card");
  const shell = card?.closest<HTMLElement>(".game-shell");
  if (!card || !shell) return;
  const update = () => {
    const clearance =
      Math.ceil(window.innerHeight - card.getBoundingClientRect().top) + 12;
    shell.style.setProperty("--chat-clearance", `${clearance}px`);
  };
  const observer = new ResizeObserver(update);
  observer.observe(card);
  window.addEventListener("resize", update);
  update();
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", update);
    shell.style.removeProperty("--chat-clearance");
  };
}
