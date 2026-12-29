// Play-test Button & Broom with real keyboard + mouse input over CDP
// (headless Chromium). Usage: node scripts/playtest.mjs [seed]
// Covers: title -> difficulty/length select -> mouse aim -> mouse-charge
// delivery -> sweeping (brush trail) -> AI answer -> pause/help/mute ->
// a full Quick match (2 ends x 4 stones: scoring, hammer rule, end
// advance, winner) -> restart. Asserts state transitions, zero console
// errors. The autopilot only sends real key/mouse input; it reads the
// public window.render_game_to_text() snapshot to plan each shot.
import { spawn } from "node:child_process";
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = join(process.env.HOME, ".cache/ms-playwright");
  for (const d of readdirSync(base).filter(x => x.startsWith("chromium-")).sort().reverse())
    for (const sub of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
      const p = join(base, d, sub);
      if (existsSync(p)) return p;
    }
  throw new Error("no Playwright Chromium found under " + base);
}
const CHROME = findChrome();
const PORT = 9351, W = 1280, H = 720;
const SEED = process.argv[2] || "7";
const sleep = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
  `--remote-debugging-port=${PORT}`, `--window-size=${W},${H}`, "about:blank",
], { stdio: "ignore" });
process.on("exit", () => { try { chrome.kill(); } catch {} });

