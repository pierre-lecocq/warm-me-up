import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const icon = await readFile(new URL("icons/icon.svg", root), "utf8");
  for (const size of [16, 32, 48, 64, 96, 128]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>html,body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${icon}`);
    await page.screenshot({
      path: fileURLToPath(new URL(`icons/icon-${size}.png`, root)), omitBackground: true,
    });
  }
  await page.setViewportSize({ width: 440, height: 280 });
  const promo = await readFile(new URL("screenshots/promo.svg", root), "utf8");
  await page.setContent(`<style>html,body{margin:0}svg{display:block}</style>${promo}`);
  await page.screenshot({ path: fileURLToPath(new URL("screenshots/promo-440x280.png", root)) });
} finally {
  await browser.close();
}
console.log("Generated original MIT-licensed icons and promotional image.");
