"use client";

// Cyber Snake Stream (Beta): a scripted bot plays, viewers throw effects at it.
// This page is the stream scene: it runs anywhere, and is what gets captured when we broadcast.
// Effects fire from the buttons today. Flipcash tips will fire them once the payment watcher runs.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const W = 30, H = 18, CELL = 24;
type P = { x: number; y: number };
type Effect = "fruit" | "bowl" | "wall" | "speed" | "flip" | "rival";
// `later` is the planned tip size once Flipcash tips trigger effects; everything is free in beta.
const EFFECTS: { id: Effect; icon: string; label: string; what: string; later: string }[] = [
  { id: "fruit", icon: "🍒", label: "Fruit", what: "One snack appears", later: "$0.01" },
  { id: "bowl", icon: "🍇", label: "Fruit bowl", what: "Eight snacks appear", later: "$0.10" },
  { id: "wall", icon: "🧱", label: "Drop a wall", what: "A wall lands right in front of the snake", later: "$0.10" },
  { id: "speed", icon: "⚡", label: "Speed up", what: "Double speed for 6 seconds", later: "$0.10" },
  { id: "flip", icon: "🔄", label: "Flip controls", what: "The bot steers badly for 5 seconds", later: "$0.25" },
  { id: "rival", icon: "🐍", label: "Rival snake", what: "Another snake joins and fights for the food (up to 3)", later: "$1.00" },
];
const RIVAL_COLORS = ["#b388ff", "#ff9f43", "#4cc9f0"];
const DIRS: P[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
const key = (p: P) => p.y * W + p.x;
const inside = (p: P) => p.x >= 0 && p.y >= 0 && p.x < W && p.y < H;

type Rival = { body: P[]; dir: P; color: string };
type World = {
  snake: P[]; dir: P; rivals: Rival[]; foods: P[]; walls: { p: P; until: number }[];
  score: number; best: number; crashes: number;
  speedUntil: number; flipUntil: number; deadUntil: number; acc: number;
};

function freshSnake(): Pick<World, "snake" | "dir"> {
  const y = Math.floor(H / 2);
  return { snake: [{ x: 6, y }, { x: 5, y }, { x: 4, y }], dir: { x: 1, y: 0 } };
}

function freeCell(w: World): P {
  const taken = new Set([...w.snake, ...w.rivals.flatMap((r) => r.body), ...w.foods, ...w.walls.map((x) => x.p)].map(key));
  for (let i = 0; i < 400; i++) {
    const p = { x: Math.floor(Math.random() * W), y: Math.floor(Math.random() * H) };
    if (!taken.has(key(p))) return p;
  }
  return { x: 0, y: 0 };
}

// Shortest safe first step toward any food; null when boxed in.
function plan(w: World, head: P, blocked: Set<number>): P | null {
  const food = new Set(w.foods.map(key));
  const seen = new Set<number>([key(head)]);
  const queue: { p: P; first: P }[] = [];
  for (const d of DIRS) {
    const p = { x: head.x + d.x, y: head.y + d.y };
    if (inside(p) && !blocked.has(key(p))) { queue.push({ p, first: d }); seen.add(key(p)); }
  }
  const fallback = queue[0]?.first ?? null;
  for (let i = 0; i < queue.length; i++) {
    const { p, first } = queue[i];
    if (food.has(key(p))) return first;
    for (const d of DIRS) {
      const n = { x: p.x + d.x, y: p.y + d.y };
      if (inside(n) && !blocked.has(key(n)) && !seen.has(key(n))) { seen.add(key(n)); queue.push({ p: n, first }); }
    }
  }
  return fallback;
}

function eat(w: World, head: P): boolean {
  const at = w.foods.findIndex((f) => f.x === head.x && f.y === head.y);
  if (at < 0) return false;
  w.foods.splice(at, 1);
  if (w.foods.length === 0) w.foods.push(freeCell(w));
  return true;
}

function step(w: World, now: number) {
  const solid = () => new Set([...w.snake.slice(0, -1), ...w.rivals.flatMap((r) => r.body), ...w.walls.map((x) => x.p)].map(key));
  const blocked = solid();
  let d: P | null = plan(w, w.snake[0], blocked);
  if (now < w.flipUntil && Math.random() < 0.55) d = DIRS[Math.floor(Math.random() * 4)]; // confused
  if (!d) d = w.dir;
  const head = { x: w.snake[0].x + d.x, y: w.snake[0].y + d.y };
  if (!inside(head) || blocked.has(key(head))) {
    w.crashes += 1;
    w.best = Math.max(w.best, w.score);
    w.deadUntil = now + 1600;
    return;
  }
  w.dir = d;
  w.snake.unshift(head);
  if (eat(w, head)) w.score += 10; else w.snake.pop();

  // Rivals play by the same rules; one that crashes just leaves.
  w.rivals = w.rivals.filter((r) => {
    const others = new Set([...w.snake, ...w.rivals.filter((o) => o !== r).flatMap((o) => o.body), ...r.body.slice(0, -1), ...w.walls.map((x) => x.p)].map(key));
    const rd = plan(w, r.body[0], others) ?? r.dir;
    const rh = { x: r.body[0].x + rd.x, y: r.body[0].y + rd.y };
    if (!inside(rh) || others.has(key(rh))) return false;
    r.dir = rd;
    r.body.unshift(rh);
    if (!eat(w, rh)) r.body.pop();
    return true;
  });
}

function apply(w: World, e: Effect, now: number) {
  if (e === "speed") w.speedUntil = now + 6000;
  if (e === "flip") w.flipUntil = now + 5000;
  if (e === "fruit") w.foods.push(freeCell(w));
  if (e === "bowl") for (let i = 0; i < 8; i++) w.foods.push(freeCell(w));
  if (e === "rival" && w.rivals.length < 3) {
    const start = freeCell(w);
    w.rivals.push({ body: [start], dir: { x: 1, y: 0 }, color: RIVAL_COLORS[w.rivals.length % RIVAL_COLORS.length] });
  }
  if (e === "wall") {
    // Three cells ahead, five wide, across the snake's path.
    const h = w.snake[0], side = { x: w.dir.y, y: w.dir.x };
    const body = new Set([...w.snake, ...w.rivals.flatMap((r) => r.body)].map(key));
    for (let i = -2; i <= 2; i++) {
      const p = { x: h.x + w.dir.x * 3 + side.x * i, y: h.y + w.dir.y * 3 + side.y * i };
      if (inside(p) && !body.has(key(p))) w.walls.push({ p, until: now + 12000 });
    }
    w.foods = w.foods.filter((f) => !w.walls.some((x) => x.p.x === f.x && x.p.y === f.y));
    if (w.foods.length === 0) w.foods.push(freeCell(w));
  }
}

function draw(ctx: CanvasRenderingContext2D, w: World, now: number) {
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
  const dead = now < w.deadUntil;
  w.snake.forEach((s, i) => {
    ctx.fillStyle = dead ? "#ff5a6a" : i === 0 ? "#14F195" : now < w.flipUntil ? "#ffd166" : "#0fbf78";
    ctx.fillRect(s.x * CELL + 2, s.y * CELL + 2, CELL - 4, CELL - 4);
  });
  if (dead) {
    ctx.fillStyle = "rgba(7,4,15,0.6)"; ctx.fillRect(0, 0, W * CELL, H * CELL);
    ctx.fillStyle = "#ff5a6a"; ctx.font = "800 64px system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("CRASH", (W * CELL) / 2, (H * CELL) / 2 + 20);
  }
}

export default function StreamView() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const [hud, setHud] = useState({ score: 0, best: 0, crashes: 0 });
  const [feed, setFeed] = useState<{ id: number; text: string }[]>([]);
  const [pay, setPay] = useState<{ payUrl: string; qr: string } | null>(null);

  useEffect(() => {
    const w: World = { ...freshSnake(), rivals: [], foods: [], walls: [], score: 0, best: 0, crashes: 0, speedUntil: 0, flipUntil: 0, deadUntil: 0, acc: 0 };
    w.foods.push(freeCell(w));
    world.current = w;
    const ctx = canvas.current?.getContext("2d");
    let raf = 0, last = performance.now(), shown = "";
    const loop = (now: number) => {
      const dt = Math.min(200, now - last); last = now;
      w.walls = w.walls.filter((x) => x.until > now);
      if (w.deadUntil && now >= w.deadUntil) { Object.assign(w, freshSnake(), { score: 0, deadUntil: 0, speedUntil: 0, flipUntil: 0, walls: [], rivals: [] }); }
      if (now >= w.deadUntil) {
        w.acc += dt;
        const every = now < w.speedUntil ? 50 : 105;
        while (w.acc >= every && now >= w.deadUntil) { w.acc -= every; step(w, now); }
      }
      if (ctx) draw(ctx, w, now);
      const s = `${w.score}|${w.best}|${w.crashes}`;
      if (s !== shown) { shown = s; setHud({ score: w.score, best: w.best, crashes: w.crashes }); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    let live = true;
    fetch("/api/flipcash/intent").then((r) => (r.ok ? r.json() : null)).then((j) => { if (live && j?.payUrl && j?.qr) setPay(j); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const fire = (e: (typeof EFFECTS)[number]) => {
    const w = world.current;
    if (!w || performance.now() < w.deadUntil) return;
    apply(w, e.id, performance.now());
    setFeed((f) => [{ id: Date.now(), text: `${e.icon} You: ${e.label.toLowerCase()}` }, ...f].slice(0, 5));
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
          <p style={S.note}>Everything is free while in beta. "Later" is the planned tip size in $GAME once Flipcash tips trigger effects.</p>
        </div>

        <aside style={S.side}>
          <div style={S.card}>
            <b style={S.cardT}>Join on Flipcash</b>
            {pay ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={pay.qr} alt="QR code to the Gamerplex chat on Flipcash" style={S.qr} />
                <a href={pay.payUrl} target="_blank" rel="noopener noreferrer" style={S.link} data-testid="stream-flipcash-link">Open in Flipcash ↗</a>
              </>
            ) : (
              <p style={S.note}>Flipcash link unavailable right now.</p>
            )}
            <p style={S.note}>
              Scan with the Flipcash app to open the Gamerplex chat, where you can tip in $GAME.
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
