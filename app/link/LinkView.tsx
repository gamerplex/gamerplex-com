"use client";

// /link: approve a desktop app's sign-in by its 8-character code, after seeing which device asked.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import EmailLoginModal from "../../components/arcade/EmailLoginModal";
import AuthPanel from "../../components/identity/AuthPanel";
import { GLASS_CSS, GREEN, PINK } from "../../components/glass";
import {
  DESKTOP_AUTHORIZE_URL,
  decideDeviceCode,
  fetchIdentity,
  lookupDeviceCode,
  type DeviceLinkDetails,
} from "../../lib/identity/client";

type Phase = "checking" | "signin" | "enter" | "details" | "approved" | "denied" | "resuming";

const ERRORS: Record<string, string> = {
  not_found: "That code is not valid or has expired. Check the code on your computer and try again.",
  rate_limited: "Too many wrong codes. Wait an hour, then try again.",
  offline: "We could not reach Gamerplex. Check your connection and try again.",
  failed: "Something went wrong. Try again.",
};

function formatCode(raw: string): string {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  return s.length > 4 ? `${s.slice(0, 4)}-${s.slice(4)}` : s;
}

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  const when = new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return mins < 1 ? `just now (${when})` : `${mins} min ago (${when})`;
}

export default function LinkView({ initialCode, resumeDesktop }: { initialCode: string; resumeDesktop: boolean }) {
  const [phase, setPhase] = useState<Phase>("checking");
  const [code, setCode] = useState(formatCode(initialCode));
  const [device, setDevice] = useState<DeviceLinkDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const autoLooked = useRef(false);

  const lookup = useCallback(async (c: string) => {
    setBusy(true);
    setError(null);
    const r = await lookupDeviceCode(c);
    setBusy(false);
    if ("value" in r) {
      setDevice(r.value);
      setPhase("details");
    } else if (r.error === "unauthenticated") {
      setPhase("signin");
    } else {
      setError(ERRORS[r.error]);
      setPhase("enter");
    }
  }, []);

  const checkSession = useCallback(async () => {
    const s = await fetchIdentity();
    if (s.status !== "in") {
      setPhase("signin");
      if (s.status === "offline") setError(ERRORS.offline);
      return;
    }
    setError(null);
    if (resumeDesktop) {
      setPhase("resuming");
      window.location.assign(DESKTOP_AUTHORIZE_URL);
      return;
    }
    setPhase("enter");
    const c = formatCode(initialCode);
    if (c.length === 9 && !autoLooked.current) {
      autoLooked.current = true;
      void lookup(c);
    }
  }, [initialCode, lookup, resumeDesktop]);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  const decide = async (decision: "approve" | "deny") => {
    setBusy(true);
    setError(null);
    const r = await decideDeviceCode(code, decision);
    setBusy(false);
    if ("value" in r) setPhase(r.value);
    else if (r.error === "unauthenticated") setPhase("signin");
    else setError(ERRORS[r.error]);
  };

  return (
    <div className="gl-root">
      <style>{GLASS_CSS}{CSS}</style>
      <div className="gl-bg" aria-hidden="true" />
      <div className="gl-wrap lk-wrap">
        <Link href="/" className="lk-brand">GAMERPLEX</Link>
        <section className="glass lk-card">
          {phase === "checking" && <p className="gl-sc-sub" aria-busy="true">Checking your sign-in…</p>}

          {phase === "resuming" && (
            <>
              <h1 className="gl-sc-title">Signed in</h1>
              <p className="gl-sc-sub">Taking you back to finish signing in your desktop app…</p>
            </>
          )}

          {phase === "signin" && (
            <div data-testid="link-signin">
              <h1 className="gl-sc-title">{resumeDesktop ? "Sign in to connect your desktop app" : "Sign in to link a device"}</h1>
              <p className="gl-sc-sub lk-gap">
                {resumeDesktop
                  ? "Sign in here, then you will go straight back to approve your desktop app."
                  : "Sign in first. Then you can check the code from your computer and approve it."}
              </p>
              {error && <p className="lk-err" role="alert">{error}</p>}
              <AuthPanel onEmail={() => setEmailOpen(true)} onDone={() => void checkSession()} />
              <EmailLoginModal
                open={emailOpen}
                allowEmail
                title="Sign in with email"
                onClose={() => {
                  setEmailOpen(false);
                  void checkSession();
                }}
              />
            </div>
          )}

          {phase === "enter" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (code.length === 9) void lookup(code);
              }}
            >
              <h1 className="gl-sc-title">Link a device</h1>
              <p className="gl-sc-sub lk-gap">Enter the code shown in the Gamerplex app on your computer.</p>
              <input
                className="lk-input"
                data-testid="link-code-input"
                aria-label="Device code"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="XXXX-XXXX"
                value={code}
                onChange={(e) => setCode(formatCode(e.target.value))}
              />
              {error && <p className="lk-err" role="alert" data-testid="link-error">{error}</p>}
              <button type="submit" className="lk-btn" disabled={busy || code.length !== 9} data-testid="link-lookup">
                {busy ? "Checking…" : "Continue"}
              </button>
            </form>
          )}

          {phase === "details" && device && (
            <div>
              <h1 className="gl-sc-title">Sign in on this device?</h1>
              <dl className="lk-dev" data-testid="link-device">
                <dt>Device</dt><dd>{device.deviceName}</dd>
                <dt>System</dt><dd>{device.os}</dd>
                <dt>App</dt><dd>{device.clientName}</dd>
                <dt>Location</dt>
                <dd>{device.city === "unknown" && device.country === "unknown" ? "Unknown" : [device.city, device.country].filter((v) => v !== "unknown").join(", ")}</dd>
                <dt>Started</dt><dd>{ago(device.createdAt)}</dd>
                <dt>Code</dt><dd className="lk-mono">{code}</dd>
              </dl>
              <p className="lk-warn" data-testid="link-warning">
                Only approve if YOU just started this on your own computer. Never approve a code someone sent you.
              </p>
              {error && <p className="lk-err" role="alert" data-testid="link-error">{error}</p>}
              <button type="button" className="lk-btn" disabled={busy} onClick={() => void decide("approve")} data-testid="link-approve">
                Approve
              </button>
              <button type="button" className="lk-btn lk-alt" disabled={busy} onClick={() => void decide("deny")} data-testid="link-deny">
                Deny
              </button>
            </div>
          )}

          {phase === "approved" && (
            <div data-testid="link-result">
              <h1 className="gl-sc-title" style={{ color: GREEN }}>Device approved</h1>
              <p className="gl-sc-sub">You can go back to your computer. It will finish signing in by itself.</p>
            </div>
          )}

          {phase === "denied" && (
            <div data-testid="link-result">
              <h1 className="gl-sc-title" style={{ color: PINK }}>Sign-in denied</h1>
              <p className="gl-sc-sub">That device was not signed in. If you did not start this, nothing else is needed.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const CSS = `
  .lk-wrap { max-width:460px; padding-top:28px; }
  .lk-brand { display:block; text-align:center; font-weight:900; letter-spacing:2px; color:#fff; text-decoration:none; margin-bottom:18px; }
  .lk-card { border-radius:22px; padding:24px 20px; }
  .lk-gap { margin-bottom:16px; }
  .lk-input { width:100%; box-sizing:border-box; height:56px; border-radius:12px; border:1px solid rgba(255,255,255,0.22);
    background:rgba(0,0,0,0.35); color:#fff; font:800 24px ui-monospace,Menlo,monospace; letter-spacing:4px; text-align:center; }
  .lk-btn { display:block; width:100%; height:48px; margin-top:14px; border:none; border-radius:12px; cursor:pointer;
    font:800 15px inherit; font-family:inherit; color:#fff; background:linear-gradient(135deg,#9945ff,#ff2e88); }
  .lk-btn:disabled { opacity:.55; cursor:default; }
  .lk-alt { background:transparent; border:1px solid #3a3357; color:#cabfff; margin-top:10px; }
  .lk-dev { display:grid; grid-template-columns:auto 1fr; gap:6px 14px; margin:16px 0; padding:14px; border-radius:12px;
    background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.12); font-size:15px; }
  .lk-dev dt { color:rgba(255,255,255,0.6); }
  .lk-dev dd { margin:0; font-weight:700; word-break:break-word; }
  .lk-mono { font-family:ui-monospace,Menlo,monospace; letter-spacing:2px; }
  .lk-warn { margin:0 0 4px; padding:12px; border-radius:12px; background:rgba(255,191,0,0.10); border:1px solid rgba(255,191,0,0.35);
    color:#ffd76e; font-size:14px; font-weight:700; line-height:1.45; }
  .lk-err { margin:10px 0 0; color:#ff8fa3; font-size:13.5px; }
`;
