"use client";

import GlassShell from "../../components/GlassShell";


// Install page. One row of cards, every platform visible at once, one obvious button
// each — the previous version detected your device and hid the other options, so nobody
// could see (or forward) the instructions for a device they were not holding, and the
// page read as prose you had to finish before finding anything to click.
//
// Device glyphs are drawn here rather than using the Apple/Android/Play marks: those are
// trademarks with their own placement rules, and a generic phone/tablet reads the same.
//
// Still publishes the signed APK's fingerprints and the ONLY official sources — the #1
// scam vector is a reskinned wallet-drainer APK on a mirror site — but folded into a
// collapsed block so it stops competing with the buttons.

const APK_URL =
  "https://github.com/gamerplex/gamerplex-downloads/releases/latest/download/Gamerplex.apk";
const VERSION = "1.0.21";
const FILE_SHA = "dea5969c4ccc28d82fe5d87b67f96b15fc9d9790d2ad3acb608e37bbe1f0f2f1";
const CERT_SHA =
  "58:0F:82:51:11:E7:A5:62:A2:A7:C9:93:4D:EF:4C:ED:6D:F7:9D:A1:04:27:4D:98:00:C4:BD:54:F7:08:79:01";

const SRC = [
  "gamerplex.com/download (this page)",
  "github.com/gamerplex/gamerplex-downloads",
  "the Solana dApp Store (once live)",
];

function Phone() {
  return (
    <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="6" y="2" width="12" height="20" rx="2.5" /><path d="M10.5 18.5h3" />
    </svg>
  );
}
function Tablet() {
  return (
    <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="3" y="3" width="18" height="18" rx="2.5" /><path d="M10.5 18h3" />
    </svg>
  );
}
function Browser() {
  return (
    <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="2" y="4" width="20" height="16" rx="2.5" /><path d="M2 9h20M6 6.5h.01M9 6.5h.01" />
    </svg>
  );
}

export default function DownloadView() {
  return (
    // The site's own nav + footer. This page used to render a lone "GAMERPLEX" text link
    // instead, so it read as a detached landing page rather than part of the site — no nav,
    // no footer, no way back to anything.
    <GlassShell activeLabel="Get app">
      <div className="dl">
        <style>{CSS}</style>

      <section className="dl-hero">
        <h1>Get Gamerplex</h1>
        <p className="dl-sub">Play in your browser, or install it. Free either way.</p>
      </section>

      <div className="dl-grid">
        <section className="dl-tile">
          <div className="dl-ico"><Browser /></div>
          <h2>Any browser</h2>
          <p>Nothing to install.</p>
          <a className="dl-btn dl-btn-go" href="/">▶ Play now</a>
        </section>

        <section className="dl-tile">
          <div className="dl-ico"><Phone /></div>
          <h2>Android</h2>
          <p>{VERSION} · 147 MB · Android 8+</p>
          <a className="dl-btn" href={APK_URL} rel="noopener" data-testid="dl-apk">⬇ Download APK</a>
          <span className="dl-fine">Wallet sign-in works here</span>
        </section>

        <section className="dl-tile">
          <div className="dl-ico"><Tablet /></div>
          <h2>iPhone / iPad</h2>
          <p>Installs from Safari. No App&nbsp;Store.</p>
          <details className="dl-how">
            <summary className="dl-btn" data-testid="dl-ios">＋ Add to Home Screen</summary>
            <ol>
              <li>Open <b>gamerplex.com</b> in <b>Safari</b></li>
              <li>Tap <b>Share</b> ↑</li>
              <li>Tap <b>Add to Home Screen</b></li>
            </ol>
          </details>
          <span className="dl-fine">Sign in with Flipcash or email</span>
        </section>
      </div>

      <div className="dl-stores">
        <span className="dl-badge">◎ Solana dApp Store · soon</span>
        <span className="dl-badge">▶ Google Play · soon</span>
        <span className="dl-badge">　App Store · not yet</span>
      </div>

      <details className="dl-verify">
        <summary>🔒 Verify before you install</summary>
        <p className="dl-warn">
          Only ever download Gamerplex from an official source. We will never DM you an APK
          or ask you to install from a mirror.
        </p>
        <ul>{SRC.map((x) => <li key={x}>{x}</li>)}</ul>
        <div className="dl-kv">
          <div><span>Version</span><code>{VERSION} · all ABIs</code></div>
          <div><span>File SHA-256</span><code>{FILE_SHA}</code></div>
          <div><span>Signing cert</span><code>{CERT_SHA}</code></div>
        </div>
        <p className="dl-note">
          <code>shasum -a 256 Gamerplex.apk</code> and{" "}
          <code>apksigner verify --print-certs Gamerplex.apk</code> — both must match.
        </p>
        </details>
      </div>
    </GlassShell>
  );
}

