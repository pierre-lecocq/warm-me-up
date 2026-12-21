# Asset provenance

The current icons, promotional artwork, and screenshot fixture are original
assets distributed under this repository's
[MIT license](LICENSE), copyright 2026 Pierre Lecocq.

| Asset | Source / creation |
| --- | --- |
| `icons/icon-*.png` | Rendered from the original `icons/icon.svg`. |
| `screenshots/promo-440x280.png` | Rendered from the original `screenshots/promo.svg`. |
| `screenshots/warm-me-up-01.png` | Actual extension, ready to start, on the local demonstration page. |
| `screenshots/warm-me-up-02.png` | Actual extension after target hits and a miss. |
| `screenshots/warm-me-up-03.png` | Actual extension preferences, including the window-size radio buttons. |

`scripts/generate-assets.mjs` contains the artwork rendering process.
It uses no remote assets or third-party artwork.

`npm run screenshots` captures the real built Chromium extension at 1280x800,
without stretching, compositing, or fabricating its controls or statistics.
The demonstration page is original, local, and not affiliated with any
matchmaking service. These screenshots illustrate the shared desktop UI; they
are not evidence of a native Firefox smoke test.

Build/test tools are development dependencies with their own licenses. They are
not shipped as runtime libraries in the extension packages.
