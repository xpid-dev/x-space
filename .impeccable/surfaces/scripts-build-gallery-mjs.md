---
version: 1
slug: "scripts-build-gallery-mjs"
primary_target: "scripts/build-gallery.mjs"
related_targets: []
---

# Play gallery — ground control

Scope & mode: the generated landing page of the x-space play gallery
(`scripts/build-gallery.mjs` → `_site/index.html`, published to GitHub Pages
under `GALLERY_BASE_PATH`). Mode: Experience — the runs are the artifacts;
the interface recedes and their telemetry leads.

Audience: engineers and researchers evaluating coding models. Job: compare
runs at a glance, then play one. Action: PLAY into a built run. Proof/content:
each run's Playwright screenshot, five gate exit codes, milestone durations,
and eval telemetry — all read from `meta.json` and `eval/summary.json` at
build time, never invented. Constraints: one self-contained static page
(no JS), self-hosted fonts in `scripts/gallery/fonts/`, works under any
subpath, keyboard + screen-reader usable, `prefers-reduced-motion` safe.

Chosen direction: "ground control flight deck" — the gallery is the mission-
control console for the benchmark: instrument status strip, benchmark scoreboard
deck ranking the current bench's graded runs, flight-log grid of playable run
records. Memorable moment: the telemetry sweep across the scoreboard HUD frame
while the score and milestone bars draw themselves, once, on load.

Resolved: per-run frontier grade scores (`eval/grade.json`) now lead in the
hero scoreboard (scoped to the current bench version) and surface on graded
flight-log cards with direct links to `eval/grade.md`.

## Direction contract

THESIS: The gallery is a ground-control console, not a link list: every run
is a completed mission and the page reads its telemetry the way mission
control reads a launch log. It refuses the default thumbnail-card grid with
a caption and a button.

OWN-WORLD: Deep-space indigo ground (#060a13) under a faint starfield and
violet/cyan nebula wash; ion cyan (#4be1ff) carries every live signal —
actions, pass gates, sweep, orbit ticks; solar rose (#ff7d92) owns failure;
hairline slate borders (#1b2537) frame panels; HUD corner ticks on framed
media; Chakra Petch (self-hosted) for display and UI, Spline Sans Mono for
every measured value in tabular numerals.

STORY: A visitor lands, sees the current bench's ranked model scores and 5-axis
rubric breakdown at a glance, understands each entry is a real playable game
with machine-checked evidence, and launches one with PLAY. Success = one click
from landing into a playable run, plus a glance-level comparison across runs.

FIRST VIEWPORT: Top instrument strip (wordmark left; RUNS / GATES /
MILESTONES / BENCH readouts right). Below, the scoreboard deck (5fr/7fr): left,
the h1 ("Five milestones. One container. A different model each run."), the
benchmark lede, the 100-point rubric weight strip, and the primary Play #1 run
CTA; right, the current bench's ranked scoreboard inside a HUD corner-ticked
frame showing each model's total score, segmented 5-category bar, per-category
breakdown, gate ratio, and quick-play action. Flight-log grid begins below the
fold without repeating a featured screenshot above it.

FORM: flight-deck order — status strip → scoreboard deck → flight log →
colophon. The scoreboard is strictly scoped to the current bench version (never
comparing scores across versions). The flight log is grouped by bench version:
the current version first with its own gates/milestones rollup, older versions
kept below as historical blocks. Within a block, cards sort by model name in a
two-up grid so the same model keeps its grid slot across versions, and graded
cards display their rubric score and a direct Grade report link. The status
strip is scoped to the current bench.
seed: none (unavailable)

FINISH: unreviewed and undocumented is unfinished; this build ends with the
finish review, the verdict, DESIGN.md, and every shipping raster carrying its
provenance.
