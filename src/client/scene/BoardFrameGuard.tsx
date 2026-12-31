import { useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";

// Inspect only a completed frame at startup, round changes, resize or resume. A WebView
// can keep its context alive while returning opaque black for the whole board.
export function BoardFrameGuard({ onFailure }: { onFailure: () => void }) {
  const { gl, scene, invalidate, size } = useThree();
  useLayoutEffect(() => {
    if (!size.width || !size.height) return;
    const canvas = gl.domElement;
    const context = gl.getContext();
    const previous = scene.onAfterRender;
    const pixel = new Uint8Array(4);
    let failures = 0;
    let lostTimer: number | undefined;
    function check() {
      if (document.hidden || context.isContextLost() || gl.getRenderTarget())
        return;
      const w = context.drawingBufferWidth;
      const h = context.drawingBufferHeight;
      if (w < 32 || h < 32 || canvas.dataset.sceneReady !== "true") return;
      // A floating label or a die can still be visible over a broken board.
      let black = 0;
      for (const x of [0.4, 0.6, 0.5]) {
        context.readPixels(
          Math.floor(w * x),
          Math.floor(h / 2),
          1,
          1,
          context.RGBA,
          context.UNSIGNED_BYTE,
          pixel,
        );
        if (pixel[3] >= 250 && pixel[0] <= 3 && pixel[1] <= 3 && pixel[2] <= 3)
          black++;
        if (black === 2 || (x === 0.6 && black === 0)) break;
      }
      if (black < 2) {
        scene.onAfterRender = previous;
        return;
      }
      if (++failures < 2) invalidate();
      else {
        scene.onAfterRender = previous;
        onFailure();
      }
    }
    function resume() {
      if (document.hidden) return;
      window.clearTimeout(lostTimer);
      if (context.isContextLost()) {
        lostTimer = window.setTimeout(() => {
          if (!document.hidden && context.isContextLost()) onFailure();
        }, 1800);
        return;
      }
      failures = 0;
      scene.onAfterRender = check;
      invalidate();
    }
    canvas.addEventListener("webglcontextlost", resume);
    canvas.addEventListener("webglcontextrestored", resume);
    document.addEventListener("visibilitychange", resume);
    resume();
    return () => {
      window.clearTimeout(lostTimer);
      scene.onAfterRender = previous;
      canvas.removeEventListener("webglcontextlost", resume);
      canvas.removeEventListener("webglcontextrestored", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [gl, scene, invalidate, size.width, size.height, onFailure]);
  return null;
}
