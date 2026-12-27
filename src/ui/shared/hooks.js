// ui/shared/hooks.js — Shared React hooks
import { useState, useEffect } from "react";

export const BP = {
  mobile:  720,
  compact: 1024,
};

// A phone turned sideways is wider than BP.mobile but only about 400px tall, so
// the wide layout leaves no room under its toolbars. Its short side still says phone.
const PHONE_SHORT_SIDE = 500;

function isPhoneScreen() {
  if (typeof window === "undefined" || !window.screen) return false;
  const shortSide = Math.min(window.screen.width, window.screen.height);
  return shortSide > 0 && shortSide < PHONE_SHORT_SIDE;
}

export function useViewport() {
  const [width, setWidth] = useState(() => {
    if (typeof document === "undefined") return 1280;
    return document.documentElement.clientWidth || 1280;
  });

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(entries => {
      const w = entries[0]?.contentRect?.width;
      if (w != null) setWidth(w);
    });
    ro.observe(document.documentElement);
    return () => ro.disconnect();
  }, []);

  const isMobile = width < BP.mobile || isPhoneScreen();
  return {
    width,
    isMobile,
    isCompact: !isMobile && width < BP.compact,
    isDesktop: !isMobile && width >= BP.compact,
  };
}

export function prefersReducedMotion() {
  try {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}
