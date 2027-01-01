# Total-Cost GPU Benchmarking for Agentic Coding on Vast.ai: Qwen 4 35B, Mistral 5 Nano, and Muse Glimmer 1.5 Across Blackwell GPUs

**Workload:** `x-space` Milestone 1 (full agentic coding pipeline: RFC, RFC review, build, code review, QA, Playwright E2E, automatic remediation)  
**Engine & image:** Basalt `v0.12.0` inside `ghcr.io/xpid-dev/x-space-vast:v4-3b27ce2` (`thinking=high`, `max-context=262144`)  
**Sample:** **61 recorded trials** across **59 unique physical Vast.ai machines** (60 completed M1 runs, **58 passing all M1 gates**, total est. spend **`$30.590`** incl. failed retries)  
**Campaign datasets:**
- `qwen4-35b-m1` (12 trials, `$4.622`): [RESULTS.md](qwen4-35b-m1/RESULTS.md) · [results.json](qwen4-35b-m1/results.json) · [results.csv](qwen4-35b-m1/results.csv) · [original single-model write-up](qwen4-35b-m1/WRITEUP.md)
- `mistral5-nano-m1` (12 trials, `$10.615`): [RESULTS.md](mistral5-nano-m1/RESULTS.md) · [results.json](mistral5-nano-m1/results.json) · [results.csv](mistral5-nano-m1/results.csv)
- `muse-glimmer-1.5-m1` (37 trials, `$15.353`): [RESULTS.md](muse-glimmer-1.5-m1/RESULTS.md) · [results.json](muse-glimmer-1.5-m1/results.json) · [results.csv](muse-glimmer-1.5-m1/results.csv)

---

## TL;DR

**The goal of this experiment** was simple: find the **most cost-effective way to run full agentic coding benchmarks** on rented Blackwell GPUs — not peak synthetic `tok/s ÷ $/hr`, which ignores all the time the GPU sits idle waiting on Vite builds, TypeScript checks, LSP, and Playwright Chromium.

**There is no single winning GPU across models** — the best tier depends on how the model places weights across VRAM and host RAM, and how much of wall time is spent outside inference:

| Model (Architecture / Placement) | Best Value Pick *(at observed Vast prices)* | Norm M1 `$` *(600k tok)* | Mean Raw M1 `$` (time) | Buying Rule *(vs winner)* |
| :--- | :--- | :---: | :---: | :--- |
| **Qwen 4 35B-A3B** *(MoE hybrid: ~14G VRAM + ~17G RAM on 16G)* | **RTX 5080 16GB** (`$0.269/hr`) | **`$0.206`** | **`$0.199`** (`44.3m`) | Buy **5080**; upgrade to **5090** only if `<= $0.33/hr`, or drop to **5060 Ti / 5070 Ti** only if `<= $0.16/hr`. |
| **Mistral 5 Nano** *(MoE RAM-heavy: ~4.3G VRAM + ~47.7G RAM)* | **RTX 5080 16GB** (`$0.308/hr`) *(virtual tie w/ 5070 Ti & 5090)* | **`$0.508`** | `$0.765` (`147.1m`) | Buy **5090** if `<= $0.61/hr` for **`2×` speed** at near-identical cost; else **5080** `<= $0.31/hr` or **5070 Ti** `<= $0.29/hr`. |
| **Muse Glimmer 1.5 30B** *(Dense: ~16.3G VRAM resident, or 2-GPU split)* | **RTX PRO 4000 24GB** (`$0.224/hr`) | **`$0.388`** | **`$0.140`** (`37.5m`) | Buy **PRO 4000**; upgrade to **PRO 4500** if `<= $0.31/hr` (`1.6×` faster) or **5090** if `<= $0.48/hr` (`1.9×` faster). |

Three headline lessons stand out across all 61 trials:

