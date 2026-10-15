// Client for the Gamerplex identity service (auth.gamerplex.com) — SIWS wallet
// login + session lookup + the unified Credits balance. Auth is NETWORK-AGNOSTIC
// (verifies an off-chain signature), so this works identically on devnet/mainnet.
//
// All calls are credentialed cross-origin (gamerplex.com → auth.gamerplex.com);
// the service returns the matching CORS + sets a `.gamerplex.com` session cookie.

import { track } from '../analytics';

const IDENTITY_URL =
  process.env.NEXT_PUBLIC_IDENTITY_URL || 'https://auth.gamerplex.com';

// Auth (email + SIWS) now lives in the SHARED core so all three apps cannot drift apart
// again — one dropped field there previously became three different bugs. Everything
// below this import is gamerplex-specific: credits, streaks, handles, referrals.
import { makeAuthClient, type AuthClient } from './auth-core';

const auth: AuthClient = makeAuthClient({ identityUrl: IDENTITY_URL });

export { isNativeApp } from './auth-core';
export type { EmailSignupResult, OtpResult, SiwsChallenge } from './auth-core';

export const emailSignup = (e: string) => auth.emailSignup(e);
export const requestEmailOtp = (e: string) => auth.requestEmailOtp(e);
export const verifyEmailOtp = (e: string, c: string) => auth.verifyEmailOtp(e, c);
export const buildSiwsMessage = auth.buildSiwsMessage;
export const requestSiwsChallenge = () => auth.requestSiwsChallenge();
export const submitSiws = (pk: string, sig: string) => auth.submitSiws(pk, sig);


export interface IdentityUser {
  id: string;
  email: string | null;
  emailVerified: boolean;
  handle: string | null;
  bio: string | null;
  walletAddress: string | null;
  handleOnChain: boolean;
  createdAt: string;
  // Which sign-in methods this account has. OPTIONAL on purpose: an
  // identity-service that predates it simply omits the field, and callers fall
  // back to the columns above rather than rendering everything as unlinked.
  linked?: { email: boolean; wallet: boolean; flipcash: boolean };
}

/** Which sign-in methods an account has, tolerant of an older identity-service. */
export function linkedMethods(u: IdentityUser): { email: boolean; wallet: boolean; flipcash: boolean } {
  if (u.linked) return u.linked;
  return {
    email: Boolean(u.email) && u.emailVerified,
    wallet: Boolean(u.walletAddress),
    // Not derivable from any other field — an older service cannot tell us, and
    // guessing "linked" would be worse than admitting we do not know.
    flipcash: false,
  };
}

/**
 * End the session. There was no way to sign out at all, which with three sign-in
 * methods means no way off an account you landed on by mistake.
 */
