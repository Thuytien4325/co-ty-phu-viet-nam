import type { Palette } from "../board-themes.js";
// A decorative board emblem. Coordinates are local to the circular dice plaza.
export function vietnamPlaza(ctx: CanvasRenderingContext2D, palette?: Palette) {
  ctx.save();
  ctx.rotate(-Math.PI / 4);
  ctx.scale(0.01, 0.01);
  function dot(x: number, y: number, r: number, fill: string) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  dot(0, 0, 128, "#116879");
  dot(0, 0, 124, palette?.accent ?? "#ffd879");
  dot(0, 0, 120, palette?.water ?? "#87d8dc");
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = "#ddf8eb";
  ctx.lineWidth = 1.2;
  for (let y = -100; y <= 100; y += 20) {
    ctx.beginPath();
    for (let x = -120; x <= 120; x += 4) ctx.lineTo(x, y + 2 * Math.sin(x / 8));
    ctx.stroke();
  }
  ctx.restore();
  // A bronze-drum (dong son) rim: gold bands, a ring of triangles and dots.
  ctx.save();
  ctx.lineWidth = 9;
  ctx.strokeStyle = "#c98b2b";
  ctx.beginPath();
  ctx.arc(0, 0, 112, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#6b3f12";
  for (const r of [117, 107]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#6b3f12";
  for (let i = 0; i < 36; i++) {
    const a = (i * Math.PI) / 18;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(112, -4);
    ctx.lineTo(112, 4);
    ctx.lineTo(116, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 + Math.PI / 12;
    dot(Math.cos(a) * 112, Math.sin(a) * 112, 2.6, "#fff0b8");
  }
  ctx.restore();
  // Lotus flowers floating on the water.
  for (const [x, y, r] of [
    [-70, 62, 9],
    [-52, 78, 7],
    [72, 70, 8],
    [88, 52, 6],
    [-92, 8, 6],
  ]) {
    dot(x, y, r + 3, "#3f9a4a");
    dot(x, y, r, "#ff8fb8");
    dot(x, y, r * 0.4, "#ffe135");
  }
  const land = new Path2D(
    "M -93 -55 L -82 -68 -69 -63 -61 -75 -48 -70 -33 -83 -23 -73 -13 -75 -8 -64 8 -58 -6 -53 -15 -44 -24 -44 -30 -32 -22 -18 -6 -5 4 11 10 29 7 48 -2 59 -22 69 -30 82 -45 93 -54 92 -53 77 -61 68 -52 64 -44 65 -37 55 -30 54 -23 44 -20 29 -15 18 -18 6 -30 -7 -42 -20 -53 -26 -45 -30 -55 -40 -67 -38 -78 -49 -83 -44 Z",
  );
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#fff5c9";
  ctx.lineWidth = 5;
  ctx.stroke(land);
  ctx.fillStyle = palette?.land ?? "#dc3932";
  ctx.fill(land);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2,
      r = i % 2 ? 5 : 13;
    ctx.lineTo(-43 + r * Math.cos(a), -55 + r * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle = "#ffe05a";
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#104555";
  ctx.font = "900 17px system-ui";
  ctx.fillText("VIỆT NAM", 28, -87);
  for (const [name, x, y] of [
    ["Hoàng Sa", 51, -30],
    ["Trường Sa", 55, 39],
  ] as const) {
    for (const [dx, dy, r] of [
      [-11, 0, 4],
      [0, -6, 5],
      [9, 2, 3],
      [15, -5, 2],
      [-4, 4, 2],
    ]) {
      dot(x + dx, y + dy, r + 1.5, "#fff4ca");
      dot(x + dx, y + dy, r, "#d13226");
    }
    ctx.fillStyle = "#083e50";
    ctx.font = "800 12px system-ui";
    ctx.fillText(name, x, y + 21);
  }
  ctx.restore();
}
