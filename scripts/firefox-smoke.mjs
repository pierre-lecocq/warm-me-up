import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const fixture = await readFile(new URL("fixtures/store.html", import.meta.url));
const manifest = JSON.parse(await readFile(new URL("manifests/firefox.json", root)));
const id = manifest.browser_specific_settings.gecko.id;
const server = createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(fixture);
});
const driver = spawn("geckodriver", ["--host", "127.0.0.1", "--port", "0"], {
  stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" },
});
let logs = "";
let launchError;
driver.on("error", (error) => { launchError = error; });
for (const output of [driver.stdout, driver.stderr]) {
  output.on("data", (data) => { logs = (logs + data).slice(-20000); });
}
let endpoint;
let session;

async function until(action, description) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const value = await action();
    if (value) return value;
    await delay(100);
  }
  throw new Error(`Timed out: ${description}\n${logs}`);
}

async function request(method, route, body) {
  const response = await fetch(`${endpoint}${route}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(60000),
  });
  const { value } = await response.json();
  if (!response.ok || value?.error) throw new Error(`${JSON.stringify(value)}\n${logs}`);
  return value;
}

const command = (route, body) => request("POST", `/session/${session}${route}`, body);
const evaluate = (script, args = []) => command("/execute/sync", { script, args });
const trainer = (script) => evaluate(`
  const root = document.querySelector("warm-me-up")?.shadowRoot;
  ${script}
`);

async function toggleToolbar() {
  await command("/moz/context", { context: "chrome" });
  const button = await evaluate(`
    const id = arguments[0].toLowerCase().replace(/[^a-z0-9_-]/g, "_") + "-browser-action";
    const { CustomizableUI } = ChromeUtils.importESModule("moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs");
    CustomizableUI.addWidgetToArea(id, CustomizableUI.AREA_NAVBAR);
    return CustomizableUI.getWidget(id).forWindow(window).node.querySelector(".unified-extensions-item-action-button");
  `, [id]);
  assert(button, "Firefox toolbar action should be installed");
  const element = button["element-6066-11e4-a52e-4f735466cecf"];
  await command(`/element/${element}/click`, {});
  await command("/moz/context", { context: "content" });
}

try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = await until(() => {
    if (launchError) throw launchError;
    if (driver.exitCode !== null) throw new Error(logs);
    return logs.match(/Listening on 127\.0\.0\.1:(\d+)/)?.[1];
  }, "geckodriver readiness");
  endpoint = `http://127.0.0.1:${port}`;
  await request("GET", "/status");
  const options = {
    args: ["-headless"],
  };
  if (process.env.FIREFOX_BINARY) options.binary = process.env.FIREFOX_BINARY;
  const started = await request("POST", "/session", {
    capabilities: { alwaysMatch: { browserName: "firefox", "moz:firefoxOptions": options } },
  });
  session = started.sessionId;
  await command("/window/rect", { width: 1600, height: 1200 });
  assert.equal(await command("/moz/addon/install", {
    path: fileURLToPath(new URL("artifacts/warm-me-up-firefox.zip", root)), temporary: true,
  }), id);
  await command("/url", { url: `http://127.0.0.1:${server.address().port}` });
  await toggleToolbar();
  await until(() => trainer('return Boolean(root?.querySelector(".trainer"));'), "trainer opening");
  assert.deepEqual(await trainer(`
    const box = root.querySelector(".trainer").getBoundingClientRect();
    return [box.width, box.height];
  `), [800, 600]);
  await trainer('root.querySelector(".sphere").click(); return true;');
  await until(() => trainer('return root.querySelector("[data-stat=hits]").textContent === "1";'), "target hit");
  await trainer('root.querySelector(".play").click(); return true;');
  assert.equal(await trainer('return root.querySelector("[data-stat=misses]").textContent;'), "1");
  await trainer('root.querySelector("[data-action=settings]").click(); return true;');
  for (const [index, [width, height]] of [[480, 320], [800, 600], [1024, 768], [1280, 960]].entries()) {
    await trainer(`root.querySelector('input[name=windowSize][value="${index + 1}"]').click(); return true;`);
    assert.deepEqual(await trainer(`
      const box = root.querySelector(".trainer").getBoundingClientRect();
      return [box.width, box.height, root.querySelector("[data-stat=hits]").textContent];
    `), [width, height, "0"]);
  }
  await trainer('root.querySelector("input[name=windowSize][value=\\"2\\"]").click(); return true;');
  await toggleToolbar();
  await until(() => evaluate('return !document.querySelector("warm-me-up");'), "trainer closing");
  await toggleToolbar();
  await until(() => trainer('return Boolean(root?.querySelector(".trainer"));'), "trainer reopening");
  assert.deepEqual(await trainer(`
    const box = root.querySelector(".trainer").getBoundingClientRect();
    return [box.width, box.height];
  `), [800, 600]);
  assert.equal(await trainer('return root.querySelector(".error").hidden;'), true, "No runtime error");
  console.log(`Firefox ${started.capabilities.browserVersion}: native toolbar activation, target hit, exact presets, resets, and reopening passed.`);
} finally {
  try {
    if (session) await request("DELETE", `/session/${session}`);
  } finally {
    driver.kill("SIGTERM");
    if (server.listening) {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  }
}
