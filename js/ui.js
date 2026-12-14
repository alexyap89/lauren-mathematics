// ui.js — DOM layer. Imports the engine; the engine never knows this file exists.
import {
  newRun, nextProblem, submitAnswer, serialize, deserialize,
  LEVELS, MAX_LEVEL, ROUND_GOALS,
} from "./engine.js";

const SAVE_KEY = "lauren-math-v1";
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

// ---------- persistence ----------
const prefs = { sound: true, voice: true };
try {
  const p = JSON.parse(localStorage.getItem(SAVE_KEY + "-prefs"));
  if (p) Object.assign(prefs, p);
} catch { /* fresh prefs */ }
const savePrefs = () => localStorage.setItem(SAVE_KEY + "-prefs", JSON.stringify(prefs));

let state;
try {
  state = deserialize(localStorage.getItem(SAVE_KEY));
} catch { state = null; }
if (!state) state = newRun((Math.random() * 1e9) >>> 0);
const persist = () => localStorage.setItem(SAVE_KEY, serialize(state));

// ---------- audio (WebAudio chimes, no assets) ----------
let actx = null;
function ctx() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === "suspended") actx.resume();
  return actx;
}
function tone(freq, t0, dur, type = "sine", gain = 0.16) {
  const a = ctx();
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, a.currentTime + t0);
  g.gain.exponentialRampToValueAtTime(gain, a.currentTime + t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(a.currentTime + t0); o.stop(a.currentTime + t0 + dur + 0.05);
}
const sfx = {
  tap: () => prefs.sound && tone(660, 0, 0.07, "sine", 0.08),
  right: () => prefs.sound && (tone(523.25, 0, 0.16), tone(659.25, 0.09, 0.16), tone(783.99, 0.18, 0.3)),
  wrong: () => prefs.sound && tone(196, 0, 0.22, "triangle", 0.1),
  levelup: () => prefs.sound && [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.11, 0.3)),
  count: (n) => prefs.sound && tone(440 + (n % 12) * 28, 0, 0.09, "sine", 0.07),
};

// ---------- speech (built-in, for pre-readers) ----------
function say(text, rate = 0.95) {
  if (!prefs.voice || !("speechSynthesis" in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = rate; u.pitch = 1.15; u.lang = "en-US";
    speechSynthesis.speak(u);
  } catch { /* voice unavailable — silent is fine */ }
}

// ---------- screens ----------
const screens = { home: $("#screen-home"), play: $("#screen-play") };
function show(name) {
  for (const [k, el] of Object.entries(screens)) el.classList.toggle("hidden", k !== name);
  if (name === "home") renderHome();
}

// ---------- home ----------
function opUnlockLevel(op) {
  const lv = LEVELS.find((l) => l.ops.includes(op));
  return lv ? lv.level : null;
}
function renderHome() {
  $("#home-stars").textContent = `${state.stars} ⭐`;
  $("#home-streak").textContent = `${state.bestStreak} 🔥`;
  $("#home-solved").textContent = `${state.totalCorrect} ✓`;
  const lv = LEVELS[state.level - 1];
  $("#home-level-name").textContent = lv.label;
  $("#home-level-num").textContent = state.level >= MAX_LEVEL
    ? `LEVEL ${MAX_LEVEL} · SUPER MIXER` : `LEVEL ${state.level} / ${MAX_LEVEL}`;
  const dots = $("#home-dots");
  dots.innerHTML = "";
  for (let i = 0; i < ROUND_GOALS; i++) {
    const d = document.createElement("div");
    d.className = "dot-prog";
    d.innerHTML = `<i style="width:${i < state.roundsInLevel ? 100 : 0}%"></i>`;
    dots.appendChild(d);
  }
  for (const card of $$(".op-card")) {
    const op = card.dataset.op;
    const need = opUnlockLevel(op);
    const locked = need !== null && state.level < need;
    card.classList.toggle("locked", locked);
    const lock = card.querySelector(".lock");
    if (lock) lock.classList.toggle("hidden", !locked);
    const at = card.querySelector(".unlock-at");
    if (at) at.classList.toggle("hidden", !locked);
  }
}

// ---------- problem rendering ----------
function objSpan(obj, i, cls = "") {
  const s = document.createElement("span");
  s.className = `obj pop ${cls}`.trim();
  s.textContent = obj;
  s.style.animationDelay = `${i * 45}ms`;
  return s;
}

let counting = false;
function wireCounting(root) {
  // tapping any object counts it aloud — the built-in "count with me"
  const objs = [...root.querySelectorAll(".obj")];
  let n = 0;
  objs.forEach((el) => el.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    n += 1;
    el.classList.add("tapped", "counted");
    sfx.count(n);
    say(String(n), 1.1);
    setTimeout(() => el.classList.remove("tapped"), 220);
  }));
}

