// "מכונת הזמן" (task 30): browse how a design developed. Reading only; the design itself never changes here.
// The first half is pure logic (tested in frontend/tests/history.test.mjs), the second half is the timeline bar.
import { orderDate } from "./order-dates.js";
import { announce, cm, LABELS, toast } from "./ui.js";

const MERGE_MS = 2 * 60 * 1000;  // changes of the same kind, by the same side, this close together are one step
const PLAY_MS = 15_000, FRAME_MIN = 1000, FRAME_MAX = 1500;  // the whole story in 15 seconds, each frame readable
const OF_CELLS = 2;  // more changed cells than this are summed up in one phrase

const sameShape = (a, b) => a.category === b.category && a.walls.length === b.walls.length;
const changedCells = (a, b) => a.walls.flatMap((w, wi) => (w.cells.length !== b.walls[wi].cells.length ? []
  : w.cells.flatMap((c, ci) => { const n = b.walls[wi].cells[ci]; return c.kind !== n.kind || c.shelves !== n.shelves || c.drawers !== n.drawers ? [[wi, ci]] : []; })));

/** What kind of change this is, so that repeated changes of one kind can be merged. "" means nothing visible changed. */
export function changeKind(a, b) {
  if (!sameShape(a, b)) return "shape";
  const kinds = [];
  if (a.height !== b.height || a.depth !== b.depth || a.walls.some((w, i) => w.width !== b.walls[i].width)) kinds.push("size");
  else if (a.walls.some((w, i) => w.cells.length !== b.walls[i].cells.length)) kinds.push("cells");
  else {
    const cells = changedCells(a, b);
    if (cells.length) kinds.push(cells.length === 1 ? `cell${cells[0].join(":")}` : "cells");
  }
  ["material", "doors", "mirror", "handle"].forEach((k) => { if (a[k] !== b[k]) kinds.push(k); });
  return kinds.join("+");
}

const counted = (diff, one, many, feminine) => {
  const n = Math.abs(diff), verb = diff > 0 ? "נוספ" : "הוסר";
  if (n === 1) return `${feminine ? `${verb}ה` : diff > 0 ? "נוסף" : verb} ${one}`;
  return `${verb}ו ${n} ${many}`;
};

/** The visible differences between two designs, as short Hebrew phrases. materials: code → name. */
export function changes(a, b, materials = {}) {
  const out = [];
  const moved = (name, from, to) => { if (from !== to) out.push(`${name} השתנה מ-${cm(from)} ל-${cm(to)} ס״מ`); };
  if (a.category !== b.category) out.push(`הסוג השתנה ל${LABELS.category[b.category]}`);
  else if (a.walls.length !== b.walls.length) out.push(`מספר הקירות השתנה מ-${a.walls.length} ל-${b.walls.length}`);
  const shape = sameShape(a, b), many = b.walls.length > 1;
  if (shape) b.walls.forEach((w, i) => moved(many ? `הרוחב של קיר ${i + 1}` : "הרוחב", a.walls[i].width, w.width));
  moved("הגובה", a.height, b.height);
  moved("העומק", a.depth, b.depth);
  if (shape) {
    b.walls.forEach((w, i) => {
      const was = a.walls[i].cells.length;
      if (was !== w.cells.length) out.push(`מספר התאים${many ? ` בקיר ${i + 1}` : ""} השתנה מ-${was} ל-${w.cells.length}`);
    });
    const cells = changedCells(a, b);
    if (cells.length > OF_CELLS) out.push(`הפנים השתנה ב-${cells.length} תאים`);
    else cells.forEach(([wi, ci]) => {
      const was = a.walls[wi].cells[ci], is = b.walls[wi].cells[ci], where = `תא ${ci + 1}${many ? ` בקיר ${wi + 1}` : ""}`;
      if (was.kind !== is.kind) return out.push(`${where} השתנה ל${LABELS.kind[is.kind]}`);
      if (was.shelves !== is.shelves) out.push(`${counted(is.shelves - was.shelves, "מדף", "מדפים", false)} ב${where}`);
      if (was.drawers !== is.drawers) out.push(`${counted(is.drawers - was.drawers, "מגירה", "מגירות", true)} ב${where}`);
    });
  }
  if (a.material !== b.material) out.push(`החומר השתנה ל${materials[b.material] || b.material}`);
  if (a.doors !== b.doors) out.push(b.doors === "none" ? "הדלתות הוסרו" : `הדלתות השתנו ל${LABELS.doors[b.doors]}`);
  const mirror = (d) => d.mirror && d.doors !== "none";  // without doors there is no mirror and no handle to see
  if (mirror(a) !== mirror(b)) out.push(mirror(b) ? "נוספה דלת מראה" : "דלת המראה הוסרה");
  if (a.handle !== b.handle && b.doors !== "none") out.push(`הידיות השתנו ל${LABELS.handle[b.handle]}`);
  return out;
}

