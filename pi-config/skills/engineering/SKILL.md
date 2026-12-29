---
name: engineering
description: "Node/Bun/TS/JS engineering judgment principles: inspect before editing, subtract before adding, model pure domain states, test behavior, and fix root causes."
---

# Engineering Principles (Node / Bun / TS / JS)

Read `docs/ENGINEERING.md` and any milestone/design docs before editing. Mechanical type, lint, boundary, determinism, and formatting rules are enforced automatically by the toolchain; apply these judgment principles where static checks cannot:

1. **Inspect First:** Read `git log --oneline -n 10`, `package.json`, and existing target files (using `lsp_symbols`/`lsp_references`) before planning or adding modules.
2. **Subtract Before You Add:** Delete dead code, unused exports, obsolete adapters, and duplicated logic before adding new files or abstractions. Prefer extending or simplifying existing modules over adding wrapper layers.
3. **Model the Domain Cleanly:** Keep domain calculations and state transitions pure, single-source-of-truth, and modeled with discriminated unions so invalid states are unrepresentable (not boolean flag soup). Validate untrusted JSON/storage at the boundary as `unknown`.
4. **Sequence Small Verified Units:** Build and unit-test each cohesive module (including rejected, out-of-range, and non-terminal boundary cases) with surgical `edit` patches before wiring UI/E2E layers.
5. **Test Behavior, Not Implementation:** Write failing-first behavioral tests against public contracts and observable outcomes; never weaken assertions or widen timeouts to mask failures.
6. **Attack the Premise & Clean Up:** Trace the first wrong state transition instead of stacking defensive workarounds; if two attempts sharing an assumption fail, verify the assumption directly. Keep comments only for non-obvious external constraints, and clean up timers, listeners, and animation loops in teardown.
