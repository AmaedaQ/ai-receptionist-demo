import { useEffect } from "react";

/** Keeps an open page current: on a timer while it is visible, when it is returned to, and when told that something changed. */
export function useLive(refresh: () => void, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const now = () => { if (document.visibilityState === "visible") refresh(); };
    const t = setInterval(now, 20_000);
    document.addEventListener("visibilitychange", now);
    window.addEventListener("requests-changed", refresh);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", now); window.removeEventListener("requests-changed", refresh); };
  }, [refresh, on]);
}