1. **Tooling wait time breaks `tok/s ÷ $/hr` on fast GPUs.** On Qwen 4, RTX 5090 spends **56%** of M1 idle during tooling (`$0.173` idle tax vs `$0.071` on 5080). On Muse Glimmer 1.5, RTX PRO 6000 WS 96GB achieves the fastest decode (**351.3 tok/s**) yet spends **72%** of M1 outside inference — making it **2.8× more expensive per token** than an RTX PRO 4000 24GB.
2. **Workstation 24–32 GB Blackwell cards beat dual-16 GB splits for dense 30B.** Single-card **RTX PRO 4000 24GB** (`$0.388` norm, decode CV `1.5%`) and **RTX PRO 4500 32GB** (`$0.446` norm, decode CV `0.9%`, tied cheapest raw `$0.140`) beat every dual-GPU split (`2x 5060 Ti`, `2x 5070`, `2x 5070 Ti`, `2x 5080`) and every 48–96 GB card on normalized cost.
3. **Host platform variance can invert GPU tier rankings.** Older Haswell/Broadwell Xeon E5 servers (DDR4, PCIe G3×8/×16) dragged down **both** `5070 Ti` campaigns — single-card Qwen 4 (`38.8%` decode CV) and dual-card Glimmer (`2x 5070 Ti` averaged `91.1 t/s`, slower than `2x 5070 12GB` at `131.1 t/s`).

---

## 1. Methodology

- **Workload:** Complete `x-space` Milestone 1 role pipeline (`RFC -> RFC review -> build -> review -> QA -> Playwright verification -> automatic remediation`). Zero roles skipped.
- **Container & engine:** Pinned `ghcr.io/xpid-dev/x-space-vast:v4-3b27ce2`, Basalt `v0.12.0`, `max-context=262144`, `vision=dynamic`, `reasoning-budget-tokens=24576`. Cgroup-aware host detection tunes `ram-reserve-mib`, `conversation-cache-mib`, and Playwright worker count automatically.
- **Campaign configurations:**

| Campaign | Model File (HF) | `kv` / `ple-io` | Min RAM / Disk | Extra Host Filters | GPU Modes |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `qwen4-35b-m1` | `Qwen4-35B-A3B-NVFP4.basalt` (`jesdga/Qwen4-35B-A3B-Basalt`) | `int8` / `direct` | `48G` / `120G` | `cpu>=8`, `pcie>=10G/s`, `dn<=$0.02/G` | Single `5060ti`, `5070ti`, `5080`, `5090` (`>=15.5G` VRAM) |
| `mistral5-nano-m1` | `Mistral-5-Nano-Preview-MXFP4.basalt` | `fp8` / `direct` | `80G` / `120G` | No CPU/PCIe floor, `dn<=$0.02/G` | Single `5060ti`, `5070ti`, `5080`, `5090` (`>=15.5G` VRAM) |
| `muse-glimmer-1.5-m1` | `Muse-Glimmer-1.5-30B-NVFP4.basalt` (`jesdga/Muse-Glimmer-1.5-Basalt`) | `int8` / omitted (dense) | `32G` / `80G` | No CPU/PCIe floor, `dn<=$0.04/G` | 9 single-card (24–96G) + 4 dual-GPU (`--gpu 0,1 --gpu-mode split`) |

- **Machine diversity:** Verified Vast.ai hosts only, excluding `CN`, CUDA `>= 13.0`, driver `>= 580.95.05`, reliability `>= 0.95`, download `>= 200 Mbps`. No machine reused within a campaign (**12/12**, **12/12**, and **37/37** distinct `machine_id`s; 59 unique machines overall).
- **Primary cost metric (`M1 Compute $`):** `(m1_duration_seconds / 3600) * dph_base`. Excludes one-time Hugging Face download ingress and fixed disk storage (both recorded in `results.json` / `results.csv`) because they amortize across full 8-milestone benchmark runs.
- **Token-normalized cost (`Norm M1 $`):** Removes stochastic remediation-round luck (`writtenTokens` spread) by projecting every tier onto a fixed **`600,000` output-token** M1 run:
  ```text
  norm_m1_hours = (600,000 / mean_eff_inf_tok_per_sec + mean_non_inference_seconds) / 3600
  ```
  where `eff_inf_tok_per_sec = writtenTokens / inferenceSeconds` (end-to-end effective inference rate including prefill, tool-call latency, and decode).
- **Break-even rule:** Pick `target` over `anchor` whenever `dph_target <= dph_anchor * (norm_m1_hours_anchor / norm_m1_hours_target)`.

*(Confidence ratings below combine pass rate / sample size `n`, decode-throughput coefficient of variation `CV`, raw-cost `CV`, and remediation-round spread across trials.)*

---

## 2. Qwen 4 35B-A3B (`qwen4-35b-m1` — 12/12 PASS)

MoE hybrid placement worked cleanly with **zero SSD spillover** on every card: `13.6–13.8 GiB` VRAM / `17.1–17.3 GiB` host RAM on all 9× 16 GB runs, and `19.1 GiB` VRAM / `11.8 GiB` host RAM on all 3× RTX 5090 runs.

