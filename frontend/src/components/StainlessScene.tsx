import { useEffect, useState } from "react";

import "./StainlessScene.css";

function useRandomMotion(minDelay: number, maxDelay: number): boolean {
  const [isMoving, setIsMoving] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let startTimer = 0;
    let stopTimer = 0;
    const scheduleMotion = () => {
      startTimer = window.setTimeout(() => {
        setIsMoving(true);
        stopTimer = window.setTimeout(() => {
          setIsMoving(false);
          scheduleMotion();
        }, 1300);
      }, minDelay + Math.random() * (maxDelay - minDelay));
    };

    scheduleMotion();
    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(stopTimer);
    };
  }, [maxDelay, minDelay]);

  return isMoving;
}

function SteelNut({ id }: { id: string }) {
  const faceId = `steel-face-${id}`;
  const edgeId = `steel-edge-${id}`;
  return (
    <svg viewBox="0 0 120 120" role="presentation">
      <defs>
        <linearGradient id={faceId} x1="20" x2="100" y1="8" y2="108" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" />
          <stop offset=".2" stopColor="#aeb9c0" />
          <stop offset=".4" stopColor="#f8fafb" />
          <stop offset=".66" stopColor="#7e8b94" />
          <stop offset=".84" stopColor="#e9edef" />
          <stop offset="1" stopColor="#73818a" />
        </linearGradient>
        <linearGradient id={edgeId} x1="29" x2="92" y1="22" y2="95" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f8fafb" />
          <stop offset=".48" stopColor="#6d7a82" />
          <stop offset="1" stopColor="#dce2e5" />
        </linearGradient>
      </defs>
      <path d="m60 9 44 25v51l-44 25-44-25V34L60 9Zm0 35a16 16 0 1 0 0 32 16 16 0 0 0 0-32Z" fill="#75828a" fillRule="evenodd" transform="translate(0 7)" />
      <path d="m60 9 44 25v51l-44 25-44-25V34L60 9Zm0 35a16 16 0 1 0 0 32 16 16 0 0 0 0-32Z" fill={`url(#${faceId})`} fillRule="evenodd" stroke={`url(#${edgeId})`} strokeWidth="2" />
      <path d="m60 15 37 21v5L60 20 23 41v-5l37-21Z" fill="#fff" fillOpacity=".68" />
      <circle cx="60" cy="60" r="15" fill="none" stroke="#fff" strokeOpacity=".64" strokeWidth="2" />
      <path d="m19 37 4 2v38l-4-2V37Zm82 0-4 2v38l4-2V37Z" fill="#fff" fillOpacity=".28" />
    </svg>
  );
}

export default function StainlessScene({ variant }: { variant: "app" | "login" }) {
  const largeMoving = useRandomMotion(5000, 11500);
  const smallMoving = useRandomMotion(8500, 16500);

  return (
    <div className={`stainless-scene stainless-scene--${variant}`} aria-hidden="true">
      <div className={`steel-object steel-object--large${largeMoving ? " is-moving" : ""}`}>
        <SteelNut id="large" />
      </div>
      <div className={`steel-object steel-object--small${smallMoving ? " is-moving" : ""}`}>
        <SteelNut id="small" />
      </div>
    </div>
  );
}
