---
name: engineering
description: "Node/Bun/TS/JS engineering workflow grounded in pstack principles: inspect before editing, model domain states cleanly, sequence small verified units, write deterministic behavioral tests, and verify gates bare before committing."
---

# Engineering Standards Workflow (Node / Bun / TS / JS)

Read `docs/ENGINEERING.md` (and any milestone or design docs in `docs/`) before implementing changes. Project-specific architecture, framework rules, and visual specs live in the repository; this workflow sets the shared engineering discipline.

## Core Principles & Execution Loop

1. **Inspect First:**
   - Read `git log --oneline -n 10`, `package.json`, `harness-policy.json` (if present), and the existing source and test files around your target before planning or editing.
   - List unfamiliar directories before reading files instead of guessing filenames; understand existing boundaries and conventions before adding new modules.

2. **Subtract Before You Add & Laziness Protocol:**
   - Before adding a new file, helper, prop, store, or abstraction, delete dead code, unused exports, obsolete adapters, and duplicated logic first. Never leave superseded paths behind alongside replacements.
   - Bias toward the smallest diff, flattest call hierarchy, and one canonical source of truth over speculative wrappers or extra layers.

3. **Model the Domain:**
   - Keep core domain logic and state transitions pure, deterministic, and decoupled from framework/DOM/I/O glue where practical.
   - Encode domain states and variants with explicit types and discriminated unions so invalid states are unrepresentable; avoid `any` and unsafe casts.
   - Keep one canonical source of truth for business rules instead of duplicating formulas across layers.

4. **Strictly-Necessary Comments:**
   - Do not write prose comments that narrate what code does, restate types or names, or excuse workarounds — refactor the code or rename the symbol instead.
   - Keep comments only for non-obvious external or runtime constraints that types and names cannot express.

5. **Sequence Verifiable Units:**
   - Build and verify in small, cohesive increments using surgical `edit` patches (never rewrite whole files unnecessarily or mutate source files via shell scripts).
   - Complete and unit-test each pure domain module (covering invalid, out-of-range, and non-terminal boundary cases — not only happy paths) before wiring UI or E2E layers, rather than authoring an entire milestone blind before the first test run.
   - Run the project's fast type/lint/test check after each meaningful unit instead of authoring large blocks blind.

6. **Test Behavior, Not Implementation (Deterministic TDD):**
   - Write failing-first behavioral tests against public interfaces and observable outcomes; tests must fail for broken behavior and survive internal refactors.
   - Inject clocks, RNG/seeds, or narrow typed test seams so suites are instant and deterministic — never use wall-clock sleeps (`sleep`, `waitForTimeout`, `setTimeout`) to synchronize async/UI state.
   - Never weaken assertions, skip failing tests, or widen timeouts to mask slow or flaky tests.

7. **Fix Root Causes & Attack the Premise:**
   - When a check fails, trace the first wrong state transition rather than patching symptoms.
   - If two consecutive attempts sharing the same assumption fail, stop and test that assumption directly before trying a third variant.

8. **Prove It Works & Guard the Context Window:**
   - Run the project's full verification gate bare (never piped through `head`/`tail` without `pipefail` so exit codes stay visible) and verify runtime/build artifacts directly.
   - Inspect any required review outputs (build artifacts, screenshots, probe logs) once per milestone rather than looping redundantly.

9. **Clean Milestone Handoff & Commit:**
   - Update the session handoff artifact (if configured, e.g. `.harness/handoff.md`) with what changed, what was verified, and any remaining notes.
   - Leave no orphaned background processes (`vite preview`, dev servers) and commit verified milestone changes cleanly to git.
