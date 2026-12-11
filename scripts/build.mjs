import { build } from "esbuild";
import { mkdir, readFile, copyFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SOUND_FILES } from "../src/sound.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const metadata = JSON.parse(await readFile(new URL("../package.json", import.meta.url)));

for (const browser of ["chrome", "firefox"]) {
  const outdir = `${root}dist/${browser}`;
  await mkdir(outdir, { recursive: true });
  await build({
    absWorkingDir: root,
    entryPoints: ["src/background.js", "src/content.js", "src/audio.js"],
    outdir,
    bundle: true,
    format: "iife",
    loader: { ".css": "text" },
    target: ["chrome120", "firefox140"],
    legalComments: "none",
  });
  const manifest = JSON.parse(await readFile(`${root}manifests/${browser}.json`));
  if (manifest.version !== metadata.version) {
    throw new Error(`Version mismatch in ${browser} manifest`);
  }
  await copyFile(`${root}manifests/${browser}.json`, `${outdir}/manifest.json`);
  await copyFile(`${root}src/audio.html`, `${outdir}/audio.html`);
  await mkdir(`${outdir}/sfx`, { recursive: true });
  const sounds = Object.values(SOUND_FILES);
  for (const sound of sounds) await copyFile(`${root}${sound}`, `${outdir}/${sound}`);
  if (process.argv.includes("--package")) {
    await mkdir(`${root}artifacts`, { recursive: true });
    const archive = `${root}artifacts/warm-me-up-${browser}.zip`;
    await rm(archive, { force: true });
    execFileSync("zip", [
      "-q", archive, "manifest.json", "background.js", "content.js", "audio.html", "audio.js", ...sounds,
    ], { cwd: outdir });
  }
  console.log(`Built ${browser}${process.argv.includes("--package") ? " and packaged ZIP" : ""}`);
}