*Break-even anchored to **RTX 5080 16GB @ `$0.269/hr`** (`$0.206` norm, `600k` tok).*

| GPU Tier | Pass / Tot | Mean `$/hr` | **BE Ceiling** | Mult | Mean M1 (Inf %) | Decode t/s *(CV)* | Raw `$` / **Norm `$`** | Confidence |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **RTX 5080 16GB** *(winner)* | `3/3` | `$0.269` | **`<= $0.269`** | `1.00×` | `44.3m` (`63%`) | `358.8` (`10.7%`) | `$0.199` / **`$0.206`** | **Medium-high** — won every cost metric (`3/3`, decode CV `10.7%`), though raw cost swung with remediation rounds (`[1,1,0]`, raw CV `31.1%`). |
| **RTX 5060 Ti 16GB** | `3/3` | `$0.196` | **`<= $0.159`** | `0.59×` | `90.5m` (`73%`) | `206.0` (`3.8%`) | `$0.280` / `$0.254` | **High** — rock-solid baseline (`3/3`, decode CV `3.8%`, rem `[1,1,1]`, raw CV `16.8%`); simply too slow at typical prices. |
| **RTX 5070 Ti 16GB** | `3/3` | `$0.202` | **`<= $0.160`** | `0.60×` | `96.9m` (`63%`) | `255.6` (`38.8%`) | `$0.326` / `$0.260` | **Low-medium** — all 3 random hosts were older Xeon E5 DDR4 servers (`141.8–324.8 t/s`, CV `38.8%`); treat `<= $0.16/hr` as a lower bound. |
| **RTX 5090 32GB** | `3/3` | `$0.516` | **`<= $0.332`** | `1.23×` | `35.8m` (`44%`) | `621.8` (`14.2%`) | `$0.308` / `$0.321` | **Medium** — spends `56%` of M1 waiting on CPU/Playwright tooling (`$0.173` idle tax vs `$0.071` on 5080); only wins when discounted or saturated by multiple concurrent agents. |

*(Full 12-run hardware table, Mermaid cost chart, and live Vast advisor snapshot: [qwen4-35b-m1/WRITEUP.md](qwen4-35b-m1/WRITEUP.md).)*

---

## 3. Mistral 5 Nano Preview (`mistral5-nano-m1` — 11/12 PASS)

With `>= 80 GB` host RAM and `>= 120 GB` disk, **all 12/12 runs had zero SSD spillover**: every single GPU from 5060 Ti to 5090 placed **`4.3 GiB` VRAM / `47.7 GiB` host RAM**. Because every passing trial ran **`2` remediation rounds** (`rem=[2,2,...]`), inference dominated (`69–83%` of wall time), producing very clean break-evens — and revealing that **this pack is host-RAM/bandwidth-bound, not GPU-wattage-bound** (the two `400 W` capped 5090s decoded at `406.8`/`399.0 t/s` vs `373.8 t/s` on the `575 W` 5090).

*Break-even anchored to **RTX 5080 16GB @ `$0.308/hr`** (`$0.508` norm, `600k` tok).*

| GPU Tier | Pass / Tot | Mean `$/hr` | **BE Ceiling** | Mult | Mean M1 (Inf %) | Decode t/s *(CV)* | Raw `$` / **Norm `$`** | Confidence |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **RTX 5080 16GB** *(winner)* | `3/3` | `$0.308` | **`<= $0.308`** | `1.00×` | `147.1m` (`78%`) | `168.1` (`12.5%`) | `$0.765` / **`$0.508`** | **Medium-high** — consistent throughput (`146.0–187.8 t/s`), though spot-price variance drove raw cost CV to `43.9%` (`$0.227–$0.444/hr`). |
| **RTX 5070 Ti 16GB** | `3/3` | `$0.287` | **`<= $0.285`** | `0.93×` | `161.1m` (`75%`) | `174.2` (`5.4%`) | `$0.774` / `$0.510` | **High** — tightest 3-trial result on this model (decode CV `5.4%`, raw CV `18.2%`); virtually tied with 5080. |
| **RTX 5090 32GB** | `2/3` | `$0.639` | **`<= $0.612`** | `1.99×` | `71.7m` (`69%`) | `402.9` (`1.4%`) | `$0.763` / `$0.530` | **Medium** — ultra-tight speed on the 2 passing runs (`406.8`/`399.0 t/s`, raw CV `4.6%`) and `2×` faster wall clock, downgraded slightly because `t2` failed QA/review gates after 2 rounds. |
| **RTX 5060 Ti 16GB** | `3/3` | `$0.263` | **`<= $0.216`** | `0.70×` | `211.8m` (`83%`) | `109.1` (`16.0%`) | `$0.924` / `$0.616` | **Medium** — reliably slow (`3.5h` M1) and only beats 5080/5070 Ti when deeply discounted below `$0.22/hr`. |

