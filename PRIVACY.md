# Warm Me Up privacy policy

Effective date: December 21, 2026

Developer and privacy contact: Pierre Lecocq, <pierre.lecocq@gmail.com>.

## Local-only operation

Warm Me Up does not transmit data to the developer or third parties. It has no
analytics, advertising, tracking, accounts, or remote code.
The installed extension does not make network requests. Browser-managed store
installation, updates, and store diagnostics are governed by the browser/store
provider's policies, not by this extension.

## Information used on your device

- **Preferences:** sphere count, size variation, color, background opacity,
  window-size preset, and window position/dimensions are saved
  using the browser's extension-local storage. They are shared across regular
  tabs in the same browser profile, not synchronized by this extension.
- **Session statistics:** target clicks, misses, elapsed time, speed, and accuracy
  are calculated in memory to show your current warm-up. They are not saved and
  are reset for each opening/restart or settings change, and disappear when the
  page unloads. No previous session is restored.
- **Current tab:** only after you click the toolbar button or invoke the
  extension shortcut does the extension inject its trainer into the active page.
  It does not collect page text, browsing history, URLs, credentials, or
  interactions outside the trainer. It handles clicks and keys inside the trainer
  for gameplay and controls. The trainer is part of the current page's DOM;
  it is not a security boundary from that page.
- **Errors:** failures may be shown in the trainer and logged to the browser's
  local developer console. No error reports are uploaded.

Private/incognito browsing is disabled so preferences and activity from private
sessions are not written to persistent storage.

## Permissions

`activeTab` grants temporary access after your action; `scripting` injects the
trainer; `storage` saves your preferences locally. No persistent website/host
permissions are requested.

## Sharing, retention, and deletion

The extension does not sell, share, or transmit your information. Preferences
remain in your browser profile until changed, reset, or removed. Choose
**Settings > Reset to defaults** to delete saved preferences and window geometry.
Moving the window or changing a preference afterwards saves new values.
Uninstalling the extension removes its extension-local storage through the
browser. No server-side copy exists.

If you voluntarily contact the developer by email or submit a GitHub issue,
the information you send is used to respond and troubleshoot. Email and GitHub
are external services with their own policies; do not include sensitive data.
GitHub issues are public where the repository is public.

## Changes

This policy will be updated before new data-handling behavior is released.
Any future data transmission would require updated store disclosures and
consent where required. Contact <pierre.lecocq@gmail.com> with privacy questions.
