---
name: typescript-craft
description: "Compact TypeScript safety, narrowing, union modeling, boundary parsing, and async cleanup rules. Load when tsconfig.json or .ts/.tsx files are present."
---

<!-- Distilled from will/docs.wiki@b2810de -->

# TypeScript Craft (Distilled)

Keep `"strict": true` intact. Never weaken `tsconfig.json` or silence checks with `any`, `as unknown as`, `@ts-ignore`, or `eslint-disable`.

## Never X -> Always Y

| Avoid | Use Instead |
| --- | --- |
| `any` or `as MyType` on untrusted JSON / storage / input | Type as `unknown`, parse & validate at the boundary, pass typed domain values inside |
| `as unknown as Target` cast chains | Narrow in order: discriminant `switch` -> `in` -> `typeof`/`instanceof` -> verifying type guard -> narrow `as` |
| Boolean flag soup (`isLoading`, `hasError`, `data`) | Discriminated union (`{ status: "idle" } \| { status: "error"; message: string } \| ...`) |
| Union `switch` without exhaustiveness check | Handle every variant + `const _exhaustive: never = value;` |
| Parallel duplicate interfaces | Derive types with `Pick`, `Omit`, `ReturnType`, `Awaited`, `satisfies`, `as const` |
| Floating promises or `async` inside `.forEach()` | Always `await`, `return`, or handle; use `for...of` or `Promise.all` |
| Empty `catch {}` or assuming `err` is `Error` | Treat caught `err` as `unknown` (`err instanceof Error ? err.message : String(err)`) |
| Unbounded `fetch` or leaked timers / listeners / rAF | Pass `AbortSignal.timeout(...)` and clean up handles in `finally` / teardown |
| Guessing exports or grepping `node_modules` | Call `lsp_hover`, `lsp_definition`, `lsp_references`, or `lsp_symbols` first |
| Real sleeps (`setTimeout`, `waitForTimeout`) in tests | Use fake timers, injected clocks/seeds, or settled-state assertions |

## Checkpoints Before Editing
1. Inspect existing types and callers with `lsp_symbols` / `lsp_references` before changing signatures.
2. Put pure domain calculations and state transitions in framework-free `.ts` modules; keep I/O and UI thin.
3. For subtle bugs, trace the first wrong state transition instead of adding defensive `if (!x) return` guards that hide upstream corruption.
4. Use `import type` for type-only imports (`verbatimModuleSyntax`).
5. Prefer `as const` objects or string literal unions over TypeScript `enum`.

## Fast Verification
- During inner loops, call `lsp_diagnostics({ file })` and targeted unit tests.
- Keep unit tests deterministic with explicit 5s per-test timeouts and `teardownTimeout: 5000`.
- Run the repository's blessed check/lint/test/build gate bare before committing.