/**
 * Versions (oldest first) → steps { data, source, at, text }. Consecutive changes of one kind become one step, and
 * changes that cancel out disappear. source is null where versions are missing, because several sides may be behind it.
 */
export function buildSteps(versions, materials = {}) {
  if (!versions.length) return [];
  const [first] = versions, groups = [];
  versions.slice(1).forEach((v, i) => {
    const prev = versions[i], gap = v.version !== prev.version + 1, kind = changeKind(prev.data, v.data), last = groups.at(-1);
    const near = orderDate(v.created_at) - orderDate(prev.created_at) <= MERGE_MS;
    if (last && !gap && !last.gap && near && kind === last.kind && v.source === last.source) Object.assign(last, { data: v.data, at: v.created_at });
    else groups.push({ from: prev.data, data: v.data, source: v.source, at: v.created_at, kind, gap });
  });
  const steps = [{ data: first.data, source: first.source, at: first.created_at, text: "העיצוב הראשון" }];
  groups.forEach(({ from, data, source, at, gap }) => {
    const text = changes(from, data, materials).join(" · ");
    if (text) steps.push({ data, source: gap ? null : source, at, text });
    else steps.at(-1).data = data;
  });
  return steps;
}

/** Which steps to show when playing, and for how long each: at most 15 seconds, always from the first to the last. */
export function playPlan(count) {
  const frames = Math.min(count, Math.floor(PLAY_MS / FRAME_MIN) + 1);
  if (frames < 2) return { indexes: count ? [0] : [], ms: FRAME_MAX };
  return { indexes: Array.from({ length: frames }, (_, i) => Math.round((i * (count - 1)) / (frames - 1))),
           ms: Math.min(FRAME_MAX, PLAY_MS / (frames - 1)) };
}

/** Who made a step, from the reader's side: the customer reads "אתם", the carpenter reads "הלקוח". */
export const whoMade = (source, carpenter) => ({ manual: carpenter ? "הלקוח" : "אתם", agent: "נועה", admin: "הנגר" }[source] || "");

