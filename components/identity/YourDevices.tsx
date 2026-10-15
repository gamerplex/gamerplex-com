"use client";

// Desktop apps signed in to this account, with per-device and all-device sign out.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  deviceAppName,
  deviceLocation,
  listDevices,
  revokeAllDevices,
  revokeDevice,
  type DeviceSession,
} from "../../lib/identity/client";

const ERRORS: Record<string, string> = {
  unauthenticated: "Your session has ended. Sign in again to manage your devices.",
  not_found: "That device was already signed out.",
  rate_limited: "Too many attempts. Wait a minute, then try again.",
  offline: "We could not reach Gamerplex. Check your connection and try again.",
  failed: "Something went wrong. Try again.",
};

function relTime(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (!Number.isFinite(s)) return "unknown";
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

function dateOnly(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "unknown" : d.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" });
}

export default function YourDevices({ showDownload = true }: { showDownload?: boolean }) {
  const [devices, setDevices] = useState<DeviceSession[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    const r = await listDevices();
    if ("value" in r) setDevices(r.value);
    else setLoadError(ERRORS[r.error]);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);

  const ask = (key: string) => {
    setActionError(null);
    setNotice(null);
    setConfirming(key);
  };

  const cancel = () => {
    const key = confirming;
    setConfirming(null);
    // The trigger button was unmounted while confirming; focus its replacement.
    requestAnimationFrame(() => rootRef.current?.querySelector<HTMLButtonElement>(`[data-ask="${key}"]`)?.focus());
  };

  const afterChange = (msg: string) => {
    setConfirming(null);
    setNotice(msg);
    requestAnimationFrame(() => headRef.current?.focus());
  };

  const doRevoke = async (d: DeviceSession) => {
    setBusy(true);
    const r = await revokeDevice(d.id);
    setBusy(false);
    if ("value" in r || r.error === "not_found") {
      setDevices((list) => (list ?? []).filter((x) => x.id !== d.id));
      afterChange("value" in r ? `${d.deviceName} is signed out.` : ERRORS.not_found);
    } else {
      setActionError(ERRORS[r.error]);
    }
  };

  const doRevokeAll = async () => {
    setBusy(true);
    const r = await revokeAllDevices();
    setBusy(false);
    if ("value" in r) {
      setDevices([]);
      afterChange("All desktop devices are signed out.");
    } else {
      setActionError(ERRORS[r.error]);
    }
  };

  return (
    <div className="yd" style={PANEL} data-testid="devices" ref={rootRef}>
      <style>{CSS}</style>
      <div className="yd-head" ref={headRef} tabIndex={-1}>
        <b>Desktop apps signed in to your account</b>
        <span className="yd-sub">Sign out any you do not recognise.</span>
      </div>

      <div aria-live="polite">
        {notice && <p className="yd-notice" data-testid="devices-notice">{notice}</p>}
      </div>
      {actionError && <p className="yd-err" role="alert" data-testid="devices-action-error">{actionError}</p>}

      {loadError ? (
        <div role="alert" data-testid="devices-error">
          <p className="yd-err">Could not load your devices. {loadError}</p>
          <button className="yd-btn" onClick={() => void load()}>Try again</button>
        </div>
      ) : devices === null ? (
        <p className="yd-sub" aria-busy="true">Loading your devices…</p>
      ) : devices.length === 0 ? (
        <p className="yd-empty" data-testid="devices-empty">
          No desktop devices.{" "}
          {showDownload && <Link href="/download" className="yd-link">Get the launcher →</Link>}
        </p>
      ) : (
        <>
          <ul className="yd-list">
            {devices.map((d) => {
              const where = deviceLocation(d);
              const isConfirming = confirming === d.id;
              return (
                <li key={d.id} className="yd-row" data-testid="device-row">
                  <div className="yd-body">
                    <span className="yd-name">{d.deviceName}</span>
                    <span className="yd-detail">
                      {deviceAppName(d.app)}{d.os ? ` · ${d.os}` : ""}{where ? ` · near ${where}` : ""}
                    </span>
                    <span className="yd-detail">
                      Last seen {relTime(d.lastSeenAt)} · Signed in {dateOnly(d.createdAt)}
                    </span>
                  </div>
                  {isConfirming ? (
                    <div className="yd-confirm" role="group" aria-label={`Confirm sign out of ${d.deviceName}`} onKeyDown={(e) => e.key === "Escape" && cancel()}>
                      <span className="yd-q">Sign out this device?</span>
                      <button ref={confirmRef} className="yd-btn yd-danger" onClick={() => void doRevoke(d)} disabled={busy}>
                        {busy ? "Signing out…" : "Yes, sign out"}
                      </button>
                      <button className="yd-btn" onClick={cancel} disabled={busy}>Cancel</button>
                    </div>
                  ) : (
                    <button className="yd-btn" data-ask={d.id} onClick={() => ask(d.id)} aria-label={`Revoke ${d.deviceName}`} disabled={busy}>
                      Revoke
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {confirming === "all" ? (
            <div className="yd-confirm yd-all" role="group" aria-label="Confirm sign out of all desktop devices" onKeyDown={(e) => e.key === "Escape" && cancel()}>
              <span className="yd-q">Sign out all {devices.length} desktop device{devices.length === 1 ? "" : "s"}? This browser stays signed in.</span>
              <button ref={confirmRef} className="yd-btn yd-danger" onClick={() => void doRevokeAll()} disabled={busy}>
                {busy ? "Signing out…" : "Yes, sign out all"}
              </button>
              <button className="yd-btn" onClick={cancel} disabled={busy}>Cancel</button>
            </div>
          ) : (
            <button className="yd-out" data-ask="all" onClick={() => ask("all")} disabled={busy}>
              Sign out all desktop devices
            </button>
          )}
        </>
      )}
    </div>
  );
}

const PANEL: React.CSSProperties = {
  background: "rgba(255,255,255,0.03)",
  border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 16,
  padding: "16px 14px",
};

const CSS = `
.yd-head{display:flex;flex-direction:column;gap:3px;margin-bottom:12px;outline:none}
.yd-head b{font-size:14px;color:#e8e8f0}
.yd-sub{font-size:11px;color:#8a8aa6}
.yd-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.yd-row{display:flex;align-items:center;gap:11px;padding:10px 11px;border-radius:12px;
  background:rgba(255,255,255,.02);border:1px solid rgba(255,255,255,.06);flex-wrap:wrap}
.yd-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.yd-name{font-size:13px;font-weight:700;color:#e8e8f0;overflow-wrap:anywhere}
.yd-detail{font-size:11px;color:#8a8aa6;overflow-wrap:anywhere}
.yd-btn{flex:0 0 auto;font-size:12px;font-weight:700;padding:7px 11px;border-radius:9px;min-height:36px;
  cursor:pointer;background:rgba(255,255,255,.08);color:#e8e8f0;border:1px solid rgba(255,255,255,.14)}
.yd-btn:disabled,.yd-out:disabled{opacity:.6;cursor:default}
.yd-danger{background:rgba(255,107,107,.14);border-color:rgba(255,107,107,.45);color:#ffb3b3}
.yd-confirm{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.yd-all{margin-top:13px}
.yd-q{font-size:12px;color:#e8e8f0}
.yd-out{margin-top:13px;width:100%;min-height:40px;border-radius:10px;cursor:pointer;
  font-size:12px;background:transparent;color:#a8a8c0;border:1px solid rgba(255,255,255,.12)}
.yd-err{font-size:12px;color:#ff8a8a;margin:0 0 10px}
.yd-notice{font-size:12px;color:#14F195;margin:0 0 10px}
.yd-empty{font-size:13px;color:#c8c8d4;margin:0}
.yd-link{color:#14F195}
@media (max-width:420px){.yd-confirm{width:100%}.yd-confirm .yd-btn{flex:1}}
`;
