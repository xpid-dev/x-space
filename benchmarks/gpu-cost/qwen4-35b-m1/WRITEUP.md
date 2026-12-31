# Don't Pay RTX 5090 Prices to Wait on Playwright: Total-Cost Benchmarking of `Qwen4-35B-A3B-NVFP4` Across Blackwell GPUs

**Benchmark:** `x-space` Milestone 1 (full agentic coding pipeline)  
**Model:** `Qwen4-35B-A3B-NVFP4` (`jesdga/Qwen4-35B-A3B-Basalt`, Basalt `v0.12.0`)  
**Image:** `ghcr.io/xpid-dev/x-space-vast:v4-3b27ce2`  
**Sample:** 12 completed runs across **12 distinct physical Vast.ai machines** (3 each on RTX 5060 Ti 16GB, RTX 5070 Ti 16GB, RTX 5080 16GB, and RTX 5090 32GB)  
**Data:** [RESULTS.md](RESULTS.md) · [results.json](results.json) · [results.csv](results.csv)

---

## TL;DR

If you are evaluating **agentic coding benchmarks** (where an LLM writes code, runs builds, executes Playwright tests, reviews diffs, and iterates), **synthetic `tok/s ÷ $/hr` severely misleads GPU purchasing decisions**.

In our 12-run real-world sweep across Blackwell GPUs running the exact same `Qwen4-35B-A3B-NVFP4` model and Milestone 1 pipeline:

1. **RTX 5080 16GB is the cost-efficiency winner:** **$0.199** mean raw M1 compute (**$0.206** normalized to 600k output tokens), finishing in **44.3 min** on average — only ~8.5 min slower than the RTX 5090 at roughly half the hourly rate.
2. **RTX 5090 32GB loses on single-agent cost ($0.308 raw / $0.321 normalized):** despite decoding at **621.8 tok/s**, **56% of wall time** (`20.2 min` of `35.8 min`) is spent *outside* inference (Playwright, Vite, LSP, bash). You pay `$0.516/hr` while the GPU waits on CPU tooling — an **$0.173** idle tax vs. `$0.071–$0.075` on RTX 5080 / 5060 Ti.
3. **16 GB VRAM offload works cleanly on Basalt `v0.12.0`:** every single 16 GB run (9/9) placed **13.6–13.8 GiB** on GPU and **17.1–17.3 GiB** in host RAM with **zero SSD spillover** (`ssdExpertsGiB == 0`).
4. **A practical pricing rule** (token-normalized, anchored to the cheapest available RTX 5060 Ti 16GB):
   - Use **RTX 5090 32GB** if `$/hr <= 2.09×` the 5060 Ti price (and `<= 1.23×` the 5080 price)
   - Use **RTX 5080 16GB** if `$/hr <= 1.69×` the 5060 Ti price
   - Use **RTX 5070 Ti 16GB** if `$/hr <= 1.01×` the 5060 Ti price *(see Xeon E5 confound note below)*
   - Otherwise use **RTX 5060 Ti 16GB**

---

## 1. Why Benchmark Full Tasks Instead of Synthetic `tok/s`?

Most GPU price/performance tables divide peak decode throughput (`tok/s`) by rental rate (`$/hr`). That implicitly assumes **100% GPU utilization**.