export async function logout(): Promise<boolean> {
  try {
    const r = await fetch(`${IDENTITY_URL}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
    });
    return r.ok;
  } catch {
    return false;
  }
}


// MUST match the server's canonical message byte-for-byte (lib/siws.ts).



// Email magic-link sign-in/up — the ecosystem-standard web2 entry point (same identity-service
// the wallet SIWS flow uses). POSTs the email; the service emails a sign-in link, and
// /verify-email issues the shared `.gamerplex.com` session. Origin-scoped server-side.


// True when the page runs inside the Gamerplex native (Expo) WebView, which sets
// this flag before the page loads. Used to show the email-OTP flow there (magic
// links don't return to the app), while normal browsers keep the magic link.

// Email OTP — the native-app sign-in. Request a 6-digit code, then verify it.
// verify is credentialed so the service sets the shared `.gamerplex.com` session
// cookie directly into this (WebView) origin — no cookie copying.


export interface SetHandleResult {
  ok: boolean;
  error?: string;         // handle_taken | verify_required | insufficient_credits | validation string | ...
  requiresCredits?: boolean; // rename is in-cooldown — resubmit with payWithCredits to confirm
  cost?: number;             // Credits the rename will cost
  cooldownEndsAt?: number;   // epoch ms when the free rename unlocks
}

// Set/rename the FREE web2 handle. Credentialed cross-origin, mirrors the
// on-chain set_handle validation. A rename within the 24h cooldown returns
// { requiresCredits, cost, cooldownEndsAt } (no charge) — call again with
// payWithCredits:true to confirm the Credits spend.
export async function setHandle(handle: string, payWithCredits = false): Promise<SetHandleResult> {
  try {
    const r = await fetch(`${IDENTITY_URL}/api/auth/set-handle`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ handle: handle.trim().toLowerCase(), payWithCredits }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      return { ok: false, error: j.error || `handle_${r.status}`, requiresCredits: j.requiresCredits, cost: j.cost, cooldownEndsAt: j.cooldownEndsAt };
    }
    track('handle_set', { paid: payWithCredits });
    return { ok: true };
  } catch {
    return { ok: false, error: 'network' };
  }
}

// Step 1 of "Lock on-chain": the server sets the promotion lock + returns the
// handle to claim on-chain. The caller then builds/signs the arcade set_handle
// ix and calls confirmPromoteHandle with the txSig.
export async function promoteHandle(): Promise<{ ok: boolean; handle?: string; wallet?: string; alreadyOnChain?: boolean; error?: string }> {
  try {
    const r = await fetch(`${IDENTITY_URL}/api/auth/promote-handle`, { method: 'POST', credentials: 'include' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: j.error || `promote_${r.status}` };
    return { ok: true, handle: j.handle, wallet: j.wallet, alreadyOnChain: j.alreadyOnChain };
  } catch {
    return { ok: false, error: 'network' };
  }
}

// Step 2 of "Lock on-chain": confirm the submitted set_handle tx so the server
// flips handleOnChain (idempotent/replay-safe).
export async function confirmPromoteHandle(txSig: string): Promise<{ ok: boolean; onChain?: boolean; error?: string }> {
  try {
    const r = await fetch(`${IDENTITY_URL}/api/auth/promote-handle/confirm`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ txSig }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: j.error || `confirm_${r.status}` };
    track('handle_promoted', {});
    return { ok: true, onChain: j.onChain };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export interface CreditsBalance {
  total: number;
  lifetimeEarned: number;
  perApp: { app: string; balance: number; lifetimeEarned: number }[];
}

// The signed-in user's OWN credit balances (cross-app total + per-app). Returns
// null when anonymous. Read-only + session-authed — no API key in the browser.
export async function getCredits(): Promise<CreditsBalance | null> {
  try {
    const r = await fetch(`${IDENTITY_URL}/api/auth/credits`, {
      credentials: 'include',
    });
    if (!r.ok) return null;
    const { credits } = await r.json();
    return credits ?? null;
  } catch {
    return null;
  }
}

export type DailyStreak =
  | { claimed: true; amount: number; streak: number }
  | { claimed: false; reason: 'already_claimed_today' | 'capped'; streak: number };

// Claim today's daily-streak Credits reward. Idempotent per UTC day (server-side),
// so it's safe to call on every load. Returns null when anonymous / failed.
export async function claimDailyStreak(): Promise<DailyStreak | null> {
  // 2026-09-20: this used to POST /api/auth/claim-daily, which returns 404 in
  // production. That route lives on the unmerged `otp-login-only` branch and the
  // own1 deploy rsyncs the WORKING TREE — so switching branches silently removed it
  // from production while this caller kept pointing at it. The daily streak has been
  // dead ever since: 27 users, 0 streaks on the current columns.
  //
  // Rebuilt on the two routes that ARE deployed:
  //   POST /api/streak/ping   -> server-authoritative streak (idempotent per UTC day,
  //                              freezes, milestones)
  //   POST /api/credits/earn  -> the 5-Credit reward, server-fixed and deduped by
  //                              refId, so calling this on every load is safe.
  try {
    const ping = await pingStreak();
    if (!ping) return null;

    const today = new Date().toISOString().slice(0, 10);
    const r = await fetch('/api/credits/earn', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'daily_streak', refId: today }),
    });
    if (!r.ok) {
      // The streak still advanced — report it without a reward rather than null,
      // so a credits hiccup does not hide the streak the user just earned.
      return { claimed: false, reason: 'already_claimed_today', streak: ping.streak };
    }
    const j = (await r.json()) as { ok?: boolean; deduped?: boolean };
    return j.deduped
      ? { claimed: false, reason: 'already_claimed_today', streak: ping.streak }
      : { claimed: true, amount: DAILY_STREAK_CREDITS, streak: ping.streak };
  } catch {
    return null;
  }
}

/** Server-fixed in identity-service's earn catalog; mirrored for the reward toast. */
export const DAILY_STREAK_CREDITS = 5;

// Call at game START: mint a proof-of-play token bound to this user+game. Hold
// the returned token until game end and pass it to awardPlay. Returns null if
// not signed in / failed (caller should just skip the credit).
export async function startPlaySession(gameId: number): Promise<string | null> {
  try {
    const r = await fetch('/api/credits/play-token', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gameId }),
    });
    if (!r.ok) return null;
    const j = await r.json();
    return typeof j.token === 'string' ? j.token : null;
  } catch {
    return null;
  }
}

// Grant the daily "you played" engagement credit at game END. SAME-ORIGIN call
// to our own server route (which holds the IDENTITY_API_KEY) — never hits
// identity-service directly from the browser. Requires the play token from
// startPlaySession (proof of play). Idempotent server-side (one credit per
// game/day). Returns the new gamerplex balance, or null if not awarded.
export async function awardPlay(gameId: number, playToken: string): Promise<number | null> {
  try {
    const r = await fetch('/api/credits/award-play', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gameId, playToken }),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const bal = typeof j.appBalance === 'number' ? j.appBalance : null;
    track('credits_earned', { category: 'play_engagement', balance_after: bal });
    return bal;
  } catch {
    return null;
  }
}

// Award Credits (web2) for a lean in-game action ("game_win" | "daily_streak"). CREDITS ONLY —
// never $GAME (R2). SAME-ORIGIN to our own route (which holds the key); capped + idempotent
// server-side. Fire-and-forget; returns the new gamerplex balance or null.
export async function earnCredits(
  action: 'game_win' | 'daily_streak',
  refId?: string,
): Promise<number | null> {
  try {
    const r = await fetch('/api/credits/earn', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, refId }),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const bal = typeof j.appBalance === 'number' ? j.appBalance : null;
    track('credits_earned', { category: action, balance_after: bal });
    return bal;
  } catch {
    return null;
  }
}

// Server-authoritative streak. Call on daily activity → increments (or silently
// consumes a freeze on a 1-day gap; resets on a bigger gap). Returns the truth to show.
export type StreakPing = { streak: number; best: number; freezes: number; milestone: number | null; froze: boolean };
export async function pingStreak(): Promise<StreakPing | null> {
  try {
    const r = await fetch('/api/streak/ping', { method: 'POST', credentials: 'include' });
    if (!r.ok) return null;
    return (await r.json()) as StreakPing;
  } catch {
    return null;
  }
}

// Spend Credits (web2) on an above-the-money-line item ("continue" | "retry"). SAME-ORIGIN to
// our own route (which holds the key + the fixed catalog, so a client can't spend an arbitrary
// amount). Returns the new app balance, or { error } — "insufficient" when the balance is too low.
export interface SpendResult {
  ok: boolean;
  appBalance?: number | null;
  error?: string;
}

export async function spendCredits(
  item: 'continue' | 'retry',
  refId?: string,
): Promise<SpendResult> {
  try {
    const r = await fetch('/api/credits/spend', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ item, refId }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: j.error || `spend_${r.status}` };
    const bal = typeof j.appBalance === 'number' ? j.appBalance : null;
    track('credits_spent', { item, balance_after: bal });
    return { ok: true, appBalance: bal };
  } catch {
    return { ok: false, error: 'network' };
  }
}

// Claim the referral reward after the referred user signs up. SAME-ORIGIN to our own
// route (which holds the key + the server-fixed amounts + the by-wallet lookup, so a
// client can never mint or name an amount). CREDITS ONLY (R2) — welcome grant to the new
// user + referral grant to the referrer. Idempotent per (referrer, referred) server-side:
// safe to call on every sign-in; a repeat is a no-op. Fire-and-forget; returns true on 2xx.
export async function claimReferral(referrer: string): Promise<boolean> {
  try {
    const r = await fetch('/api/credits/referral', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ referrer }),
    });
    if (!r.ok) {
      track('referral_result', { outcome: 'error', status: r.status });
      return false;
    }
    const j = await r.json().catch(() => ({}));
    // Emit the outcome for EVERY attempt so referral drop-off is visible — the
    // completion gate silently blocks most referrals (both sides need a full
    // profile), which is exactly what we couldn't see before.
    const outcome = j?.selfReferral
      ? 'self_referral'
      : j?.referrerFound === false
        ? 'referrer_not_found'
        : j?.referrerIncomplete
          ? 'blocked_referrer_incomplete'
          : j?.pending
            ? 'blocked_referred_incomplete'
            : j?.referrerFound
              ? 'granted'
              : 'unknown';
    track('referral_result', { outcome });
    if (outcome === 'granted') track('referral_claimed', {});
    return true;
  } catch {
    track('referral_result', { outcome: 'network_error' });
    return false;
  }
}

// "Who am I?" — returns null when anonymous (never throws on 401).
/**
 * Three outcomes, not two. "Signed out" and "we could not ask" are different
 * facts, and collapsing them is what makes an outage look like a logout: the UI
 * shows Sign in, purchased items disappear, and people try to buy again. That
 * happened for real on 2026-10-06 when auth.gamerplex.com stopped resolving.
 *
 *   in      - the server answered and there is a session
 *   out     - the server answered and there is none (the only time to sign out)
 *   offline - unreachable, timed out, or 5xx. Says NOTHING about the session.
 *
 * 4xx counts as `out` because the server did reply about this request; 5xx does
 * not, because the server is broken rather than the session being absent.
 */
export type IdentityState =
  | { status: 'in'; user: IdentityUser }
  | { status: 'out' }
  | { status: 'offline' };

export async function fetchIdentity(): Promise<IdentityState> {
  let r: Response;
  try {
    r = await fetch(`${IDENTITY_URL}/api/auth/me`, {
      credentials: 'include',
      // Without this a dead backend hangs the UI in "loading" forever, which
      // reads as broken just as much as a false logout does.
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { status: 'offline' };
  }
  if (r.status >= 500 || r.status === 0) return { status: 'offline' };
  if (!r.ok) return { status: 'out' };
  try {
    const { user } = await r.json();
    return user ? { status: 'in', user } : { status: 'out' };
  } catch {
    // A 200 we cannot parse is a broken backend, not an absent session.
    return { status: 'offline' };
  }
}

/** Back-compat for callers that only care whether there is a user. */
export async function getIdentity(): Promise<IdentityUser | null> {
  const s = await fetchIdentity();
  return s.status === 'in' ? s.user : null;
}

// $GAME balance of a wallet (same-origin API; 0 when no ATA / no wallet).
export async function getGameBalance(wallet: string | null | undefined): Promise<number> {
  if (!wallet) return 0;
  try {
    const r = await fetch(`/api/wallet/game-balance?wallet=${wallet}`);
    if (!r.ok) return 0;
    const { balance } = await r.json();
    return typeof balance === 'number' ? balance : 0;
  } catch {
    return 0;
  }
}

// Device sign-in (/link): details of the desktop app asking to sign in, shown before approving.
export interface DeviceLinkDetails {
  deviceName: string;
  os: string;
  client: string;
  clientName: string;
  city: string;
  country: string;
  createdAt: string;
  expiresAt: string;
}

export type DeviceLinkResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: 'unauthenticated' | 'not_found' | 'rate_limited' | 'offline' | 'failed' };

function deviceError(status: number): 'unauthenticated' | 'not_found' | 'rate_limited' | 'failed' {
  if (status === 401) return 'unauthenticated';
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limited';
  return 'failed';
}

export async function lookupDeviceCode(userCode: string): Promise<DeviceLinkResult<DeviceLinkDetails>> {
  try {
    const r = await fetch(`${IDENTITY_URL}/api/auth/device/lookup?user_code=${encodeURIComponent(userCode)}`, {
      credentials: 'include',
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return { ok: false, error: deviceError(r.status) };
    return { ok: true, value: (await r.json()) as DeviceLinkDetails };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

export async function decideDeviceCode(
  userCode: string,
  decision: 'approve' | 'deny',
): Promise<DeviceLinkResult<'approved' | 'denied'>> {
  try {
    const r = await fetch(`${IDENTITY_URL}/api/auth/device/approve`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user_code: userCode, decision }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return { ok: false, error: deviceError(r.status) };
    const j = await r.json();
    return { ok: true, value: j.status === 'approved' ? 'approved' : 'denied' };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

/** Where /link sends a signed-in person back to finish a browser sign-in for a desktop app. */
export const DESKTOP_AUTHORIZE_URL = `${IDENTITY_URL}/desktop/authorize`;

// Profile "Your devices": desktop sessions signed in to this account. No IP on purpose (city only).
export interface DeviceSession {
  id: string;
  deviceName: string;
  os: string;
  app: string;
  createdAt: string;
  lastSeenAt: string;
  city: string | null;
  country: string | null;
}

const DEVICE_APPS: Record<string, string> = { launcher: 'Gamerplex Launcher', 'omega-3d': 'Omega City' };

export function deviceAppName(app: string): string {
  return DEVICE_APPS[app] ?? 'Desktop app';
}

function knownPlace(v: unknown): string | null {
  return typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'unknown' ? v.trim() : null;
}

/** "City, CC" or "City", or null when the city is missing/unknown. */
export function deviceLocation(d: Pick<DeviceSession, 'city' | 'country'>): string | null {
  const city = knownPlace(d.city);
  if (!city) return null;
  const country = knownPlace(d.country);
  return country ? `${city}, ${country}` : city;
}

/** Copies only the fields we show, so lastIp never reaches UI state. */
export function toDeviceSession(raw: Record<string, unknown>): DeviceSession {
  const s = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    id: s(raw.id),
    deviceName: s(raw.deviceName) || 'Unnamed device',
    os: s(raw.os),
    app: s(raw.app),
    createdAt: s(raw.createdAt),
    lastSeenAt: s(raw.lastSeenAt),
    city: knownPlace(raw.city),
    country: knownPlace(raw.country),
  };
}

export async function listDevices(): Promise<DeviceLinkResult<DeviceSession[]>> {
  try {
    const r = await fetch(`${IDENTITY_URL}/api/auth/devices`, {
      credentials: 'include',
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return { ok: false, error: deviceError(r.status) };
    const j = (await r.json()) as { devices?: unknown };
    if (!Array.isArray(j.devices)) return { ok: false, error: 'failed' };
    return { ok: true, value: j.devices.map((d) => toDeviceSession(d as Record<string, unknown>)) };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

async function postDevices(path: string, body?: unknown): Promise<Response> {
  return fetch(`${IDENTITY_URL}/api/auth/devices/${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(10_000),
  });
}

export async function revokeDevice(id: string): Promise<DeviceLinkResult<true>> {
  try {
    const r = await postDevices('revoke', { id });
    return r.ok ? { ok: true, value: true } : { ok: false, error: deviceError(r.status) };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

export async function revokeAllDevices(): Promise<DeviceLinkResult<number>> {
  try {
    const r = await postDevices('revoke-all');
    if (!r.ok) return { ok: false, error: deviceError(r.status) };
    const j = (await r.json().catch(() => ({}))) as { revoked?: unknown };
    return { ok: true, value: typeof j.revoked === 'number' ? j.revoked : 0 };
  } catch {
    return { ok: false, error: 'offline' };
  }
}
