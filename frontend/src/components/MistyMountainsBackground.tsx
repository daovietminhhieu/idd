import { useEffect, useRef } from "react";

import "./MistyMountainsBackground.css";

type WorkerMessage =
  | {
      type: "init";
      width: number;
      height: number;
      animate: boolean;
      visible: boolean;
    }
  | { type: "resize"; width: number; height: number }
  | { type: "motion"; enabled: boolean }
  | { type: "visibility"; visible: boolean };

function getCanvasSize() {
  const scale = Math.min(
    1,
    480 / Math.max(window.innerWidth, 1),
    320 / Math.max(window.innerHeight, 1),
  );
  return {
    width: Math.max(1, Math.round(window.innerWidth * scale)),
    height: Math.max(1, Math.round(window.innerHeight * scale)),
  };
}

export default function MistyMountainsBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("bitmaprenderer");
    if (!canvas || !context || typeof OffscreenCanvas === "undefined") {
      console.error("OffscreenCanvas is unavailable; using the login screen fallback background.");
      return;
    }

    let worker: Worker;
    try {
      worker = new Worker(
        new URL("./MistyMountainsBackground.worker.ts", import.meta.url),
        { type: "module" },
      );
    } catch (error) {
      console.error("Unable to start the misty mountains background renderer.", error);
      return;
    }

    worker.addEventListener(
      "message",
      (event: MessageEvent<{ error?: string; image?: ImageBitmap }>) => {
        if (event.data.image) {
          context.transferFromImageBitmap(event.data.image);
        }
        if (event.data.error) {
          console.error(event.data.error);
        }
      },
    );
    worker.addEventListener("error", (event) => {
      console.error("Misty mountains background renderer failed.", event.message);
    });

    const { width, height } = getCanvasSize();
    const motionPreference = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    const message: WorkerMessage = {
      type: "init",
      width,
      height,
      animate: !motionPreference.matches,
      visible: !document.hidden,
    };
    canvas.width = width;
    canvas.height = height;
    worker.postMessage(message);

    const updateVisibility = () => {
      const visibilityMessage: WorkerMessage = {
        type: "visibility",
        visible: !document.hidden,
      };
      worker.postMessage(visibilityMessage);
    };
    const updateMotionPreference = () => {
      const motionMessage: WorkerMessage = {
        type: "motion",
        enabled: !motionPreference.matches,
      };
      worker.postMessage(motionMessage);
    };
    document.addEventListener("visibilitychange", updateVisibility);
    motionPreference.addEventListener("change", updateMotionPreference);

    const resizeObserver = new ResizeObserver(() => {
      const size = getCanvasSize();
      const resizeMessage: WorkerMessage = { type: "resize", ...size };
      worker.postMessage(resizeMessage);
    });
    resizeObserver.observe(canvas);

    return () => {
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", updateVisibility);
      motionPreference.removeEventListener("change", updateMotionPreference);
      worker.terminate();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="misty-mountains-background"
      aria-hidden="true"
    />
  );
}
