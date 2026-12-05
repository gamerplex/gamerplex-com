"use client";

// Cyber Snake Stream (Beta): a scripted bot plays, viewers throw effects at it.
// Every browser runs the same game from a shared clock; effects come from one list on the resolver, so all viewers see the same thing.
// Effects fire from the buttons today. Flipcash tips will add to the same list once the payment watcher runs.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { advance, newWorld, roundAt, tickAt, sortEffects, W, H, LEAD_TICKS, type Effect, type Stamped, type World } from "../../../lib/stream/snake-sim";

const CELL = 24;
// `later` is the planned tip size once Flipcash tips trigger effects; everything is free in beta.
const EFFECTS: { id: Effect; icon: string; label: string; what: string; later: string }[] = [
  { id: "fruit", icon: "🍒", label: "Fruit", what: "One snack appears", later: "$0.01" },
  { id: "bowl", icon: "🍇", label: "Fruit bowl", what: "Eight snacks appear", later: "$0.10" },
  { id: "wall", icon: "🧱", label: "Drop a wall", what: "A wall lands right in front of the snake", later: "$0.10" },
  { id: "speed", icon: "⚡", label: "Speed up", what: "Double speed for 6 seconds", later: "$0.10" },
  { id: "flip", icon: "🔄", label: "Flip controls", what: "The bot steers badly for 5 seconds", later: "$0.25" },
  { id: "rival", icon: "🐍", label: "Rival snake", what: "Another snake joins and fights for the food (up to 3)", later: "$1.00" },
];
const API = `${process.env.NEXT_PUBLIC_RESOLVER_URL || "https://resolver.gamerplex.com"}/stream/cyber-snake`;

function draw(ctx: CanvasRenderingContext2D, w: World) {
  ctx.fillStyle = "#07040f";
  ctx.fillRect(0, 0, W * CELL, H * CELL);
  ctx.strokeStyle = "rgba(153,69,255,0.10)";
  for (let x = 0; x <= W; x++) { ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, H * CELL); ctx.stroke(); }
  for (let y = 0; y <= H; y++) { ctx.beginPath(); ctx.moveTo(0, y * CELL); ctx.lineTo(W * CELL, y * CELL); ctx.stroke(); }
  for (const { p } of w.walls) { ctx.fillStyle = "#8a8f9c"; ctx.fillRect(p.x * CELL + 1, p.y * CELL + 1, CELL - 2, CELL - 2); }
  for (const f of w.foods) {
    ctx.fillStyle = "#ff2e88";
    ctx.beginPath(); ctx.arc(f.x * CELL + CELL / 2, f.y * CELL + CELL / 2, CELL / 3, 0, Math.PI * 2); ctx.fill();
  }
  for (const r of w.rivals) {
    ctx.fillStyle = r.color;
    for (const s of r.body) ctx.fillRect(s.x * CELL + 3, s.y * CELL + 3, CELL - 6, CELL - 6);
  }
  const dead = w.deadUntil > 0;
  w.snake.forEach((s, i) => {
    ctx.fillStyle = dead ? "#ff5a6a" : i === 0 ? "#14F195" : w.tick < w.flipUntil ? "#ffd166" : "#0fbf78";
    ctx.fillRect(s.x * CELL + 2, s.y * CELL + 2, CELL - 4, CELL - 4);
  });
  if (dead) {
    ctx.fillStyle = "rgba(7,4,15,0.6)"; ctx.fillRect(0, 0, W * CELL, H * CELL);
    ctx.fillStyle = "#ff5a6a"; ctx.font = "800 64px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("CRASH", (W * CELL) / 2, (H * CELL) / 2 + 20);
  }
}

