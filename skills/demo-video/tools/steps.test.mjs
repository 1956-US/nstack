import assert from "node:assert/strict";
import { test } from "node:test";
import { boardProblems, makeRunner, StoryboardError } from "./steps.mjs";

function board(actions) {
  return {
    name: "pick",
    title: "Pick",
    start: "/",
    lines: [{ say: "Pick one.", do: actions }],
  };
}

function fakePage(selectOption) {
  const calls = [];
  const el = {
    async waitFor() {},
    async scrollIntoViewIfNeeded() {},
    async boundingBox() {
      return { x: 10, y: 20, width: 80, height: 30 };
    },
    async selectOption(...args) {
      calls.push(args);
      if (selectOption) await selectOption(...args);
    },
  };
  const loc = { first: () => el, nth: () => el, last: () => el };
  const page = {
    mouse: { async move() {} },
    async evaluate() {
      return false;
    },
    async waitForLoadState() {},
    locator: () => loc,
    getByRole: () => loc,
    getByText: () => loc,
    getByPlaceholder: () => loc,
    getByLabel: () => loc,
  };
  return { page, calls };
}

function runner(page, actions, now, timeouts) {
  return makeRunner({
    page,
    base: "http://127.0.0.1",
    board: board(actions),
    wait: async () => {},
    now,
    timeouts,
  });
}

const selectAdult = { select: { css: "select.rel" }, option: "Adult child" };

test("select uses the runner timeout and marks the click after the option is chosen", async () => {
  let t = 10;
  const { page, calls } = fakePage(async () => {
    t = 25;
  });
  const run = runner(page, [selectAdult], () => t, { visible: 1500 });
  await run.runLine(0);
  assert.deepEqual(calls, [[{ label: "Adult child" }, { timeout: 1500 }]]);
  assert.deepEqual(run.clicks, [25]);
});

test("select does not call a missing option when the target is not a select", async () => {
  let t = 10;
  const { page } = fakePage(async () => {
    t = 25;
    throw new Error("Element is not a <select> element");
  });
  const action = { select: { role: "combobox", name: "Relationship" }, option: "Adult child" };
  const run = runner(page, [action], () => t, { visible: 1500 });
  await assert.rejects(() => run.runLine(0), (err) => {
    assert.ok(err instanceof StoryboardError);
    assert.match(err.message, /not a <select>/);
    assert.doesNotMatch(err.message, /no option/);
    return true;
  });
  assert.deepEqual(run.clicks, []);
});

test("select reports a disabled option instead of a missing one", async () => {
  const { page } = fakePage(async () => {
    throw new Error("locator.selectOption: Timeout 1500ms exceeded.\nCall log:\n  - option being selected is not enabled");
  });
  const run = runner(page, [selectAdult], () => 1);
  await assert.rejects(() => run.runLine(0), (err) => {
    assert.ok(err instanceof StoryboardError);
    assert.match(err.message, /disabled/);
    assert.doesNotMatch(err.message, /no option/);
    return true;
  });
  assert.deepEqual(run.clicks, []);
});

test("select keeps a missing option as a storyboard error with the runner timeout reason", async () => {
  const { page } = fakePage(async () => {
    throw new Error("locator.selectOption: Timeout 10000ms exceeded.\nCall log:\n  - did not find some options");
  });
  const run = runner(page, [selectAdult], () => 1);
  await assert.rejects(() => run.runLine(0), (err) => {
    assert.ok(err instanceof StoryboardError);
    assert.match(err.message, /no option "Adult child"/);
    assert.match(err.message, /Timeout 10000ms exceeded/);
    return true;
  });
  assert.deepEqual(run.clicks, []);
});

test("boardProblems requires the option label on select", () => {
  const missing = boardProblems(board([{ select: { css: "select.rel" } }]));
  assert.ok(missing.some((p) => p.includes('needs "option"')));
  assert.deepEqual(boardProblems(board([selectAdult])), []);
});
