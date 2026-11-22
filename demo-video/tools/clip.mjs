import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { launchApp } from "./browser.mjs";
import { lookFor } from "./look.mjs";
import { boardProblems, makeRunner, settle, StoryboardError } from "./steps.mjs";

const [base, boardPath, ttsDir, outArg] = process.argv.slice(2);
if (!base || !boardPath || !ttsDir || !outArg) {
  console.error("usage: clip.mjs <base-url> <board.json> <tts-dir> <out-dir>");
  process.exit(64);
}
const out = resolve(outArg);
const board = JSON.parse(readFileSync(boardPath, "utf8"));
const look = lookFor(board);
const width = look.VIEW_W;
const height = look.VIEW_H;
const problems = boardProblems(board, boardPath);
if (problems.length) {
  for (const p of problems) console.error(`demo-video: ${p}`);
  process.exit(2);
}
const timeline = JSON.parse(readFileSync(join(ttsDir, "timeline.json"), "utf8"));
if (timeline.length !== board.lines.length) {
  console.error(`demo-video: board ${board.name}: ${board.lines.length} lines but ${timeline.length} voice lines in ${ttsDir}; rerun voice.py and align.py`);
  process.exit(2);
}

const frameDir = join(out, "frames");
mkdirSync(frameDir, { recursive: true });
const browser = await launchApp(board.allowHosts ?? []);
const stop = async (code, message) => {
  if (message) console.error(message);
  await browser.close().catch(() => {});
  process.exit(code);
};

const ring = look.accent;
const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
await context.addInitScript(
  ([ring, w, h]) => {
    const css = `
    nextjs-portal{display:none!important}
    html.tour-zoomed{overflow:hidden!important}
    body{transition:transform .9s cubic-bezier(.65,0,.35,1)}
    #tour-cur{position:fixed;left:0;top:0;width:30px;height:30px;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
    .tour-ring{position:fixed;z-index:2147483646;pointer-events:none;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;border:3px solid ${ring};background:${ring}2e;animation:tour-ring .65s ease-out forwards}
    @keyframes tour-ring{from{transform:scale(.4);opacity:1}to{transform:scale(3.6);opacity:0}}`;
    const mount = () => {
      const root = document.documentElement;
      if (document.getElementById("tour-cur")) return;
      const style = document.createElement("style");
      style.textContent = css;
      root.appendChild(style);
      const cur = document.createElement("div");
      cur.id = "tour-cur";
      cur.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M4 2l15 9-6.5 1.6L16 20l-3 1.4-3.6-7.4L4 18z" fill="#111827" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
      root.appendChild(cur);
      const place = (x, y) => {
        cur.style.transform = `translate(${x - 4}px,${y - 2}px)`;
        try {
          sessionStorage.setItem("tour-xy", JSON.stringify([x, y]));
        } catch {}
      };
      let saved = [w / 2, h / 2];
      try {
        saved = JSON.parse(sessionStorage.getItem("tour-xy") || "null") || saved;
      } catch {}
      place(saved[0], saved[1]);
      document.addEventListener("mousemove", (e) => place(e.clientX, e.clientY), true);
      document.addEventListener(
        "mousedown",
        (e) => {
          const r = document.createElement("div");
          r.className = "tour-ring";
          r.style.left = `${e.clientX}px`;
          r.style.top = `${e.clientY}px`;
          root.appendChild(r);
          setTimeout(() => r.remove(), 750);
        },
        true,
      );
      window.__tourZoom = (x, y, s) => {
        const b = document.body;
        if (s === 1) {
          b.style.transform = "";
          setTimeout(() => root.classList.remove("tour-zoomed"), 900);
          return;
        }
        root.classList.add("tour-zoomed");
        const W = window.innerWidth;
        const H = window.innerHeight;
        const cx = Math.min(Math.max(x, W / (2 * s)), W - W / (2 * s));
        const cy = Math.min(Math.max(y, H / (2 * s)), H - H / (2 * s));
        b.style.transformOrigin = `${cx}px ${cy + window.scrollY}px`;
        b.style.transform = `translate(${W / 2 - cx}px, ${H / 2 - cy}px) scale(${s})`;
      };
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
    else mount();
  },
  [ring, width, height],
);

const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const frames = [];
let casting = false;
cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
  await cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  if (!casting) return;
  const file = join(frameDir, `f${String(frames.length).padStart(6, "0")}.jpg`);
  writeFileSync(file, Buffer.from(data, "base64"));
  frames.push({ file, t: metadata.timestamp });
});
const startCast = () => cdp.send("Page.startScreencast", { format: "jpeg", quality: 88, maxWidth: width * 2, maxHeight: height * 2, everyNthFrame: 1 }).catch(() => {});
page.on("framenavigated", (f) => {
  if (f === page.mainFrame()) startCast();
});

