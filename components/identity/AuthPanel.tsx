"use client";

// THE sign-in body. One implementation, one order, one set of words.
//
// WHY IT IS ALONE. Sign-in used to be offered from sixteen places with different
// copy and different leading methods, so one screen could show three of them and
// every fix had fifteen other places to regress in. This is the only sign-in UI;
// everything else is a button that opens it. Copy this file verbatim into sister
// apps rather than reimplementing it.
//
// ORDER FOLLOWS THE ACTUAL JOURNEY, which the first version got backwards. It led
// with "paste the sign-in link from your chat" — but a new person has not opened
// Flipcash yet, so the first thing they met was a box for something they could not
// possibly have, already outlined in red.
//
// THE RAIL, as verified against the watcher (tools/flipcash-pay/watch-payments.ts):
//   - We cannot message anyone first. There is no userId -> destination lookup and
//     no discovery, so the thread only exists once THEY open it.
//   - Opening the DM the first time costs Flipcash's init fee, a $1 floor that
//     cannot be waived. That first payment is what tells us who they are: it
//     carries their Flipcash userId, which is the only identifier we ever get.
//   - A payment >= 110 $GAME grants the Starter Pack; the watcher then DMs a
//     single-use login link back into that same thread.
//   - Once the chat is open their messages are FREE, and a message alone re-mints
//     a link against their existing payment — no new grant.
//
// So the copy must not promise a new person that "a message brings a link back":
// for them it is a payment that does. Returning people are the ones for whom a
// message is enough, and they are also the ones who already have a link to paste.
//
// Order (Johnny 2026-12-05): email first and free, wallet only if installed, Flipcash last;
// new players don't know Flipcash, and a $2 line right after "free" made them quit.

import { useEffect, useState } from "react";

import FlipcashLinkPaste from "../arcade/FlipcashLinkPaste";
import WalletSignInButton from "./WalletSignInButton";

export default function AuthPanel({
  onEmail,
  busy = false,
  onDone,
}: {
  /** Opens the email step. Null hides it entirely. */
  onEmail: (() => void) | null;
  busy?: boolean;
  /** Called once a session exists, so the host can close itself. */
  onDone?: () => void;
}) {
  // null = still asking, '' = asked and unavailable, string = ready.
  const [payUrl, setPayUrl] = useState<string | null>(null);
  const [showPaste, setShowPaste] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/flipcash/intent")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (live) setPayUrl(j?.payUrl ?? ""); })
      .catch(() => { if (live) setPayUrl(""); });
    return () => { live = false; };
  }, []);

  return (
    <div style={wrap}>
      {onEmail && (
        <p style={lede}>
          One account. Pick whichever you already have.
        </p>
      )}

      {/* 1. EMAIL. Free and familiar; first so "free" on the page is never followed by a price. */}
      {onEmail && (
        <>
          <button type="button" onClick={onEmail} disabled={busy} style={primaryBtn} data-testid="signin-email">
            {busy ? "Working…" : "Continue with email · free"}
          </button>
          <p style={note}>No wallet or app needed</p>
        </>
      )}

      {/* 2. WALLET. Shown only when one is installed; renders nothing otherwise. */}
      <WalletSignInButton onDone={onDone} />

      {/* 3. FLIPCASH. Last: it needs the Flipcash app and costs $2 the first time. */}
      {payUrl === null ? (
        <span style={{ ...secondary, ...center, opacity: 0.55, pointerEvents: "none", marginTop: 12 }} aria-busy="true">Loading…</span>
      ) : payUrl ? (
        <a href={payUrl} style={{ ...secondary, ...center, marginTop: 12 }} data-testid="signin-flipcash">Continue with Flipcash</a>
      ) : null}
      {payUrl ? <p style={note}>Needs the Flipcash app · $2 first time (Starter Pack) · free after</p> : null}

      {/* The exact confusion a real user hit: they bought $GAME and could not get in. */}
      <p style={{ ...note, marginTop: 12 }}>
        Already bought <b style={{ color: "#9a92b5" }}>$GAME</b>? It is in your Flipcash wallet,
        not an account here. Any door above works and your balance is untouched.
      </p>

      {/* Returning with a link already in hand. Hidden until asked for, so it is never
          the first thing a new person meets. */}
      {showPaste ? (
        <FlipcashLinkPaste />
      ) : (
        <button type="button" onClick={() => setShowPaste(true)} style={linkish}>
          Already have a sign-in link? Paste it
        </button>
      )}
    </div>
  );
}

const wrap: React.CSSProperties = { display: "flex", flexDirection: "column" };
const lede: React.CSSProperties = { margin: "0 0 14px", fontSize: 13, lineHeight: 1.5, color: "#9a92b5" };
const primary: React.CSSProperties = {
  display: "block", textAlign: "center", minHeight: 48, lineHeight: "48px",
  borderRadius: 12, textDecoration: "none", fontWeight: 800, fontSize: 15, color: "#fff",
  background: "linear-gradient(135deg,#9945ff,#ff2e88)",
};
const linkish: React.CSSProperties = {
  marginTop: 14, background: "transparent", border: "none", padding: 0,
  color: "#cabfff", fontSize: 13, fontWeight: 600, cursor: "pointer", textAlign: "center",
  textDecoration: "underline", textUnderlineOffset: 3,
};
const primaryBtn: React.CSSProperties = { ...primary, width: "100%", border: "none", cursor: "pointer", lineHeight: "normal" };
const center: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none", boxSizing: "border-box" };
const secondary: React.CSSProperties = {
  width: "100%", height: 48, borderRadius: 12, border: "1px solid #3a3357",
  background: "transparent", color: "#cabfff", fontSize: 14.5, fontWeight: 700, cursor: "pointer",
};
const note: React.CSSProperties = { margin: "10px 0 0", fontSize: 11.5, color: "#6a6385", textAlign: "center", lineHeight: 1.45 };
