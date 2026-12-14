// lint.js — fails the build on safety or playability violations.
// Playability invariants import the ENGINE (single source of truth — never duplicate).
import { generateProblem, LEVELS, MAX_LEVEL, CHOICE_COUNT, mulberry32 } from "./js/engine.js";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

let fails = 0;
const fail = (msg) => { console.error("LINT FAIL:", msg); fails++; };

// --- 1. syntax check every JS file (node --check) ---
function walk(dir, out = []) {
  for (const e of readdirSync(dir)) {
    if (e === ".git" || e === "node_modules") continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith(".js")) out.push(p);
  }
  return out;
}
for (const f of walk(".")) {
  try { execFileSync(process.execPath, ["--check", f], { stdio: "pipe" }); }
  catch (e) { fail(`syntax: ${f}\n${e.stderr?.toString().slice(0, 300)}`); }
}

// --- 2. safety patterns on all shipped text (synthetic-content rule) ---
const TEXT_EXT = [".js", ".html", ".css", ".json", ".md"];
const patterns = [
  { re: /\b\d{7,}\b/g, why: "long digit run (possible record number)" },
  { re: /[\w.+-]+@[\w-]+\.[\w.]+/g, why: "email address" },
  { re: /\b(?:Mr|Mrs|Ms|Dr|Prof)\s+[A-Z][a-z]+/g, why: "honorific + surname" },
  { re: /\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{4}\b/g, why: "phone-number-like pattern" },
];
for (const f of walk(".")) {
  if (!TEXT_EXT.some((x) => f.endsWith(x))) continue;
  const txt = readFileSync(f, "utf8");
  for (const { re, why } of patterns) {
    const m = txt.match(re);
    if (m) fail(`${f}: ${why} -> ${m.slice(0, 3).join(", ")}`);
  }
}
// README carries version numbers/dates legitimately but no PII; still scanned above.

// --- 3. playability: every level x op produces valid, answerable problems ---
const ops = ["+", "-", "×", "÷", "mixed"];
let n = 0;
for (let level = 1; level <= MAX_LEVEL; level++) {
  for (const op of ops) {
    const rng = mulberry32(0xC0FFEE ^ (level * 31 + op.length));
    for (let i = 0; i < 300; i++) {
      const p = generateProblem(level, op, rng);
      n++;
      if (!p.choices.includes(p.answer)) fail(`level ${level} ${op}: answer not among choices`);
      if (new Set(p.choices).size !== CHOICE_COUNT) fail(`level ${level} ${op}: duplicate choices`);
      if (p.op === "-" && p.a < p.b) fail(`level ${level}: negative result possible`);
      if (p.op === "÷" && p.a % p.b !== 0) fail(`level ${level}: inexact division`);
      if (p.answer < 0 || p.answer > 30) fail(`level ${level} ${op}: answer out of kid range (${p.answer})`);
      if (!p.prompt || !p.visual || !p.obj) fail(`level ${level} ${op}: incomplete problem`);
    }
  }
}

// --- 4. content/data integrity: every level defines ops the engine accepts ---
const VALID_OPS = new Set(["+", "-", "×", "÷"]);
for (const lv of LEVELS) {
  if (!lv.ops.length) fail(`level ${lv.level}: no ops`);
  for (const o of lv.ops) if (!VALID_OPS.has(o)) fail(`level ${lv.level}: unknown op ${o}`);
  if (!(lv.max >= 2)) fail(`level ${lv.level}: max too small`);
}

console.log(fails === 0
  ? `lint OK — ${n} problems validated across ${MAX_LEVEL} levels x ${ops.length} modes, syntax + safety clean`
  : `${fails} lint failure(s)`);
process.exit(fails === 0 ? 0 : 1);