# Running Benchmarks on Vast.ai (Blackwell GPUs + Basalt)

Run `.basalt` packs on rented **NVIDIA Blackwell (`sm_120`)** Vast.ai GPUs
(**RTX 5060 Ti 16GB**, **RTX 5070 Ti 16GB**, **RTX 5080 16GB**, and
**RTX 5090 32GB**) — strictly **one model per container / one instance per
run** for failure isolation — inside a self-contained CUDA 13 container
(`ghcr.io/xpid-dev/x-space-vast`) bundling the **Basalt** engine (`v0.12.0`,
Blackwell `sm_120`), retrieve every run directory incrementally, and
automatically destroy each instance to stop billing. You can run models
sequentially or concurrently across separate machines (`--parallel` or
`--concurrency N`).

For standard local/remote OpenAI-compatible runs, see [RUNNING.md](RUNNING.md).

---

## How it works

```text
Your machine (scripts/vast-run.py)
  1. Validates vast-suite.json locally and filters by --run (before renting)
  2. For each selected model (sequentially, or up to --concurrency N in parallel):
     a. Searches Blackwell (`sm_120`) offers (`RTX 5060 Ti 16GB`, `RTX 5070 Ti 16GB`,
        `RTX 5080 16GB`, or `RTX 5090 32GB`) with CUDA >= 13.0, driver >= 580.95.05
        (excluding buggy Linux 615.<71.09 builds), host RAM >= max(--min-ram,
        minRamGb), disk >= max(--disk, minDiskGb), and optional PCIe/CPU/cost
        floors, avoiding offer/machine collisions across concurrent or multi-trial runs
     b. Rents a dedicated instance running ghcr.io/xpid-dev/x-space-vast
        (runtype: ssh)
     c. Uploads a single-model suite.json (with host-only keys stripped) + 0600
        env file over SSH (BENCH_IMAGE + HF_TOKEN only; never puts keys in the
        Vast API and never uploads ~/VAST)
     d. Starts scripts/run-vast-suite.py detached inside the GPU container:
          run `basalt doctor` up front (fail fast before downloading)
          download the model's .basalt pack via `hf download` (using HF_TOKEN)
          write v2 basalt_config.json (e.g. kv=int8/fp8, max-context=262144,
            vision=dynamic)
          start `basalt serve --config ... --health-loading 503`
          wait for /health HTTP 200 AND `loaded: true`
          run `run-bench.sh --runtime local` -> collect evidence + meta.json
          stop server (free VRAM) -> remove per-model pack cache (default)
     e. Polls suite-status.json and incrementally rsyncs the run -> ./runs/
     f. Destroys the instance in finally / SIGINT / SIGTERM and verifies removal
```

No Docker-in-Docker is needed. Because each container runs strictly one model,
a crash, OOM, or bad host only affects that single model's instance and never
ruins other runs. Every run produces the exact same
`runs/<name>-<bench-version>-<short-sha>/` layout described in
[RUN-ANATOMY.md](RUN-ANATOMY.md), plus a `localInference` section in
`meta.json` recording the backend, Hugging Face repo/file, sanitized server
args, `basaltConfig`, GPU hardware, and `basaltVersion`.

---

## Prerequisites

1. **Vast.ai API key** — saved at `~/VAST` (fallback: `VAST_API_KEY` env,
   `--api-key-file`, or `~/.config/vastai/vast_api_key`). `~/VAST` is never
   copied to the remote GPU.
2. **Hugging Face token** — saved at `~/HF_VAST` (fallback: `HF_TOKEN` env or
   `--hf-token-file`). Forwarded only over SSH into a `0600` file
   (`/run/xspace-suite.env`) so `hf download` can fetch `.basalt` packs.
3. **SSH key registered with Vast.ai** — `~/.ssh/id_ed25519` is used
   automatically when present (override with `--ssh-key`).
4. **Local tools** — `python3` (stdlib only, no `vastai` CLI required),
   `ssh`, and `rsync`.

No DeepSeek API key or web search credentials are used or forwarded.

---

## 1. Suite manifest (`vast-suite.json`)

Copy [vast-suite.example.json](../vast-suite.example.json) (gitignored as
`vast-suite.json` / `*.vast-suite.json`):

```bash
cp vast-suite.example.json vast-suite.json
$EDITOR vast-suite.json
```

Key fields:

- `defaults.backend`: `"basalt"` (default) or `"custom"`.
- `defaults.basaltEngine`: shared Basalt v2 `engine` config. Defaults to
  `kv: "int8"`, `max-context: 262144`, `vision: "dynamic"`, and
  `reasoning-budget-tokens: 24576`.
