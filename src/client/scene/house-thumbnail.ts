import * as T from "three";
import { type Model, makeHouse } from "./house-models.js";
import { siteGeometry } from "./vietnam-sites.js";

// Use a depth buffer so balconies, eaves and pillars occlude correctly
// without opening additional WebGL contexts on mobile.
export function drawHouse(
  canvas: HTMLCanvasElement,
  model: Model,
  paint: string,
  level: number,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  const frame = ctx.createImageData(w, h),
    depth = new Float32Array(w * h).fill(-Infinity);
  const house =
    level === 4
      ? { body: siteGeometry("Hà Nội"), trim: null }
      : makeHouse(model, false, level);
  const sun = new T.Vector3(-0.42, 0.84, 0.65).normalize();
  const bounds = new T.Box3();
  const parts = [house.body, ...(house.trim ? [house.trim] : [])];
  for (const geo of parts) {
    geo.rotateY(-0.56).rotateX(0.36);
    geo.computeBoundingBox();
    if (geo.boundingBox) bounds.union(geo.boundingBox);
  }
  const center = bounds.getCenter(new T.Vector3()),
    size = bounds.getSize(new T.Vector3());
  const scale = Math.min(535, (w * 0.91) / size.x, (h * 0.88) / size.y);
  for (const geo of parts) {
    const xyz = geo.getAttribute("position"),
      rgb = geo.getAttribute("color");
    for (let i = 0; i < xyz.count; i += 3) {
      const [a, b, c] = [i, i + 1, i + 2].map((k) =>
        new T.Vector3().fromBufferAttribute(xyz, k),
      );
      const normal = new T.Vector3()
        .subVectors(b, a)
        .cross(new T.Vector3().subVectors(c, a))
        .normalize();
      if (normal.z <= 0) continue;
      const color = (
        geo === house.trim
          ? new T.Color(paint)
          : new T.Color(rgb.getX(i), rgb.getY(i), rgb.getZ(i))
      )
        .multiplyScalar(0.56 + 0.68 * Math.max(0, normal.dot(sun)))
        .getHex();
      for (const v of [a, b, c]) {
        v.x = w / 2 + (v.x - center.x) * scale;
        v.y = h * 0.5 - (v.y - center.y) * scale;
      }
      const det = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (!det) continue;
      const right = Math.max(a.x, b.x, c.x),
        bottom = Math.max(a.y, b.y, c.y);
      for (let y = Math.floor(Math.min(a.y, b.y, c.y)); y <= bottom; y++)
        for (let x = Math.floor(Math.min(a.x, b.x, c.x)); x <= right; x++) {
          const u = ((x - a.x) * (c.y - a.y) - (y - a.y) * (c.x - a.x)) / det;
          const v = ((y - a.y) * (b.x - a.x) - (x - a.x) * (b.y - a.y)) / det;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = a.z + u * (b.z - a.z) + v * (c.z - a.z),
            j = y * w + x;
          if (z <= depth[j]) continue;
          depth[j] = z;
          frame.data[4 * j] = color >> 16;
          frame.data[4 * j + 1] = (color >> 8) & 255;
          frame.data[4 * j + 2] = color & 255;
          frame.data[4 * j + 3] = 255;
        }
    }
    geo.dispose();
  }
  ctx.putImageData(frame, 0, 0);
}
