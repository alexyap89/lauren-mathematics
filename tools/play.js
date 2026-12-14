// tools/play.js — headless autoplay: a perfect player clears the whole curve.
// Run after any numbers change: node tools/play.js --seed 7
import { newRun, nextProblem, submitAnswer, LEVELS, MAX_LEVEL, ROUND_GOALS, CHOICE_COUNT } from "../js/engine.js";

const seed = Number(process.argv.includes("--seed") ? process.argv[process.argv.indexOf("--seed") + 1] : 7);
const state = newRun(seed);
const rows = [];
let guard = 0;
let clearedMax = false;

while (guard < 100000) {
  guard++;
  const p = nextProblem(state);
  const prevLevel = state.level;
  // perfect player: always picks the true answer
  const r = submitAnswer(state, p.answer);
  if (r.levelUp) {
    rows.push(`level ${state.level - 1} cleared -> next: ${LEVELS[state.level - 1].label}`);
  }
  // at max level the engine wraps rounds instead of leveling: a full round
  // cycle completed there == the whole curve is reachable
  if (prevLevel === MAX_LEVEL && state.level === MAX_LEVEL && state.roundsInLevel === 0) {
    clearedMax = true;
    break;
  }
}

// accuracy stats for a "distractor-taker" (picks wrong on purpose sometimes) — sanity on choice sets
let wrongPickable = 0, asked = 0;
const s2 = newRun(seed ^ 0xBEEF);
for (let i = 0; i < 500; i++) {
  const p = nextProblem(s2);
  asked++;
  if (p.choices.filter((c) => c !== p.answer).length === CHOICE_COUNT - 1) wrongPickable++;
}

console.log(`autoplay seed=${seed}`);
for (const r of rows) console.log(" ", r);
console.log(`  reached level ${state.level} in ${guard} problems | stars ${state.stars} | best streak ${state.bestStreak}`);
console.log(`  distractor sanity: ${wrongPickable}/${asked} problems had exactly ${CHOICE_COUNT - 1} wrong choices`);
if (clearedMax) {
  console.log("  PERFECT PLAYER CLEARS THE FULL CURVE — reachable ✓");
  process.exit(0);
} else {
  console.log("  UNREACHABLE — guard tripped");
  process.exit(1);
}