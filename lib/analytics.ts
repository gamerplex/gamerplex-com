// Analytics. PostHog (ph001) was deleted 2026-09-15; events now go to
// identity-service's analytics_events table via POST /api/v1/analytics/event.
// The historical PostHog data (14,196 events) was imported there, so counts are
// continuous across the migration.
//
// Deliberately minimal — this exists to answer "how many plays per game", not to
// be a general analytics product. 96% of PostHog's 357k events were
// `arcade_leaderboard_prewarmed` cron spam, which is what justified dropping it.
// Do NOT start emitting high-volume machine events through here.

import { isTracing, noteTraceEvent, traceId } from "./trace";

const IDENTITY_URL =
  process.env.NEXT_PUBLIC_IDENTITY_URL || "https://auth.gamerplex.com";

// ── Client-side spam guard (per-event dedup) ────────────────────────────────
// Swallow the SAME event name fired again within DEDUP_MS — kills tight loops and
// accidental double-fires (e.g. a racing game_over).
const DEDUP_MS = 350;
const lastByEvent = new Map<string, number>();

// Only these reach the server. Everything else is a no-op: the table answers one
// question, and an open funnel is how the old instance filled with 343k junk rows.
//
// The flipcash_* entries were added once Flipcash became the primary way in on
// every sign-in surface: with email undeliverable it is the ONLY working path, and
// its drop-off was completely invisible — StarterPackOffer had been calling
// track() with names that this set silently discarded. Each one is a deliberate
// human action, at most a few per session, so none of them can become the kind of
// machine-generated volume that justified this list in the first place.
const ALLOWED = new Set([
  "play_started",
  "game_started",
  // Flipcash funnel: offered -> tapped out to the app -> pasted back -> failed.
  "flipcash_signin_shown",
  "flipcash_signin_submitted",
  "flipcash_signin_bad_paste",
  "flipcash_handoff_start",
  "flipcash_qr_shown",
]);

/**
 * Durable per-browser id, so "how many people played" and "did they come back" are
 * answerable at all. Without it every event is anonymous and DAU/retention cannot be
 * computed — which is the state gamerplex events were in: the client sent no
 * distinct_id, so 246 historical events had one (from the PostHog import) and every
 * NEW event had none.
 *
 * Deliberately a random UUID, not a fingerprint: no PII, no cross-site value, and a
 * user clearing site data simply becomes a new anonymous id. Never send a wallet or
 * email here — the identity service already knows those, and this table is meant to
 * answer product questions, not build profiles.
 */
const ANON_KEY = "gpx_anon_id";

function anonId(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    let id = localStorage.getItem(ANON_KEY);
    if (!id) {
      id = (crypto.randomUUID?.() ?? `a-${Date.now()}-${Math.random().toString(36).slice(2)}`);
      localStorage.setItem(ANON_KEY, id);
    }
    return id;
  } catch {
    // Private mode / blocked storage — stay anonymous rather than break the event.
    return undefined;
  }
}

export function track(event: string, properties?: Record<string, unknown>) {
  if (typeof window === "undefined") return;

  // A trace is a sequence of same-named events by definition, so it must skip the
  // per-name dedup and the allowlist. It only reaches here when the device has
  // tracing explicitly switched on, which expires by itself.
  const tracing = event === "trace" && isTracing();

  const now = Date.now();
  if (!tracing) {
    const last = lastByEvent.get(event) ?? 0;
    if (now - last < DEDUP_MS) return; // deduped — a loop firing the same event
    lastByEvent.set(event, now);
    if (!ALLOWED.has(event)) return;
  }

  // Starting a game IS daily activity — ping the streak here rather than on home-page
  // mount. Opening the landing page was the old definition, which meant a player who
  // went straight to a game and played three rounds registered nothing, while someone
  // who loaded the home page and left registered a full day.
  //
  // This is the one place every game already funnels through, so it covers all of them
  // without touching each ArcadeMode. The server is idempotent per UTC day, so firing
  // on every run is harmless; fire-and-forget so it can never delay gameplay.
  if (!tracing) {
    void fetch('/api/streak/ping', { method: 'POST', credentials: 'include', keepalive: true })
      .catch(() => {});
  }

  if (tracing) noteTraceEvent();
  const props = tracing
    ? { ...(properties ?? {}), trace: traceId(), path: window.location.pathname + window.location.search }
    : (properties ?? {});
  const game = typeof props.game === "string" ? props.game : undefined;

  try {
    // keepalive so a navigation (game start → route change) can't drop it.
    void fetch(`${IDENTITY_URL}/api/v1/analytics/event`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        event,
        game,
        app: "gamerplex",
        surface: "gamerplex-web",
        distinctId: anonId(),
        props,
      }),
    }).catch(() => {});
  } catch {
    // Analytics must never break gameplay.
  }
}

// Usage log: page views, taps on named controls, errors and load time, so every surface can be
// read daily. Separate from track(): no allowlist, but capped per page load so a loop cannot flood
// the table, and never any typed text, wallet or email (addresses in error text are masked).
const USAGE_CAP = 150;
let usageSent = 0;

export function logUsage(event: "page_view" | "ui_tap" | "ui_error" | "page_load", props: Record<string, unknown> = {}) {
  if (typeof window === "undefined" || usageSent >= USAGE_CAP) return;
  usageSent += 1;
  const m = window.location.pathname.match(/^\/play\/([a-z0-9-]+)/);
  try {
    void fetch(`${IDENTITY_URL}/api/v1/analytics/event`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        event,
        game: m ? m[1] : undefined,
        app: "gamerplex",
        surface: "gamerplex-web",
        distinctId: anonId(),
        // Automated browsers (our own checks, crawlers that run scripts) are kept out of the numbers.
        testTraffic: navigator.webdriver === true,
        // src = the tag on a shared link (?src=x-short-12), so a post's clicks can be counted.
        props: { ...props, path: window.location.pathname, src: new URLSearchParams(window.location.search).get("src") ?? undefined },
      }),
    }).catch(() => {});
  } catch {
    // Logging must never break the page.
  }
}

// Kept as a no-op: call sites still reference it, and wallet-level identity is
// deliberately NOT collected by the replacement (no per-user analytics profile).
export function identifyWallet(_walletAddress: string | null | undefined) {}
