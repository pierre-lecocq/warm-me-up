# Warm Me Up

A lightweight Chrome and Firefox extension for warming up cursor pointing and
movement speed while waiting for a match on Faceit or another matchmaking site.
Stay on the matchmaking page instead of switching to a separate aim trainer.
This trains cursor movement, not FPS mouse-look, and is not a reaction-time test.

## Screenshots

**Warm up with live stats**

![Active warm-up with blue targets, hit and miss counts, elapsed time, speed, accuracy, and Restart](screenshots/warm-me-up-02.png)

| Ready to start | Customize your warm-up |
| :---: | :---: |
| ![Start screen with three blue targets and a prompt to begin warming up](screenshots/warm-me-up-01.png) | ![Settings for target count, color, background opacity, sound volume, and resetting to defaults](screenshots/warm-me-up-03.png) |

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
  cannot fit or the browser viewport itself is too small, an explicit
  message asks the player to enlarge it rather than creating invalid targets.
- Show successful hits, misses, elapsed time, targets per second, and accuracy.
  The first successful hit starts the clock. Targets per second counts successful
  hits **after** that opening hit, divided by elapsed seconds, so the opening hit
  does not create an artificial speed spike. Accuracy includes every shot.
- Empty-space clicks inside the play area count as misses. Clicking controls
  does not count as shooting. Moving, resizing, or changing settings resets the
  score and waits for a new opening hit.
- Play `sfx/reload01.wav` once whenever the trainer opens. Each hit plays only
  `sfx/gunshot01.wav` once; each miss plays only `sfx/missed01.wav` once.
  Rapid shots can overlap; clicking controls does not play a shot sound.
- A saved sound-volume slider controls every effect from **Muted (0%)** to
  **100%** (the default), including sounds already playing.
- This is a casual warm-up indicator, not a standardized benchmark: target size,
  position, and player target selection all affect throughput.

### Overlay and controls

- Toggle with the browser toolbar button or a browser-managed keyboard shortcut.
  The initial shortcut is `Alt+Shift+W`, subject to browser/OS availability.
- Close with the close button, Escape, or the activation shortcut.
- **Restart**, at the far right of the statistics row, behaves like closing and
  reopening: keep saved preferences and geometry, close settings, clear the
  score and timer, show the start prompt with fresh targets, and play reload once.
- Initially occupy half the viewport width and height: one quarter of its area.
- Drag using the header, and resize using the lower-right handle. The minimum
  is one quarter of viewport width and height, increased as needed to fit the
  controls and targets. Positions are clamped to the viewport.
- Use a dark background with adjustable opacity, opaque white text, and opaque
  blue spheres by default. Sphere color is configurable.
- A settings button opens an inline panel for sphere count, target size variation, sphere color,
  background opacity, and sound volume. Dragging is restricted to the header.
- **Reset to defaults** in settings restores all default preferences and the
  initial box size and position, clears saved geometry, and resets the score.
  Settings stay open so the restored values can be inspected. Geometry is
  remembered again after moving or resizing the box, not merely closing it.
- Pointer interactions inside the overlay must not reach the page beneath it.
  The rest of the page remains usable, including matchmaking controls.
- The overlay belongs to the tab where it was opened. Switching tabs does not
  move it. Reloading or navigating to another document closes it; same-document
  navigation in a single-page application leaves it open.
- Reopening always starts a fresh score. Sphere count, target size variation, color, background opacity,
  sound volume, position, and dimensions are shared across sites and saved across
  browser restarts within that browser profile. Scores are not saved.

### Browser scope and privacy

Support ordinary websites, not only Faceit. Browser-internal pages, browser
extension stores, and other protected documents may prohibit extensions; show an
unavailable indication on the toolbar when activation fails. File URLs and
private browsing also depend on the browser's extension permissions.

Use the browser's native extension-shortcut configuration rather than capturing
arbitrary global key combinations. No Faceit-specific integration, automatic
match detection, account, analytics, network service, or score leaderboard is
required. The player remains responsible for noticing and accepting a match.

## Implementation

The trainer and background handler are shared between Chrome and Firefox.
Browser-specific Manifest V3 files only select the supported background format:
a service worker on Chrome and an event background script on Firefox.

The extension uses `activeTab`, `scripting`, and `storage`. Chrome also uses
`offscreen` for an extension-owned audio document; Firefox plays sounds in its
background page. This keeps local sound playback independent of website content
security policies without exposing audio files as public web-accessible resources.
Playback failures are logged and shown in the trainer.

The extension is injected on explicit activation rather than on every page load.
A Shadow DOM isolates its styles from the website.

## Development

Requires Node.js 22 or newer, npm, and the `zip` command.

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
not include that permission. Firefox installation and both browsers' native
toolbar/shortcut behavior still require a manual smoke test.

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
Submission to the Chrome Web Store and Firefox Add-ons, signing, store listings,
and store approval are manual release steps, not performed by the build.

Before publication, set a publisher-owned Firefox add-on ID in
`manifests/firefox.json`, review store metadata and privacy declarations, and
manually smoke-test both browsers on real matchmaking pages, including accepting
a match while the overlay is open.