export default function StreamView({ chatUrl, qr }: { chatUrl: string; qr: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const st = useRef({ offset: 0, rtt: Infinity, round: -1, w: null as World | null, fx: [] as Stamped[], after: 0, rebuild: false, mine: new Set<number>(), local: 0 });
  const [hud, setHud] = useState({ score: 0, best: 0, crashes: 0 });
  const [feed, setFeed] = useState<{ id: number; text: string }[]>([]);
  // null until the first answer; false means the shared list is unreachable and effects stay on this screen.
  const [shared, setShared] = useState<boolean | null>(null);

  // Add effects for the current round; one that is already in the past forces a replay from the round's start.
  const add = (list: Stamped[], round: number) => {
    const s = st.current;
    if (round !== s.round) return;
    const fresh = list.filter((e) => !s.fx.some((x) => x.seq === e.seq));
    if (fresh.length === 0) return;
    s.fx = [...s.fx, ...fresh].sort(sortEffects);
    if (s.w && fresh.some((e) => e.tick <= s.w!.tick)) s.rebuild = true;
    const lines = fresh.map((e) => {
      const d = EFFECTS.find((x) => x.id === e.effect);
      return { id: e.seq, text: `${d?.icon ?? ""} ${s.mine.has(e.seq) ? "You" : "A viewer"}: ${d?.label.toLowerCase() ?? e.effect}` };
    });
    setFeed((f) => [...lines.reverse(), ...f].slice(0, 5));
  };

  useEffect(() => {
    const s = st.current;
    const ctx = canvas.current?.getContext("2d");
    let raf = 0, shown = "";
    const loop = () => {
      const now = Date.now() + s.offset, r = roundAt(now);
      if (r !== s.round) { s.round = r; s.fx = []; s.w = null; }
      if (!s.w || s.rebuild) { s.w = newWorld(r); s.rebuild = false; }
      advance(s.w, s.fx, tickAt(now));
      if (ctx) draw(ctx, s.w);
      const h = `${s.w.score}|${s.w.best}|${s.w.crashes}`;
      if (h !== shown) { shown = h; setHud({ score: s.w.score, best: s.w.best, crashes: s.w.crashes }); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    let live = true, timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      let ok = false;
      try {
        const t0 = Date.now();
        const r = await fetch(`${API}?after=${s.after}`, { cache: "no-store" });
        if (r.ok) {
          const j = (await r.json()) as { now: number; round: number; effects: Stamped[] };
          const t1 = Date.now();
          // Keep the clock reading from the fastest answer; it is the most accurate.
          if (t1 - t0 < s.rtt) { s.rtt = t1 - t0; s.offset = j.now + (t1 - t0) / 2 - t1; }
          for (const e of j.effects) s.after = Math.max(s.after, e.seq);
          add(j.effects, j.round);
          ok = true;
        }
      } catch { /* unreachable: fall back to this screen only */ }
      if (!live) return;
      setShared(ok);
      timer = setTimeout(poll, ok ? 500 : 15000);
    };
    poll();
    return () => { live = false; clearTimeout(timer); cancelAnimationFrame(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fire = async (e: (typeof EFFECTS)[number]) => {
    const s = st.current;
    if (!s.w) return;
    if (shared) {
      try {
        const r = await fetch(`${API}/effect`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ effect: e.id }) });
        if (r.status === 429) { setFeed((f) => [{ id: -Date.now(), text: "⏳ One effect a second, try again" }, ...f].slice(0, 5)); return; }
        if (r.ok) {
          const j = (await r.json()) as Stamped & { round: number };
          s.mine.add(j.seq);
          add([{ seq: j.seq, tick: j.tick, effect: j.effect }], j.round);
          return;
        }
      } catch { /* fall through to this screen only */ }
    }
    const seq = -(++s.local);
    s.mine.add(seq);
    add([{ seq, tick: s.w.tick + LEAD_TICKS, effect: e.id }], s.round);
  };

  return (
    <div style={S.root}>
      <style>{CSS}</style>
      <header style={S.top}>
        <Link href="/" style={S.brand}>GAMERPLEX</Link>
        <span style={S.live}>● BETA</span>
      </header>

      <h1 style={S.h1}>Cyber Snake Stream <span style={S.beta}>(Beta)</span></h1>
      <p style={S.sub}>A bot is playing. You control the chaos.</p>

      <div className="css-grid">
        <div>
          <div style={S.hud}>
            <span>Score <b>{hud.score}</b></span><span>Best <b>{hud.best}</b></span><span>Crashes <b>{hud.crashes}</b></span>
          </div>
          <canvas ref={canvas} width={W * CELL} height={H * CELL} style={S.canvas} aria-label="Bot playing Cyber Snake" />
          <div className="css-fx">
            {EFFECTS.map((e) => (
              <button key={e.id} onClick={() => fire(e)} data-testid={`fx-${e.id}`} style={S.fx} title={e.what}>
                <span style={{ fontSize: 22 }}>{e.icon}</span>
                <span>{e.label}</span>
                <span style={S.later}>free now · later {e.later}</span>
              </button>
            ))}
          </div>
          <p style={S.note} data-testid="stream-mode">
            {shared === false ? "Effects show on your screen only right now. " : "Everyone watching sees the same game, and your effects. A new round starts every 5 minutes. "}
            Everything is free while in beta. "Later" is the planned tip size in $GAME once Flipcash tips trigger effects.
          </p>
        </div>

        <aside style={S.side}>
          <div style={S.card}>
            <b style={S.cardT}>Join on Flipcash</b>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR code to the Gamerplex stream chat on Flipcash" style={S.qr} />
            <a href={chatUrl} target="_blank" rel="noopener noreferrer" style={S.link} data-testid="stream-flipcash-link">Open in Flipcash ↗</a>
            <p style={S.note}>
              Scan with the Flipcash app to join the stream chat. You need $0.01 of $GAME to join.
              <br /><b>Tips do not trigger effects yet.</b> That switches on later in the beta; until then the buttons are free.
            </p>
          </div>
          <div style={S.card}>
            <b style={S.cardT}>Want this for your community?</b>
            <p style={{ ...S.note, marginTop: 0 }}>
              We can run a stream page like this for your Flipcash community, with your own chat link.
              Pay in USDC, or in $GAME for 20% less.
            </p>
            <a href="https://t.me/gamerplex_com" target="_blank" rel="noopener noreferrer" style={{ ...S.link, marginTop: 10 }} data-testid="stream-community-contact">Ask us on Telegram ↗</a>
          </div>
          <div style={S.card}>
            <b style={S.cardT}>Latest effects</b>
            {feed.length === 0 ? <p style={S.note}>Nothing yet. Send in a rival snake.</p> : feed.map((f) => <div key={f.id} style={S.feed}>{f.text}</div>)}
          </div>
        </aside>
      </div>
    </div>
  );
}

const CSS = `
.css-grid{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:18px;align-items:start}
.css-fx{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:12px}
@media (max-width:860px){.css-grid{grid-template-columns:minmax(0,1fr)}.css-fx{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
const S: Record<string, React.CSSProperties> = {
  root: { minHeight: "100dvh", background: "#0d001a", color: "#f4f0ff", padding: "16px 16px 40px", maxWidth: 1080, margin: "0 auto", fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  top: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 },
  brand: { color: "#b388ff", fontWeight: 900, letterSpacing: 1, textDecoration: "none", fontStyle: "italic" },
  live: { fontSize: 11, fontWeight: 800, color: "#14F195", border: "1px solid rgba(20,241,149,.4)", borderRadius: 999, padding: "4px 10px" },
  h1: { fontSize: "clamp(24px,5vw,38px)", margin: "0 0 4px", fontWeight: 900 },
  beta: { color: "#b388ff", fontWeight: 700 },
  sub: { margin: "0 0 16px", color: "#b9b0d6", fontSize: 15 },
  hud: { display: "flex", gap: 18, fontSize: 13, color: "#b9b0d6", marginBottom: 8, fontVariantNumeric: "tabular-nums" },
  canvas: { width: "100%", height: "auto", display: "block", borderRadius: 14, border: "1px solid #2c2740", background: "#07040f" },
  fx: { display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "12px 6px", borderRadius: 12, border: "1px solid #3a3357", background: "rgba(153,69,255,0.12)", color: "#e9e2ff", fontSize: 13, fontWeight: 700, cursor: "pointer" },
  later: { fontSize: 10.5, fontWeight: 600, color: "#8a80b0" },
  note: { fontSize: 12, color: "#8a80b0", lineHeight: 1.5, margin: "10px 0 0" },
  side: { display: "grid", gap: 14 },
  card: { background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 14, padding: 14 },
  cardT: { fontSize: 14, display: "block", marginBottom: 8 },
  qr: { width: "100%", maxWidth: 220, display: "block", margin: "0 auto 10px", borderRadius: 10, background: "#fff" },
  link: { display: "block", textAlign: "center", color: "#cabfff", fontWeight: 700, fontSize: 13 },
  feed: { fontSize: 13, padding: "6px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" },
};
