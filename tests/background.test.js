import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../src/background.js", import.meta.url))],
  bundle: true,
  format: "iife",
  write: false,
});
const source = outputFiles[0].text;

function background(namespace, reject = false, rejectBadge = false, rejectStorage = false) {
  let onClick;
  let onInstall;
  const calls = [];
  const preferences = { count: 5, windowSize: 3, volume: 0.35 };
  const api = {
    runtime: { onInstalled: { addListener: (listener) => { onInstall = listener; } } },
    storage: {
      local: {
        remove: async (key) => {
          if (rejectStorage) throw new Error("Storage unavailable");
          delete preferences[key];
        },
      },
    },
    action: {
      onClicked: { addListener: (listener) => { onClick = listener; } },
      setBadgeText: async (value) => {
        calls.push(["badge", value]);
        if (rejectBadge) throw new Error("Tab was closed");
      },
      setBadgeBackgroundColor: async (value) => calls.push(["badgeColor", value]),
      setTitle: async (value) => calls.push(["title", value]),
    },
    scripting: {
      executeScript: async (value) => {
        calls.push(["inject", value]);
        if (reject) throw new Error("Restricted page");
      },
    },
  };
  vm.runInNewContext(source, {
    [namespace]: api,
    console: {
      warn: (...args) => calls.push(["warning", String(args[1])]),
      error: (...args) => calls.push(["error", String(args[1])]),
    },
  });
  return { click: (tab) => onClick(tab), install: () => onInstall(), preferences, calls };
}

for (const namespace of ["chrome", "browser"]) {
  test(`${namespace}: installation or update removes the obsolete preference without changing current settings`, async () => {
    const instance = background(namespace);
    await instance.install();
    assert.deepEqual(instance.preferences, { count: 5, windowSize: 3 });
  });

  test(`${namespace}: toolbar action injects only on demand and clears unavailable status`, async () => {
    const instance = background(namespace);
    assert.equal(instance.calls.length, 0);
    await instance.click({ id: 12 });
    assert.equal(JSON.stringify(instance.calls[0]),
      JSON.stringify(["inject", { target: { tabId: 12 }, files: ["content.js"] }]));
    assert.equal(instance.calls[1][1].text, "");
  });

  test(`${namespace}: blocked pages get a visible unavailable badge and explanation`, async () => {
    const instance = background(namespace, true);
    await instance.click({ id: 12 });
    assert.ok(instance.calls.some(([kind, value]) => kind === "badge" && value.text === "!"));
    assert.match(instance.calls.at(-1)[1].title, /unavailable/);
    assert.ok(instance.calls.some(([kind]) => kind === "warning"));
  });
}

test("missing tab IDs do not trigger injection", async () => {
  const instance = background("chrome");
  await instance.click({});
  assert.deepEqual(instance.calls, []);
});

test("a tab closing during activation is reported without an unhandled rejection", async () => {
  const instance = background("chrome", true, true);
  await instance.click({ id: 12 });
  assert.ok(instance.calls.some(([kind, value]) => kind === "error" && value.includes("Tab was closed")));
});

test("obsolete preference cleanup failures are reported", async () => {
  const instance = background("chrome", false, false, true);
  await instance.install();
  assert.ok(instance.calls.some(([kind, value]) => kind === "error" && value.includes("Storage unavailable")));
});