const CSS = `
.dl{max-width:960px;margin:0 auto;padding:26px 16px 70px;color:var(--ink,#e9e6f5)}
.dl-brand{display:inline-block;font-family:ui-monospace,monospace;font-size:12px;letter-spacing:.2em;color:var(--cy,#7ad7ff);text-decoration:none}
.dl-hero{text-align:center;margin:26px 0 22px}
.dl-hero h1{font-size:clamp(30px,6vw,46px);margin:0 0 8px;letter-spacing:-.02em}
.dl-sub{margin:0;opacity:.72;font-size:15.5px}
.dl-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(248px,1fr));gap:14px}
.dl-tile{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;
  background:linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,0));
  border:1px solid var(--edge,rgba(255,255,255,.14));border-radius:18px;padding:22px 18px}
.dl-ico{opacity:.85;margin-bottom:2px}
.dl-tile h2{font-size:18px;margin:0}
.dl-tile p{margin:0;font-size:13px;opacity:.7}
.dl-btn{display:block;width:100%;margin-top:12px;padding:13px 16px;border-radius:12px;
  border:1px solid var(--edge,rgba(255,255,255,.18));background:rgba(255,255,255,.07);
  color:inherit;font-weight:800;font-size:15px;text-decoration:none;cursor:pointer;
  list-style:none;text-align:center;min-height:46px;box-sizing:border-box}
.dl-btn:hover{background:rgba(255,255,255,.12)}
.dl-btn-go{background:linear-gradient(135deg,#19c37d,#0e9c63);border-color:transparent;color:#fff}
.dl-how summary::-webkit-details-marker{display:none}
.dl-how ol{margin:10px 0 0;padding-left:20px;text-align:left;font-size:13.5px;line-height:1.75;opacity:.85}
.dl-fine{font-size:11.5px;opacity:.55;margin-top:8px}
.dl-stores{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin:18px 0 0}
.dl-badge{font-size:11.5px;opacity:.45;border:1px dashed var(--edge,rgba(255,255,255,.18));border-radius:999px;padding:5px 11px}
.dl-verify{max-width:620px;margin:22px auto 0;border:1px solid var(--edge,rgba(255,255,255,.12));border-radius:14px;padding:14px 18px}
.dl-verify summary{cursor:pointer;font-weight:700;font-size:14px}
.dl-warn{font-size:13px;opacity:.8}
.dl-verify ul{font-size:13px;opacity:.75;padding-left:18px}
.dl-kv{display:grid;gap:8px;margin-top:10px}
.dl-kv>div{display:flex;flex-direction:column;gap:2px}
.dl-kv span{font-size:11px;letter-spacing:.1em;text-transform:uppercase;opacity:.55}
.dl-kv code,.dl-note code{font-size:11.5px;word-break:break-all;opacity:.9}
.dl-note{font-size:12px;opacity:.65;margin-top:10px}
@media (max-width:420px){.dl-tile{padding:18px 14px}}
`;
