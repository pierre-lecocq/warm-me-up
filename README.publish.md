# Publishing Warm Me Up

The repository prepares unsigned submission ZIPs for the Chrome Web Store and
Firefox Add-ons (AMO). It does not publish, sign, register developer accounts,
or guarantee store approval.

## Release metadata

| Field | Value |
| --- | --- |
| Name / current version | Warm Me Up / 0.1.0 |
| Publisher / contact | Pierre Lecocq / pierre.lecocq@gmail.com |
| License | MIT, including the current generated artwork |
| Homepage | https://github.com/pierre-lecocq/warm-me-up |
| Support | https://github.com/pierre-lecocq/warm-me-up/issues |
| Privacy policy URL, once pushed to a public `main` branch | https://github.com/pierre-lecocq/warm-me-up/blob/main/PRIVACY.md |
| Stable Firefox ID | `warm-me-up@pierre-lecocq.github.io` |
| Desktop minimums | Chrome 120; Firefox 142 |
| Privacy model | Local-only preferences and in-memory statistics; no transmission |

Keep the Firefox ID unchanged after first publication. It is an identifier, not
a mailbox. If an existing AMO listing already has another ID, use that existing
ID before submitting an update. Chrome ignores manifest author/contact fields:
set the verified contact email in its developer dashboard.

Firefox's version floor of 142 also satisfies the built-in data-consent API's
minimum across desktop/Android validation; this release is intended for desktop,
and Android should not be selected for distribution without separate testing.
Private/incognito mode is explicitly disabled in both manifests.

## 1. Validate and build

Use Node.js 24 LTS (or Node 22.13+), npm, and `zip`/`unzip`. Dependencies are
pinned through `package-lock.json`; do not run `npm update` during review builds.

```sh
npm ci
npx playwright install chromium
npm test
npm run lint
npm run test:browser
npm run lint:firefox
npm run screenshots
npm run test:package
npm audit --omit=dev
```