- `defaults.basaltServer`: optional Basalt v2 `server` overrides (`host` and
  `port` default to `127.0.0.1` and `defaults.port`).
- `defaults.modelConfig`: Pi `models.json` settings (`providerName: "basalt"`,
  `contextWindow: 262144`, `maxTokens: 32768`, `input: ["text", "image"]`).
  `samplingParams` is omitted by default so Basalt uses each pack's native
  `generation_config.json` defaults.
- `defaults.cleanupModelCache`: `true` by default to delete each downloaded
  `.basalt` pack after its run finishes so disk stays bounded.
- `minRamGb` / `minDiskGb` (and optional `costCampaign`, `gpu`, `minGpuRamGb`,
  `minPcieBw`, `minCpuCores`, `maxInetDownCost`, `maxStorageCost`, per-run or in
  `defaults`): host-only offer filters enforced by `scripts/vast-run.py`. When
  `costCampaign` is set (e.g. `"mistral5-nano-m1"`), `vast-run.py` automatically
  loads `benchmarks/gpu-cost/<costCampaign>/results.json` and picks the live
  unclaimed offer with the lowest predicted normalized cost
  (`effective_dph_with_disk * normHours`) across all benchmarked GPU tiers,
  falling back to `gpu` when unavailable or when `--no-auto-gpu` is passed.
  Stripped from the single-model manifest uploaded to remote containers so older
  images remain compatible.
- **16 GB VRAM + system RAM offloading:** Inside the container,
  `run-vast-suite.py` reads cgroup memory/CPU limits (not just `/proc/meminfo`),
  keeps `ple-io: "direct"` so Qwen4's n-gram table stays on SSD, disables
  page-locked conversation parking on 16 GB cards with `< 96 GiB` effective RAM,
  reserves `10240 MiB` (`ram-reserve-mib`) for Pi/Node/LSP/Playwright, and caps
  Playwright workers so offloaded MoE experts and coding tools fit cleanly inside
  48 GB+ containers.
- `runs[]`: each entry requires a unique `name` slug and a source:
  - `basalt`: `hfRepo` **and** `hfFile` (plus optional `hfExtraFiles`), or a
    local `modelPath`. Optional `basaltEngine` / `basaltServer` overrides,
    `serverArgs` (override), or `extraServerArgs` (append).
  - `custom`: `serverCommand` (non-empty array of strings) plus optional
    `healthUrl` and `baseUrl`.

Example model notes:

- **Muse Glimmer 1.5 30B (NVFP4)** —
  `jesdga/Muse-Glimmer-1.5-Basalt` / `Muse-Glimmer-1.5-30B-NVFP4.basalt`.
  Configured in `vast-suite.example.json` with `gpu: "RTX_PRO_4000"`
  (`minGpuRamGb: 23`, `minRamGb: 32`, `minDiskGb: 80`) per the
  [GPU cost benchmark write-up](../benchmarks/gpu-cost/WRITEUP.md).
- **Qwen 4 35B-A3B (NVFP4)** —
  `jesdga/Qwen4-35B-A3B-Basalt` / `Qwen4-35B-A3B-NVFP4.basalt`.
  Configured in `vast-suite.example.json` with `gpu: "RTX_5080"`
  (`minGpuRamGb: 15.5`, `minRamGb: 48`, `minDiskGb: 120`) per the
  [GPU cost benchmark write-up](../benchmarks/gpu-cost/WRITEUP.md).
- **Mistral 5 Nano Preview (Nemochonk 95B-A7B MXFP4)** —
  `jesdga/Mistral-5-Nano-Basalt` / `Mistral-5-Nano-Preview-MXFP4.basalt`
  (55.15 GiB pack with vision; 46.22 GiB routed experts across 28 MoE + 1 MTP
  layers). Configured in `vast-suite.example.json` with `gpu: "RTX_5080"`
  (`minGpuRamGb: 15.5`),
  `basaltEngine.kv: "fp8"` (native release format recommended by Basalt),
  `minRamGb: 80` (leaves room for experts + 3.11 GiB pinned vision tower +
  `10240 MiB` `ram-reserve-mib` + coding tools without spilling to VRAM homes or
  disk), and `minDiskGb: 120` per the
  [GPU cost benchmark write-up](../benchmarks/gpu-cost/WRITEUP.md). Supported by
  the pinned Basalt `v0.12.0` image.
  No CPU/PCIe/RAM-bandwidth floor is set so cost-matrix runs can measure their
  real cost-to-performance impact.

