# Publishing Warm Me Up

Publish separate public listings on the **Chrome Web Store** and **Firefox
Add-ons (AMO)**. Hosting ZIP files on GitHub alone does not make the extension
discoverable in either catalog.

## 1. Prepare the release

- Add extension icons to both manifests and update `scripts/build.mjs` to copy
  and package them. Chrome requires a **128x128 PNG** inside the extension ZIP.
- Prepare Chrome screenshots at **1280x800 or 640x400**. Take correctly sized
  captures rather than stretching the existing README screenshots. An optional
  **440x280 promotional image** can improve visibility.
- Replace `warm-me-up@example.org` in `manifests/firefox.json` with a stable,
  unique extension ID. Keep that ID unchanged for subsequent releases.
- Provide a support URL and contact email, choose a license, and confirm
  redistribution rights for the sound files and other assets.
- Publish a short privacy policy accurately describing local preference storage
  and the absence of transmitted user data. Update the policy and store
  declarations if the extension's behavior changes.
- Manually test both browsers: toolbar activation, shortcuts, sound and mute,
  saved preferences, dragging and resizing, Restart, Reset to defaults, and
  interaction with the underlying matchmaking page. Only claim support for
  platforms you have tested.

Chrome's [image requirements](https://developer.chrome.com/docs/webstore/images)
describe icons, screenshots, and promotional assets.

Validate and build the submission packages:

```sh
npm ci
npm test
npm run lint
npx playwright install chromium
npm run test:browser
npm run package
```

The resulting archives are:

| Store | Upload |
| --- | --- |
| Chrome Web Store | `artifacts/warm-me-up-chrome.zip` |
| Firefox Add-ons | `artifacts/warm-me-up-firefox.zip` |

These are unsigned submission packages. Building them does not publish an
extension or complete store approval.

## 2. Publish on Chrome Web Store

1. Register at the [Chrome Developer Dashboard](https://chrome.google.com/webstore/devconsole).
   Registration requires a one-time fee. Complete the account setup and verify
   the required contact information.
2. Create a new item and upload `artifacts/warm-me-up-chrome.zip`.
3. Complete the store listing: name, description, category, screenshots, icon,
   support information, and any promotional images.
4. Complete the privacy declarations, provide the privacy-policy URL, and
   describe the extension's single purpose: cursor warm-up while waiting for a
   match. Accurately declare data handling and the absence of remote code.
5. Justify each permission:

   | Permission | Purpose |
   | --- | --- |
   | `activeTab` | Access the current tab only after explicit user activation. |
   | `scripting` | Inject the trainer into that tab. |
   | `storage` | Persist preferences and box geometry locally. |
   | `offscreen` | Play local sound effects in an extension-owned audio document. |

6. Under **Distribution**, choose **Public** and the supported regions.
   **Unlisted** and **Private** do not provide public catalog discovery.
7. Provide reviewer instructions: open an ordinary website, activate the
   extension, click targets and empty space, and inspect settings. No Faceit
   account is required to exercise the trainer.
8. Submit for review. Choose automatic publication after approval, or publish
   manually once approved if you selected deferred publication.

Official documentation:

- [Developer registration](https://developer.chrome.com/docs/webstore/register)
- [Publishing](https://developer.chrome.com/docs/webstore/publish)
- [Privacy declarations](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)
- [Public visibility and distribution](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution)

## 3. Publish on Firefox Add-ons

1. Create a Mozilla account and open the
   [Add-ons Developer Hub](https://addons.mozilla.org/developers/).
2. Select **Submit a New Add-on**, then **On this site** to obtain a public AMO
   listing. **On your own** is for self-distribution and does not provide public
   catalog discovery.
3. Upload `artifacts/warm-me-up-firefox.zip`.
4. Resolve validation errors and review warnings. Select only compatible
   platforms you have tested.
5. Upload a separate, matching source-code archive as described below.
6. Complete the listing: name, summary, description, categories, icon,
   screenshots, support details, license, and accurate privacy/data declarations.
   Avoid marking a production-ready release as experimental, which reduces
   visibility.
7. Add reviewer instructions explaining activation and the build process.
8. Submit for Mozilla's validation, signing, and review process. Follow any
   reviewer requests; publication remains subject to Mozilla's policies and
   further review.

Mozilla handles signing as part of the store submission process. You do not need
to create your own Firefox signing certificate.

### Prepare the Firefox source-code archive

This project bundles JavaScript with esbuild, so Mozilla requires the original
source and reproducible build instructions in addition to the extension ZIP.
A public repository link alone is not a substitute for attaching matching
sources to the submitted version.

Include:

- `src/`, `scripts/`, `manifests/`, and `sfx/`.
- Any icon directories or other inputs added to the build.
- `package.json` and `package-lock.json`.
- `README.md`, this guide, and license/asset attribution files.

Do not include `.git/`, `node_modules/`, generated builds, release archives,
local environment files, or credentials.

Document the Node.js/npm versions and operating system used to build the release.
The reviewer must be able to reproduce the extension using:

```sh
npm ci
npm run build
```

The Firefox output is `dist/firefox/`. Ensure it matches the files in the
submitted extension ZIP. Attach matching source code for every subsequent
version as well.

Official documentation:

- [Submitting an add-on](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/)
- [Source-code submission](https://extensionworkshop.com/documentation/publish/source-code-submission/)
- [Signing and distribution](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/)

## 4. Improve discoverability

- Use a clear name and description. Mention relevant terms naturally, such as
  "aim trainer", "cursor warm-up", and "matchmaking", without keyword stuffing.
- Show real training and settings screenshots, and explain what the extension
  does and does not train.
- Do not imply an official affiliation with Faceit or other services.
- Once published, link both store listings from the main README and project
  website so visitors can install without developer mode.

Public publication enables catalog discovery; it does not guarantee search
ranking, featuring, or installation volume.

## 5. Publish updates

1. Increase the version consistently in `package.json`,
   `manifests/chrome.json`, and `manifests/firefox.json`.
2. Run the release checks and `npm run package`.
3. Upload each new ZIP to its **existing store listing**, rather than creating
   a new listing.
4. Attach matching sources to the Firefox version, update release notes and
   disclosures as necessary, and submit for the applicable review process.
5. Keep the Firefox extension ID unchanged.

The stores handle updates for users who installed through their catalogs.
Self-hosted update infrastructure is not needed for this distribution model.
