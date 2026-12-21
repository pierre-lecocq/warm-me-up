# Warm Me Up

> [!NOTE]
> **Open or close the trainer in Chrome or Firefox with a regular website tab focused:**
>
> - **macOS:** `Option (Alt) + Shift + W`
> - **Windows:** `Alt + Shift + W`
> - **Linux:** `Alt + Shift + W`
>
> If the shortcut is unassigned or conflicts with another shortcut, use the
> extension's toolbar button. Customize it in Chrome at
> `chrome://extensions/shortcuts`, or in Firefox at `about:addons` under the
> gear menu's **Manage Extension Shortcuts**.

A lightweight Chrome and Firefox extension for warming up cursor pointing and
movement speed while waiting for a match on Faceit or another matchmaking site.
Stay on the matchmaking page instead of switching to a separate aim trainer.
This trains cursor movement, not FPS mouse-look, and is not a reaction-time test.

## Screenshots

**Warm up with live stats**

![Active warm-up with blue targets, hit and miss counts, elapsed time, speed, accuracy, and Restart](screenshots/warm-me-up-02.png)

| Ready to start | Customize your warm-up |
| :---: | :---: |
| ![Start screen with three blue targets and a prompt to begin warming up](screenshots/warm-me-up-01.png) | ![Preferences for window size, target count and variation, color, and opacity](screenshots/warm-me-up-03.png) |

## Agreed behavior

### Training

- An endless session runs until the overlay is closed.
- Three spheres appear by default; a saved slider selects one to ten in steps of one.
- Clicking a sphere immediately replaces it at a random valid position. Unclicked
  spheres remain, and the player chooses which target to hit.
- Target diameters vary randomly around 40 CSS pixels. A saved **Target size
  variation** slider offers 10%–50% in 10% steps: the default 10% gives 36–44px
  targets, while 50% gives 20–60px targets.
- Spheres cannot overlap or touch the play-area edges. If the selected spheres
  cannot fit, an explicit message asks the player to enlarge the trainer rather
  than creating invalid targets. Window presets keep their exact dimensions,
  even on smaller viewports.
- Show successful hits, misses, elapsed time, targets per second, and accuracy.
  The first successful hit starts the clock. Targets per second counts successful
  hits **after** that opening hit, divided by elapsed seconds, so the opening hit
  does not create an artificial speed spike. Accuracy includes every shot.
- Empty-space clicks inside the play area count as misses. Clicking controls
  does not count as shooting. Moving, resizing, or changing settings resets the
  score and waits for a new opening hit.
- This is a casual warm-up indicator, not a standardized benchmark: target size,
  position, and player target selection all affect throughput.

### Overlay and controls

- Toggle with the browser toolbar button or a browser-managed keyboard shortcut.
  The initial shortcut is `Alt+Shift+W`, subject to browser/OS availability.
- Close with the close button, Escape, or the activation shortcut.
- **Restart**, at the far right of the statistics row, behaves like closing and
  reopening: keep saved preferences and geometry, close settings, clear the
  score and timer, and show the start prompt with fresh targets.
- Choose a window size with the settings radio buttons: **480x320**,
  **800x600** (the default), **1024x768**, or **1280x960**. Dimensions stay exact,
  even when larger than the viewport. These presets replace manual resizing.
- Drag using the header or move it with the header's arrow keys. Positions are
  clamped to the viewport; oversized windows are positioned at the top or left edge.
- Use a dark background with adjustable opacity, opaque white text, and opaque
  blue spheres by default. Sphere color is configurable.
- A settings button opens an inline panel for sphere count, target size variation, sphere color,
  background opacity, and window size. Dragging is restricted to the header.
- **Reset to defaults** in settings restores all default preferences and the
  initial box size and position, clears saved geometry, and resets the score.
  Settings stay open so the restored values can be inspected. Geometry is
  remembered again after moving the box or selecting a size, not merely closing it.
- Pointer interactions inside the overlay must not reach the page beneath it.
  The rest of the page remains usable, including matchmaking controls.
- The overlay belongs to the tab where it was opened. Switching tabs does not
  move it. Reloading or navigating to another document closes it; same-document
  navigation in a single-page application leaves it open.
