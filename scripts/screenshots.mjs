import { chromium, expect } from "@playwright/test";
import { createServer } from "node:http";
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const fixture = await readFile(new URL("fixtures/store.html", import.meta.url));
const server = createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(fixture);
});
const temporary = await mkdtemp(path.join(tmpdir(), "warm-me-up-screenshots-"));
let context;
try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const extension = path.join(temporary, "extension");
  await cp(path.join(root, "dist/chrome"), extension, { recursive: true });
  const manifestPath = path.join(extension, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  // Only this disposable automation copy needs a host grant instead of a toolbar click.
  manifest.host_permissions = ["http://127.0.0.1/*"];
  await writeFile(manifestPath, JSON.stringify(manifest));
  context = await chromium.launchPersistentContext(path.join(temporary, "profile"), {
    channel: "chromium",
    headless: true,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.bringToFront();
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await worker.evaluate(async () => {
    await chrome.storage.local.clear();
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
  });
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("button", { name: /^Target \d/ })).toHaveCount(3);
  const header = await page.locator(".header").boundingBox();
  await page.mouse.move(header.x + 40, header.y + 20);
  await page.mouse.down();
  await page.mouse.move(400, 120, { steps: 10 });
  await page.mouse.up();
  await page.mouse.move(50, 750);
  await mkdir(path.join(root, "screenshots"), { recursive: true });
  const capture = async (name) => page.screenshot({
    path: path.join(root, "screenshots", name), type: "png", fullPage: false,
  });
  await capture("warm-me-up-01.png");
  for (let hit = 0; hit < 7; hit++) {
    await page.getByRole("button", { name: "Target 1", exact: true }).click();
    await page.waitForTimeout(140);
  }
  await page.locator(".play").click({ position: { x: 2, y: 2 } });
  await expect(page.locator('[data-stat="hits"]')).toHaveText("7");
  await expect(page.locator('[data-stat="misses"]')).toHaveText("1");
  await page.mouse.move(50, 750);
  await capture("warm-me-up-02.png");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("radio", { name: "800x600", exact: true })).toBeChecked();
  await expect(page.getByRole("button", { name: "Back to training" })).toBeInViewport();
  await page.mouse.move(50, 750);
  await capture("warm-me-up-03.png");
  expect(errors).toEqual([]);
  await expect(page.getByRole("alert")).toBeHidden();
  console.log("Captured three real 1280x800 extension screenshots in screenshots/.");
} finally {
  await context?.close();
  if (server.listening) {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  await rm(temporary, { recursive: true, force: true });
}
