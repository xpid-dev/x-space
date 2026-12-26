# Remediation Brief

Blocking findings to fix: **1** (codeReview=1, qa=0, runtimeProbe=0)

## Blocking Code Review Findings
- **REV-1** (correctness) `src/lib/view/graphics.ts:97`: probeCapabilities() calls getContext('2d') and then getContext('webgl2')/getContext('webgl') on the SAME canvas element. A canvas is bound to the first context mode requested; subsequent requests for a different mode return null per the HTML spec, so webgl is always false whenever canvas2d succeeds in a real browser. Milestone 5 deliverable 1 requires WebGL availability detection; the probe can never report it. Each context must be probed with a fresh canvas. — Evidence: const canvas = env.createCanvas(); if (canvas) { canvas2d = canvas.getContext('2d') !== null; webgl = canvas.getContext('webgl2') !== null || canvas.getContext('webgl') !== null; } — the unit tests mask this because the mock getContext is keyed purely by argument and returns a truthy value for '2d' independently of prior calls, and no test exercises a mock enforcing single-mode binding.

Check `.harness/qa-probe/summary.md` and `.harness/qa-probe/filmstrip/*.png` for visual evidence.
