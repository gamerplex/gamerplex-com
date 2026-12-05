// Cyber Snake Stream engine. Deterministic: the same round and effect list give the same game in every browser.

export const W = 30, H = 18;
export const TICK_MS = 105;
export const ROUND_MS = 300_000;
// An effect lands this many ticks after the server accepts it, so every viewer has it in time.
export const LEAD_TICKS = 10;
const SPEED_TICKS = 57, FLIP_TICKS = 48, WALL_TICKS = 114, DEAD_TICKS = 15;

export type P = { x: number; y: number };
export type Effect = "fruit" | "bowl" | "wall" | "speed" | "flip" | "rival";
export const EFFECT_IDS: Effect[] = ["fruit", "bowl", "wall", "speed", "flip", "rival"];
export type Stamped = { seq: number; tick: number; effect: Effect };
export type Rival = { body: P[]; dir: P; color: string };
export type World = {
  rng: number; tick: number;
  snake: P[]; dir: P; rivals: Rival[]; foods: P[]; walls: { p: P; until: number }[];
  score: number; best: number; crashes: number;
  speedUntil: number; flipUntil: number; deadUntil: number;
};

const RIVAL_COLORS = ["#b388ff", "#ff9f43", "#4cc9f0"];
const DIRS: P[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
const key = (p: P) => p.y * W + p.x;
const inside = (p: P) => p.x >= 0 && p.y >= 0 && p.x < W && p.y < H;

export const roundAt = (ms: number) => Math.floor(ms / ROUND_MS);
export const tickAt = (ms: number) => Math.floor((ms - roundAt(ms) * ROUND_MS) / TICK_MS);

// mulberry32, state kept on the world so replays match.
function rand(w: World): number {
  w.rng = (w.rng + 0x6d2b79f5) >>> 0;
  let t = w.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function freshSnake(): Pick<World, "snake" | "dir"> {
  const y = Math.floor(H / 2);
  return { snake: [{ x: 6, y }, { x: 5, y }, { x: 4, y }], dir: { x: 1, y: 0 } };
}

function freeCell(w: World): P {
  const taken = new Set([...w.snake, ...w.rivals.flatMap((r) => r.body), ...w.foods, ...w.walls.map((x) => x.p)].map(key));
  for (let i = 0; i < 400; i++) {
    const p = { x: Math.floor(rand(w) * W), y: Math.floor(rand(w) * H) };
    if (!taken.has(key(p))) return p;
  }
  return { x: 0, y: 0 };
}

export function newWorld(round: number): World {
  const w: World = {
    rng: Math.imul(round + 1, 2654435761) >>> 0, tick: 0, ...freshSnake(), rivals: [], foods: [], walls: [],
    score: 0, best: 0, crashes: 0, speedUntil: 0, flipUntil: 0, deadUntil: 0,
  };
  w.foods.push(freeCell(w));
  return w;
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

function step(w: World) {
  const blocked = new Set([...w.snake.slice(0, -1), ...w.rivals.flatMap((r) => r.body), ...w.walls.map((x) => x.p)].map(key));
  let d: P | null = plan(w, w.snake[0], blocked);
  if (w.tick < w.flipUntil && rand(w) < 0.55) d = DIRS[Math.floor(rand(w) * 4)]; // confused
  if (!d) d = w.dir;
  const head = { x: w.snake[0].x + d.x, y: w.snake[0].y + d.y };
  if (!inside(head) || blocked.has(key(head))) {
    w.crashes += 1;
    w.best = Math.max(w.best, w.score);
    w.deadUntil = w.tick + DEAD_TICKS;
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

function applyEffect(w: World, e: Effect) {
  if (w.deadUntil) return;
  if (e === "speed") w.speedUntil = w.tick + SPEED_TICKS;
  if (e === "flip") w.flipUntil = w.tick + FLIP_TICKS;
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
      if (inside(p) && !body.has(key(p))) w.walls.push({ p, until: w.tick + WALL_TICKS });
    }
    w.foods = w.foods.filter((f) => !w.walls.some((x) => x.p.x === f.x && x.p.y === f.y));
    if (w.foods.length === 0) w.foods.push(freeCell(w));
  }
}

// Advance to `toTick`. `effects` must be sorted by (tick, seq); each applies at the start of its tick.
export function advance(w: World, effects: Stamped[], toTick: number) {
  let i = effects.findIndex((e) => e.tick > w.tick);
  if (i < 0) i = effects.length;
  while (w.tick < toTick) {
    w.tick += 1;
    w.walls = w.walls.filter((x) => x.until > w.tick);
    if (w.deadUntil && w.tick >= w.deadUntil) {
      Object.assign(w, freshSnake(), { score: 0, deadUntil: 0, speedUntil: 0, flipUntil: 0, walls: [], rivals: [] });
    }
    for (; i < effects.length && effects[i].tick === w.tick; i++) applyEffect(w, effects[i].effect);
    if (w.deadUntil) continue;
    step(w);
    if (!w.deadUntil && w.tick < w.speedUntil) step(w);
  }
}

export const sortEffects = (a: Stamped, b: Stamped) => a.tick - b.tick || a.seq - b.seq;