**Takeaway:** Unlike Qwen 4, **RTX 5090 is nearly cost-neutral** on Mistral 5 Nano (`$0.530` vs `$0.508` norm) while cutting a `2.5-hour` M1 down to **`72 minutes`**. If you value turnaround time at all, buy the 5090 up to `~$0.61/hr` — otherwise take whichever of 5080 or 5070 Ti is cheaper per hour.

*(Note: `5090-t2` exited `0` with unresolved review/QA findings after 2 remediation rounds; 1 earlier aborted boot `69117424` cost `$0.059`. Total campaign est. spend: `$10.615`.)*

---

## 4. Muse Glimmer 1.5 30B (`muse-glimmer-1.5-m1` — 35/36 M1 PASS)

Because `Muse-Glimmer-1.5-30B-NVFP4` is a **dense 52-layer model** (`17.98 GiB` pack, `--kv int8`, `262K` ctx, `--vision dynamic` pinned in host RAM, DFlash 2 drafter `--spec 16`), a single 16 GB card cannot fit it. We tested **all 13 available Blackwell `sm_120` tiers** on Vast.ai: 9 single-card (24–96 GB, `16.3 GiB` VRAM) and 4 dual-GPU split configurations (`--gpu 0,1 --gpu-mode split`, since `--gpu-mode peer` is unsupported).

**Surprise fit:** **`2x RTX 5070 12GB`** fit comfortably in split mode (`8.2 GiB` VRAM on card 0) and passed **3/3**, beating both `2x 5070 Ti 16GB` and `2x 5080 16GB` on normalized cost.

*Break-even anchored to **RTX PRO 4000 24GB @ `$0.224/hr`** (`$0.388` norm, `600k` tok).*