- Reopening always starts a fresh score. Sphere count, target size variation, color, background opacity,
  position, and dimensions are shared across sites and saved across
  browser restarts within that browser profile. Scores are not saved.

### Browser scope and privacy

Support ordinary websites, not only Faceit. Browser-internal pages, browser
extension stores, and other protected documents may prohibit extensions; show an
unavailable indication on the toolbar when activation fails. File URLs depend
on the browser's extension permissions. Private/incognito browsing is disabled.

Use the browser's native extension-shortcut configuration rather than capturing
arbitrary global key combinations. No Faceit-specific integration, automatic
match detection, account, analytics, network service, or score leaderboard is
required. The player remains responsible for noticing and accepting a match.

The extension makes no network requests and transmits no user data. Preferences
stay in extension-local storage; statistics are calculated in memory.
See the [privacy policy](PRIVACY.md) for permissions, retention, deletion, and
voluntary support contact details.

## Implementation

The trainer and background handler are shared between Chrome and Firefox.
Browser-specific Manifest V3 files only select the supported background format:
a service worker on Chrome and an event background script on Firefox.

The extension uses only `activeTab`, `scripting`, and `storage`.

The extension is injected on explicit activation rather than on every page load.
A Shadow DOM isolates its styles from the website.

## Development

Requires a supported Node.js release (22.13+ in the 22.x line, or 24+), npm,
and the `zip`/`unzip` commands. Node.js 24 LTS is recommended.
The manifests target desktop Chrome 120+ and Firefox 142+.

```sh
npm ci
npm run build
npm test
npm run lint
```

Build outputs are `dist/chrome/` and `dist/firefox/`.

For browser interaction tests:

```sh
npx playwright install chromium
npm run test:browser
```

The browser tests load a real Chromium extension against a local fixture page.
Only the temporary test copy receives a localhost host permission, because
headless tests cannot click the toolbar to grant `activeTab`. Release builds do
not include that permission. For a native Firefox smoke test, install Firefox
and [geckodriver](https://github.com/mozilla/geckodriver/releases), then run
`npm run test:firefox`. If binary discovery fails, set `FIREFOX_BINARY` to the
Firefox executable (on macOS, `/Applications/Firefox.app/Contents/MacOS/firefox`).
The test uses a new disposable headless profile, not your personal profile.
Native shortcuts and Chrome's real toolbar still need manual checks before
publication.

Generate original icons and promotional artwork with
`npm run assets` (requires the Playwright Chromium installed above). Capture
fresh 1280x800 store screenshots of the real extension using `npm run screenshots`.
The generated assets are checked in, so neither command is needed to reproduce
the extension build. See [asset provenance](ASSETS.md).

### Install locally

**Chrome:** open `chrome://extensions`, enable Developer mode, select **Load
unpacked**, and choose `dist/chrome`. Configure the shortcut at
`chrome://extensions/shortcuts`.

**Firefox:** open `about:debugging#/runtime/this-firefox`, select **Load Temporary
Add-on**, and choose `dist/firefox/manifest.json`. Temporary add-ons are removed
when Firefox restarts. Configure shortcuts through **Manage Extension Shortcuts**
in the add-ons manager.

After rebuilding, reload the extension in the browser's extension manager. An
already-injected trainer belongs to the old build; reload that page before testing
the new build.

### Package and publish

```sh
npm run package
```

This rebuilds both extensions and creates `artifacts/warm-me-up-chrome.zip` and
`artifacts/warm-me-up-firefox.zip`, with each manifest at its archive root.
It also creates `artifacts/warm-me-up-sources.zip` for Firefox review and records
the build environment in `artifacts/BUILD-INFO.json`.
Submission to the Chrome Web Store and Firefox Add-ons, signing, store listings,
and store approval are manual release steps, not performed by the build.

Run `npm run lint:firefox` for Mozilla validation and `npm run test:package` to
check package contents and a byte-identical rebuild from the source archive.
Follow [the publishing checklist](README.publish.md) for store metadata,
privacy declarations, remaining manual browser checks, and submission steps.

## License and support

[MIT](LICENSE). Current artwork is also MIT-licensed;
see [ASSETS.md](ASSETS.md). Contact **pierre.lecocq@gmail.com** or use
[GitHub issues](https://github.com/pierre-lecocq/warm-me-up/issues).
