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
control console for the benchmark: instrument status strip, observation deck
featuring the latest flight, flight-log grid of run records. Memorable
moment: the telemetry sweep across the observation viewport while the
milestone flight profiles draw themselves, once, on load.

Unresolved: per-run frontier grade scores (`eval/grade.json`) are not shown
yet; wire them in when graders start committing scores.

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

STORY: A visitor lands, sees the latest mission flying large with its gates
and flight profile, understands each entry is a real playable game with
machine-checked evidence, and launches one with PLAY. Success = one click
from landing into a playable run, plus a glance-level comparison across runs.

FIRST VIEWPORT: Top instrument strip (wordmark left; RUNS / GATES /
MILESTONES / BENCH readouts right). Below, the observation deck: left, the
latest run's screenshot in a HUD corner-ticked viewport with a LATEST FLIGHT
tag and caption; right, the h1 ("Five milestones. One container. A different
model each run."), the benchmark lede in the product's own words, then the
latest flight's model name, gate chips, milestone profile, and the primary
PLAY action. Flight-log grid begins below the fold.

FORM: flight-deck order — status strip → observation deck → flight log →
colophon. The flight log is grouped by bench version: the current version
first with its own gates/milestones rollup, older versions kept below as
historical blocks — metrics are never compared across versions. Within a
block, cards sort by model name in a two-up grid so the same model keeps its
grid slot across versions. The status strip is scoped to the current bench.
seed: none (unavailable)

FINISH: unreviewed and undocumented is unfinished; this build ends with the
finish review, the verdict, DESIGN.md, and every shipping raster carrying its
provenance.