| GPU Tier | Pass / Tot | Mean `$/hr` | **BE Ceiling** | Mult | Mean M1 (Inf %) | Decode t/s *(CV)* | Raw `$` / **Norm `$`** | Confidence |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **RTX PRO 4000 24GB** *(winner)* | `3/3` | `$0.224` | **`<= $0.224`** | `1.00×` | `37.5m` (`51%`) | `128.2` (`1.5%`) | **`$0.140`** / **`$0.388`** | **High** — tightest all-around winner across 3 distinct hosts (`130.4`/`127.1`/`127.2 t/s`, rem `[1,1,1]`, raw CV `10.3%`). |
| **RTX 5090 32GB** | `3/3` | `$0.525` | **`<= $0.476`** | `2.13×` | `20.2m` (`42%`) | `294.8`* (`37.4%`) | `$0.177` / `$0.428` | **Low-medium** — fast on `t1`/`t2` (`369.0`/`347.5 t/s`), but `t3` (`m=30121`, 600W, EPYC 9554) hit an unexplained `168.0 t/s` outlier (raw CV `51.6%`). |
| **RTX PRO 4500 32GB** | `3/3` | `$0.356` | **`<= $0.310`** | `1.38×` | `23.7m` (`45%`) | `180.9` (`0.9%`) | **`$0.140`** / `$0.446` | **High** — ultra-tight decode (`182.1`/`181.7`/`179.0 t/s`, CV `0.9%`) and ties PRO 4000 on raw `$` at `1.6×` speed. |
| **2x RTX 5060 Ti 16GB** | `3/3` | `$0.187` | **`<= $0.160`** | `0.72×` | `57.5m` (`54%`) | `92.2` (`4.0%`) | `$0.179` / `$0.452` | **High** — predictable budget split option (`96.4`/`90.1`/`90.0 t/s`), just slower and slightly pricier per token than PRO 4000. |
| **2x RTX 5070 12GB** | `3/3` | `$0.306` | **`<= $0.231`** | `1.03×` | `32.8m` (`53%`) | `131.1` (`6.5%`) | `$0.169` / `$0.514` | **Medium-high** — all 3 fit cleanly (`8.2G` VRAM/card split) and beat both `2x 5070 Ti` and `2x 5080`. |
| **RTX PRO 5000 48GB+** | `3/3` | `$0.613` | **`<= $0.430`** | `1.92×` | `18.2m` (`46%`) | `250.0` (`2.3%`) | `$0.186` / `$0.553` | **High** — very predictable fast card (`256.2`/`249.3`/`244.5 t/s`, raw CV `14.1%`), overpriced vs PRO 4000/4500. |
| **2x RTX 5080 16GB** | `2/2` | `$0.467` | **`<= $0.279`** | `1.25×` | `39.3m` (`37%`) | `189.7` (`8.4%`) | `$0.293` / `$0.649` | **Medium** — `n=2` after `t2` boot/SSH failures; dual-card overhead leaves it behind single-card 24–32 GB tiers. |
| **2x RTX 5070 Ti 16GB** | `3/3` | `$0.302` | **`<= $0.165`** | `0.74×` | `48.0m` (`60%`) | `91.1` (`4.0%`) | `$0.240` / `$0.709` | **High** *(for Vast supply)* — all 3 draws were `42.5G` Xeon E5 DDR4 PCIe G3 servers (`250W`), dragging decode to `91 t/s`. |
| **RTX PRO 6000 Max-Q 96GB** | `2/3` | `$1.100` | **`<= $0.507`** | `2.27×` | **`13.2m`** (`44%`) | `293.0` (`2.9%`) | `$0.241` / `$0.842` | **Low-medium** — fastest wall clock (`13.2m`), but `t2` exited mid-M1 after an SSH channel error and price is `2.2×` break-even. |
| **RTX 6000D 84GB** | `2/3` | `$1.140` | **`<= $0.409`** | `1.83×` | `27.1m` (`36%`) | `291.3` (`3.1%`) | `$0.513` / `$1.083` | **Medium** — consistent speed (`285.0`/`297.7 t/s`), `2.8×` overpriced for a 30B model (`t3` failed gates). |
| **RTX PRO 6000 WS 96GB** | `3/3` | `$1.329` | **`<= $0.474`** | `2.12×` | `24.1m` (`28%`) | **`351.3`** (`6.4%`) | `$0.533` / `$1.089` | **High** — fastest mean decode across all 13 tiers, yet `72%` tooling share leaves it `2.8×` overpriced. |
| **RTX PRO 4000 SFF 24GB** | `2/2` | `$0.397` | **`<= $0.137`** | `0.61×` | `51.8m` (`77%`) | `68.6` (`15.4%`) | `$0.360` / `$1.123` | **Low** — thin Vast supply (`t3` unavailable) and `60–70 W` cap make it nearly **`3×` pricier per token** than 140 W PRO 4000. |
| **RTX PRO 6000 S 96GB** | `3/3` | `$1.359` | **`<= $0.412`** | `1.84×` | `31.8m` (`35%`) | `310.8` (`5.2%`) | `$0.723` / `$1.281` | **Medium-high** — consistent `311 t/s`, consistently the worst dollar-per-benchmark value (`3.3×` PRO 4000). |

*(Missing slots: `2x5080-t2` failed boot/SSH retries, `pro6000maxq-t2` exited mid-M1 after SSH channel error, `pro4000sff-t3` had no Vast.ai offer. Combined est. spend across `t1` `$5.232` and `t2`/`t3` `$10.121`: **`$15.353`**.)*

---

## 5. Cross-Model Comparison: Normalized M1 Cost & Tooling Idle Tax

```mermaid
xychart-beta
    title "Normalized M1 Cost (USD, 600k Output Tokens) — Muse Glimmer 1.5 Across All 13 Tiers"
    x-axis ["PRO4000", "5090", "PRO4500", "2x5060Ti", "2x5070", "PRO5000", "2x5080", "2x5070Ti", "MaxQ", "6000D", "WS", "SFF", "S"]
    y-axis "USD ($)" 0 --> 1.40
    bar [0.388, 0.428, 0.446, 0.452, 0.514, 0.553, 0.649, 0.709, 0.842, 1.083, 1.089, 1.123, 1.281]
```

*(Bars = `muse-glimmer-1.5-m1` token-normalized M1 compute cost across all 13 Blackwell tiers. For reference, Qwen 4 35B spanned `$0.206–$0.321` across 5060 Ti–5090, and Mistral 5 Nano spanned `$0.508–$0.616`.)*