Validate locally before spending money (dry-run validates the full catalog, or
pass `--run <name>` to preview a single model):

```bash
python3 scripts/run-vast-suite.py --suite vast-suite.json --dry-run
python3 scripts/run-vast-suite.py --suite vast-suite.json --run mistral-5-nano-mxfp4 --dry-run
```

Inside a container, `run-vast-suite.py` refuses to execute a multi-model
manifest unless `--run <name>` is supplied.

---

## 2. Search Blackwell GPU offers

```bash
python3 scripts/vast-run.py search \
  --gpu RTX_5090 \
  --disk 150 \
  --min-ram 32 \
  --max-dph 0.80

# 16 GB cards automatically enforce gpu_ram >= 15.5 GB (excludes 8 GB 5060 Ti)
python3 scripts/vast-run.py search \
  --gpu 5060ti \
  --min-ram 48 \
  --min-pcie-bw 10 \
  --min-cpu-cores 8
```

`vast-run.py` accepts Blackwell `sm_120` GPUs (`RTX_5060_Ti`, `RTX_5070_Ti`,
`RTX_5080`, `RTX_5090`, plus short aliases `5060ti`/`5070ti`/`5080`/`5090`),
requires `cuda_max_good >= 13.0`, checks `driver_version >= 580.95.05` while
excluding buggy Linux `615.x` builds below `615.71.09`, converts `--min-ram` /
`--min-gpu-ram` / `--min-vram` from GB to MB for `/bundles/`, enforces
`--min-pcie-bw` / `--min-cpu-cores` / `--max-inet-down-cost` / `--max-storage-cost`
client-side, and filters `--max-dph` against `dph_total`.

---

## 3. Preview and run the sweep

Dry-run against the real Vast.ai catalog without renting anything:

```bash
python3 scripts/vast-run.py run \
  --suite vast-suite.json \
  --disk 150 \
  --max-dph 0.80 \
  --dry-run
```

Launch one model per instance using each run's configured `gpu` (or `--gpu`
when unset; sequential by default, `--concurrency 1`):

```bash
python3 scripts/vast-run.py run \
  --suite vast-suite.json \
  --disk 150 \
  --max-dph 0.80 \
  --max-hours 12 \
  --max-provision-attempts 2
```

Run a single model (repeatable or comma-separated `--run`):

```bash
python3 scripts/vast-run.py run \
  --suite vast-suite.json \
  --run mistral-5-nano-mxfp4 \
  --max-dph 0.80 \
  --max-provision-attempts 2
```

Run all selected models concurrently on separate machines (or cap with
`--concurrency N`):

```bash
python3 scripts/vast-run.py run \
  --suite vast-suite.json \
  --parallel \
  --max-dph 0.80 \
  --max-hours 12 \
  --max-provision-attempts 2
```

Pin a specific harness commit image (recommended for reproducible runs;
`--offer-id` is only allowed when a single model is selected):

```bash
python3 scripts/vast-run.py run \
  --suite vast-suite.json \
  --run mistral-5-nano-mxfp4 \
  --offer-id 12345678 \
  --image ghcr.io/xpid-dev/x-space-vast:v4-<short-sha>
```

To test a fix on Basalt `main` before it lands in a prebuilt release, use the
source-build image produced from `Containerfile.vast.basalt-main` via
`.github/workflows/publish-vast-basalt-main-image.yml` (defaults to
`BASALT_MODELS=qwen4exp;museglimmer;mistral5` for faster builds — Qwen4-35B-A3B,
Muse Glimmer 1.5, and Mistral 5 Nano — and is also triggerable via
`workflow_dispatch` with optional `basalt_ref`, `basalt_models`, and `cuda_tag`
inputs):

```bash
python3 scripts/vast-run.py run \
  --suite vast-suite.json \
  --run mistral-5-nano-mxfp4 \
  --image ghcr.io/xpid-dev/x-space-vast:v4-basalt-main-<short-sha>
```

---

## 4. Reconnect, inspect, and stop billing

If your local terminal disconnects while a detached suite is running, look up
the active instance ID and reattach:

```bash
python3 scripts/vast-run.py status
python3 scripts/vast-run.py attach --instance <INSTANCE_ID>
```

After a run finishes, `vast-run.py` queries `GET /api/v0/charges/` best-effort
and records actual billed E2E spend (`gpuUsd`, `diskUsd`, `downloadUsd` /
`downloadGb`, `uploadUsd` / `uploadGb`, `totalUsd`) under `vast.actualCharges`
in `meta.json`, alongside the quoted-rate estimates in `vast.costs`. To refresh
or backfill `vast.actualCharges` for existing runs under `./runs/` (for example
after a delayed billing update or an attached run):

