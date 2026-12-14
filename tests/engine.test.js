// tests/engine.test.js — headless engine tests (node --test)
import test from "node:test";
import assert from "node:assert/strict";
import {
  mulberry32, generateProblem, newRun, nextProblem, submitAnswer,
  serialize, deserialize, LEVELS, MAX_LEVEL, ROUND_GOALS, CHOICE_COUNT,
} from "../js/engine.js";

test("seeded RNG is deterministic", () => {
  const a = mulberry32(42), b = mulberry32(42);
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
  const c = mulberry32(43);
  assert.notEqual(mulberry32(42)(), c());
});

test("same run seed -> same problem sequence", () => {
  const s1 = newRun(7), s2 = newRun(7);
  for (let i = 0; i < 25; i++) {
    assert.deepEqual(nextProblem(s1), nextProblem(s2));
  }
});

test("serialize round-trips", () => {
  const s = newRun(99, { level: 4, stars: 12, bestStreak: 3 });
  nextProblem(s); submitAnswer(s, s.current.answer);
  const r = deserialize(serialize(s));
  assert.deepEqual(r, s);
});

test("bad save version throws", () => {
  assert.throws(() => deserialize(JSON.stringify({ v: 2 })));
  assert.throws(() => deserialize("not json"));
});

test("submit without active problem throws without mutating", () => {
  const s = newRun(1);
  assert.throws(() => submitAnswer(s, 3));
  assert.equal(s.stars, 0);
});

test("bad choice type throws", () => {
  const s = newRun(1); nextProblem(s);
  assert.throws(() => submitAnswer(s, "3"));
  assert.throws(() => submitAnswer(s, 3.5));
});

test("10k problems across every level x mode: all invariants hold", () => {
  const ops = ["+", "-", "×", "÷", "mixed"];
  let n = 0;
  for (let level = 1; level <= MAX_LEVEL; level++) {
    for (const op of ops) {
      const rng = mulberry32(level * 1000 + ops.indexOf(op));
      for (let i = 0; i < 400; i++) {
        const p = generateProblem(level, op, rng);
        n++;
        assert.ok(Number.isInteger(p.answer) && p.answer >= 0, `answer ${p.answer}`);
        assert.equal(p.choices.length, CHOICE_COUNT);
        assert.ok(p.choices.includes(p.answer), "answer in choices");
        assert.equal(new Set(p.choices).size, CHOICE_COUNT, "choices unique");
        assert.ok(p.choices.every(c => Number.isInteger(c) && c >= 0 && c <= 30));
        if (p.op === "-") assert.ok(p.a >= p.b, "takeaway never negative");
        if (p.op === "÷") assert.equal(p.a % p.b, 0, "division exact");
        if (p.op === "×") assert.ok(p.a <= 3 && p.b <= 5, "small concrete factors");
        if (p.op === "+") assert.ok(p.a >= 1 && p.b >= 1);
      }
    }
  }
  assert.equal(n, MAX_LEVEL * ops.length * 400);
});

test("level progression: ROUND_GOALS correct answers advance the level", () => {
  const s = newRun(5, { level: 1 });
  for (let i = 0; i < ROUND_GOALS; i++) {
    const p = nextProblem(s);
    const r = submitAnswer(s, p.answer);
    if (i < ROUND_GOALS - 1) assert.equal(r.levelUp, false);
    else assert.equal(r.levelUp, true);
  }
  assert.equal(s.level, 2);
  assert.equal(s.stars, ROUND_GOALS);
});

test("wrong answer resets streak, keeps stars", () => {
  const s = newRun(5);
  let p = nextProblem(s); submitAnswer(s, p.answer);
  assert.equal(s.streak, 1);
  p = nextProblem(s);
  const wrong = p.choices.find(c => c !== p.answer);
  const r = submitAnswer(s, wrong);
  assert.equal(r.correct, false);
  assert.equal(s.streak, 0);
  assert.equal(s.stars, 1);
});

test("max level does not overflow; stars keep flowing", () => {
  const s = newRun(3, { level: MAX_LEVEL });
  for (let i = 0; i < ROUND_GOALS * 3; i++) {
    const p = nextProblem(s);
    submitAnswer(s, p.answer);
    assert.ok(s.level <= MAX_LEVEL);
  }
  assert.ok(s.stars >= ROUND_GOALS * 3);
});

test("locked-op modeOp falls back to level ops (no impossible requests)", () => {
  // level 1 only teaches "+"; asking for "÷" must not crash or emit ÷
  const rng = mulberry32(11);
  for (let i = 0; i < 50; i++) {
    const p = generateProblem(1, "÷", rng);
    assert.equal(p.op, "+");
  }
});