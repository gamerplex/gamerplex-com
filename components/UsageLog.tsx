"use client";

// Mounted once in the root layout: logs page views, taps on named controls, errors and load time.
import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { logUsage } from "../lib/analytics";

const mask = (s: string) =>
  s
    .replace(/[^\s@]+@[^\s@]+/g, "[email]")
    .replace(/@[\w.-]+/g, "@[name]")
    .replace(/[1-9A-HJ-NP-Za-km-z]{32,}/g, "[addr]")
    .replace(/(0x)?[0-9a-fA-F]{16,}/g, "[hex]")
    .replace(/\b\w{3,8}(…|\.\.\.)\w{3,8}\b/g, "[addr]")
    .slice(0, 200);

// A stable name for a control: its test id or label; visible text only for buttons and links.
function nameOf(el: Element): string | null {
  const t = el.closest("button, a, [data-testid], [role=button]");
  if (!t || t.closest("input, textarea, [contenteditable]")) return null;
  const name = t.getAttribute("data-testid") || t.getAttribute("aria-label") || (t.textContent ?? "").trim();
  return name ? mask(name).slice(0, 60) : null;
}

export default function UsageLog() {
  const pathname = usePathname();

  useEffect(() => {
    logUsage("page_view", { ref: document.referrer ? new URL(document.referrer).hostname : undefined });
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const name = e.target instanceof Element ? nameOf(e.target) : null;
      if (name) logUsage("ui_tap", { name });
    };
    const onError = (e: ErrorEvent) => logUsage("ui_error", { message: mask(e.message || "error") });
    const onReject = (e: PromiseRejectionEvent) =>
      logUsage("ui_error", { message: mask(String((e.reason as Error)?.message ?? e.reason ?? "rejection")) });
    const onLoad = () => {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      if (nav) logUsage("page_load", { ms: Math.round(nav.loadEventEnd || nav.domContentLoadedEventEnd) });
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onReject);
    if (document.readyState === "complete") setTimeout(onLoad, 0);
    else window.addEventListener("load", () => setTimeout(onLoad, 0), { once: true });
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onReject);
    };
  }, []);

  return null;
}
