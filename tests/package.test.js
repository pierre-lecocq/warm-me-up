import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const artifact = (name) => path.join(root, "artifacts", name);
const entries = (archive) => execFileSync("unzip", ["-Z1", archive], { encoding: "utf8" }).trim().split("\n").sort();
const extracted = (archive, name) => execFileSync("unzip", ["-p", archive, name]);
const metadata = JSON.parse(await readFile(new URL("../package.json", import.meta.url)));

function pngSize(data) {
  assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

for (const browser of ["chrome", "firefox"]) {
  test(`${browser} submission contains only complete, local runtime assets and policy documents`, async () => {
    const archive = artifact(`warm-me-up-${browser}.zip`);
    const manifest = JSON.parse(extracted(archive, "manifest.json"));
    assert.equal(manifest.version, metadata.version);
    assert.equal(manifest.incognito, "not_allowed");
    assert.equal(manifest.host_permissions, undefined);
    assert.equal(manifest.content_scripts, undefined);
    assert.equal(manifest.externally_connectable, undefined);
    assert.deepEqual(manifest.permissions, ["activeTab", "scripting", "storage"]);
    assert.match(manifest.content_security_policy.extension_pages, /connect-src 'none'/);
    const icons = [...new Set([...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)])];
    const files = [
      "manifest.json", "background.js", "content.js", "LICENSE", "PRIVACY.md", "ASSETS.md",
      ...icons,
    ];
    if (browser === "firefox") {
      assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions, { required: ["none"] });
      assert.doesNotMatch(manifest.browser_specific_settings.gecko.id, /example/);
    }
    assert.deepEqual(entries(archive), files.sort());
    for (const file of files) {
      assert.deepEqual(extracted(archive, file), await readFile(path.join(root, "dist", browser, file)));
    }
    for (const [size, file] of Object.entries(manifest.icons)) {
      assert.deepEqual(pngSize(extracted(archive, file)), { width: Number(size), height: Number(size) });
    }
  });
}

test("Firefox review source archive rebuilds byte-identical extension files", async () => {
  const archive = artifact("warm-me-up-sources.zip");
  const files = entries(archive);
  assert(files.includes("package-lock.json"));
  assert(files.includes("README.publish.md"));
  assert(files.includes("BUILD-INFO.json"));
  assert(!files.some((file) => /(^|\/)(node_modules|\.git|dist|artifacts|\.env)(\/|$)/.test(file)));
  assert(!files.some((file) => /\.(wav|mp3|ogg|flac|m4a|aac)$/i.test(file)));
  const temporary = await mkdtemp(path.join(tmpdir(), "warm-me-up-rebuild-"));
  try {
    execFileSync("unzip", ["-q", archive, "-d", temporary]);
    // Reuse the installed lockfile dependencies; no network or private resources are needed.
    await symlink(path.join(root, "node_modules"), path.join(temporary, "node_modules"), "dir");
    execFileSync(process.execPath, ["scripts/build.mjs"], { cwd: temporary, stdio: "pipe" });
    for (const browser of ["chrome", "firefox"]) {
      const release = artifact(`warm-me-up-${browser}.zip`);
      for (const file of entries(release)) {
        assert.deepEqual(await readFile(path.join(temporary, "dist", browser, file)), extracted(release, file),
          `${browser}/${file} differs from the submitted build`);
      }
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test("store screenshots are full-size PNG captures and the promotional tile has the required dimensions", async () => {
  for (const name of ["warm-me-up-01.png", "warm-me-up-02.png", "warm-me-up-03.png"]) {
    assert.deepEqual(pngSize(await readFile(path.join(root, "screenshots", name))), { width: 1280, height: 800 });
  }
  assert.deepEqual(pngSize(await readFile(path.join(root, "screenshots", "promo-440x280.png"))),
    { width: 440, height: 280 });
});
