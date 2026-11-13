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

Keep the primary credential button usable as a native browser form, not only a JavaScript submission handler.

**Why:** The user repeatedly reported that clicking “Sign in to your workspace” did nothing, and explicitly continued using that button after a separate demo button was offered. Native submission was verified with page scripts disabled after rendering; the exact cause in the user's browser remains unconfirmed.

**How to apply:** Preserve the server's browser-form success/error redirects and credential validation alongside the JSON login API. Referrer policy must permit a same-origin POST Origin header: `no-referrer` produced `Origin: null` and failed the origin check in Chromium.

Test embedded authentication with third-party cookie restrictions, not only a fresh browser context.

**Why:** The user eventually identified Chrome Incognito and a reload back to login without an error. The old unpartitioned, SameSite=Lax settings reproduced session loss in an embedded preview. HTTPS partitioned cookies passed restricted-cookie tests. Earlier successful default Chromium tests did not represent this condition.

**How to apply:** Preserve HTTPS Secure/HttpOnly partitioned sessions, same-origin checks on authentication mutations, and a post-login session check with a visible fallback to a separate tab. Match cookie attributes when logging out. Do not assume “incognito context” alone enables Chrome's default third-party cookie restrictions in automation.