function renderProblem(p) {
  const stage = $("#stage");
  stage.innerHTML = "";
  $("#prompt").textContent = p.prompt;
  $("#prompt-op").textContent = { "+": "ADD", "-": "TAKE AWAY", "×": "GROUPS OF", "÷": "SHARE FAIRLY" }[p.op];

  if (p.visual.kind === "combine") {
    const row = document.createElement("div"); row.className = "vrow";
    const g1 = document.createElement("div"); g1.className = "vgroup";
    for (let i = 0; i < p.visual.groups[0]; i++) g1.appendChild(objSpan(p.obj, i));
    const plus = document.createElement("div"); plus.className = "op-big"; plus.textContent = "+";
    const g2 = document.createElement("div"); g2.className = "vgroup";
    for (let i = 0; i < p.visual.groups[1]; i++) g2.appendChild(objSpan(p.obj, i, ""));
    [...g2.children].forEach((el, i) => (el.style.animationDelay = `${(p.visual.groups[0] + i) * 45}ms`));
    row.append(g1, plus, g2); stage.appendChild(row);
  } else if (p.visual.kind === "takeaway") {
    const g = document.createElement("div"); g.className = "vgroup";
    const total = p.visual.groups[0], away = p.visual.away;
    for (let i = 0; i < total; i++) {
      const el = objSpan(p.obj, i);
      if (i >= total - away) el.classList.add("gone");
      g.appendChild(el);
    }
    stage.appendChild(g);
  } else if (p.visual.kind === "groups") {
    const wrap = document.createElement("div");
    wrap.style.cssText = "display:flex;flex-direction:column;gap:8px;align-items:center;";
    let idx = 0;
    p.visual.groups.forEach((n) => {
      const row = document.createElement("div"); row.className = "vgroup";
      row.style.cssText = "border:1.5px dashed var(--hair);border-radius:14px;padding:6px 12px;";
      for (let i = 0; i < n; i++) row.appendChild(objSpan(p.obj, idx++));
      wrap.appendChild(row);
    });
    stage.appendChild(wrap);
  } else if (p.visual.kind === "share") {
    const tot = document.createElement("div"); tot.className = "share-total";
    for (let i = 0; i < p.visual.total; i++) tot.appendChild(objSpan(p.obj, i));
    const plates = document.createElement("div"); plates.className = "plates";
    for (let i = 0; i < p.visual.plates; i++) {
      const pl = document.createElement("div"); pl.className = "plate"; pl.textContent = "plate";
      plates.appendChild(pl);
    }
    const arrow = document.createElement("div"); arrow.className = "op-big"; arrow.textContent = "↓";
    stage.append(tot, arrow, plates);
  }
  wireCounting(stage);

  const box = $("#choices");
  box.innerHTML = "";
  p.choices.forEach((c) => {
    const b = document.createElement("button");
    b.className = "choice"; b.textContent = c; b.dataset.val = c;
    b.addEventListener("click", () => onAnswer(b, c));
    box.appendChild(b);
  });
  $("#feedback").textContent = "";
  $("#feedback").className = "";
  speakProblem(p);
}

function speakProblem(p) {
  const o = p.obj === "🍎" ? "apples" : p.obj === "⭐" ? "stars" : p.obj === "🌸" ? "flowers"
    : p.obj === "🐟" ? "fish" : p.obj === "🍪" ? "cookies" : p.obj === "🎈" ? "balloons"
    : p.obj === "🦋" ? "butterflies" : p.obj === "🐢" ? "turtles" : p.obj === "🍓" ? "strawberries" : "cars";
  let line = p.prompt;
  if (p.op === "+") line = `${p.a} ${o} and ${p.b} more ${o}. ${p.prompt}`;
  else if (p.op === "-") line = `${p.a} ${o}. ${p.b} fly away. ${p.prompt}`;
  else if (p.op === "×") line = p.prompt.replace("groups of", "groups of").replace("—", ",");
  else if (p.op === "÷") line = p.prompt;
  setTimeout(() => say(line), 350);
}

// ---------- answering ----------
let wrongTries = 0;
function onAnswer(btn, val) {
  const p = state.current;
  const r = submitAnswer(state, val);
  persist();
  if (r.correct) {
    btn.classList.add("right");
    $$(".choice").forEach((b) => (b.disabled = true));
    sfx.right();
    const fb = $("#feedback");
    fb.textContent = ["Yes!", "Wonderful!", "Superb!", "Well done!", "Hooray!"][Math.floor(Math.random() * 5)] + ` — ${r.answer}`;
    fb.className = "good";
    say(`${r.answer}!`);
    if (state.streak > 0 && state.streak % 3 === 0) confetti(28);
    updateChips();
    setTimeout(() => {
      if (r.levelUp) { sfx.levelup(); confetti(70); levelUpOverlay(); }
      else nextRound();
    }, r.levelUp ? 350 : 950);
  } else {
    btn.classList.add("wrong");
    btn.disabled = true;
    sfx.wrong();
    const fb = $("#feedback");
    fb.textContent = "Almost — try again!";
    fb.className = "try";
    say("Try again", 1.0);
    wrongTries += 1;
    if (wrongTries >= 2) autoCount();
  }
}

