"use client";

import { Minus, Plus, RotateCcw } from "lucide-react";
import Image from "next/image";
import { useEffect, useEffectEvent, useRef, useState, type ComponentType, type KeyboardEvent, type PointerEvent } from "react";

import { Button } from "@/components/ui/Button";

import type { Avatar3dAnimation, Avatar3dConfig, Avatar3dKit } from "./avatar3dConfig";
import { getAvatar3dBackgroundImageUrl } from "./avatar3dOptions";
import { Avatar3dViewer } from "./Avatar3dViewer";
import { changeZoomLevel, DEFAULT_AVATAR_3D_ZOOM, getZoomView, MIN_ZOOM_LEVEL, moveZoomFocus, resetZoom, turnZoom } from "./avatar3dZoom";

const BUTTON_ZOOM_FACTOR = 1.5;
const WHEEL_ZOOM_SPEED = 0.0022;
// A pinch on a trackpad arrives as a wheel with ctrlKey and small steps.
const TRACKPAD_PINCH_ZOOM_SPEED = 0.012;
const WHEEL_LINE_PIXELS = 16;
const MAX_WHEEL_STEP_PIXELS = 160;
const KEYBOARD_MOVE_SHARE = 0.15;
// A little faster than the finger, so the boots are never many drags away.
const DRAG_SPEED = 1.6;
// A drag as long as the preview is high turns the player once around.
const TURN_PER_HEIGHT = 2 * Math.PI;
const INITIAL_ASPECT = 0.7;
// Differences smaller than what the level shows.
const LEVEL_TOLERANCE = 0.01;

function ZoomButton({ label, icon: Icon, isDisabled, onClick }: Readonly<{
  label: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  isDisabled?: boolean;
  onClick: () => void;
}>) {
  return (
    <Button
      aria-label={label}
      className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-[var(--homepage-panel-divider)] bg-white/90 text-[var(--homepage-panel-text-strong)] shadow-sm enabled:hover:border-[var(--homepage-highlight-border)] enabled:hover:text-[var(--rounds-highlight-text)]"
      disabled={isDisabled}
      onClick={onClick}
      title={label}
      variant="unstyled"
    >
      <Icon className="h-4 w-4" strokeWidth={3} />
    </Button>
  );
}

type Avatar3dZoomPreviewProps = {
  animation: Avatar3dAnimation;
  clubKit?: Avatar3dKit;
  config: Avatar3dConfig;
  isCaptain?: boolean;
};

