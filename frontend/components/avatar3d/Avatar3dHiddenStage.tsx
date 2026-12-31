"use client";

import { useGLTF } from "@react-three/drei";
import { Suspense, useEffect, useEffectEvent, type ReactNode } from "react";

import { Avatar3dErrorBoundary } from "./Avatar3dErrorBoundary";
import { USES_DRACO } from "./Avatar3dModel";

const TIMEOUT_MILLISECONDS = 45_000;
/** A longer time between two frames means that the browser stopped to draw. */
const LONGEST_FRAME_MILLISECONDS = 1_000;

function ModelCheck({ url }: Readonly<{ url: string }>) {
  useGLTF(url, USES_DRACO);
  return null;
}

function ForgetModel({ url }: Readonly<{ url: string }>) {
  useEffect(() => useGLTF.clear(url), [url]);
  return null;
}

/** A failed download is remembered until it is forgotten: a new try would fail again. What did not fail is kept. */
function FailureNotice({ modelUrls, onFailure }: Readonly<{ modelUrls: readonly string[]; onFailure: () => void }>) {
  const handleFailure = useEffectEvent(onFailure);

  useEffect(() => handleFailure(), []);

  return modelUrls.map((url) => (
    <Avatar3dErrorBoundary fallback={<ForgetModel url={url} />} key={url}>
      <Suspense fallback={null}>
        <ModelCheck url={url} />
      </Suspense>
    </Avatar3dErrorBoundary>
  ));
}

/**
 * Where a canvas draws without being shown, also while the screen does not show this part of the page. The size is in CSS
 * pixels. Remove it when the drawing is over: `onTimeout` is called if it stays for too long.
 */
export function Avatar3dHiddenStage({
  children,
  height,
  modelUrls,
  onFailure,
  onTimeout,
  width,
}: Readonly<{
  children: ReactNode;
  height: number;
  /** Everything that `children` download. */
  modelUrls: readonly string[];
  onFailure: () => void;
  onTimeout: () => void;
  width: number;
}>) {
  const handleTimeout = useEffectEvent(onTimeout);

  // Counts only while the browser draws: in a tab in the background it stops, and the picture has to wait too.
  useEffect(() => {
    let drawingMilliseconds = 0;
    let lastTime = performance.now();
    let request = window.requestAnimationFrame(function countTime(time) {
      drawingMilliseconds += Math.min(time - lastTime, LONGEST_FRAME_MILLISECONDS);
      lastTime = time;

      if (drawingMilliseconds > TIMEOUT_MILLISECONDS) {
        handleTimeout();
        return;
      }

      request = window.requestAnimationFrame(countTime);
    });

    return () => window.cancelAnimationFrame(request);
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed top-0 left-0 -z-10 opacity-0" style={{ height, width }}>
      <Avatar3dErrorBoundary fallback={<FailureNotice modelUrls={modelUrls} onFailure={onFailure} />}>
        {children}
      </Avatar3dErrorBoundary>
    </div>
  );
}
