"use client";

// Home — the play-first liquid-glass landing. Funnel: PLAY (zero friction) → LOGIN
// (email) → RECORD (in-game + live board) → $GAME (last, educational). Solana
// palette (purple/green, pink as a content accent). Merged home + arcade.

import Link from "next/link";
import { useState } from "react";
import { SiteNav } from "../components/SiteNav";
import CommunityLinks from "../components/CommunityLinks";
import EmailLoginModal from "../components/arcade/EmailLoginModal";
import ShellLeaderboard from "../components/arcade/ShellLeaderboard";
import { StreakCelebration } from "../components/Hype";
import { LeagueWidget } from "../components/identity/LeagueWidget";
import { DailyGoalWidget } from "../components/identity/DailyGoalWidget";
import GameGrid from "./_components/GameGrid";
import LiveTicker from "./_components/LiveTicker";
import { GAMES, LB_GAMES } from "./_data/games";
import OmegaCityBoard from "../components/arcade/OmegaCityBoard";
import { useIdentity } from "../lib/identity/useIdentity";
import { GLASS_CSS } from "../components/glass";

export default function Home() {
  const { user, isSignedIn, refresh } = useIdentity();
  const [showLogin, setShowLogin] = useState(false);

  return (
    <div className="gl-root">
      <style>{GLASS_CSS}</style>
      {/* Phone: the header already shows the wordmark, so don't repeat it. */}
      <style>{`@media (max-width:640px){.gl-hero-grid .gl-h1{display:none}}`}</style>
      <div className="gl-bg" aria-hidden="true" />

      <div className="gl-wrap">
        <header className="gl-top glass">
          <div className="gl-brand">
            <span className="gl-logo">GAMERPLEX</span>
          </div>
          <SiteNav
            links={[
              { href: "#featured", label: "Play" },
              { href: "#leaderboard", label: "Leaderboard" },
              { href: "/download", label: "Get app" },
            ]}
            right={
              isSignedIn ? (
                <Link href="/profile" className="gl-user" data-testid="nav-user">👤 {user?.handle || user?.email?.split("@")[0] || "you"}</Link>
              ) : (
                <button onClick={() => setShowLogin(true)} className="gl-signin">Sign in</button>
              )
            }
          />
        </header>

        {/* One message, then the games. The grid is the call to action. */}
        <section className="gl-hero-grid" style={{ display: "block" }}>
          <h1 className="gl-h1">GAMERPLEX</h1>
          <p className="gl-tag" style={{ textTransform: "none", letterSpacing: 0 }}>
            {isSignedIn
              ? `Welcome back${user?.handle ? `, @${user.handle}` : ""}. Your scores are saved.`
              : "Free games in your browser. Tap one to play."}
          </p>
          <LiveTicker />
          <div style={{ marginTop: 12 }}>
            <Link href="/stream/cyber-snake" className="gl-sc-link" style={{ margin: 0 }} data-testid="home-stream-link">🐍 New: Cyber Snake Stream (Beta) →</Link>
          </div>
        </section>

        {/* streak strip — OUTSIDE .gl-hero-grid so it shows on web, PWA, and the
            native (gx-native) app alike; the hero itself is stripped in-app. */}
        <div style={{ display: "flex", justifyContent: "center", margin: "4px 0 18px" }}><StreakCelebration /></div>

        <div style={{ margin: "0 0 12px" }}><DailyGoalWidget /></div>
        <div style={{ margin: "0 0 24px" }}><LeagueWidget /></div>

        <h2 id="featured" className="gl-h2">Pick a game</h2>
        <GameGrid />

        <h2 id="leaderboard" className="gl-h2">Leaderboard <span className="gl-h2-sub">· live, on-chain</span></h2>
        <div className="gl-lb glass"><ShellLeaderboard gameId="blockwords" games={LB_GAMES} highlightUserId={user?.id} limit={8} defaultWindow="all" /></div>
        {/* Omega City is a persistent war with no per-run score — its own board, not a
            dead entry in the switcher above. */}
        <div className="gl-lb glass" style={{ marginTop: 14 }}><OmegaCityBoard highlightHandle={user?.handle ?? null} limit={5} /></div>
        <div style={{ display: "flex", gap: 14, justifyContent: "center", alignItems: "center", flexWrap: "wrap", margin: "18px 0 40px" }}>
          <Link href="/play/blockwords" className="gl-cta" style={{ width: "auto" }}><span>▶ Play Blockwords</span><span className="gl-cta-arrow">↗</span></Link>
          <Link href="/leaderboard" className="gl-sc-link" style={{ margin: 0 }}>Full rankings →</Link>
        </div>

        <section className="gl-game glass">
          <div>
            <div className="gl-game-k">The $GAME token</div>
            <div className="gl-game-t">Pay with $GAME and save 20%</div>
            <div className="gl-game-s">$GAME is a community utility token on Solana, issued by Flipcash. Gamerplex simply accepts it as one optional way to pay for on-chain saves — Credits and gameplay are always free.</div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <a href="https://app.flipcash.com/token/7TTBUfDomCKBMemv7FF37Tg3y52cRkAxn8vJnvKD4rsE" target="_blank" rel="noopener noreferrer" className="gl-game-btn">View on Flipcash ↗</a>
            <a href="https://tideline.fun/c/GAME" target="_blank" rel="noopener noreferrer" className="gl-game-btn">Buy on Tideline ↗</a>
          </div>
        </section>

        <div style={{ marginTop: 30 }}><CommunityLinks tone="light" /></div>
        <div style={{ textAlign: "center", marginTop: 12 }}><Link href="/download" style={{ color: "#b388ff", fontWeight: 700, fontSize: 13.5 }}>▶ Get the Gamerplex app →</Link></div>
        <p className="gl-foot">Free to play, no sign-in needed. Sign in with email to save your scores.</p>
      </div>

      <EmailLoginModal open={showLogin} onClose={() => { setShowLogin(false); void refresh(); }} title="Sign in to save your scores" />
    </div>
  );
}
