// "מכונת הזמן" (task 30): browsing how a design developed, without changing it.
const { test, expect, axeViolations } = require("./fixtures");

const open = (page) => page.getByRole("button", { name: "מכונת הזמן" });
const text = (page) => page.locator(".time-text");
const slider = (page) => page.getByRole("slider", { name: "שלב בהתפתחות העיצוב" });
const spec = (page) => page.locator("#describe-body");

/** A new design with two changes: wider, then sliding doors. */
async function designWithHistory(page) {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  await page.locator('[data-dim="width"]').fill("300");
  await page.locator('[data-dim="width"]').press("Tab");
  await expect(spec(page)).toContainText("300 ×");
  for (const n of [2, 3]) {
    await page.locator('[data-act="next"]').click();
    await expect(page.locator(`#stepper [data-step="${n}"]`)).toHaveAttribute("aria-current", "step");
  }
  await page.locator('[data-act="doors"][data-v="sliding"]').click();
  await expect(spec(page)).toContainText("דלתות הזזה");
}

test("מכונת הזמן: מקלדת, תיאור השינויים, צפייה בלבד וחזרה לעיצוב הנוכחי", async ({ page }) => {
  await designWithHistory(page);
  const patches = [];
  page.on("request", (r) => { if (r.method() === "PATCH") patches.push(r.url()); });
  const now = await spec(page).textContent();

  await open(page).focus();
  await page.keyboard.press("Enter");
  await expect(slider(page)).toBeFocused();
  await expect(open(page)).toHaveAttribute("aria-expanded", "true");
  await expect(text(page)).toContainText("שלב 3 מתוך 3 · הדלתות השתנו לדלתות הזזה · אתם");
  for (const sel of [".panel", "#chat", "#stepper", "#head-actions"]) expect(await page.locator(sel).evaluate((el) => el.inert)).toBe(true);

  await expect(page.locator("#price .total")).toBeHidden();  // today's price does not belong to an earlier design

  await page.keyboard.press("Home");
  await expect(text(page)).toContainText("שלב 1 מתוך 3 · העיצוב הראשון");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", /העיצוב הראשון/);
  await expect(spec(page)).toContainText("דלתות ציר");
  await page.locator('[data-time="next"]').click();
  await expect(text(page)).toContainText(/הרוחב השתנה מ-\d+ ל-300 ס״מ/);
  await expect(page.locator("#sr-live")).toHaveText(/שלב 2 מתוך 3/);

  await page.keyboard.press("Escape");
  await expect(page.locator("#time")).toBeHidden();
  await expect(open(page)).toBeFocused();
  await expect(page.locator("#price .total")).toBeVisible();
  expect(await spec(page).textContent()).toBe(now);
  expect(await page.locator(".panel").evaluate((el) => el.inert)).toBe(false);
  expect(patches).toEqual([]);
});

test("מכונת הזמן: ניגון מההתחלה ועד העיצוב הנוכחי, ועצירה", async ({ page }) => {
  await designWithHistory(page);
  await open(page).click();
  const play = page.locator('[data-time="play"]');
  await play.click();
  await expect(play).toHaveText("עצירה");
  await expect(text(page)).toContainText("שלב 1 מתוך 3");
  await expect(text(page)).toContainText("שלב 2 מתוך 3");
  await expect(text(page)).toContainText("שלב 3 מתוך 3");
  await expect(play).toHaveText("ניגון");
  await expect(page.locator("#sr-live")).toHaveText(/הניגון הסתיים/);
  await play.click();
  await play.click();
  await expect(play).toHaveText("ניגון");
  await expect(text(page)).toContainText("שלב 1 מתוך 3");
});

test("מכונת הזמן: בלי אנימציות אין ניגון, ו-Escape בתפריט הנגישות לא סוגר את הציר", async ({ page }) => {
  await designWithHistory(page);
  await open(page).click();
  await expect(page.locator('[data-time="play"]')).toBeVisible();
  await page.getByRole("button", { name: "הגדרות נגישות" }).click();
  await page.getByLabel("עצירת אנימציות").check();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#time")).toBeVisible();
  await expect(page.locator('[data-time="play"]')).toBeHidden();
  await page.getByRole("button", { name: "הקודם" }).click();
  await expect(text(page)).toContainText("שלב 2 מתוך 3");
});

test("axe: מכונת הזמן, במצב רגיל, כהה ובתאורת לילה", async ({ page }) => {
  await designWithHistory(page);
  await page.getByRole("button", { name: "תאורה" }).click();
  await open(page).click();
  expect(await axeViolations(page)).toEqual([]);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(slider(page)).toBeFocused();
  await page.keyboard.press("Home");
  expect(await axeViolations(page)).toEqual([]);
});

test("מכונת הזמן: עיצוב שלא השתנה מסביר למה אין מה לראות", async ({ page }) => {
  await page.goto("/designer.html?category=wardrobe");
  await page.locator("#panel h1").waitFor();
  await expect(open(page)).toHaveAttribute("aria-disabled", "true");
  await open(page).click({ force: true });
  await expect(page.locator(".toast")).toContainText("אחרי השינוי הראשון");
  await expect(page.locator("#time")).toBeHidden();
});

test("מכונת הזמן: תשובה מאוחרת של נועה שמשנה את העיצוב מחזירה לגרסה הנוכחית", async ({ page }) => {
  await designWithHistory(page);
  let release;
  const gate = new Promise((r) => { release = r; });
  await page.route("**/agent/chat", async (route) => {
    const { config_id } = route.request().postDataJSON(), headers = route.request().headers();
    await gate;
    const base = route.request().url().replace("/agent/chat", `/configurations/${config_id}`);
    const { version } = await (await page.request.get(base, { headers })).json();
    const config = await (await page.request.patch(base, { headers: { ...headers, "content-type": "application/json" },
      data: { expected_version: version, op: "set_appearance", args: { doors: "none" } } })).json();
    await route.fulfill({ json: { conversation_id: "x", reply: "הורדתי את הדלתות", config } });
  });
  await page.locator("#chat-in").fill("בלי דלתות");
  await page.keyboard.press("Enter");
  await open(page).click();
  await expect(page.locator("#time")).toBeVisible();
  release();
  await expect(page.locator("#time")).toBeHidden();
  await expect(spec(page)).toContainText("בלי דלתות");
  expect(await page.locator(".panel").evaluate((el) => el.inert)).toBe(false);
});

test("תמונת לפני ואחרי: PNG יורד, ושני הצדדים שונים", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await designWithHistory(page);
  await open(page).click();
  await expect(slider(page)).toBeFocused();
  await page.keyboard.press("Home");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "תמונת לפני ואחרי" }).click()]);
  expect(download.suggestedFilename()).toMatch(/before-after\.png$/);
  const bytes = require("fs").readFileSync(await download.path()).toString("base64");
  const { width, different } = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement("canvas");
    [c.width, c.height] = [img.width, img.height];
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const [a, b] = [0, 800].map((x) => g.getImageData(x, 200, 790, 1000).data);
    let n = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 12) n++;
    return { width: img.width, different: n };
  }, bytes);
  expect(width).toBe(1600);
  expect(different).toBeGreaterThan(5000);
  await expect(text(page)).toContainText("שלב 1 מתוך 3");  // the timeline stays where it was
  await expect(spec(page)).toContainText("דלתות ציר");
});