function updateChips() {
  $("#chip-level").innerHTML = `Level <b>${state.level}</b>`;
  $("#chip-stars").textContent = state.stars;
  $("#chip-streak").textContent = state.streak;
}

function nextRound() {
  wrongTries = 0;
  nextProblem(state);
  persist();
  updateChips();
  renderProblem(state.current);
}

// ---------- hint / counting ----------
async function autoCount() {
  if (counting) return;
  counting = true;
  const objs = [...$("#stage").querySelectorAll(".obj:not(.gone)")];
  if (prefs.voice && "speechSynthesis" in window) speechSynthesis.cancel();
  for (let i = 0; i < objs.length; i++) {
    objs[i].classList.add("counted", "tapped");
    sfx.count(i + 1);
    say(String(i + 1), 1.15);
    await new Promise((r) => setTimeout(r, Math.max(620, 900 - i * 20)));
    objs[i].classList.remove("tapped");
  }
  const total = objs.length;
  if (total) {
    const fb = $("#feedback");
    fb.textContent = `Count them all: ${total}`;
    fb.className = "try";
    say(`All together: ${total}`, 0.95);
  }
  counting = false;
}

// ---------- overlays ----------
function confetti(n) {
  const colors = ["#C96442", "#D9A441", "#7D9B76", "#E7E0D4", "#F5E5DC"];
  for (let i = 0; i < n; i++) {
    const c = document.createElement("div");
    c.className = "confetti";
    c.style.left = Math.random() * 100 + "vw";
    c.style.background = colors[i % colors.length];
    c.style.animationDuration = 1.6 + Math.random() * 1.6 + "s";
    c.style.animationDelay = Math.random() * 0.5 + "s";
    if (i % 3 === 0) c.style.borderRadius = "50%";
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 4200);
  }
}

function levelUpOverlay() {
  const lv = LEVELS[state.level - 1];
  const root = $("#overlay-root");
  const ov = document.createElement("div");
  ov.className = "overlay";
  ov.innerHTML = `
    <div class="panel">
      <div class="big-emoji floaty">🏆</div>
      <h2>Level ${state.level}!</h2>
      <p class="serif" style="font-size:15px;color:var(--ink)">${lv.label}</p>
      <p>${state.stars} stars in the jar. ${state.bestStreak} best streak. You are a mathematician.</p>
      <button class="primary" id="ov-continue">Keep going ✦</button>
    </div>`;
  root.appendChild(ov);
  say(`Level ${state.level}! ${lv.label}. Wonderful work!`);
  ov.querySelector("#ov-continue").addEventListener("click", () => {
    ov.remove();
    nextRound();
  });
}

function toast(msg) {
  const root = $("#overlay-root");
  const t = document.createElement("div");
  t.className = "overlay";
  t.style.background = "transparent"; t.style.backdropFilter = "none";
  t.style.alignItems = "flex-end"; t.style.paddingBottom = "40px";
  t.innerHTML = `<div class="panel" style="padding:16px 20px"><p style="color:var(--ink)">${msg}</p></div>`;
  root.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

// ---------- wiring ----------
$("#btn-play").addEventListener("click", () => { sfx.tap(); show("play"); nextRound(); });
$("#btn-back").addEventListener("click", () => { sfx.tap(); if ("speechSynthesis" in window) speechSynthesis.cancel(); show("home"); });
$("#btn-hint").addEventListener("click", () => { sfx.tap(); autoCount(); });

for (const card of $$(".op-card")) {
  card.addEventListener("click", () => {
    const op = card.dataset.op;
    const need = opUnlockLevel(op);
    if (need !== null && state.level < need) {
      sfx.wrong();
      toast(`Groups unlock at level ${need}. Keep collecting stars!`);
      return;
    }
    sfx.tap();
    state.modeOp = op;
    persist();
    show("play");
    nextRound();
  });
}

const soundBtn = $("#btn-sound"), voiceBtn = $("#btn-voice");
function renderPrefs() {
  soundBtn.classList.toggle("off", !prefs.sound);
  voiceBtn.classList.toggle("off", !prefs.voice);
}
soundBtn.addEventListener("click", () => { prefs.sound = !prefs.sound; savePrefs(); renderPrefs(); sfx.tap(); });
voiceBtn.addEventListener("click", () => { prefs.voice = !prefs.voice; savePrefs(); renderPrefs(); if (!prefs.voice && "speechSynthesis" in window) speechSynthesis.cancel(); else say("Reading is on"); });
$("#btn-reset").addEventListener("click", () => {
  if (confirm("Grown-ups only: erase all progress and stars?")) {
    localStorage.removeItem(SAVE_KEY);
    state = newRun((Math.random() * 1e9) >>> 0);
    persist(); renderHome(); toast("Fresh start!");
  }
});

// first-gesture audio unlock (mobile policy)
document.addEventListener("pointerdown", function unlock() {
  try { ctx(); } catch { /* no audio — game still plays */ }
  document.removeEventListener("pointerdown", unlock);
}, { once: true });

renderPrefs();
renderHome();
show("home");