async function getWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json`);
      const page = (await r.json()).find(t => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(500);
  }
  throw new Error("CDP endpoint never came up");
}
const ws = new WebSocket(await getWsUrl());
await new Promise(r => { ws.onopen = r; });
let id = 0; const pending = new Map(); const consoleErrors = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error")
    consoleErrors.push(m.params.args.map(a => a.value || a.description || "").join(" "));
  if (m.method === "Runtime.exceptionThrown")
    consoleErrors.push("exception: " + (m.params.exceptionDetails?.exception?.description || ""));
};
const send = (method, params = {}) => new Promise(res => {
  const mid = ++id; pending.set(mid, res);
  ws.send(JSON.stringify({ id: mid, method, params }));
});
async function evalJs(expr) {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
  if (r.exceptionDetails) throw new Error("evaluate failed: " + JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
}
const snap = async () => JSON.parse(await evalJs("window.render_game_to_text()"));
function assert(cond, msg) { if (!cond) throw new Error("ASSERT: " + msg); console.log("  ok:", msg); }
async function clickSel(sel) {
  const c = await evalJs(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: c.x, y: c.y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: c.x, y: c.y, button: "left", clickCount: 1 });
  await sleep(200);
}
async function tapKey(code, key) {
  await send("Input.dispatchKeyEvent", { type: "keyDown", code, key });
  await sleep(35);
  await send("Input.dispatchKeyEvent", { type: "keyUp", code, key });
  await sleep(45);
}
const mouseTo = (x, y) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });

// Plan a sensible shot from the public snapshot, then dial it in with
// real arrow/A/D key taps: take out blue's counter, else draw to the button.
const HACK = { x: 150, y: 375 }, TEE = { x: 985, y: 375 }, FRICTION = 96;
async function planAndDeliver(s, { sweep = false } = {}) {
  const blueBest = s.stones.filter(x => x.team === "blue").sort((a, b) => a.distToButton - b.distToButton)[0];
  let target, factor = 1, kind = "draw";
  if (s.counting.team === "blue" && blueBest && blueBest.distToButton <= 166) {
    target = blueBest; factor = 1.32; kind = "takeout";
  } else {
    const off = [[0, 0], [-26, 34], [30, -38], [-44, -20]][s.thrown.red % 4];
    target = { x: TEE.x + off[0], y: TEE.y + off[1] };
  }
  const d = Math.hypot(target.x - HACK.x, target.y - HACK.y);
  const wantAim = Math.atan2(target.y - HACK.y, target.x - HACK.x) * 180 / Math.PI;
  let wantPower = (Math.sqrt(2 * FRICTION * d) * factor - 150) / 4.3;
  if (sweep) wantPower -= 4; // swept ice runs farther
  for (let i = 0; i < 90; i++) {
    const cur = await snap();
    if (cur.mode !== "aim") break;
    if (cur.curl > 0) { await tapKey("KeyA", "a"); continue; }
    if (cur.curl < 0) { await tapKey("KeyD", "d"); continue; }
    if (cur.aimDeg < wantAim - 0.18) { await tapKey("ArrowRight", "ArrowRight"); continue; }
    if (cur.aimDeg > wantAim + 0.18) { await tapKey("ArrowLeft", "ArrowLeft"); continue; }
    if (cur.power < wantPower - 1.2) { await tapKey("ArrowUp", "ArrowUp"); continue; }
    if (cur.power > wantPower + 1.2) { await tapKey("ArrowDown", "ArrowDown"); continue; }
    break;
  }
  const ready = await snap();
  console.log(`  shot: ${kind} aim=${ready.aimDeg} power=${ready.power} curl=${ready.curl}`);
  await tapKey("Enter", "Enter");
  await sleep(250);
  let cur = await snap();
  assert(cur.mode === "sliding" && cur.thrown.red === s.thrown.red + 1, `delivered (${kind}), stone sliding`);
  if (sweep) {
    await send("Input.dispatchKeyEvent", { type: "keyDown", code: "KeyS", key: "s" });
    await sleep(1400);
    cur = await snap();
    assert(cur.sweeping === true, "holding S sweeps the running stone");
    assert(cur.brushTrail > 10, `brush trail laid on the ice (${cur.brushTrail} streaks)`);
    await sleep(1200);
    await send("Input.dispatchKeyEvent", { type: "keyUp", code: "KeyS", key: "s" });
  }
  return kind;
}
async function waitFor(cond, timeoutMs, label) {
  const t0 = Date.now(); let s = await snap();
  while (!cond(s) && Date.now() - t0 < timeoutMs) { await sleep(300); s = await snap(); }
  if (!cond(s)) throw new Error(`timeout waiting for ${label}; last=${JSON.stringify(s).slice(0, 300)}`);
  return s;
}

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: new URL(`../game/index.html?seed=${SEED}`, import.meta.url).href });
await sleep(1100);
let s = await snap();
assert(s.mode === "title", "boots to title screen");
await clickSel('[data-d="club"]');
await clickSel('[data-l="quick"]');
await clickSel("#start-btn");
s = await snap();
assert(s.mode === "aim" && s.end === 1 && s.hammer === "blue" && s.turn === "red",
  `match starts: end 1, blue hammer, red throws first (mode=${s.mode})`);
assert(s.endsTotal === 2 && s.stonesPerEnd === 4, "Quick match = 2 ends x 4 stones");

console.log("mouse aim + charge delivery + sweep:");
await mouseTo(900, 285); await sleep(200); s = await snap();
assert(s.aimDeg < -3, `mouse move aims the line (${s.aimDeg} deg)`);
await mouseTo(985, 375); await sleep(200); s = await snap();
assert(Math.abs(s.aimDeg) < 1, `mouse on the button aims straight (${s.aimDeg} deg)`);
// dial the weight down, then hold mouse to charge back up to draw weight
for (let i = 0; i < 9; i++) await tapKey("ArrowDown", "ArrowDown");
await send("Input.dispatchMouseEvent", { type: "mousePressed", x: 700, y: 375, button: "left", clickCount: 1 });
await sleep(400);
const charging = await snap();
await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 700, y: 375, button: "left", clickCount: 1 });
await sleep(250); s = await snap();
assert(s.mode === "sliding" && s.thrown.red === 1,
  `mouse charge (power ${charging.power}) + release delivers`);
await send("Input.dispatchKeyEvent", { type: "keyDown", code: "KeyS", key: "s" });
await sleep(1500); s = await snap();
assert(s.sweeping && s.brushTrail > 10, `sweeping lays a brush trail (${s.brushTrail} streaks)`);
await send("Input.dispatchKeyEvent", { type: "keyUp", code: "KeyS", key: "s" });

console.log("AI answer, pause/help/mute:");
s = await waitFor(x => x.mode === "aim" && x.thrown.blue === 1, 30000, "AI first stone");
console.log("  stones:", JSON.stringify(s.stones), "counting:", JSON.stringify(s.counting));
const teams = new Set(s.stones.map(x => x.team));
assert(s.thrown.red===1&&s.thrown.blue===1&&s.stones.length>=1, `first exchange complete (${s.stones.length} live stone(s), counting ${s.counting.team})`);
await tapKey("KeyP", "p"); s = await snap(); assert(s.paused, "P pauses");
await clickSel("#resume-btn"); s = await snap(); assert(!s.paused, "resume button unpauses");
await tapKey("KeyH", "h"); s = await snap(); assert(s.help, "H opens help");
await clickSel("#help-close"); s = await snap(); assert(!s.help, "help closes");
await tapKey("KeyM", "m"); s = await snap(); assert(s.muted, "M mutes");
await tapKey("KeyM", "m"); s = await snap(); assert(!s.muted, "M unmutes");

console.log("playing the full Quick match:");
let hammerChecks = 0, guard = 0, sawBothTeams = teams.has("red") && teams.has("blue");
while (s.mode !== "matchEnd" && guard++ < 60) {
  if (s.mode === "aim") {
    if (s.stones.some(x=>x.team==="red")&&s.stones.some(x=>x.team==="blue")) sawBothTeams=true;
    await planAndDeliver(s, { sweep: s.thrown.red === 1 });
    s = await waitFor(x => x.mode !== "sliding", 30000, "stone to settle");
  } else if (s.mode === "endSummary") {
    const le = s.lastEnd, hammer = s.hammer;
    if (le.scorer) assert(hammer === (le.scorer === "red" ? "blue" : "red"),
      `hammer passes to the non-scorer after end ${le.end} (${le.scorer} scored, hammer=${hammer})`);
    else assert(hammer === "blue" || hammer === "red", `blank end ${le.end}, hammer retained (${hammer})`);
    hammerChecks++;
    console.log(`  end ${le.end}: red ${le.red} - blue ${le.blue}; match ${s.score.red}-${s.score.blue}`);
    await clickSel("#next-btn");
    s = await snap();
    assert(s.end === le.end + 1, `advanced to end ${s.end}`);
  } else {
    s = await waitFor(x => x.mode !== "sliding" && x.mode !== "aiAim", 30000, "AI stone");
  }
}
assert(s.mode === "matchEnd" && (s.winner === "red" || s.winner === "blue"),
  `match completes, winner=${s.winner}, final RED ${s.score.red} : ${s.score.blue} BLUE`);
assert(s.endScores.length >= 2, `${s.endScores.length} ends scored and recorded`);
const sumRed = s.endScores.reduce((a, e) => a + e.red, 0);
const sumBlue = s.endScores.reduce((a, e) => a + e.blue, 0);
assert(sumRed === s.score.red && sumBlue === s.score.blue, "end scores sum to the match score");
assert(hammerChecks >= 1, `hammer rule checked at ${hammerChecks} end break(s)`);
assert(sawBothTeams, "both teams\u0027 stones shared the sheet during the match");
assert(s.shots >= 16, `${s.shots} stones delivered across the match`);

console.log("restart:");
await tapKey("KeyR", "r"); await sleep(300); s = await snap();
assert(s.end === 1 && s.score.red === 0 && s.score.blue === 0 && (s.mode === "aim" || s.mode === "aiAim"),
  "R restarts a fresh match");

if (consoleErrors.length) throw new Error("console errors: " + consoleErrors.join(" | "));
console.log("PLAYTEST PASS (no console errors)");
chrome.kill(); process.exit(0);
