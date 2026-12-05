import { describe, it, expect } from "vitest";
import { advance, newWorld, roundAt, tickAt, ROUND_MS, TICK_MS, type Stamped } from "../snake-sim";

const FX: Stamped[] = [
  { seq: 1, tick: 20, effect: "bowl" }, { seq: 2, tick: 40, effect: "rival" }, { seq: 3, tick: 41, effect: "wall" },
  { seq: 4, tick: 90, effect: "flip" }, { seq: 5, tick: 150, effect: "speed" }, { seq: 6, tick: 400, effect: "rival" },
];
const run = (round: number, fx: Stamped[], to: number) => { const w = newWorld(round); advance(w, fx, to); return w; };

describe("snake-sim", () => {
  it("gives the same game for the same round and effects", () => {
    expect(run(7, FX, 1500)).toEqual(run(7, FX, 1500));
  });
  it("a late joiner replaying in one go matches a viewer who watched frame by frame", () => {
    const live = newWorld(7);
    for (let t = 1; t <= 1500; t++) advance(live, FX, t);
    expect(live).toEqual(run(7, FX, 1500));
  });
  it("differs between rounds and when an effect is added", () => {
    expect(run(7, FX, 600)).not.toEqual(run(8, FX, 600));
    expect(run(7, FX, 600)).not.toEqual(run(7, FX.slice(0, 2), 600));
  });
  it("the bot scores, and keeps the board valid over a whole round", () => {
    const w = run(3, FX, Math.floor(ROUND_MS / TICK_MS));
    expect(w.best + w.score).toBeGreaterThan(0);
    expect(w.foods.length).toBeGreaterThan(0);
    for (const s of w.snake) { expect(s.x).toBeGreaterThanOrEqual(0); expect(s.x).toBeLessThan(30); expect(s.y).toBeGreaterThanOrEqual(0); expect(s.y).toBeLessThan(18); }
  });
  it("derives round and tick from the clock", () => {
    expect(roundAt(ROUND_MS * 5 + 1)).toBe(5);
    expect(tickAt(ROUND_MS * 5 + TICK_MS * 9 + 3)).toBe(9);
  });
});
