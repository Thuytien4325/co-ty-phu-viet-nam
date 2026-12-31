import gsap from "gsap";
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BOARD_ZOOM, clampBoardZoom } from "../board-view.js";
import {
  BOARD_DRAG_THRESHOLD,
  type BoardOrientation,
  type BoardPan,
  CENTERED_BOARD,
  clampBoardPan,
  DEFAULT_BOARD_ORIENTATION,
  rotateBoardOrientation,
} from "./board-framing.js";

/** User gestures change only framing; game animation remains with the Director. */
export function useBoardView({
  layer,
  enabled,
  locked,
  zoom,
  requestedZoom,
  onViewZoom,
  reducedMotion,
  onZoom,
  resetKey,
  limits,
  unitsPerPixel,
  orientation,
  onOrientation,
  canStartGesture,
}: {
  layer: RefObject<HTMLElement | null>;
  enabled: boolean;
  locked: boolean;
  zoom: number;
  requestedZoom: number;
  onViewZoom: (zoom: number) => void;
  reducedMotion: boolean;
  onZoom?: (zoom: number) => void;
  resetKey?: number;
  limits: BoardPan;
  unitsPerPixel: number;
  orientation: BoardOrientation;
  onOrientation: (orientation: BoardOrientation) => void;
  canStartGesture: (x: number, y: number) => boolean;
}) {
  const [pan, setPan] = useState(CENTERED_BOARD);
  const latest = useRef({
    enabled,
    locked,
    zoom,
    onViewZoom,
    reducedMotion,
    onZoom,
    limits,
    unitsPerPixel,
    orientation,
    onOrientation,
    canStartGesture,
  });
  latest.current = {
    enabled,
    locked,
    zoom,
    onViewZoom,
    reducedMotion,
    onZoom,
    limits,
    unitsPerPixel,
    orientation,
    onOrientation,
    canStartGesture,
  };
  const effectivePan = useMemo(() => clampBoardPan(pan, limits), [pan, limits]);
  const currentPan = useRef(effectivePan);
  currentPan.current = effectivePan;
  const resetTween = useRef<gsap.core.Tween | null>(null);
  const previousResetKey = useRef(resetKey);
  const previousZoom = useRef(requestedZoom);
  const stopReset = useCallback(() => {
    resetTween.current?.kill();
    resetTween.current = null;
  }, []);
  const resetView = useCallback(() => {
    stopReset();
    previousZoom.current = BOARD_ZOOM.default;
    latest.current.onZoom?.(BOARD_ZOOM.default);
    if (latest.current.reducedMotion) {
      setPan(CENTERED_BOARD);
      latest.current.onOrientation(DEFAULT_BOARD_ORIENTATION);
      latest.current.onViewZoom(BOARD_ZOOM.default);
      return;
    }
    const view = {
      ...currentPan.current,
      ...latest.current.orientation,
      zoom: latest.current.zoom,
    };
    resetTween.current = gsap.to(view, {
      x: 0,
      y: 0,
      yaw: 0,
      pitch: 0,
      zoom: BOARD_ZOOM.default,
      duration: 0.55,
      ease: "power2.inOut",
      onUpdate: () => {
        setPan({ x: view.x, y: view.y });
        latest.current.onOrientation({ yaw: view.yaw, pitch: view.pitch });
        latest.current.onViewZoom(view.zoom);
      },
      onComplete: () => {
        resetTween.current = null;
      },
    });
  }, [stopReset]);

  // Menu reset works even while direct gestures are locked.
  useLayoutEffect(() => {
    if (previousResetKey.current !== resetKey) {
      previousResetKey.current = resetKey;
      resetView();
    } else if (previousZoom.current !== requestedZoom) {
      previousZoom.current = requestedZoom;
      stopReset();
      onViewZoom(requestedZoom);
    }
  }, [resetKey, requestedZoom, onViewZoom, resetView, stopReset]);
  useEffect(() => stopReset, [stopReset]);
  useEffect(() => {
    if (reducedMotion && resetTween.current) resetView();
  }, [reducedMotion, resetView]);
  useEffect(() => {
    setPan((value) => {
      const next = clampBoardPan(value, limits);
      return next.x === value.x && next.y === value.y ? value : next;
    });
  }, [limits]);

  useEffect(() => {
    const element = layer.current;
    if (!element) return;
    const pointers = new Map<number, BoardPan>();
    let start = CENTERED_BOARD;
    let last = CENTERED_BOARD;
    let dragged = false;
    let panGesture = false;
    // A pinch owns the whole touch sequence, including the last finger up.
    let multiTouch = false;
    let hovered = false;
    let controlHeld = false;
    let pinch: { distance: number; zoom: number } | null = null;
    const active = (allowLocked = false) =>
      latest.current.enabled &&
      (allowLocked || !latest.current.locked) &&
      !Array.from(
        document.querySelectorAll(
          "dialog[open], [role='dialog'], [role='alertdialog']",
        ),
      ).some((dialog) => dialog.getClientRects().length > 0);
    const onBoard = (event: PointerEvent | WheelEvent) =>
      event.target instanceof HTMLCanvasElement &&
      latest.current.canStartGesture(event.clientX, event.clientY);
    const changeZoom = (value: number) => {
      stopReset();
      const next = clampBoardZoom(value);
      previousZoom.current = next;
      latest.current.onViewZoom(next);
      latest.current.onZoom?.(next);
      latest.current.zoom = next;
    };
    const distance = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const capture = (pointerId: number) => {
      if (element.hasPointerCapture(pointerId)) return;
      try {
        element.setPointerCapture(pointerId);
      } catch {
        // A cancelled pointer may already have left the document.
      }
    };
    const down = (event: PointerEvent) => {
      if (pointers.size === 0) {
        dragged = false;
        multiTouch = false;
      }
      if (
        !active(event.pointerType === "touch") ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        (!(event.pointerType === "touch" && pointers.size > 0) &&
          !onBoard(event))
      )
        return;
      // A plain tile click preserves the tool focus restored after inspection.
      if (!latest.current.locked && resetTween.current)
        changeZoom(latest.current.zoom);
      event.preventDefault();
      const point = { x: event.clientX, y: event.clientY };
      pointers.set(event.pointerId, point);
      if (pointers.size === 1) {
        start = point;
        last = point;
        dragged = false;
        panGesture = event.shiftKey;
        element.dataset.boardDragging = "false";
      } else {
        multiTouch = true;
        dragged = true;
        element.dataset.boardDragging = "true";
        pinch =
          pointers.size === 2
            ? {
                distance: Math.max(1, distance()),
                zoom: latest.current.zoom,
              }
            : null;
        for (const pointerId of pointers.keys()) capture(pointerId);
      }
    };
    const move = (event: PointerEvent) => {
      if (!pointers.has(event.pointerId)) {
        hovered = onBoard(event);
        return;
      }
      if (!active(event.pointerType === "touch")) {
        pointers.clear();
        pinch = null;
        element.dataset.boardDragging = "false";
        return;
      }
      const point = { x: event.clientX, y: event.clientY };
      pointers.set(event.pointerId, point);
      if (multiTouch) {
        if (!latest.current.locked && pointers.size === 2 && pinch)
          changeZoom((pinch.zoom * distance()) / pinch.distance);
        event.preventDefault();
        return;
      }
      if (
        !dragged &&
        Math.hypot(point.x - start.x, point.y - start.y) >= BOARD_DRAG_THRESHOLD
      ) {
        if (!latest.current.locked) element.focus({ preventScroll: true });
        dragged = true;
        element.dataset.boardDragging = "true";
        capture(event.pointerId);
      }
      if (dragged && !latest.current.locked) {
        const dx = point.x - last.x;
        const dy = point.y - last.y;
        if (panGesture) {
          const { unitsPerPixel: units, limits: bounds } = latest.current;
          setPan((value) =>
            clampBoardPan(
              { x: value.x + dx * units, y: value.y - dy * units },
              bounds,
            ),
          );
        } else {
          const next = rotateBoardOrientation(
            latest.current.orientation,
            dx,
            dy,
          );
          latest.current.orientation = next;
          latest.current.onOrientation(next);
        }
        event.preventDefault();
      }
      last = point;
    };
    const up = (event: PointerEvent) => {
      // Transferring implicit canvas capture must not end an active touch.
      if (event.type === "lostpointercapture" && event.target !== element)
        return;
      if (!pointers.delete(event.pointerId)) return;
      if (element.hasPointerCapture(event.pointerId))
        element.releasePointerCapture(event.pointerId);
      pinch = null;
      if (pointers.size === 0) element.dataset.boardDragging = "false";
    };
    const click = (event: MouseEvent) => {
      if (!dragged || event.detail === 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const wheel = (event: WheelEvent) => {
      if (
        !active(true) ||
        (event.ctrlKey && controlHeld) ||
        event.metaKey ||
        event.deltaY === 0 ||
        !(event.target instanceof HTMLCanvasElement)
      )
        return;
      event.preventDefault();
      if (latest.current.locked) return;
      changeZoom(
        latest.current.zoom - Math.sign(event.deltaY) * BOARD_ZOOM.step,
      );
    };
    const keydown = (event: KeyboardEvent) => {
      controlHeld = event.ctrlKey;
      const target = event.target;
      if (
        !active() ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (target instanceof Element &&
          target.closest(
            "input, textarea, select, [contenteditable]:not([contenteditable='false'])",
          ))
      )
        return;
      const focus = document.activeElement;
      if (focus !== element && !(hovered && focus === document.body)) return;
      if (event.key === "+" || event.key === "=")
        changeZoom(latest.current.zoom + BOARD_ZOOM.step);
      else if (event.key === "-")
        changeZoom(latest.current.zoom - BOARD_ZOOM.step);
      else if (event.key === "0") {
        resetView();
      } else return;
      event.preventDefault();
    };
    // Trackpad pinch reports Ctrl+wheel without a physical Control key press.
    const keyup = (event: KeyboardEvent) => {
      controlHeld = event.ctrlKey;
    };
    const blur = () => {
      controlHeld = false;
      pointers.clear();
      pinch = null;
      element.dataset.boardDragging = "false";
    };
    const leave = () => {
      hovered = false;
    };
    element.addEventListener("pointerdown", down, true);
    element.addEventListener("pointermove", move, true);
    element.addEventListener("pointerup", up, true);
    element.addEventListener("pointercancel", up, true);
    element.addEventListener("lostpointercapture", up, true);
    element.addEventListener("click", click, true);
    element.addEventListener("wheel", wheel, { passive: false });
    element.addEventListener("pointerleave", leave);
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", blur);
    return () => {
      element.dataset.boardDragging = "false";
      element.removeEventListener("pointerdown", down, true);
      element.removeEventListener("pointermove", move, true);
      element.removeEventListener("pointerup", up, true);
      element.removeEventListener("pointercancel", up, true);
      element.removeEventListener("lostpointercapture", up, true);
      element.removeEventListener("click", click, true);
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("pointerleave", leave);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", blur);
    };
  }, [layer, resetView, stopReset]);
  return effectivePan;
}