Real agentic coding workloads violate that assumption (Amdahl's Law): every time the agent invokes `npm run build`, `vite`, Playwright Chromium, ESLint, TypeScript checks, or a shell script, the GPU sits idle while billing continues. As the GPU gets faster, the **fixed non-inference tooling time** dominates total wall clock.

Our measured M1 breakdown shows that effect directly:

| GPU Tier | Mean M1 (min) | Mean Inference (min) | Mean Tooling (min) | Inference Share | Mean `Inf $` | Mean `Tool $` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **RTX 5060 Ti 16GB** | 90.5 | 65.3 | 25.2 | **73%** | $0.205 | $0.075 |
| **RTX 5070 Ti 16GB** | 96.9 | 62.9 | 34.1 | 63% | $0.211 | $0.115 |
| **RTX 5080 16GB** | 44.3 | 28.4 | 15.9 | 63% | **$0.127** | **$0.071** |
| **RTX 5090 32GB** | **35.8** | **15.6** | 20.2 | **44%** | $0.135 | **$0.173** |

On **pure inference alone**, the RTX 5090 (`$0.135`) and RTX 5080 (`$0.127`) are nearly tied. Almost the entire cost gap comes from the **$0.173** spent idle during tooling on the 5090 versus **$0.071** on the 5080.

```mermaid
xychart-beta
    title "Mean M1 Cost Breakdown by GPU Tier (USD, Raw)"
    x-axis ["5060 Ti", "5070 Ti", "5080", "5090"]
    y-axis "USD ($)" 0 --> 0.36
    bar [0.280, 0.326, 0.199, 0.308]
    line [0.205, 0.211, 0.127, 0.135]
```

*(Bars = total raw M1 compute `$`; line = inference-only portion `Inf $`. Gap between bar and line is non-inference tooling `$`.)*

---

## 2. Methodology

- **Workload:** Full `x-space` Milestone 1 role pipeline (RFC, RFC review, implementation, code review, QA, Playwright verification, and automatic remediation rounds until all gates pass). No roles skipped.
- **Model & engine:** `Qwen4-35B-A3B-NVFP4.basalt` (32.02 GiB on disk, ~30.9 GiB loaded) served by **Basalt `v0.12.0` (`09a63c2896`)**, `kv=int8`, `max-context=262144`, `ple-io=direct` (keeps the n-gram table on NVMe).
- **16 GB RAM-offload tuning:** Cgroup-aware RAM/CPU detection inside the container (`effective_ram_mib`, `effective_cpu_count`), `conversation-cache-mib=0` and `ram-reserve-mib=10240` on `< 24 GiB` VRAM / `< 96 GiB` effective RAM hosts, and Playwright workers capped appropriately to prevent OOM kills on shared hosts.
- **Host filters (deterministic, no manual cherry-picking):**
  - Verified Vast.ai hosts only, excluding `CN`
  - `>= 48 GB` host RAM, `>= 8` effective CPU cores, `>= 10 GB/s` PCIe bandwidth, `>= 200 Mbps` download, `>= 0.95` reliability
  - `>= 15.5 GB` VRAM on 16 GB tiers (excludes 8 GB RTX 5060 Ti variants sharing the same `gpu_name`)
  - CUDA `>= 13.0`, driver `>= 580.95.05`, ingress `<= $0.02/GB`
  - **12 distinct physical machines** (`machine_id`), no machine reused across trials
- **Primary metric (`M1 Compute $`):** `(m1_duration_seconds / 3600) * dph_base`. One-time HF download ingress (~34.4 GB) and fixed disk storage are excluded from the headline comparison because they amortize across a full 8-milestone benchmark, though `M1 + Disk` and `All-In` costs are recorded in `results.json` and `results.csv`.
- **Token-normalized metric (`Norm M1 $`):** Because LLM agent runs are stochastic (remediation rounds vary), we also normalize every tier to a fixed **`600,000` output-token** M1 workload:
  `norm_m1_hours = (600,000 / mean_eff_inf_tok_per_sec + mean_non_inference_seconds) / 3600`
  where `eff_inf_tok_per_sec = writtenTokens / inferenceSeconds` (end-to-end effective inference throughput including prefill, tool-call overhead, and decode).

Total campaign spend across all 12 completed runs plus 2 earlier `ssh_lost` attempts (`$0.410`) was **$4.622** estimated.

---

## 3. Summary Results

### Raw M1 Results (all 12/12 passed M1 gates, 0 SSD spillover)

| GPU | Passed | Machines | Mean $/hr (base) | Mean M1 (min) | Inf / Tooling | Mean Decode t/s | **Mean M1 $** | Median M1 $ | Range ($) | M1 + Disk $ |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **RTX 5060 Ti 16GB** | 3/3 | 3 | $0.196 | 90.5 | 73% / 27% | 206.0 | **$0.280** | $0.261 | $0.245–$0.334 | $0.319 |
| **RTX 5070 Ti 16GB** | 3/3 | 3 | $0.202 | 96.9 | 63% / 37% | 255.6 | **$0.326** | $0.294 | $0.235–$0.448 | $0.379 |
| **RTX 5080 16GB** | 3/3 | 3 | $0.269 | 44.3 | 63% / 37% | 358.8 | **$0.199** | $0.218 | $0.129–$0.248 | $0.255 |
| **RTX 5090 32GB** | 3/3 | 3 | $0.516 | 35.8 | 44% / 56% | 621.8 | **$0.308** | $0.294 | $0.218–$0.413 | $0.347 |

### Cost Decomposition & Token-Normalized Efficiency (`600,000` output tokens)

| GPU | Inf $ | Tool $ | Mean Tokens | Mean Rem | Eff Inf t/s | Decode t/s per $/hr | Inf M tok/$ | Norm M1 (min) | **Norm M1 $** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **RTX 5060 Ti 16GB** | $0.205 | $0.075 | 740k | 1.00 | 189.7 | 1,130 | 3.75M | 77.9 | **$0.254** |
| **RTX 5070 Ti 16GB** | $0.211 | $0.115 | 773k | 1.33 | 231.8 | 1,262 | 4.12M | 77.2 | **$0.260** |
| **RTX 5080 16GB** | **$0.127** | **$0.071** | 579k | **0.67** | 332.4 | **1,335** | **4.45M** | 46.0 | **$0.206** |
| **RTX 5090 32GB** | $0.135 | $0.173 | 545k | **0.67** | **584.6** | 1,201 | 4.06M | **37.3** | **$0.321** |

Notice how **token normalization tightens the gap between 5060 Ti and 5080** (`$0.254` vs `$0.206`, down from `$0.280` vs `$0.199`), because the 5060 Ti runs happened to generate 28% more output tokens (`740k` vs `579k`). Even after removing that variance, **RTX 5080 still leads** — both on normalized M1 cost (`$0.206`) and on pure inference efficiency (**`4.45M` tokens per `$`** / **`1,335` tok/s per `$/hr`**).

---

## 4. Complete 12-Run Hardware & Cost Dataset

| Run | GPU | Mach | CPU (SIMD) | Eff RAM / Platform | PCIe | VRAM / RAM | $/hr Base | M1 (min) | Inf / Tool (min) | Decode t/s | Rem | **M1 $** |
| :--- | :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `5060ti-t1` | 5060 Ti | 148527 | EPYC 7B13 (AVX2) | 171G / DDR4 | G4x8 (13.5G/s) | 13.8G / 17.1G | $0.133 | 117.6 | 75.6 / 42.0 | 198.0 | 1 | **$0.261** |
| `5060ti-t2` | 5060 Ti | 23198 | Core Ultra 9 285K (AVX2) | 85G / DDR5 | G5x8 (25.5G/s) | 13.7G / 17.2G | $0.187 | 78.9 | 66.3 / 12.6 | 206.3 | 1 | **$0.245** |
| `5060ti-t3` | 5060 Ti | 14955 | EPYC 7R32 (AVX2) | 242G / DDR4 | G4x8 (13.5G/s) | 13.8G / 17.1G | $0.267 | 75.0 | 54.1 / 20.9 | 213.7 | 1 | **$0.334** |
| `5070ti-t1` | 5070 Ti | 56278 | Xeon E5-2650 (AVX2) | 60G / DDR4 | G3x16 (12.3G/s) | 13.7G / 17.2G | $0.200 | 134.4 | 97.9 / 36.6 | 141.8 | 1 | **$0.448** |
| `5070ti-t2` | 5070 Ti | 55941 | Xeon E5-2630 (AVX2) | 60G / DDR4 | G3x16 (12.7G/s) | 13.7G / 17.2G | $0.207 | 68.3 | 38.3 / 30.0 | 300.2 | 1 | **$0.235** |
| `5070ti-t3` | 5070 Ti | 137074 | Xeon E5-2680 (AVX2) | 60G / DDR4 | G3x16 (12.4G/s) | 13.7G / 17.2G | $0.200 | 88.1 | 52.5 / 35.6 | 324.8 | 2 | **$0.294** |
| `5080-t1` | 5080 | 161869 | Threadripper PRO 3955WX (AVX2) | 242G / DDR4 | G4x16 (26.7G/s) | 13.6G / 17.3G | $0.253 | 58.8 | 39.9 / 18.9 | 360.9 | 1 | **$0.248** |
| `5080-t2` | 5080 | 155368 | Ryzen 7 9800X3D (AVX-512) | 58G / DDR5 | G5x16 (47.6G/s) | 13.7G / 17.2G | $0.300 | 43.6 | 28.5 / 15.1 | 396.2 | 1 | **$0.218** |
| `5080-t3` | 5080 | 154813 | Xeon E5-2699 (AVX2) | 60G / DDR4 | G3x16 (13.1G/s) | 13.7G / 17.2G | $0.253 | 30.7 | 16.8 / 13.8 | 319.3 | 0 | **$0.129** |
| `5090-t1` | 5090 | 20123 | Ryzen 9 7900X (AVX-512) | 60G / DDR5 | G5x16 (46.5G/s) | 19.1G / 11.8G | $0.533 | 24.6 | 11.4 / 13.1 | 692.1 | 0 | **$0.218** |
| `5090-t2` | 5090 | 153121 | Core Ultra 5 235 (AVX2) | 60G / DDR5 | G5x16 (45.4G/s) | 19.1G / 11.8G | $0.549 | 45.1 | 20.0 / 25.1 | 650.9 | 1 | **$0.413** |
| `5090-t3` | 5090 | 40271 | EPYC 9654 (AVX-512) | 385G / DDR5 | G5x8 (27.0G/s) | 19.1G / 11.8G | $0.467 | 37.8 | 15.4 / 22.3 | 522.5 | 1 | **$0.294** |

### Host-Platform Effects Worth Noting
- **Same GPU, >2× decode spread:** On identical RTX 5070 Ti 16GB silicon, `5070ti-t1` (Xeon E5-2650) decoded at **141.8 tok/s** while `5070ti-t3` (Xeon E5-2680) hit **324.8 tok/s** — a reminder that when ~17 GiB of experts sit in host RAM, CPU/memory/host contention can swing throughput dramatically.
- **CPU speed dominates tooling time:** `5060ti-t2` (Core Ultra 9 285K, DDR5) finished non-inference tooling in **12.6 min**, compared to **42.0 min** on `5060ti-t1` (EPYC 7B13, DDR4) — a **3.3×** tooling gap even on the slower GPU tier.
- **Even the worst RTX 5080 run (`$0.248`) beat the mean of every other tier** (`$0.280`, `$0.308`, `$0.326`).
- **RTX 5070 Ti confound:** All three randomly assigned 5070 Ti hosts happened to be older **Haswell/Broadwell Xeon E5** servers (PCIe G3x16, DDR4), driving up its mean tooling time to `34.1 min` (vs. `15.9 min` on 5080 and `25.2 min` on 5060 Ti). On modern CPUs, the 5070 Ti would likely sit closer to its compute midpoint between 5060 Ti and 5080.

---

## 5. Break-Even Pricing Decision Rule

For any pair of GPU tiers `(target, reference)`, `target` has a lower expected M1 compute cost whenever:

```text
dph_target <= dph_reference * (time_reference / time_target)
```

Using **token-normalized M1 time (`600,000` tokens)** to strip out remediation-round noise:

| Target GPU | vs RTX 5060 Ti 16GB | vs RTX 5070 Ti 16GB | vs RTX 5080 16GB | vs RTX 5090 32GB |
| :--- | :---: | :---: | :---: | :---: |
| **RTX 5060 Ti 16GB** | 1.00× | 0.99× | 0.59× | 0.48× |
| **RTX 5070 Ti 16GB** | 1.01× | 1.00× | 0.60× | 0.48× |
| **RTX 5080 16GB** | **1.69×** | 1.68× | 1.00× | 0.81× |
| **RTX 5090 32GB** | **2.09×** | 2.07× | **1.23×** | 1.00× |

*(Raw un-normalized ratios are slightly higher for faster tiers — 5080 vs 5060 Ti: `2.04×`, 5090 vs 5060 Ti: `2.53×`, 5090 vs 5080: `1.24×` — because the 5080/5090 runs averaged fewer remediation rounds in this sample. Both matrices are saved in [results.json](results.json).)*

### Worked Live Example (Vast.ai snapshot, 2026-12-31)

Running the advisor tool against live Vast.ai listings right after the campaign completed:

```bash
python3 scripts/run-vast-cost-matrix.py advise --campaign qwen4-35b-m1 --live
```

```text
Decision rule anchored to RTX 5060 Ti 16GB @ $0.147/hr (est. $0.190):
  - Use RTX 5090 32GB      if <= $0.306/hr (2.09× anchor $/hr) [current $0.600 -> skip]
  - Use RTX 5080 16GB      if <= $0.248/hr (1.69× anchor $/hr) [current $0.200 -> BEAT]
  - Use RTX 5070 Ti 16GB   if <= $0.148/hr (1.01× anchor $/hr) [current $0.187 -> skip]
  - Otherwise use RTX 5060 Ti 16GB.

Recommended pick: RTX 5080 16GB @ $0.200/hr (est. $0.153, ~46.0 min)
```

### When *Does* an RTX 5090 Win?
Two conditions flip the math in favor of the RTX 5090:
1. **Spot-price compression:** RTX 5090 is priced at **`<= 1.23×`** the best available RTX 5080 (or **`<= 2.09×`** the best RTX 5060 Ti).
2. **Saturation:** you run **multiple concurrent benchmark agents/clients** against one RTX 5090, amortizing the `$0.173` non-inference tooling idle time across concurrent jobs.

---

## 6. Limitations & Threats to Validity

We explicitly flag the following constraints for peer review:

1. **Small sample size (`n = 3` per tier):** Enough to expose large structural effects (like the 5090's 56% tooling share), not enough for tight confidence intervals.
2. **Stochastic LLM output variance:** Full agent runs range from `289k` (`5080-t3`, 0 remediation rounds) to `938k` (`5070ti-t3`, 2 remediation rounds) written tokens. Token normalization (`600k` ref) mitigates this for inference time, though tooling time still correlates weakly with remediation rounds.
3. **Host CPU confound on RTX 5070 Ti:** All three 5070 Ti draws happened to land on older Xeon E5-26xx DDR4 servers (`34.1 min` mean tooling). Treat the 5070 Ti break-even (`1.01×` vs 5060 Ti) as a lower bound until modern DDR5/EPYC hosts are sampled.
4. **Spot pricing variance:** `5060ti-t3` rented at `$0.267/hr` vs `$0.133/hr` on `5060ti-t1`, inflating raw 5060 Ti mean cost (`$0.280`). The break-even multiplier table removes spot-price distortion.
5. **Single model, single milestone, single concurrency:** Results apply specifically to `Qwen4-35B-A3B-NVFP4` (30.9 GiB loaded) running single-agent M1 on Basalt `v0.12.0`. Larger models that spill to SSD on 16 GB cards, or smaller models that fit entirely in 16 GB VRAM, will shift the multipliers substantially.
6. **Heuristic RAM platform labeling:** Vast.ai's `/bundles/` API does not expose DDR4 vs. DDR5 directly; `inferredRamPlatform` is inferred from CPU/motherboard strings.
7. **Shared-host noisy neighbors:** Even with cgroup-aware sizing, container CPU/memory bandwidth shares can fluctuate on multi-tenant Vast hosts.
8. **Excluded fixed costs:** Headline `M1 Compute $` excludes one-time Hugging Face ingress (~`$0.05–$0.45` per 34.4 GB download under `--max-inet-down-cost 0.02`) and disk storage. Over a full 8-milestone run these amortize down, and `M1 + Disk` / `All-In` values are preserved in [results.csv](results.csv).

---

## 7. Reproducing & Using the Advisor Tool

```bash
# 1. Regenerate tables, normalized metrics, and break-even matrix from raw runs
python3 scripts/run-vast-cost-matrix.py report --campaign qwen4-35b-m1

# 2. Check break-even thresholds against manual spot prices
python3 scripts/run-vast-cost-matrix.py advise \
  --campaign qwen4-35b-m1 \
  --prices 5060ti=0.15,5070ti=0.20,5080=0.25,5090=0.55

# 3. Query live Vast.ai listings (read-only) and rank by predicted M1 cost
python3 scripts/run-vast-cost-matrix.py advise \
  --campaign qwen4-35b-m1 \
  --live

# 4. Run the same benchmark matrix for another model (e.g., Muse Glimmer 1.5 or Mistral 5 Nano)
python3 scripts/run-vast-cost-matrix.py run \
  --campaign my-model-m1 \
  --model-slug my-model \
  --model-id My-Model \
  --hf-repo <org/repo> \
  --hf-file <model.basalt> \
  --trials 3 \
  --concurrency 4 \
  --image ghcr.io/xpid-dev/x-space-vast:v4-3b27ce2 \
  --dry-run
```