For an additional real Firefox smoke test, install Firefox and
[geckodriver](https://github.com/mozilla/geckodriver/releases) on your PATH:

```sh
npm run test:firefox
# macOS, if automatic binary discovery fails:
FIREFOX_BINARY=/Applications/Firefox.app/Contents/MacOS/firefox npm run test:firefox
```

This installs the actual Firefox submission ZIP temporarily into a disposable
headless profile, pins/clicks the native toolbar action, and checks default
dimensions, hits/misses, all presets, score reset, runtime errors, and reopening.
It never uses your normal Firefox profile. The native smoke test passed here
with Firefox reporting version 161.0 through WebDriver and geckodriver 0.36.0.
Its toolbar automation uses Firefox's current internal customization module;
future Firefox versions may require an update to that test helper.

`test:package` rebuilds all packages, checks their exact file lists, verifies
assets and manifest restrictions, and rebuilds the submitted source archive
using the installed lockfile dependencies. Rebuilt extension files must be
byte-identical to both store archives. `lint:firefox` treats warnings as errors.
No live store/API credentials are needed for these checks.

The release was prepared on macOS 14.8.9 / ARM64, using Node 24.14.0 and
npm 11.6.1. `artifacts/BUILD-INFO.json`, also included in the source ZIP, records
the actual versions for each subsequent build, including esbuild. Building is
local; only `npm ci` downloads tools from the npm registry. Chromium is needed
for tests/screenshots, not for `npm run build`.

| Artifact | Use |
| --- | --- |
| `artifacts/warm-me-up-chrome.zip` | Upload to Chrome Web Store |
| `artifacts/warm-me-up-firefox.zip` | Upload to AMO for signing/listing |
| `artifacts/warm-me-up-sources.zip` | Attach to the same AMO version as source code |
| `artifacts/BUILD-INFO.json` | Build-environment record |

Runtime packages contain only the manifest, bundled local code, icons, and
MIT/privacy/asset documents. No `node_modules`, test host grants, credentials,
source maps, screenshots, or development fixtures are included.

The source ZIP has the original source, build scripts, manifests, artwork,
tests, lockfile, and these instructions. Generated ZIPs and builds remain
ignored by Git. Run `npm run package` whenever source, documents, or assets change;
the ZIPs must match the submitted source exactly.

### Dependency advisories

The extension ships no third-party runtime libraries or production dependencies.
At preparation time, `npm audit --omit=dev` reported no vulnerabilities.
The pinned official `web-ext` tool has transitive development-only npm advisories;
`npm audit fix --dry-run` found no compatible resolution. Those tools are not in
the store ZIPs. Recheck upstream fixes before each release; do not force major
dependency overrides or claim that all development dependencies are audit-clean.

### Reviewer rebuild instructions

Unpack `warm-me-up-sources.zip` into an empty directory, install the recorded or
compatible supported Node/npm versions, then run:

```sh
npm ci
npm run build
```

Compare `dist/firefox/` with the Firefox submission ZIP; compare `dist/chrome/`
with the Chrome submission ZIP. Do not regenerate assets: their original sources
and generated build inputs are already included. There are no private packages,
environment variables, secrets, or remote build services required.

## 2. Store images

All three screenshots are real, full-bleed **1280x800 PNG** captures from the
built Chromium extension, not stretched crops or mock extension UI. They show
the shared desktop UI on an original local demonstration page, without
third-party branding, accounts, or personal browsing information.

| Image | Suggested caption |
| --- | --- |
| `screenshots/warm-me-up-01.png` | Open the trainer without leaving your current page. |
| `screenshots/warm-me-up-02.png` | Warm up with targets, live speed, and accuracy statistics. |
| `screenshots/warm-me-up-03.png` | Choose window size, target settings, and opacity. |
| `icons/icon-128.png` | Chrome store icon |
| `icons/icon-64.png` | Firefox listing icon (128px is also available) |
| `screenshots/promo-440x280.png` | Optional Chrome small promotional tile |

Use the active-training screenshot first, followed by preferences and ready-to-start.
Regenerate screenshots with `npm run screenshots`. To regenerate the original
MIT artwork, use `npm run assets`, then recapture and
rebuild. See [ASSETS.md](ASSETS.md) for provenance.

## 3. Listing text and privacy answers

**Short description**

> Warm up cursor speed while waiting for your next match.

**Single purpose**

> A user-activated, in-page cursor warm-up trainer for practicing target pointing
> while waiting for a match, without leaving the current tab.

**Detailed description**

> Keep your cursor moving while you wait for your next match. Click the Warm Me Up
> toolbar button or use Alt+Shift+W on a regular website to open a movable trainer.
>
> Click targets to practice pointing, and watch hits, misses, elapsed time,
> targets per second, and accuracy. Choose 1-10 targets, target-size variation,
> sphere color, and background opacity. Four fixed
> window sizes range from 480x320 to 1280x960; the default is 800x600. Restart for
> a fresh session or reset all preferences.
>
> Everything runs locally. Preferences stay in your browser profile, session
> statistics are not saved, and no data is transmitted. No account, analytics,
> advertisements, remote code, or matchmaking-service integration is included.
> Private/incognito browsing is disabled.
>
> This trains cursor pointing, not FPS mouse-look or reaction time. Browser-internal
> pages, extension stores, and other protected pages cannot host the trainer.
> Large presets may extend beyond smaller viewports. You remain responsible for
> accepting your match. Warm Me Up is not affiliated with any matchmaking service.
>
> Support: pierre.lecocq@gmail.com

Choose a relevant available **Games/Entertainment** category and English as the
listing language. Do not claim support for untested platforms.

### Permissions and remote code

| Permission | Pasteable justification |
| --- | --- |
| `activeTab` | Temporarily access the current tab only after the user activates the trainer using the toolbar button or extension shortcut. |
| `scripting` | Inject the packaged trainer into that tab; no persistent website access is requested. |
| `storage` | Save trainer preferences and window geometry locally across regular tabs and browser restarts. Session statistics are not persisted. |

No persistent host permissions, background page scanning, remote executable code,
`eval`, analytics, or ads are used. The explicit extension-page
CSP also blocks network connections.

### Privacy declarations

Read [PRIVACY.md](PRIVACY.md) and disclose **local-only processing**, not a blanket
claim that the extension never handles information:

- **Chrome:** disclose trainer clicks and session timing under **User activity**
  when describing handled data, with this explanation: "Only interactions inside
  the trainer are processed locally in memory to show session statistics.
  Preferences and window geometry are stored locally. No information is sent to
  the developer or third parties." Other data categories (identity, health,
  finance, authentication, communications, location, browsing history, website
  content) are not collected. Certify the applicable limited-use statements:
  no sale, unrelated transfer/use, advertising, or credit decisions.
