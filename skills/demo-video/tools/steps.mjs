export const ACTIONS = ["goto", "glide", "wait", "press", "unzoom", "point", "zoom", "click", "select", "type", "scroll", "gone", "see", "upload"];
const TARGET_ACTIONS = ["point", "zoom", "click", "select", "type", "gone", "see", "upload"];
const EXTRA_KEYS = { zoom: ["scale"], type: ["text", "delay", "clear"], click: ["force", "optional"], select: ["option"], upload: ["file", "point"] };
const TARGET_KEYS = ["role", "name", "text", "placeholder", "label", "css", "exact", "nth", "in", "last"];
const BOARD_KEYS = ["name", "title", "subtitle", "mode", "start", "brand", "before", "lines", "end", "allowHosts", "voice"];

export class StoryboardError extends Error {
  constructor(board, line, message) {
    super(`demo-video: board ${board}, line ${line}: ${message}`);
    this.name = "StoryboardError";
  }
}

const show = (t) => JSON.stringify(t);

export function boardProblems(board, file = board?.name ?? "?") {
  const out = [];
  const where = (i) => (i < 0 ? `board ${file}, before` : `board ${file}, line ${i + 1}`);
  if (!board || typeof board !== "object") return [`board ${file}: not a JSON object`];
  for (const k of Object.keys(board)) if (!BOARD_KEYS.includes(k)) out.push(`board ${file}: unknown key "${k}"`);
  for (const key of ["name", "title", "start"]) if (typeof board[key] !== "string" || !board[key]) out.push(`board ${file}: "${key}" is missing`);
  if (board.mode && !["sales", "walkthrough"].includes(board.mode)) out.push(`board ${file}: mode must be sales or walkthrough`);
  if (!Array.isArray(board.lines) || !board.lines.length) return [...out, `board ${file}: "lines" is empty`];
  const target = (t, i, what) => {
    if (!t || typeof t !== "object") return out.push(`${where(i)}: ${what} needs a target object`);
    for (const k of Object.keys(t)) if (!TARGET_KEYS.includes(k)) out.push(`${where(i)}: ${what} target ${show(t)} has unknown key "${k}"`);
    if (!t.role && !t.text && !t.placeholder && !t.label && !t.css) out.push(`${where(i)}: ${what} target ${show(t)} needs role, text, placeholder, label or css`);
    if (t.in) target(t.in, i, `${what} "in"`);
  };
  const actions = (list, i) => {
    for (const a of list ?? []) {
      const kind = Object.keys(a).find((k) => ACTIONS.includes(k));
      if (!kind) {
        out.push(`${where(i)}: unknown action ${show(a)}; one of ${ACTIONS.join(", ")}`);
        continue;
      }
      for (const k of Object.keys(a)) if (k !== kind && !(EXTRA_KEYS[kind] ?? []).includes(k)) out.push(`${where(i)}: action ${show(a)} has unknown key "${k}"`);
      if (TARGET_ACTIONS.includes(kind) && !(kind === "type" && a.type === "focused")) target(a[kind], i, kind);
      if (kind === "type" && typeof a.text !== "string") out.push(`${where(i)}: type ${show(a)} needs "text"`);
      if (kind === "upload" && (typeof a.file !== "string" || !a.file.startsWith("/"))) out.push(`${where(i)}: upload ${show(a)} needs "file", an absolute path`);
      if (kind === "upload" && a.point) target(a.point, i, "upload point");
      if (kind === "select" && typeof a.option !== "string") out.push(`${where(i)}: select ${show(a)} needs "option", the label to pick`);
    }
  };
  actions(board.before, -1);
  board.lines.forEach((line, i) => {
    if (typeof line.say !== "string" || !line.say.trim()) out.push(`${where(i)}: "say" is missing`);
    for (const k of Object.keys(line)) if (!["say", "caption", "do", "step"].includes(k)) out.push(`${where(i)}: unknown key "${k}"`);
    actions(line.do, i);
  });
  return out;
}

export function locate(page, t) {
  let scope = page;
  if (t.in) scope = locate(page, t.in);
  const opts = { exact: !!t.exact };
  const loc = t.css
    ? scope.locator(t.css)
    : t.placeholder
      ? scope.getByPlaceholder(t.placeholder, opts)
      : t.label
        ? scope.getByLabel(t.label, opts)
        : t.text
          ? scope.getByText(t.text, opts)
          : t.name
            ? scope.getByRole(t.role, { name: t.name, exact: !!t.exact })
            : scope.getByRole(t.role);
  if (t.last) return loc.last();
  return t.nth != null ? loc.nth(t.nth) : loc.first();
}

export async function settle(page, ms = 2500) {
  await page.waitForLoadState("networkidle", { timeout: ms }).catch(() => {});
}

