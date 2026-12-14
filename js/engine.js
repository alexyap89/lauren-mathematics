// engine.js — DOM-free pure state machine for Lauren Mathematics.
// Seeded, deterministic, headless-testable. UI imports this; never the reverse.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

export const OBJECTS = ["🍎", "⭐", "🌸", "🐟", "🍪", "🎈", "🦋", "🐢", "🍓", "🚗"];

// Level curve for a 5-year-old: easy, concrete, one new idea at a time.
// ops per level; max = largest total; ROUND_GOALS = problems to clear a level.
export const LEVELS = [
  { level: 1,  ops: ["+"],            max: 5,  label: "Adding to 5" },
  { level: 2,  ops: ["-"],            max: 5,  label: "Taking away" },
  { level: 3,  ops: ["+"],            max: 10, label: "Adding to 10" },
  { level: 4,  ops: ["-"],            max: 10, label: "Subtracting from 10" },
  { level: 5,  ops: ["×"],            max: 10, label: "Groups of two and three" },
  { level: 6,  ops: ["+", "-"],       max: 20, label: "Adding and taking away to 20" },
  { level: 7,  ops: ["÷"],            max: 12, label: "Sharing fairly" },
  { level: 8,  ops: ["×"],            max: 15, label: "Bigger groups" },
  { level: 9,  ops: ["+", "-", "×"],  max: 20, label: "Mixing it up" },
  { level: 10, ops: ["+", "-", "×", "÷"], max: 20, label: "Super mixer" },
];
export const MAX_LEVEL = LEVELS.length;
export const ROUND_GOALS = 5;      // correct answers to clear a level
export const CHOICE_COUNT = 3;

function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }

function distractors(rng, answer, op) {
  const set = new Set([answer]);
  const deltas = [1, 2, -1, -2, 3, -3];
  // shuffle deltas deterministically
  for (let i = deltas.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deltas[i], deltas[j]] = [deltas[j], deltas[i]];
  }
  for (const d of deltas) {
    if (set.size >= CHOICE_COUNT) break;
    const cand = answer + d;
    if (cand < 0 || cand > 30) continue;
    set.add(cand);
  }
  let extra = answer + 4;
  while (set.size < CHOICE_COUNT) { if (!set.has(extra)) set.add(extra); extra++; }
  const out = [...set];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Generate one problem. Returns a plain JSON-serialisable object.
// visual spec lets the UI render concretely: groups of emoji objects.
export function generateProblem(level, modeOp, rng) {
  const lv = LEVELS[Math.min(Math.max(level, 1), MAX_LEVEL) - 1];
  const ops = (modeOp && modeOp !== "mixed" && lv.ops.includes(modeOp)) ? [modeOp] : lv.ops;
  const op = pick(rng, ops);
  const obj = pick(rng, OBJECTS);
  const p = { op, obj, level: lv.level, label: lv.label };

  if (op === "+") {
    const total = 2 + Math.floor(rng() * (lv.max - 1)); // total >= 2
    let a = 1 + Math.floor(rng() * (total - 1));
    const b = total - a;
    a = Math.max(1, a);
    p.a = a; p.b = total - a; p.answer = total;
    p.prompt = "How many in all?";
    p.visual = { kind: "combine", groups: [a, total - a], obj };
  } else if (op === "-") {
    const total = 2 + Math.floor(rng() * (lv.max - 1));
    const away = 1 + Math.floor(rng() * (total - 1));
    p.a = total; p.b = away; p.answer = total - away;
    p.prompt = "How many are left?";
    p.visual = { kind: "takeaway", groups: [total], away, obj };
  } else if (op === "×") {
    // concrete: g groups of n, kept small and visual
    const g = pick(rng, [2, 3]);
    const n = 2 + Math.floor(rng() * (lv.max >= 15 ? 4 : 3)); // groups of 2..4 (or 2..5)
    p.a = g; p.b = n; p.answer = g * n;
    p.prompt = `${g} groups of ${n} — how many in all?`;
    p.visual = { kind: "groups", groups: Array(g).fill(n), obj };
  } else { // ÷ — sharing fairly, always exact
    const d = pick(rng, [2, 3]);
    const each = 1 + Math.floor(rng() * Math.max(1, Math.floor(lv.max / d)));
    const total = d * each;
    p.a = total; p.b = d; p.answer = each;
    p.prompt = `Share ${total} between ${d} plates — how many on each?`;
    p.visual = { kind: "share", plates: d, total, each, obj };
  }

  p.choices = distractors(rng, p.answer, op);
  if (!p.choices.includes(p.answer)) throw new Error("answer missing from choices");
  return p;
}

export function newRun(seed, opts = {}) {
  return {
    v: 1,
    seed: seed >>> 0,
    rngTicks: 0,
    level: Math.min(Math.max(opts.level || 1, 1), MAX_LEVEL),
    modeOp: opts.modeOp || "mixed",
    stars: opts.stars || 0,
    streak: 0,
    bestStreak: opts.bestStreak || 0,
    roundsInLevel: 0,
    totalCorrect: opts.totalCorrect || 0,
    totalAsked: opts.totalAsked || 0,
    current: null,
  };
}

// Deterministic: rng state is (seed + ticks) so serialize stays tiny.
function rngFor(state) {
  const r = mulberry32((state.seed ^ Math.imul(state.rngTicks, 0x9E3779B1)) >>> 0);
  for (let i = 0; i < 4; i++) r(); // warm-up
  return r;
}

export function nextProblem(state) {
  const rng = rngFor(state);
  state.rngTicks += 1;
  state.current = generateProblem(state.level, state.modeOp, rng);
  state.totalAsked += 1;
  return state.current;
}

export function submitAnswer(state, choice) {
  const p = state.current;
  if (!p) throw new Error("no active problem");
  if (typeof choice !== "number" || !Number.isInteger(choice)) throw new Error("bad choice");
  let levelUp = false;
  const correct = choice === p.answer;
  if (correct) {
    state.streak += 1;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.stars += 1;
    state.totalCorrect += 1;
    state.roundsInLevel += 1;
    if (state.roundsInLevel >= ROUND_GOALS && state.level < MAX_LEVEL) {
      state.level += 1;
      state.roundsInLevel = 0;
      levelUp = true;
    } else if (state.roundsInLevel >= ROUND_GOALS) {
      state.roundsInLevel = 0; // max level: keep playing, stars keep flowing
    }
  } else {
    state.streak = 0;
  }
  return { correct, levelUp, answer: p.answer, streak: state.streak };
}

export function serialize(state) { return JSON.stringify(state); }
export function deserialize(json) {
  const s = JSON.parse(json);
  if (!s || s.v !== 1) throw new Error("bad save version");
  return s;
}