- **Firefox:** `data_collection_permissions.required: ["none"]` is intentional.
  Mozilla's declaration concerns transmission outside the extension/local
  browser; there is none. Select no transmitted data and do not add a consent
  prompt for transmission that does not happen.
- Supply the public policy URL and the support email to both listings.
  Make the repository/policy publicly accessible and verify the URL while signed
  out before submission. A local file or a not-yet-pushed GitHub link is not enough.

Browser/store download and update traffic is separate from the installed
extension. Optional email/GitHub support is governed by those services' policies
and is described separately in the policy.

## 4. Manual pre-submission checks

Chromium browser tests and the native Firefox smoke test passed during
preparation. They do not replace native shortcut and real-page checks.
Before submitting:

1. Load `dist/chrome/` through `chrome://extensions` and `dist/firefox/manifest.json`
   through `about:debugging#/runtime/this-firefox`.
2. Test the toolbar, Alt+Shift+W (or a user-configured shortcut), Escape, and
   the unavailable-page badge on protected pages.
3. Check target settings, opacity, exact size presets,
   persistence across tabs/restarts, dragging/header arrow keys, Restart, and
   Reset to defaults. A new profile must default to 800x600.
4. Confirm the webpage remains usable outside the trainer and can accept a match.
   The trainer does not automatically detect or accept matches.
5. Confirm private/incognito access cannot be enabled. Check Chrome and Firefox
   on each desktop OS you select for distribution; Android is not validated.

No login, remote service, payment, or test credentials are needed. Reviewer:
open any ordinary website, activate the trainer, hit targets and empty space,
then inspect Settings. Local build verification is described above.

## 5. Submit

### Chrome Web Store

1. Register at the [Chrome Developer Dashboard](https://chrome.google.com/webstore/devconsole),
   complete the current registration/identity/2-step-verification requirements,
   and verify the developer contact **pierre.lecocq@gmail.com**.
2. Create a new item and upload `artifacts/warm-me-up-chrome.zip`.
3. Add the listing text, icon, screenshots, optional promotional tile, homepage,
   support email/URL, privacy URL, single-purpose statement, permission
   justifications, and accurate data/remote-code answers above.
4. Choose **Public** distribution and the desired regions/platforms, provide
   reviewer instructions, then submit. Choose automatic or deferred publication.

### Firefox Add-ons

1. Create a Mozilla account and open the
   [Add-ons Developer Hub](https://addons.mozilla.org/developers/).
2. Choose **Submit a New Add-on > On this site** for public AMO discovery.
   Upload `artifacts/warm-me-up-firefox.zip`, then attach
   `artifacts/warm-me-up-sources.zip` as matching source for that version.
3. Resolve AMO's server-side validation findings. Add the listing text/images,
   support email/URL, privacy policy, **MIT** license, appropriate desktop
   platforms, no-transmission declarations, and reviewer instructions.
4. Submit for Mozilla signing/review. AMO handles signing; do not generate or
   commit signing keys. Respond to reviewer requests before claiming publication.

For updates, increase the version in `package.json`, its lockfile, and both
manifests; rerun the checks, capture changed UI, and upload to the **existing**
listings with matching sources. Never replace a published Firefox ID.

## Official references

- [Chrome images](https://developer.chrome.com/docs/webstore/images)
- [Chrome publishing](https://developer.chrome.com/docs/webstore/publish)
- [Chrome privacy practices](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)
- [Chrome local-data disclosure](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)
- [Firefox submission](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/)
- [Firefox source submission](https://extensionworkshop.com/documentation/publish/source-code-submission/)
- [Firefox built-in data declarations](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/)
- [Firefox policies](https://extensionworkshop.com/documentation/publish/add-on-policies/)