### Practical Purchasing & Ops Lessons
1. **Match the GPU to the bottleneck, not the model hype:**
   - Hybrid VRAM+RAM MoE (`Qwen 4 35B`) -> **RTX 5080 16GB** (`$0.206`).
   - Host-RAM-bound MoE (`Mistral 5 Nano`, `>=80G` RAM) -> **RTX 5080 / 5070 Ti** (`$0.51`), or **RTX 5090** up to `$0.61/hr` for `2×` speed.
   - Dense 30B (`Muse Glimmer 1.5`) -> **RTX PRO 4000 24GB** (`$0.388`) or **RTX PRO 4500 32GB** (`$0.446`).
2. **Watch power-limited SKUs and legacy Xeon hosts:**
   - `RTX PRO 4000` (140 W) beat `RTX PRO 4000 SFF` (60–70 W) by **2.9×** on normalized cost (`$0.388` vs `$1.123`).
   - Both `5070 Ti` sweeps suffered because Vast's cheapest 5070 Ti inventory sits disproportionately in older **Xeon E5-26xx DDR4 PCIe G3** chassis.
3. **Never rent 96 GB cards for single-agent 30B runs:** Every `PRO 6000` variant (`Max-Q`, `WS`, `S`) and `RTX 6000D` cost **$0.84–$1.28** normalized — **2.2×–3.3×** more than `PRO 4000` — unless you saturate them with multiple concurrent agent sessions.
4. **Why `n = 3` matters:** At `n = 1` on Muse Glimmer 1.5, `RTX 5090` looked like #1 (`$0.395` vs PRO 4000's `$0.399`) and `PRO 6000 Max-Q` looked astonishing (`10.3m`, 0 remediation rounds). At `n = 3`, stochastic variance averaged out — **`PRO 4000` took #1 cleanly (`CV 1.5%`)**, **`PRO 4500` tied raw cost (`CV 0.9%`)**, and the **`5090-t3` `168 t/s` outlier** surfaced immediately.
5. **Budget for retries on cheap Vast.ai hosts:** Across all 61 recorded trials, real-world all-in spend (`$30.590`) included failed boot timeouts, vanished offers, stalled HF downloads, and mid-run SSH drops.

---

## 6. Limitations & Threats to Validity

1. **Small sample sizes (`n = 2–3` per tier):** Large structural gaps (e.g., `PRO 4000` vs `PRO 6000 S`, or `5080` vs `5090` on Qwen 4) are reliable; small gaps (`< $0.03` normalized, like `5080` vs `5070 Ti` on Mistral 5 Nano) are within sampling noise.
2. **Stochastic LLM output & remediation variance:** Full agent runs swing from 0 to 2 remediation rounds. Token normalization (`600k` ref) corrects inference time, not tooling time differences caused by extra test/fix loops.
3. **Single-agent concurrency only:** High-VRAM/high-speed tiers (`5090`, `PRO 6000 WS/S/Max-Q`) can invert these rankings when serving multiple concurrent coding agents to fill the `44–72%` tooling idle window.
4. **Host-selection confounds:** Random draws within each tier did not control CPU generation beyond campaign minimums (`5070 Ti` skewed to Xeon E5; `5090-t3` on Glimmer had an unexplained `168 t/s` decode despite 600 W power limit).
5. **Spot-price drift:** Break-even multipliers (`normHours_anchor / normHours_target`) stay invariant to price changes, but the "winning" tier at any moment shifts with live Vast.ai listings.
6. **Excluded fixed costs:** Headline `M1 Compute $` excludes one-time HF ingress (`18–55 GB`) and disk storage, which amortize over full 8-milestone benchmarks. `M1 + Disk` and `All-In` costs are preserved in each campaign's `results.csv` and `results.json`.
7. **Heuristic RAM platform detection:** Vast.ai's `/bundles/` API does not report DDR4 vs. DDR5 directly; `inferredRamPlatform` is derived from CPU/motherboard strings.

---

## 7. Running the Live Pricing Advisor

Use the archived multiplier matrices against live Vast.ai spot listings before launching any benchmark:

```bash
# Query live Vast.ai listings (read-only) for each model
python3 scripts/run-vast-cost-matrix.py advise --campaign qwen4-35b-m1 --live
python3 scripts/run-vast-cost-matrix.py advise --campaign mistral5-nano-m1 --live
python3 scripts/run-vast-cost-matrix.py advise --campaign muse-glimmer-1.5-m1 --live

# Or evaluate specific quotes manually
python3 scripts/run-vast-cost-matrix.py advise \
  --campaign muse-glimmer-1.5-m1 \
  --prices pro4000=0.22,pro4500=0.33,5090=0.45,2x5060ti=0.18
```
