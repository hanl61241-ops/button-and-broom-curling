// Captures screenshots/ from game/index.html with headless Chromium over CDP.
// Usage: node scripts/capture.mjs [seed]
// Every shot is a real gameplay state reached with real mouse/key input in
// a full Quick match (Club AI): sweeping cover with brush trail, aiming
// with both teams in/around the house, end scoring card, match result.
import { spawn } from "node:child_process";
import { readdirSync, existsSync, writeFileSync, statSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const SHOTS = join(ROOT, "screenshots");
mkdirSync(SHOTS, { recursive: true });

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
const PORT = 9353, W = 1280, H = 720;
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
async function shot(file) {
  const r = await send("Page.captureScreenshot", { format: "jpeg", quality: 84 });
  const out = join(SHOTS, file);
  writeFileSync(out, Buffer.from(r.data, "base64"));
  console.log(`${file}: ${statSync(out).size} bytes`);
  if (statSync(out).size > 262144) throw new Error(file + " exceeds 256 KiB screenshot cap");
}

// Plan a sensible shot from the public snapshot, then dial it in with
// real arrow/A/D key taps: take out blue's counter, else draw to the button.
const HACK = { x: 150, y: 375 }, TEE = { x: 985, y: 375 }, FRICTION = 96;
async function dialShot(s, { sweep = false } = {}) {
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
  return kind;
}
async function deliverDialed(s, kind, { sweep = false, cover = false } = {}) {
  await tapKey("Enter", "Enter");
  await sleep(250);
  let cur = await snap();
  assert(cur.mode === "sliding" && cur.thrown.red === s.thrown.red + 1, `delivered (${kind}), stone sliding`);
  if (sweep) {
    await send("Input.dispatchKeyEvent", { type: "keyDown", code: "KeyS", key: "s" });
    await sleep(900);
    cur = await snap();
    assert(cur.sweeping === true, "holding S sweeps the running stone");
    assert(cur.brushTrail > 10, `brush trail laid on the ice (${cur.brushTrail} streaks)`);
    if (cover) {
      // wait until the swept stone is mid-sheet, house and both teams in frame
      for (let i = 0; i < 40; i++) {
        cur = await snap();
        const mv = cur.stones.find(x => x.moving && x.team === "red");
        if (mv && mv.x > 600 && mv.x < 800 && cur.brushTrail > 30) break;
        await sleep(120);
      }
      await shot("01-cover.jpg");
    }
    await sleep(900);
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
assert(s.mode === "aim" && s.end === 1, "Quick match starts, red to throw");

const taken = new Set();
let guard = 0;
while (s.mode !== "matchEnd" && guard++ < 60) {
  if (s.mode === "aim") {
    const bothTeams = s.stones.some(x => x.team === "red") && s.stones.some(x => x.team === "blue");
    const sweep = s.thrown.red === 1;               // 2nd red stone of each end gets swept
    const kind = await dialShot(s, { sweep });
    if (!taken.has("aim") && s.thrown.red >= 2 && bothTeams && s.stones.length >= 3) {
      await shot("02-aim.jpg"); taken.add("aim");    // aim line, counting stone, both teams
    }
    const cover = !taken.has("cover") && s.end === 1 && s.thrown.red === 1 && bothTeams;
    await deliverDialed(s, kind, { sweep, cover });
    if (cover) taken.add("cover");
    s = await waitFor(x => x.mode !== "sliding", 30000, "stone to settle");
  } else if (s.mode === "endSummary") {
    console.log(`  end ${s.lastEnd.end}: red ${s.lastEnd.red} - blue ${s.lastEnd.blue}; match ${s.score.red}-${s.score.blue}`);
    if (!taken.has("end")) { await sleep(700); await shot("03-end.jpg"); taken.add("end"); }
    await clickSel("#next-btn");
    s = await snap();
  } else {
    s = await waitFor(x => x.mode !== "sliding" && x.mode !== "aiAim", 30000, "AI stone");
  }
}
assert(s.mode === "matchEnd", `match completes (winner=${s.winner}, RED ${s.score.red} : ${s.score.blue} BLUE)`);
await sleep(900);
await shot("04-final.jpg"); taken.add("final");
for (const k of ["cover", "aim", "end", "final"])
  if (!taken.has(k)) throw new Error("missed screenshot: " + k);
if (consoleErrors.length) throw new Error("console errors: " + consoleErrors.join(" | "));
console.log(`CAPTURE DONE — winner ${s.winner}, RED ${s.score.red} : ${s.score.blue} BLUE, no console errors`);
chrome.kill(); process.exit(0);