export function makeRunner({ page, base, board, wait = (ms) => page.waitForTimeout(ms), now = () => Date.now() / 1000, timeouts = {}, viewport = [1440, 900] }) {
  const visibleMs = timeouts.visible ?? 10000;
  const uncoverMs = timeouts.uncover ?? 8000;
  const goneMs = timeouts.gone ?? 10000;
  let mouse = [viewport[0] / 2, viewport[1] / 2];
  let line = -1;
  const clicks = [];
  const keys = [];
  const fail = (message) => {
    throw new StoryboardError(board.name, line < 0 ? "before" : line + 1, message);
  };

  const glide = async (x, y) => {
    const steps = 30;
    const [x0, y0] = mouse;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      await page.mouse.move(x0 + (x - x0) * e, y0 + (y - y0) * e);
      await wait(16);
    }
    mouse = [x, y];
  };

  const center = async (t) => {
    const el = locate(page, t);
    await el.waitFor({ state: "visible", timeout: visibleMs }).catch(() => {});
    const zoomed = await page.evaluate(() => document.documentElement.classList.contains("tour-zoomed"));
    if (!zoomed) await el.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
    const box = await el.boundingBox({ timeout: 3000 }).catch(() => null);
    if (!box) fail(`target not found: ${show(t)}`);
    return { el, at: [box.x + box.width / 2, box.y + box.height / 2] };
  };

  const uncovered = async (el, [x, y]) => {
    const owns = () =>
      el
        .evaluate((node, [px, py]) => {
          const hit = document.elementFromPoint(px, py);
          return !!hit && (node === hit || node.contains(hit) || hit.contains(node));
        }, [x, y])
        .catch(() => false);
    for (let waited = 0; ; waited += 250) {
      if (await owns()) return true;
      if (waited >= uncoverMs) return false;
      await wait(250);
    }
  };

  const press = async (force, el, at) => {
    await glide(...at);
    await wait(250);
    if (!force && !(await uncovered(el, at))) fail(`target covered by another element after ${uncoverMs / 1000}s`);
    clicks.push(now());
    await page.mouse.down();
    await wait(80);
    await page.mouse.up();
    await settle(page);
    await wait(300);
  };

  const act = async (a) => {
    if (a.upload) {
      if (a.point) {
        const { at } = await center(a.point);
        await glide(...at);
        await wait(250);
        clicks.push(now());
      }
      await locate(page, a.upload).setInputFiles(a.file).catch((e) => fail(`upload failed for ${show(a.upload)}: ${e.message.split("\n")[0]}`));
      await settle(page);
      await wait(600);
      return;
    }
    if (a.goto) {
      await page.goto(`${base}${a.goto}`, { waitUntil: "load" });
      await settle(page, 6000);
      await wait(600);
      return;
    }
    if (a.glide) return glide(...a.glide);
    if (a.wait) return wait(a.wait);
    if (a.press) {
      keys.push(now());
      await page.keyboard.press(a.press);
      await settle(page);
      await wait(300);
      return;
    }
    if (a.scroll) {
      await page.mouse.wheel(0, a.scroll);
      await wait(700);
      return;
    }
    if (a.unzoom) {
      await page.evaluate(() => window.__tourZoom(0, 0, 1));
      await wait(950);
      return;
    }
    if (a.gone) {
      const ok = await locate(page, a.gone).waitFor({ state: "hidden", timeout: goneMs }).then(() => true, () => false);
      if (!ok) fail(`target still showing after ${goneMs / 1000}s: ${show(a.gone)}`);
      return;
    }
    if (a.see) {
      const ok = await locate(page, a.see).waitFor({ state: "visible", timeout: visibleMs }).then(() => true, () => false);
      if (!ok) fail(`expected to see ${show(a.see)}, it never showed`);
      return;
    }
    if (a.point) {
      const { at } = await center(a.point);
      return glide(...at);
    }
    if (a.zoom) {
      const { at } = await center(a.zoom);
      await page.evaluate(([x, y, k]) => window.__tourZoom(x, y, k), [at[0], at[1], a.scale ?? 1.5]);
      await wait(950);
      const after = await center(a.zoom);
      return glide(...after.at);
    }
    if (a.click) {
      if (a.optional && !(await locate(page, a.click).isVisible().catch(() => false))) return;
      const { el, at } = await center(a.click);
      return press(!!a.force, el, at).catch((e) => {
        if (e instanceof StoryboardError) fail(`${e.message.split(": ").slice(-1)[0]}: ${show(a.click)}`);
        throw e;
      });
    }
    if (a.select) {
      const { el, at } = await center(a.select);
      await glide(...at);
      try {
        await el.selectOption({ label: a.option }, { timeout: visibleMs });
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        const why = text.split("\n")[0];
        if (text.includes("not a <select>")) fail(`target is not a <select>: ${show(a.select)}`);
        if (text.includes("option being selected is not enabled")) fail(`option "${a.option}" is disabled in ${show(a.select)}`);
        fail(`no option "${a.option}" in ${show(a.select)}: ${why}`);
      }
      clicks.push(now());
      await settle(page);
      await wait(500);
      return;
    }
    if (a.type) {
      if (a.type !== "focused") {
        const { el, at } = await center(a.type);
        await press(true, el, at);
      }
      if (a.clear) {
        await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
        await page.keyboard.press("Backspace");
      }
      for (const ch of a.text) {
        keys.push(now());
        await page.keyboard.type(ch);
        await wait(a.delay ?? 55);
      }
      await wait(250);
      return;
    }
    fail(`unknown action ${show(a)}`);
  };

  return {
    clicks,
    keys,
    get mouse() {
      return mouse;
    },
    async runBefore() {
      line = -1;
      for (const a of board.before ?? []) await act(a);
    },
    async runLine(i) {
      line = i;
      for (const a of board.lines[i].do ?? []) await act(a);
    },
  };
}
