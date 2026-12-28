# Running Benchmarks on Vast.ai (RTX 5090 + Basalt)

Run `.basalt` packs on rented **RTX 5090** Vast.ai GPUs — strictly **one
model per container / one instance per model** for failure isolation — inside a
self-contained CUDA 13 container (`ghcr.io/xpid-dev/x-space-vast`) bundling the
**Basalt** engine (`v0.11.0`, Blackwell `sm_120`), retrieve every run directory
incrementally into `./runs/`, and automatically destroy each instance to stop
billing. You can run models sequentially or concurrently across separate
machines (`--parallel` or `--concurrency N`).

For standard local/remote OpenAI-compatible runs, see [RUNNING.md](RUNNING.md).

---

## How it works

```text
Your machine (scripts/vast-run.py)
  1. Validates vast-suite.json locally and filters by --run (before renting)
  2. For each selected model (sequentially, or up to --concurrency N in parallel):
     a. Searches RTX 5090 offers with CUDA >= 13.0, driver >= 580.95.05
        (excluding buggy Linux 615.<71.09 builds), host RAM >= max(--min-ram,
        minRamGb), and disk >= max(--disk, minDiskGb), avoiding offer/machine
        collisions across concurrent runs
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
- `minRamGb` / `minDiskGb` (optional, per-run or in `defaults`): host-only
  offer filters enforced by `scripts/vast-run.py` using
  `max(--min-ram, minRamGb)` and `max(--disk, minDiskGb)`. Stripped from the
  single-model manifest uploaded to remote containers so older images remain
  compatible.
- `runs[]`: each entry requires a unique `name` slug and a source:
  - `basalt`: `hfRepo` **and** `hfFile` (plus optional `hfExtraFiles`), or a
    local `modelPath`. Optional `basaltEngine` / `basaltServer` overrides,
    `serverArgs` (override), or `extraServerArgs` (append).
  - `custom`: `serverCommand` (non-empty array of strings) plus optional
    `healthUrl` and `baseUrl`.

Example model notes:

- **Mistral 5 Nano Preview (Nemochonk 95B-A7B MXFP4)** —
  `jesdga/Mistral-5-Nano-Basalt` / `Mistral-5-Nano-Preview-MXFP4.basalt`
  (55.15 GiB pack with vision). Configured in `vast-suite.example.json` with
  `basaltEngine.kv: "fp8"` (native release format recommended by Basalt),
  `minRamGb: 64` (keeps experts in host RAM instead of spilling to SSD), and
  `minDiskGb: 150`. Supported by the pinned Basalt `v0.11.0` image.

Validate locally before spending money (dry-run validates the full catalog, or
pass `--run <name>` to preview a single model):

```bash
python3 scripts/run-vast-suite.py --suite vast-suite.json --dry-run
python3 scripts/run-vast-suite.py --suite vast-suite.json --run mistral-5-nano-mxfp4 --dry-run
```

Inside a container, `run-vast-suite.py` refuses to execute a multi-model
manifest unless `--run <name>` is supplied.

---

## 2. Search RTX 5090 offers

```bash
python3 scripts/vast-run.py search \
  --disk 150 \
  --min-ram 32 \
  --max-dph 0.80
```

`vast-run.py` is locked to `RTX_5090` (exact match after normalization),
requires `cuda_max_good >= 13.0`, checks `driver_version >= 580.95.05` while
excluding buggy Linux `615.x` builds below `615.71.09`, converts `--min-ram` /
`--min-gpu-ram` / `--min-vram` from GB to MB for `/bundles/`, and filters
`--max-dph` client-side against `dph_total`.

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

Launch one model per RTX 5090 instance (sequential by default,
`--concurrency 1`):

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
`.github/workflows/publish-vast-basalt-main-image.yml` (also triggerable via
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