/** The avatar of the editor with zoom: buttons, wheel, pinch and keyboard. Close up, a drag up or down moves the view. */
export function Avatar3dZoomPreview({ animation, clubKit, config, isCaptain }: Readonly<Avatar3dZoomPreviewProps>) {
  const [zoom, setZoom] = useState(DEFAULT_AVATAR_3D_ZOOM);
  const [hasMovedView, setHasMovedView] = useState(false);
  const [aspect, setAspect] = useState(INITIAL_ASPECT);
  const previewRef = useRef<HTMLDivElement>(null);
  // The fingers (or the mouse button) that are down, in the order they came.
  const [pointersRef] = useState(() => ({ current: new Map<number, { x: number; y: number }>() }));
  const scene = { animation, aspect, config };
  const view = getZoomView(zoom, scene);
  const isClose = view.level > MIN_ZOOM_LEVEL;

  function zoomBy(factor: number) {
    setZoom((previousZoom) => changeZoomLevel(previousZoom, factor, scene));
  }

  function moveView(share: number) {
    setZoom((previousZoom) => moveZoomFocus(previousZoom, share, scene));
    setHasMovedView(true);
  }

  const handleWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    const pixels = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : event.deltaY * WHEEL_LINE_PIXELS;
    const step = Math.min(MAX_WHEEL_STEP_PIXELS, Math.max(-MAX_WHEEL_STEP_PIXELS, pixels));
    zoomBy(Math.exp(-step * (event.ctrlKey ? TRACKPAD_PINCH_ZOOM_SPEED : WHEEL_ZOOM_SPEED)));
  });

  const handlePinchFactor = useEffectEvent((factor: number) => {
    // On touch screens the pointers already do it.
    if (pointersRef.current.size === 0) zoomBy(factor);
  });

  // React listens to the wheel passively, so it could not stop the modal from scrolling and the browser from zooming the page.
  useEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;
    let lastGestureScale = 1;

    // Safari has its own events for the pinch, on trackpads and on touch screens.
    function handleGesture(event: Event) {
      event.preventDefault();
      const { scale } = event as Event & { scale: number };
      if (event.type === "gesturechange" && scale > 0) handlePinchFactor(scale / lastGestureScale);
      lastGestureScale = event.type === "gesturechange" && scale > 0 ? scale : 1;
    }

    const gestureTypes = ["gesturestart", "gesturechange", "gestureend"];
    const onWheel = (event: WheelEvent) => handleWheel(event);
    preview.addEventListener("wheel", onWheel, { passive: false });
    for (const type of gestureTypes) preview.addEventListener(type, handleGesture, { passive: false });
    const resizeObserver = new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.height > 0) setAspect(contentRect.width / contentRect.height);
    });
    resizeObserver.observe(preview);
    return () => {
      preview.removeEventListener("wheel", onWheel);
      for (const type of gestureTypes) preview.removeEventListener(type, handleGesture);
      resizeObserver.disconnect();
    };
  }, []);

  function handlePointerDown(event: PointerEvent) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // The browser itself ends the capture when the finger lifts or the system takes it, and always tells it: see handlePointerEnd.
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  // One finger turns the player or moves the close view, two zoom. When one of two lifts, the other goes on from where it is.
  function handlePointerMove(event: PointerEvent) {
    const pointers = pointersRef.current;
    const previousPoint = pointers.get(event.pointerId);
    if (!previousPoint) return;
    if (event.buttons === 0) {
      // The button was released where the browser could not see it.
      pointers.delete(event.pointerId);
      return;
    }
    const point = { x: event.clientX, y: event.clientY };
    const activeIds = [...pointers.keys()].slice(0, 2);
    pointers.set(event.pointerId, point);
    // A third finger, or the palm, does nothing.
    if (!activeIds.includes(event.pointerId)) return;

    if (activeIds.length === 1) {
      const horizontalShare = (point.x - previousPoint.x) / event.currentTarget.clientHeight;
      const verticalShare = (point.y - previousPoint.y) / event.currentTarget.clientHeight;
      if (isClose && verticalShare !== 0) moveView(verticalShare * DRAG_SPEED);
      setZoom((previousZoom) => turnZoom(previousZoom, -horizontalShare * TURN_PER_HEIGHT, isClose ? 0 : verticalShare * TURN_PER_HEIGHT));
      return;
    }
    const otherPoint = pointers.get(activeIds[0] === event.pointerId ? activeIds[1] : activeIds[0]);
    if (!otherPoint) return;
    const previousDistance = Math.hypot(previousPoint.x - otherPoint.x, previousPoint.y - otherPoint.y);
    const distance = Math.hypot(point.x - otherPoint.x, point.y - otherPoint.y);
    if (previousDistance > 0 && distance > 0) zoomBy(distance / previousDistance);
  }

  // Lifted, cancelled by the system or capture lost: whichever comes first, the finger is forgotten.
  function handlePointerEnd(event: PointerEvent) {
    pointersRef.current.delete(event.pointerId);
  }

  function handleKeyDown(event: KeyboardEvent) {
    const actions: Record<string, () => void> = {
      "+": () => zoomBy(BUTTON_ZOOM_FACTOR),
      "=": () => zoomBy(BUTTON_ZOOM_FACTOR),
      "-": () => zoomBy(1 / BUTTON_ZOOM_FACTOR),
      "0": () => setZoom(resetZoom),
      ...(isClose ? { ArrowUp: () => moveView(KEYBOARD_MOVE_SHARE), ArrowDown: () => moveView(-KEYBOARD_MOVE_SHARE) } : {}),
    };
    const action = actions[event.key];
    // With ctrl or command these keys belong to the zoom of the browser.
    if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    action();
  }

  return (
    <div className="relative overflow-hidden rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white touch-none" ref={previewRef}>
      <Image alt="" className="object-cover" fill sizes="360px" src={getAvatar3dBackgroundImageUrl(config)} />
      <div
        aria-label="Prévia do jogador. Use as teclas mais e menos para o zoom e as setas para subir ou descer a imagem."
        className="relative cursor-grab rounded-[18px] outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--homepage-highlight-border)]"
        onKeyDown={handleKeyDown}
        onLostPointerCapture={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        role="group"
        tabIndex={0}
      >
        <Avatar3dViewer animation={animation} className="h-[440px] w-full" clubKit={clubKit} config={config} isCaptain={isCaptain} zoom={zoom} />
      </div>
      {/* At the top it covers hair at most: lower down it would hide an eye or the boots. */}
      <div aria-label="Zoom" className="absolute right-3 top-3 flex flex-col items-center gap-1.5" role="group">
        <ZoomButton icon={RotateCcw} label="Voltar ao tamanho original" onClick={() => setZoom(resetZoom)} />
        <ZoomButton icon={Plus} isDisabled={view.level > view.maxLevel - LEVEL_TOLERANCE} label="Aproximar" onClick={() => zoomBy(BUTTON_ZOOM_FACTOR)} />
        <output className="rounded-full bg-white/90 px-1.5 text-xs font-black tabular-nums text-[var(--homepage-panel-text-strong)]">
          {view.level.toFixed(1).replace(".", ",")}x
        </output>
        <ZoomButton icon={Minus} isDisabled={!isClose} label="Afastar" onClick={() => zoomBy(1 / BUTTON_ZOOM_FACTOR)} />
      </div>
      {isClose && !hasMovedView ? (
        <p className="pointer-events-none absolute left-3 top-3 max-w-[65%] rounded-[10px] bg-white/90 px-2.5 py-1 text-xs font-bold text-[var(--homepage-panel-text-strong)]">
          Arraste para baixo ou para cima para ver outras partes
        </p>
      ) : null}
    </div>
  );
}
