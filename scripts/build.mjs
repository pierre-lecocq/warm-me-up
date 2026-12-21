import { build, version as esbuildVersion } from "esbuild";
import { mkdir, readFile, readdir, copyFile, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { platform, arch, release } from "node:os";

const root = fileURLToPath(new URL("../", import.meta.url));
const metadata = JSON.parse(await readFile(new URL("../package.json", import.meta.url)));
const packaging = process.argv.includes("--package");
const documents = ["LICENSE", "PRIVACY.md", "ASSETS.md"];

async function filesIn(directory) {
  const entries = await readdir(`${root}${directory}`, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith(".")) continue;
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...await filesIn(relative));
    else if (entry.isFile()) files.push(relative);
    else throw new Error(`Unsupported source entry: ${relative}`);
  }
  return files;
}

if (packaging) await mkdir(`${root}artifacts`, { recursive: true });

for (const browser of ["chrome", "firefox"]) {
  const outdir = `${root}dist/${browser}`;
  await rm(outdir, { recursive: true, force: true });
  await mkdir(outdir, { recursive: true });
  const entries = ["src/background.js", "src/content.js"];
  await build({
    absWorkingDir: root,
    entryPoints: entries,
    outdir,
    bundle: true,
    format: "iife",
    loader: { ".css": "text" },
    target: ["chrome120", "firefox142"],
    legalComments: "none",
  });
  const manifest = JSON.parse(await readFile(`${root}manifests/${browser}.json`));
  if (manifest.version !== metadata.version) {
    throw new Error(`Version mismatch in ${browser} manifest`);
  }
  await copyFile(`${root}manifests/${browser}.json`, `${outdir}/manifest.json`);
  const packagedFiles = ["manifest.json", "background.js", "content.js", ...documents];
  for (const document of documents) await copyFile(`${root}${document}`, `${outdir}/${document}`);
  const icons = [...new Set([...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)])];
  await mkdir(`${outdir}/icons`, { recursive: true });
  for (const icon of icons) await copyFile(`${root}${icon}`, `${outdir}/${icon}`);
  if (packaging) {
    const archive = `${root}artifacts/warm-me-up-${browser}.zip`;
    await rm(archive, { force: true });
    execFileSync("zip", [
      "-q", "-X", archive, ...packagedFiles, ...icons,
    ], { cwd: outdir });
  }
  console.log(`Built ${browser}${packaging ? " and packaged ZIP" : ""}`);
}

if (packaging) {
  const buildInfo = {
    version: metadata.version,
    node: process.version,
    npm: execFileSync("npm", ["--version"], { encoding: "utf8" }).trim(),
    esbuild: esbuildVersion,
    platform: platform(),
    architecture: arch(),
    osRelease: release(),
    rebuild: ["npm ci", "npm run build"],
  };
  await writeFile(`${root}artifacts/BUILD-INFO.json`, `${JSON.stringify(buildInfo, null, 2)}\n`);
  const sourceFiles = [
    "package.json", "package-lock.json", "README.md", "README.publish.md", ...documents,
    "eslint.config.js", "playwright.config.js", ".gitignore",
  ];
  for (const directory of ["src", "scripts", "manifests", "icons", "screenshots", "tests"]) {
    sourceFiles.push(...await filesIn(directory));
  }
  const archive = `${root}artifacts/warm-me-up-sources.zip`;
  await rm(archive, { force: true });
  execFileSync("zip", ["-q", "-X", archive, ...sourceFiles], { cwd: root });
  execFileSync("zip", ["-q", "-X", "-j", archive, `${root}artifacts/BUILD-INFO.json`]);
  console.log("Packaged matching Firefox review sources and recorded BUILD-INFO.json");
}