const WHEN = { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" };

/**
 * The timeline bar. hooks: load() → versions, show(data | null) → display a past design or go back to the current one,
 * save(first, last) → before/after image, still() → motion is turned off, materials(), carpenter, opener (button).
 */
export function createTimeline(root, hooks) {
  let steps = [], index = 0, timer = null, busy = false;
  const $ = (name) => root.querySelector(`[data-time="${name}"]`);
  root.innerHTML = `<div class="time-row">
      <button class="btn sm primary" type="button" data-time="play">ניגון</button>
      <button class="btn sm" type="button" data-time="prev">הקודם</button>
      <input type="range" min="0" step="1" data-time="range" aria-label="שלב בהתפתחות העיצוב">
      <button class="btn sm" type="button" data-time="next">הבא</button></div>
    <div class="time-row"><p class="time-text" data-time="text"></p>
      <button class="btn sm" type="button" data-time="save">תמונת לפני ואחרי</button>
      <button class="btn sm" type="button" data-time="close">חזרה לעיצוב הנוכחי</button></div>`;
  const range = $("range");

  const caption = (i, text = steps[i].text) => [`שלב ${i + 1} מתוך ${steps.length}`, text, whoMade(steps[i].source, hooks.carpenter),
    orderDate(steps[i].at).toLocaleString("he-IL", WHEN)].filter(Boolean).join(" · ");

  function show(i, text) {
    index = i;
    const line = caption(i, text);
    range.value = i;
    range.setAttribute("aria-valuetext", line);  // the slider reads its own value, so it is not announced again
    $("text").textContent = line;
    // aria-disabled and not disabled: the button keeps the keyboard focus at the ends
    $("prev").setAttribute("aria-disabled", String(i === 0));
    $("next").setAttribute("aria-disabled", String(i === steps.length - 1));
    hooks.show(steps[i].data);
  }

  function stop() {
    clearTimeout(timer);
    timer = null;
    $("play").textContent = "ניגון";
    $("play").hidden = hooks.still();
  }

  function play() {
    const { indexes, ms } = playPlan(steps.length);
    $("play").textContent = "עצירה";
    announce("הניגון התחיל");  // the steps change too fast to be read aloud
    const frame = (n) => {
      const i = indexes[n], from = indexes[n - 1];
      // Steps that were skipped on the way are part of what the viewer sees change.
      show(i, from !== undefined && i - from > 1 ? changes(steps[from].data, steps[i].data, hooks.materials()).join(" · ") : undefined);
      timer = setTimeout(() => { if (n + 1 < indexes.length) return frame(n + 1); stop(); announce(`הניגון הסתיים. ${caption(index)}`); }, n + 1 < indexes.length ? ms : 0);
    };
    frame(0);
  }

  function close({ focus = true } = {}) {
    if (root.hidden) return;
    stop();
    root.hidden = true;
    hooks.opener.setAttribute("aria-expanded", "false");
    hooks.show(null);
    if (focus) hooks.opener.focus();
  }

  async function open() {
    if (busy) return;
    busy = true;
    try {
      const next = buildSteps(await hooks.load(), hooks.materials());
      if (next.length < 2) return toast("עוד אין מה להראות: העיצוב לא השתנה מאז שנוצר");
      steps = next;
      root.hidden = false;
      hooks.opener.setAttribute("aria-expanded", "true");
      range.max = steps.length - 1;
      stop();
      show(steps.length - 1);
      range.focus();
    } catch (err) { toast(err.message); }
    finally { busy = false; }
  }

  const go = (i) => { stop(); if (i < 0 || i >= steps.length) return; show(i); announce(caption(i)); };
  $("play").addEventListener("click", () => (timer ? (stop(), announce("הניגון נעצר")) : play()));
  $("prev").addEventListener("click", () => go(index - 1));
  $("next").addEventListener("click", () => go(index + 1));
  range.addEventListener("input", () => { stop(); show(Number(range.value)); });
  $("close").addEventListener("click", () => { close(); announce("חזרתם לעיצוב הנוכחי"); });
  $("save").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    if (btn.getAttribute("aria-disabled") === "true") return;
    stop();
    btn.setAttribute("aria-disabled", "true");
    try { await hooks.save(steps[0], steps.at(-1)); }
    catch (err) { toast(err.message || "לא הצלחנו לשמור את התמונה"); }
    finally { btn.removeAttribute("aria-disabled"); if (!root.hidden) show(index); }
  });
  document.addEventListener("keydown", (e) => {
    // An Escape that closes a dialog is not for the timeline. The dialog may already be gone, so look at the target too.
    if (e.key !== "Escape" || root.hidden || document.querySelector('[role="dialog"]') || e.target.closest?.('[role="dialog"]')) return;
    close();
    announce("חזרתם לעיצוב הנוכחי");
  });
  window.addEventListener("a11y-change", () => { if (!root.hidden) stop(); });

  return { toggle: () => (root.hidden ? open() : close()), close };
}