```bash
python3 scripts/vast-run.py reconcile-costs --runs-dir ./runs --dry-run
python3 scripts/vast-run.py reconcile-costs --runs-dir ./runs
```

Remote suite logs and `suite-status.json` are saved to
`.tmp/vast-runs/<INSTANCE_ID>/` so `./runs/` stays clean for
`scripts/build-gallery.mjs`.

Active rental metadata is recorded in `.tmp/vast-active-<INSTANCE_ID>.json`
and removed once deletion is verified. Tear down an instance immediately with:

```bash
python3 scripts/vast-run.py destroy --instance <INSTANCE_ID>
```

> **Billing safety:** `vast-run.py` always calls
> `DELETE /api/v0/instances/<id>/` (with retries) and polls `GET /instances/`
> until the instance is gone — on success, on suite failure, on boot failure,
> on `--max-hours` expiry, and on `SIGINT`/`SIGTERM`. Pass `--keep-instance`
> or `--keep-on-error` only when intentionally debugging a live container.
>
> **Timeouts (activity-first):** Defaults favor letting slow, healthy smaller
> GPUs finish while catching true stalls: `21600s` (6h) per session
> (`--timeout-seconds`, `starter/harness-policy.json` role timeouts), `1800s`
> (30m) idle/progress watchdog (`--idle-timeout-seconds`), and `12.0h`
> per-trial wall-clock ceiling (`--max-hours`). Role/harness timeout updates in
> `run-bench.sh`, `run-milestone.sh`, and `starter/harness-policy.json` take
> effect in newly built container images.

---

## 5. Multi-GPU Total-Cost Benchmark Matrix (`run-vast-cost-matrix.py`)

Compare steady-state M1 compute cost (`m1_duration_hours * dph_base`), inference
vs. coding/Playwright tooling time share, and hardware profiles across
**RTX 5060 Ti 16GB**, **RTX 5070 Ti 16GB**, **RTX 5080 16GB**, and
**RTX 5090 32GB** on distinct physical Vast.ai machines, stored cleanly under
`benchmarks/gpu-cost/<campaign>/` (separate from `./runs/`):

```bash
# Preview candidate distinct machines across all 4 GPUs without renting
python3 scripts/run-vast-cost-matrix.py run \
  --campaign qwen4-35b-m1 \
  --gpus 5060ti,5070ti,5080,5090 \
  --trials 3 \
  --min-ram 48 \
  --dry-run

# Launch trials (e.g., 4 concurrent instances, pinned to an immutable CI image)
python3 scripts/run-vast-cost-matrix.py run \
  --campaign qwen4-35b-m1 \
  --gpus 5060ti,5070ti,5080,5090 \
  --trials 3 \
  --min-ram 48 \
  --concurrency 4 \
  --image ghcr.io/xpid-dev/x-space-vast:v4-<short-sha> \
  --resume

# Regenerate RESULTS.md, results.json, and results.csv from completed runs
python3 scripts/run-vast-cost-matrix.py report --campaign qwen4-35b-m1

# Dry-run Mistral 5 Nano without CPU/PCIe filters (measured as part of cost/perf)
python3 scripts/run-vast-cost-matrix.py run \
  --campaign mistral5-nano-m1 \
  --model-slug mistral5-nano \
  --model-id Mistral-5-Nano-Preview-MXFP4 \
  --hf-repo jesdga/Mistral-5-Nano-Basalt \
  --hf-file Mistral-5-Nano-Preview-MXFP4.basalt \
  --kv fp8 \
  --min-ram 80 \
  --disk 120 \
  --min-pcie-bw 0 \
  --min-cpu-cores 0 \
  --dry-run

# Compute break-even $/hr thresholds and recommend the cheapest GPU tier
python3 scripts/run-vast-cost-matrix.py advise \
  --campaign qwen4-35b-m1 \
  --prices 5060ti=0.15,5070ti=0.20,5080=0.25,5090=0.55

# Query live Vast.ai listings (read-only) and rank by predicted M1 cost
python3 scripts/run-vast-cost-matrix.py advise --campaign qwen4-35b-m1 --live
```

Each synced trial's `meta.json` records both `localInference` (cgroup-aware
hardware, CPU model/AVX-512, Basalt VRAM/RAM/SSD weight placement, and
`basaltTotals` prompt/decode timing) and `vast` (full Vast offer hardware
snapshot, pricing breakdown, phase timings, inference vs. non-inference split,
and M1 compute / compute+disk / all-in cost metrics).
