---
name: Preview port recovery
description: Why stale public-port URLs need recovery and why mappings must be checked after workflow changes
---
Preserve recovery for preview tabs retaining `:5000` in the public address.

**Why:** The user's preview repeatedly retained that address despite the default address working. Resetting the workflow and asking the user to change URLs did not resolve their reports. A redirect from the retained address was verified in an embedded browser.

**How to apply:** Test both public addresses when changing preview configuration; do not remove the development-only recovery route as apparently unused.

Recheck port mappings after workflow configuration or restart operations.

**Why:** In this environment, a workflow restart restored previous mappings and replaced a newly configured external port. Reapplying the validated configuration after restart made the requested address reachable.

**How to apply:** Inspect the actual configuration after workflow changes and test the exact URL shown in the user's preview, not just the default domain.
