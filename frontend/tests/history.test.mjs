import assert from "node:assert/strict";
import test from "node:test";

globalThis.window = {};  // ui.js → api.js reads the API address from window
const { buildSteps, changeKind, changes, playPlan, whoMade } = await import("../js/history.js");

const cell = (kind = "shelves", shelves = 3, drawers = 0) => ({ kind, shelves, drawers });
const design = (patch = {}) => ({ category: "wardrobe", height: 2400, depth: 600, material: "oak", doors: "hinged", mirror: false, handle: "bar",
  walls: [{ width: 2000, cells: [cell(), cell()] }], ...patch });
const wide = (width, cells = [cell(), cell()]) => design({ walls: [{ width, cells }] });
const versions = (...rows) => rows.map(([data, source, seconds], i) => ({ version: i + 1, data, source,
  created_at: new Date(Date.UTC(2026, 0, 1, 10, 0, seconds)).toISOString() }));
const texts = (...rows) => buildSteps(versions(...rows)).map((s) => s.text);

test("repeated changes of one kind become one step with the net change", () => {
  assert.deepEqual(texts([design(), "create", 0], [wide(2100), "manual", 10], [wide(2200), "manual", 100], [wide(2400), "manual", 215]),
    ["העיצוב הראשון", "הרוחב השתנה מ-200 ל-240 ס״מ"]);
});

test("a pause, another side or another kind starts a new step", () => {
  assert.equal(texts([design(), "create", 0], [wide(2100), "manual", 10], [wide(2200), "manual", 131]).length, 3);
  assert.equal(texts([design(), "create", 0], [wide(2100), "manual", 10], [wide(2200), "agent", 20]).length, 3);
  assert.equal(texts([design(), "create", 0], [wide(2100), "manual", 10], [{ ...wide(2100), material: "white" }, "manual", 20]).length, 3);
});

test("changes that cancel out, or cannot be seen, are not steps, and the last step is the current design", () => {
  assert.deepEqual(texts([design(), "create", 0], [wide(2100), "manual", 10], [design(), "manual", 20]), ["העיצוב הראשון"]);
  const bare = design({ doors: "none" }), knob = { ...bare, handle: "knob" };
  const steps = buildSteps(versions([bare, "create", 0], [knob, "manual", 10]));
  assert.equal(steps.length, 1);
  assert.equal(steps[0].data, knob);
});

test("a gap in the versions is described as one step without a name", () => {
  const list = versions([design(), "create", 0], [wide(2100), "manual", 10], [wide(2200), "manual", 20]);
  list[1].version = 50;
  list[2].version = 51;
  const steps = buildSteps(list);
  assert.deepEqual(steps.map((s) => s.source), ["create", null, "manual"]);
});

test("cells are described with the right number and gender", () => {
  const to = (...cells) => changes(design(), wide(2000, cells));
  assert.deepEqual(to(cell("shelves", 4), cell()), ["נוסף מדף בתא 1"]);
  assert.deepEqual(to(cell("shelves", 1), cell()), ["הוסרו 2 מדפים בתא 1"]);
  assert.deepEqual(to(cell("shelves", 2), cell()), ["הוסר מדף בתא 1"]);
  assert.deepEqual(to(cell(), cell("shelves", 3, 1)), ["נוספה מגירה בתא 2"]);
  assert.deepEqual(to(cell(), cell("shelves", 3, 2)), ["נוספו 2 מגירות בתא 2"]);
  assert.deepEqual(changes(wide(2000, [cell("shelves", 3, 1), cell()]), design()), ["הוסרה מגירה בתא 1"]);
  assert.deepEqual(to(cell("hang", 0), cell()), ["תא 1 השתנה לתלייה"]);
  assert.deepEqual(to(cell(), cell(), cell()), ["מספר התאים השתנה מ-2 ל-3"]);
  assert.deepEqual(changes(wide(2000, [cell(), cell(), cell()]), wide(2000, [cell("hang"), cell("hang"), cell("hang")])), ["הפנים השתנה ב-3 תאים"]);
});

test("the shape, material, doors, mirror and handles are described", () => {
  const two = design({ category: "walkin", walls: [{ width: 2000, cells: [cell()] }, { width: 1500, cells: [cell()] }] });
  assert.deepEqual(changes(design(), two), ["הסוג השתנה לחדר ארונות"]);
  assert.deepEqual(changes(two, { ...two, walls: [two.walls[0], { width: 1600, cells: [cell("hang")] }] }),
    ["הרוחב של קיר 2 השתנה מ-150 ל-160 ס״מ", "תא 1 בקיר 2 השתנה לתלייה"]);
  assert.deepEqual(changes(design(), design({ material: "white" }), { white: "לבן" }), ["החומר השתנה ללבן"]);
  assert.deepEqual(changes(design({ mirror: true }), design({ mirror: true, doors: "none" })), ["הדלתות הוסרו", "דלת המראה הוסרה"]);
  assert.deepEqual(changes(design(), design({ handle: "knob" })), ["הידיות השתנו לכפתור פליז"]);
  assert.equal(changeKind(design(), design()), "");
});

test("playing takes 15 seconds at most and always ends at the last step", () => {
  for (const count of [2, 3, 11, 16, 17, 60, 201]) {
    const { indexes, ms } = playPlan(count);
    assert.equal(indexes[0], 0);
    assert.equal(indexes.at(-1), count - 1);
    assert.ok(indexes.every((v, i) => !i || v > indexes[i - 1]), `${count}: only forward`);
    assert.ok((indexes.length - 1) * ms <= 15_000 && ms >= 1000, `${count}: ${indexes.length} frames of ${ms}`);
  }
});

test("names follow the reader", () => {
  assert.equal(whoMade("manual", false), "אתם");
  assert.equal(whoMade("manual", true), "הלקוח");
  assert.equal(whoMade("agent", true), "נועה");
  assert.equal(whoMade(null, false), "");
});
