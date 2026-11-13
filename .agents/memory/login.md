---
name: Explicit demo sign-in
description: Why demo sign-in requires a user action
---
Keep demo sign-in explicit rather than automatically logging visitors in.

**Why:** Automatic demo sign-in hid failures during investigation of a stuck “Connecting…” report. Explicit sign-in provides a clear retry path; removing auto-login alone did not resolve the user's report.

**How to apply:** Preserve bounded sign-in requests and visible errors when changing authentication.

Do not assume modern browser convenience APIs are available in the user's preview browser.

**Why:** Simulating a browser without the newer timeout API reproduced an indefinite “Connecting…” state, even though normal Chromium tests had passed. The user's actual browser capabilities were not observed.

**How to apply:** Include older-browser capability tests for sign-in and verify through the public preview URL, not only localhost.

Treat the embedded public preview as a separate authentication test environment.

**Why:** Direct login tests passed while the user's preview logs still showed a failed development WebSocket connection. Localhost-only verification missed that failure.

**How to apply:** Verify both the preview connection and successful sign-in within an allowed parent frame before claiming a preview login report is resolved. A passing test does not establish that the user's existing browser tab has recovered.