const wait = (ms) => page.waitForTimeout(ms);
const runner = makeRunner({ page, base, board, wait, viewport: [width, height] });
const starts = [];
const settled = [];
try {
  await page.goto(`${base}${board.before?.length ? "/" : board.start}`, { waitUntil: "load" });
  await settle(page, 8000);
  await runner.runBefore();
  if (board.before?.length && new URL(page.url()).pathname + new URL(page.url()).search !== board.start) {
    await page.goto(`${base}${board.start}`, { waitUntil: "load" });
    await settle(page, 8000);
  }
  if (/\/(login|sign-?in|welcome)/i.test(new URL(page.url()).pathname)) throw new StoryboardError(board.name, 0, `start ${board.start} landed on a sign-in page (${new URL(page.url()).pathname}); add the sign-in steps to "before"`);
  await page.mouse.move(...runner.mouse);
  await wait(1500);
  casting = true;
  await startCast();
  await wait(400);
  const recStart = Date.now() / 1000;
  for (let i = 0; i < board.lines.length; i++) {
    const at = Date.now();
    starts.push(at / 1000);
    await runner.runLine(i);
    const left = timeline[i].duration * 1000 + 450 - (Date.now() - at);
    if (left > 0) await wait(left);
    settled.push(Date.now() / 1000);
  }
  await wait(900);
  const recEnd = Date.now() / 1000;
  await cdp.send("Page.stopScreencast").catch(() => {});
  await wait(300);
  casting = false;
  await browser.close();

  const kept = frames.filter((f) => f.t <= recEnd);
  if (!kept.length) await stop(1, `demo-video: board ${board.name}: the screencast caught no frames`);
  if (kept[0].t > recStart) kept[0] = { ...kept[0], t: recStart };
  const list = [];
  for (let i = 0; i < kept.length; i++) {
    const next = i + 1 < kept.length ? kept[i + 1].t : recEnd;
    list.push(`file '${kept[i].file.slice(out.length + 1)}'`, `duration ${Math.max(0.001, next - Math.max(kept[i].t, recStart)).toFixed(4)}`);
  }
  list.push(`file '${kept[kept.length - 1].file.slice(out.length + 1)}'`);
  const settledFrames = settled.map((s) => kept.filter((f) => f.t <= s).at(-1)?.file ?? kept[0].file);
  writeFileSync(join(out, "frames.txt"), list.join("\n"));
  writeFileSync(
    join(out, "timing.json"),
    JSON.stringify({
      recStart,
      recEnd,
      starts: starts.map((s) => s - recStart),
      settled: settled.map((s) => s - recStart),
      settledFrames: settledFrames.map((f) => f.slice(out.length + 1)),
      clicks: runner.clicks.filter((c) => c >= recStart).map((c) => c - recStart),
      keys: runner.keys.filter((c) => c >= recStart).map((c) => c - recStart),
      frames: kept.length,
    }),
  );
  console.log(JSON.stringify({ board: board.name, frames: kept.length, seconds: (recEnd - recStart).toFixed(1) }));
} catch (error) {
  if (error instanceof StoryboardError) {
    await page.screenshot({ path: join(out, "failed.png") }).catch(() => {});
    await stop(2, `${error.message}\ndemo-video: the screen at the failure is ${join(out, "failed.png")}`);
  }
  await stop(1, `demo-video: board ${board.name}: ${error.stack ?? error}`);
}
