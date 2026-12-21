import { test, expect, chromium } from "@playwright/test";
import { createServer } from "node:http";
import { mkdtemp, cp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

let server;
let origin;
let extensionPath;
let context;
let worker;

test.beforeAll(async () => {
  server = createServer((request, response) => {
    response.setHeader("Content-Type", "text/html");
    if (request.url === "/strict") {
      response.setHeader("Content-Security-Policy",
        "default-src 'none'; script-src 'none'; style-src 'none'; require-trusted-types-for 'script'");
    }
    response.end(`<!doctype html><html><head><title>Matchmaking fixture</title>
      <style>body{margin:0;min-height:200vh}button{font-size:20px}</style></head>
      <body><button id="outside">Accept match</button><input id="page-input" aria-label="Page input">
      <script>
        window.pageClicks = 0;
        window.pageKeys = 0;
        document.addEventListener("click", () => window.pageClicks++);
        document.addEventListener("keydown", () => window.pageKeys++);
      </script></body></html>`);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  extensionPath = await mkdtemp(path.join(tmpdir(), "warm-me-up-test-"));
  await cp(path.resolve("dist/chrome"), extensionPath, { recursive: true });
  const manifestPath = path.join(extensionPath, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  // Headless tests cannot click browser chrome to grant activeTab.
  manifest.host_permissions = ["http://127.0.0.1/*"];
  await writeFile(manifestPath, JSON.stringify(manifest));
  context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    headless: true,
    viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
});

test.afterAll(async () => {
  await context?.close();
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (extensionPath) await rm(extensionPath, { recursive: true, force: true });
});

test.beforeEach(async () => {
  await worker.evaluate(() => chrome.storage.local.clear());
});

async function open(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(origin);
  await toggle();
  await expect(page.getByRole("dialog")).toBeVisible();
  return errors;
}

async function toggle() {
  await worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await chrome.scripting.executeScript({ target: { tabId: tabs[0].id }, files: ["content.js"] });
  });
}

async function activePage() {
  const page = await context.newPage();
  await page.bringToFront();
  return page;
}

async function assertTargetsFit(page, count = 3) {
  await expect(page.getByRole("button", { name: /^Target \d/ })).toHaveCount(count);
  const valid = await page.locator("warm-me-up").evaluate((host) => {
    const play = host.shadowRoot.querySelector(".play").getBoundingClientRect();
    const targets = [...host.shadowRoot.querySelectorAll(".sphere")].map((node) => node.getBoundingClientRect());
    return targets.every((target, index) =>
      target.left > play.left && target.right < play.right
      && target.top > play.top && target.bottom < play.bottom
      && targets.every((other, otherIndex) =>
        index === otherIndex || Math.hypot(
          target.x + target.width / 2 - other.x - other.width / 2,
          target.y + target.height / 2 - other.y - other.height / 2,
        ) >= (target.width + other.width) / 2 + 11.9));
  });
  expect(valid).toBe(true);
}

test("the start prompt replaces statistics until the first hit and returns after resets", async () => {
  const page = await activePage();
  await open(page);
  const prompt = page.getByText("Click on a target to start warming up!", { exact: true });
  const stats = page.getByLabel("Session statistics");
  await expect(prompt).toBeVisible();
  await expect(stats).toBeHidden();
  await page.locator(".play").click({ position: { x: 2, y: 2 } });
  await expect(prompt).toBeVisible();
  await expect(stats).toBeHidden();
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  await expect(prompt).toBeHidden();
  await expect(stats).toBeVisible();
  await expect(page.locator('[data-stat="accuracy"]')).toHaveText("50%");
  await page.locator(".header").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(prompt).toBeVisible();
  await expect(stats).toBeHidden();
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  await expect(stats).toBeVisible();
  await toggle();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await toggle();
  await expect(prompt).toBeVisible();
  await expect(stats).toBeHidden();
  await page.close();
});

test("hits replace only the chosen target, misses affect accuracy, and the page remains isolated", async () => {
  const page = await activePage();
  const errors = await open(page);
  const remaining = await page.getByRole("button", { name: "Target 2", exact: true }).boundingBox();
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  await page.locator(".header").click({ position: { x: 40, y: 20 } });
  await expect(page.locator('[data-stat="hits"]')).toHaveText("1");
  expect(await page.getByRole("button", { name: "Target 2", exact: true }).boundingBox()).toEqual(remaining);
  await page.locator(".play").click({ position: { x: 2, y: 2 } });
  await expect(page.locator('[data-stat="misses"]')).toHaveText("1");
  await expect(page.locator('[data-stat="accuracy"]')).toHaveText("50%");
  expect(await page.evaluate(() => window.pageClicks)).toBe(0);
  await page.getByRole("button", { name: "Accept match" }).click();
  expect(await page.evaluate(() => window.pageClicks)).toBe(1);
  await assertTargetsFit(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("a");
  expect(await page.evaluate(() => window.pageKeys)).toBe(1);
  expect(errors).toEqual([]);
  await page.close();
});

test("settings freeze session statistics until the next shooting-area click", async () => {
  const page = await activePage();
  await open(page);
  const pausePrompt = page.getByText("Paused. Click on the shooting area to resume", { exact: true });
  await expect(pausePrompt).toBeHidden();
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  const settings = page.getByRole("button", { name: "Settings", exact: true });
  const time = page.locator('[data-stat="time"]');
  await expect.poll(async () => Number.parseFloat(await time.textContent())).toBeGreaterThanOrEqual(0.3);
  await settings.click();
  await expect(pausePrompt).toBeVisible();
  await expect(page.getByLabel("Session statistics")).toBeHidden();
  const frozen = await page.getByLabel("Session statistics").textContent();
  const elapsed = Number.parseFloat(await time.textContent());
  await page.waitForTimeout(400);
  await expect(page.getByLabel("Session statistics")).toHaveText(frozen);
  await page.getByRole("button", { name: "Back to training" }).click();
  await expect(pausePrompt).toBeVisible();
  await page.locator(".header").click({ position: { x: 40, y: 20 } });
  await page.waitForTimeout(400);
  await expect(page.getByLabel("Session statistics")).toHaveText(frozen);
  await settings.click();
  await page.waitForTimeout(400);
  await settings.click();
  await page.waitForTimeout(400);
  await expect(page.getByLabel("Session statistics")).toHaveText(frozen);

  await page.locator(".play").click({ position: { x: 2, y: 2 } });
  await expect(pausePrompt).toBeHidden();
  await expect(page.getByLabel("Session statistics")).toBeVisible();
  await expect(page.locator('[data-stat="hits"]')).toHaveText("2");
  await expect(page.locator('[data-stat="misses"]')).toHaveText("1");
  expect(Number.parseFloat(await time.textContent())).toBeCloseTo(elapsed, 0);
  await expect.poll(async () => Number.parseFloat(await time.textContent())).toBeGreaterThan(elapsed + 0.2);
  await settings.click();
  await expect(pausePrompt).toBeVisible();
  const pausedAgain = Number.parseFloat(await time.textContent());
  await page.getByRole("button", { name: "Back to training" }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  await expect(pausePrompt).toBeHidden();
  await expect(page.locator('[data-stat="hits"]')).toHaveText("3");
  await expect(page.locator('[data-stat="misses"]')).toHaveText("1");
  expect(Number.parseFloat(await time.textContent())).toBeCloseTo(pausedAgain, 0);
  await expect.poll(async () => Number.parseFloat(await time.textContent())).toBeGreaterThan(pausedAgain + 0.2);
  await page.close();
});

test("settings sliders align with values on the right at normal and minimum widths", async () => {
  const page = await activePage();
  await open(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const rows = await page.locator('.settings input[type="range"]').evaluateAll((inputs) =>
      inputs.map((input) => {
        const slider = input.getBoundingClientRect();
        const output = input.nextElementSibling.getBoundingClientRect();
        const row = input.closest("label").getBoundingClientRect();
        return {
          left: slider.left, right: slider.right,
          outputLeft: output.left, outputRight: output.right, rowRight: row.right,
          text: input.nextElementSibling.textContent,
        };
      }));
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.left).toBeCloseTo(rows[0].left);
      expect(row.right).toBeCloseTo(rows[0].right);
      expect(row.outputLeft).toBeGreaterThan(row.right);
      expect(row.outputRight).toBeCloseTo(rows[0].outputRight);
      expect(row.outputRight).toBeLessThanOrEqual(row.rowRight);
      expect(row.text).not.toBe("");
    }
    expect(await page.locator(".settings").evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
  await page.close();
});

test("window size radios default to 800x600, apply exact presets, and persist across tabs", async () => {
  const page = await activePage();
  await page.setViewportSize({ width: 1600, height: 1200 });
  await open(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const group = page.getByRole("group", { name: "Window size", exact: true });
  await expect(group.getByRole("radio")).toHaveCount(4);
  await expect(group.getByRole("radio", { name: "800x600", exact: true })).toBeChecked();
  await expect(page.getByRole("slider", { name: "Window size", exact: true })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCSS("width", "800px");
  await expect(page.getByRole("dialog")).toHaveCSS("height", "600px");
  await group.getByRole("radio", { name: "480x320", exact: true }).check();
  for (const [index, [width, height]] of [[480, 320], [800, 600], [1024, 768], [1280, 960]].entries()) {
    if (index > 0) {
      await page.getByRole("button", { name: "Back to training" }).click();
      await page.getByRole("button", { name: "Target 1", exact: true }).click();
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await group.locator("input:checked").focus();
      await page.keyboard.press("ArrowRight");
    }
    await expect(group.getByRole("radio", { name: `${width}x${height}`, exact: true })).toBeChecked();
    await expect(group.locator("input:checked")).toHaveCount(1);
    await expect(page.locator('[data-stat="hits"]')).toHaveText("0");
    const box = await page.getByRole("dialog").boundingBox();
    expect({ width: box.width, height: box.height }).toEqual({ width, height });
    await assertTargetsFit(page);
  }
  await page.setViewportSize({ width: 400, height: 300 });
  await expect.poll(() => page.getByRole("dialog").boundingBox())
    .toEqual({ x: 0, y: 0, width: 1280, height: 960 });
  await page.setViewportSize({ width: 1600, height: 1200 });
  await page.getByRole("button", { name: "Close trainer" }).click();
  await expect.poll(() => worker.evaluate(() => chrome.storage.local.get("windowSize")))
    .toEqual({ windowSize: 4 });
  const second = await activePage();
  await second.setViewportSize({ width: 1600, height: 1200 });
  await open(second);
  const restored = await second.getByRole("dialog").boundingBox();
  expect({ width: restored.width, height: restored.height }).toEqual({ width: 1280, height: 960 });
  await second.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(second.getByRole("radio", { name: "1280x960", exact: true })).toBeChecked();
  await second.close();
  await page.close();
});

test("background opacity shows live percentages in ten-percent steps and persists", async () => {
  await worker.evaluate(() => chrome.storage.local.set({ opacity: 0.88 }));
  const page = await activePage();
  await open(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const slider = page.getByRole("slider", { name: "Background opacity", exact: true });
  const output = page.locator("[data-opacity-label]");
  await expect(slider).toHaveValue("90");
  await expect(output).toHaveText("90%");
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveValue("20");
  await expect(output).toHaveText("20%");
  for (let percent = 30; percent <= 100; percent += 10) {
    await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveValue(String(percent));
    await expect(output).toHaveText(`${percent}%`);
    await expect(slider).toHaveAttribute("aria-valuetext", `${percent}%`);
    expect(await page.locator(".trainer").evaluate((node) =>
      node.style.getPropertyValue("--opacity"))).toBe(String(percent / 100));
  }
  await toggle();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await toggle();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(slider).toHaveValue("100");
  await expect(output).toHaveText("100%");
  await page.close();
});

test("settings persist across tabs, reset scores, and do not count as shots", async () => {
  const page = await activePage();
  await open(page);
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Spheres", { exact: true }).fill("5");
  await page.getByLabel("Sphere color", { exact: true }).fill("#ff3300");
  await page.getByLabel("Background opacity").fill("50");
  await expect(page.locator('[data-stat="hits"]')).toHaveText("0");
  await expect(page.locator('[data-stat="misses"]')).toHaveText("0");
  await page.getByRole("button", { name: "Back to training" }).click();
  await assertTargetsFit(page, 5);
  await page.getByRole("button", { name: "Close trainer" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const second = await activePage();
  await open(second);
  await assertTargetsFit(second, 5);
  await second.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(second.getByLabel("Sphere color", { exact: true })).toHaveValue("#ff3300");
  await expect(second.getByLabel("Background opacity")).toHaveValue("50");
  const appearance = await second.locator(".trainer").evaluate((node) => ({
    background: getComputedStyle(node).backgroundColor, opacity: getComputedStyle(node).opacity,
  }));
  expect(appearance.background).toBe("rgba(13, 18, 28, 0.5)");
  expect(appearance.opacity).toBe("1");
  await second.close();
  await page.close();
});

test("Restart relaunches the session while preserving preferences and geometry", async () => {
  const page = await activePage();
  await open(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Spheres", { exact: true }).fill("5");
  await page.getByLabel("Sphere color", { exact: true }).fill("#ff3300");
  await page.getByLabel("Background opacity").fill("50");
  await page.getByRole("radio", { name: "800x600", exact: true }).check();
  await page.getByRole("button", { name: "Back to training" }).click();
  await page.locator(".header").focus();
  await page.keyboard.press("ArrowLeft");
  const geometry = await page.getByRole("dialog").boundingBox();
  const oldTarget = await page.getByRole("button", { name: "Target 1", exact: true }).elementHandle();
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  await page.locator(".play").click({ position: { x: 2, y: 2 } });
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Restart", exact: true }).click();
  await expect(page.getByText("Click on a target to start warming up!", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Session statistics")).toBeHidden();
  await expect(page.getByLabel("Spheres", { exact: true })).toBeHidden();
  await expect(page.locator('[data-stat="hits"]')).toHaveText("0");
  await expect(page.locator('[data-stat="misses"]')).toHaveText("0");
  await expect(page.locator('[data-stat="time"]')).toHaveText("0.0s");
  await expect(page.locator('[data-stat="speed"]')).toHaveText("0.00");
  await expect(page.locator('[data-stat="accuracy"]')).toHaveText("--");
  expect(await oldTarget.evaluate((button) => button.isConnected)).toBe(false);
  await oldTarget.dispose();
  expect(await page.getByRole("dialog").boundingBox()).toEqual(geometry);
  await assertTargetsFit(page, 5);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByLabel("Spheres", { exact: true })).toHaveValue("5");
  await expect(page.getByLabel("Sphere color", { exact: true })).toHaveValue("#ff3300");
  await expect(page.getByLabel("Background opacity")).toHaveValue("50");
  await expect(page.getByRole("radio", { name: "800x600", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Back to training" }).click();
  await page.setViewportSize({ width: 320, height: 400 });
  await expect.poll(async () => (await page.getByRole("dialog").boundingBox()).width).toBe(800);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  const restart = await page.getByRole("button", { name: "Restart", exact: true }).boundingBox();
  const dialog = await page.getByRole("dialog").boundingBox();
  const stats = await page.getByLabel("Session statistics").boundingBox();
  expect(restart.x).toBeGreaterThanOrEqual(stats.x + stats.width);
  expect(dialog.x + dialog.width - restart.x - restart.width).toBeLessThanOrEqual(16);
  const fits = await page.locator(".stats").evaluate((node) => {
    const bar = node.closest(".session-bar").getBoundingClientRect();
    const right = node.getBoundingClientRect().right;
    return [...node.children].every((span) => {
      const bounds = span.getBoundingClientRect();
      return bounds.right <= right && bounds.top >= bar.top && bounds.bottom <= bar.bottom;
    });
  });
  expect(fits).toBe(true);
  expect(await page.evaluate(() => window.pageClicks)).toBe(0);
  await page.close();
});

for (const count of [1, 3, 7, 10]) {
  test(`opening and restarting use the saved sphere count of ${count}`, async () => {
    await worker.evaluate((value) => chrome.storage.local.set({ count: value }), count);
    const page = await activePage();
    await open(page);
    await assertTargetsFit(page, count);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("slider", { name: "Spheres", exact: true })).toHaveValue(String(count));
    await expect(page.locator("[data-count-label]")).toHaveText(String(count));
    await page.getByRole("button", { name: "Back to training" }).click();
    await page.getByRole("button", { name: "Target 1", exact: true }).click();
    await assertTargetsFit(page, count);
    await page.getByRole("button", { name: "Restart", exact: true }).click();
    await expect(page.locator('[data-stat="hits"]')).toHaveText("0");
    await assertTargetsFit(page, count);
    await page.close();
  });
}

test("sphere count slider selects one to ten, resets scores, and persists across tabs", async () => {
  const page = await activePage();
  await open(page);
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const slider = page.getByRole("slider", { name: "Spheres", exact: true });
  await expect(slider).toHaveValue("3");
  await expect(slider).toHaveAttribute("min", "1");
  await expect(slider).toHaveAttribute("max", "10");
  await expect(slider).toHaveAttribute("step", "1");
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveValue("1");
  await expect(page.locator("[data-count-label]")).toHaveText("1");
  await expect(page.locator('[data-stat="hits"]')).toHaveText("0");
  await page.getByRole("button", { name: "Back to training" }).click();
  await assertTargetsFit(page, 1);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await slider.focus();
  for (let count = 2; count <= 10; count++) {
    await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveValue(String(count));
    await expect(page.locator("[data-count-label]")).toHaveText(String(count));
  }
  await page.getByRole("slider", { name: "Target size variation", exact: true }).fill("50");
  await page.getByRole("button", { name: "Back to training" }).click();
  await assertTargetsFit(page, 10);
  await page.getByRole("button", { name: "Target 10", exact: true }).click();
  await assertTargetsFit(page, 10);
  await page.getByRole("button", { name: "Close trainer" }).click();
  await expect.poll(() => worker.evaluate(() => chrome.storage.local.get("count"))).toEqual({ count: 10 });
  const second = await activePage();
  await open(second);
  await assertTargetsFit(second, 10);
  await second.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(second.getByRole("slider", { name: "Spheres", exact: true })).toHaveValue("10");
  await expect(second.locator("[data-count-label]")).toHaveText("10");
  await second.close();
  await page.close();
});

test("target size variation has ten-percent steps, updates targets, and persists across tabs", async () => {
  const page = await activePage();
  await open(page);
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const slider = page.getByRole("slider", { name: "Target size variation", exact: true });
  await expect(slider).toHaveValue("10");
  await expect(slider).toHaveAttribute("min", "10");
  await expect(slider).toHaveAttribute("max", "50");
  await expect(slider).toHaveAttribute("step", "10");
  await slider.focus();
  for (const value of [20, 30, 40, 50]) {
    await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveValue(String(value));
    await expect(page.locator("[data-size-variation-label]")).toHaveText(`${value}%`);
  }
  await expect(slider).toHaveAttribute("aria-valuetext", "50%");
  await expect(page.locator('[data-stat="hits"]')).toHaveText("0");
  await page.getByRole("button", { name: "Back to training" }).click();
  for (let shot = 0; shot < 8; shot++) {
    await assertTargetsFit(page);
    const diameters = await page.locator(".sphere").evaluateAll((nodes) =>
      nodes.map((node) => Number.parseFloat(node.style.width)));
    expect(diameters.every((diameter) => diameter >= 20 && diameter <= 60)).toBe(true);
    await page.getByRole("button", { name: "Target 1", exact: true }).click();
  }
  await page.getByRole("button", { name: "Close trainer" }).click();
  await expect.poll(() => worker.evaluate(() => chrome.storage.local.get("sizeVariation")))
    .toEqual({ sizeVariation: 50 });
  const second = await activePage();
  await open(second);
  await second.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(second.getByRole("slider", { name: "Target size variation", exact: true })).toHaveValue("50");
  await expect(second.locator("[data-size-variation-label]")).toHaveText("50%");
  await second.close();
  await page.close();
});

test("Reset to defaults clears saved preferences and geometry without re-saving geometry on close", async () => {
  await worker.evaluate(() => chrome.storage.local.set({
    count: 5, color: "#ff3300", opacity: 0.4, sizeVariation: 50, windowSize: 1,
    rect: { x: 100, y: 80, width: 480, height: 350 },
  }));
  const page = await activePage();
  await open(page);
  expect(await page.getByRole("dialog").boundingBox()).toEqual({ x: 100, y: 80, width: 480, height: 320 });
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Spheres", { exact: true }).fill("2");
  await page.getByLabel("Background opacity").fill("30");
  await page.getByRole("button", { name: "Reset to defaults", exact: true }).click();
  await expect(page.getByLabel("Spheres", { exact: true })).toHaveValue("3");
  await expect(page.getByLabel("Sphere color", { exact: true })).toHaveValue("#2684ff");
  await expect(page.getByLabel("Background opacity")).toHaveValue("90");
  await expect(page.locator("[data-opacity-label]")).toHaveText("90%");
  await expect(page.getByRole("slider", { name: "Target size variation", exact: true })).toHaveValue("10");
  await expect(page.locator("[data-size-variation-label]")).toHaveText("10%");
  await expect(page.getByRole("radio", { name: "800x600", exact: true })).toBeChecked();
  await expect(page.getByRole("radio", { name: "480x320", exact: true })).not.toBeChecked();
  await expect(page.getByLabel("Spheres", { exact: true })).toBeVisible();
  await expect(page.getByText("Click on a target to start warming up!", { exact: true })).toBeVisible();
  await expect(page.locator('[data-stat="hits"]')).toHaveText("0");
  expect(await page.getByRole("dialog").boundingBox()).toEqual({ x: 464, y: 16, width: 800, height: 600 });
  await expect.poll(() => worker.evaluate(() => chrome.storage.local.get(null))).toEqual({});
  await page.getByRole("button", { name: "Close trainer" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await worker.evaluate(() => chrome.storage.local.get(null))).toEqual({});
  await page.setViewportSize({ width: 1600, height: 1000 });
  await toggle();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await page.getByRole("dialog").boundingBox()).toEqual({ x: 784, y: 16, width: 800, height: 600 });
  await assertTargetsFit(page, 3);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByLabel("Spheres", { exact: true })).toHaveValue("3");
  await page.close();
});

test("dragging resets scores and restores position without changing the preset dimensions", async () => {
  await worker.evaluate(() => chrome.storage.local.set({ windowSize: 1 }));
  const page = await activePage();
  await open(page);
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  const header = await page.locator(".header").boundingBox();
  await page.mouse.move(header.x + 40, header.y + 20);
  await page.mouse.down();
  await page.mouse.move(header.x - 60, header.y + 80);
  await page.mouse.up();
  await expect(page.locator('[data-stat="hits"]')).toHaveText("0");
  await expect(page.getByRole("button", { name: "Resize trainer with drag or arrow keys" })).toHaveCount(0);
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  await page.locator(".header").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator('[data-stat="hits"]')).toHaveText("0");
  const saved = await page.getByRole("dialog").boundingBox();
  await toggle();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await toggle();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await page.getByRole("dialog").boundingBox()).toEqual(saved);
  await page.setViewportSize({ width: 400, height: 350 });
  await expect.poll(async () => {
    const box = await page.getByRole("dialog").boundingBox();
    return box.y + box.height;
  }).toBeLessThanOrEqual(350);
  await assertTargetsFit(page);
  const clamped = await page.getByRole("dialog").boundingBox();
  expect(clamped.x).toBe(0);
  expect(clamped.width).toBe(480);
  expect(clamped.height).toBe(320);
  expect(clamped.y + clamped.height).toBeLessThanOrEqual(350);
  await page.setViewportSize({ width: 250, height: 200 });
  await expect.poll(() => page.getByRole("dialog").boundingBox())
    .toEqual({ x: 0, y: 0, width: 480, height: 320 });
  await assertTargetsFit(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await assertTargetsFit(page);
  await page.close();
});

test("closing an older overlay does not overwrite newer preferences from another tab", async () => {
  const older = await activePage();
  await open(older);
  const newer = await activePage();
  await open(newer);
  await newer.getByRole("button", { name: "Settings", exact: true }).click();
  await newer.getByLabel("Spheres", { exact: true }).fill("1");
  await newer.getByRole("button", { name: "Close trainer" }).click();
  await older.getByRole("button", { name: "Close trainer" }).click();
  await older.bringToFront();
  await toggle();
  await assertTargetsFit(older, 1);
  await newer.close();
  await older.close();
});

test("switching tabs does not carry the overlay; reload and document navigation close it", async () => {
  const page = await activePage();
  await open(page);
  const second = await activePage();
  await second.goto(origin);
  await expect(second.getByRole("dialog")).toHaveCount(0);
  await page.bringToFront();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.evaluate(() => history.pushState({}, "", "/matchmaking"));
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await toggle();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goto(`${origin}/next`);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await second.close();
  await page.close();
});

test("strict website CSP and Trusted Types do not prevent the isolated trainer from working", async () => {
  const page = await activePage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${origin}/strict`);
  await toggle();
  await expect(page.getByRole("dialog")).toBeVisible();
  await assertTargetsFit(page);
  const geometry = await page.getByRole("dialog").boundingBox();
  expect(geometry.width).toBe(800);
  expect(geometry.height).toBe(600);
  await page.getByRole("button", { name: "Target 1", exact: true }).click();
  await expect(page.locator('[data-stat="hits"]')).toHaveText("1");
  expect(errors).toEqual([]);
  await page.close();
});
