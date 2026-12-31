# GPU Cost Benchmark: `mistral5-nano-m1`

Generated: `2026-12-31T14:00:12.936695+00:00` | Trials recorded: `12`

> **Primary cost metric (`M1 Compute $`):** `(m1_duration_seconds / 3600) * dph_base` — isolates steady-state GPU compute cost during Milestone 1 (full role pipeline: RFC, build, review, QA, Playwright, remediation), excluding one-time fixed network ingress and disk storage that amortize over full 8-milestone runs. Compute+Disk and All-In reference costs are also recorded below.

## Summary by GPU Tier

| GPU | Passed / Total | Machines | Mean $/hr (base) | Mean M1 (min) | Inf / Tooling | Mean Decode tok/s | **Mean M1 Cost ($)** | Median M1 Cost ($) | Range ($) | M1 + Disk ($) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **RTX 5060 Ti 16GB** | 3/3 | 3 | $0.263 | 211.8 | 83% / 17% | 109.1 | **$0.924** | $0.911 | $0.770–$1.090 | $1.043 |
| **RTX 5070 Ti 16GB** | 3/3 | 3 | $0.287 | 161.1 | 75% / 25% | 174.2 | **$0.774** | $0.730 | $0.660–$0.931 | $0.918 |
| **RTX 5080 16GB** | 3/3 | 3 | $0.308 | 147.1 | 78% / 22% | 168.1 | **$0.765** | $0.648 | $0.504–$1.144 | $0.977 |
| **RTX 5090 32GB** | 2/3 | 3 | $0.639 | 71.7 | 69% / 31% | 402.9 | **$0.763** | $0.763 | $0.738–$0.787 | $0.841 |

## Cost Decomposition & Token-Normalized Efficiency (`600,000` output tokens)

> Normalizing to a fixed output token budget separates GPU cost-efficiency from stochastic LLM remediation-round variance (`writtenTokens`). `Norm M1 min = (ref_tokens / eff_inf_tps + mean_tooling_s) / 60`.

| GPU | Inf $ | Tool $ | Mean Tokens | Mean Rem | Eff Inf t/s | Decode t/s per $/hr | Inf M tok/$ | Norm M1 (min) | **Norm M1 $** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **RTX 5060 Ti 16GB** | $0.771 | $0.153 | 987k | 2.00 | 94.6 | 416 | 1.30M | 140.8 | **$0.616** |
| **RTX 5070 Ti 16GB** | $0.578 | $0.195 | 1092k | 2.00 | 150.8 | 610 | 1.90M | 106.8 | **$0.510** |
| **RTX 5080 16GB** | $0.587 | $0.178 | 1032k | 2.00 | 149.4 | 580 | 1.86M | 99.0 | **$0.508** |
| **RTX 5090 32GB** | $0.529 | $0.234 | 1073k | 2.00 | 360.6 | 632 | 2.04M | 49.8 | **$0.530** |

## Break-Even $/hr Multipliers (Normalized M1 Time)

> Pick the **row** GPU over the **column** GPU when `dph_row <= dph_col * multiplier`.
> Example: run `python3 scripts/run-vast-cost-matrix.py advise --campaign mistral5-nano-m1 --live` to evaluate live Vast.ai prices.

| Target GPU | vs RTX 5060 Ti 16GB | vs RTX 5070 Ti 16GB | vs RTX 5080 16GB | vs RTX 5090 32GB |
| :--- | :---: | :---: | :---: | :---: |
| **RTX 5060 Ti 16GB** | 1.00× | 0.76× | 0.70× | 0.35× |
| **RTX 5070 Ti 16GB** | 1.32× | 1.00× | 0.93× | 0.47× |
| **RTX 5080 16GB** | 1.42× | 1.08× | 1.00× | 0.50× |
| **RTX 5090 32GB** | 2.83× | 2.15× | 1.99× | 1.00× |

## Per-Trial Hardware & Cost Breakdown

| Run | GPU | Machine | CPU (AVX-512) | Eff RAM / Platform | PCIe | Basalt VRAM/RAM | $/hr Base | M1 (min) | Inf / Tool (min) | Decode t/s | Gates (Rem) | **M1 Cost ($)** |
| :--- | :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `mistral5-nano-rtx5060ti-t1-v4-3b27ce2` | RTX 5060 Ti 16GB | 140204 | Intel(R) Xeon(R) CPU E5-2695 (AVX2) | 242G / DDR4 (platform) | G3x8 (6.1G/s) | 4.3G / 47.7G | $0.253 | 258.2 | 210.0 / 48.2 | 105.5 | PASS (2) | **$1.090** |
| `mistral5-nano-rtx5060ti-t2-v4-3b27ce2` | RTX 5060 Ti 16GB | 14955 | AMD EPYC 7R32 48-Core Proces (AVX2) | 242G / DDR4 (platform) | G4x8 (13.5G/s) | 4.3G / 47.7G | $0.267 | 173.2 | 140.9 / 32.3 | 128.1 | PASS (2) | **$0.770** |
| `mistral5-nano-rtx5060ti-t3-v4-3b27ce2` | RTX 5060 Ti 16GB | 42379 | AMD EPYC 7763 64-Core Proces (AVX2) | 342G / DDR4 (platform) | G4x8 (13.4G/s) | 4.3G / 47.7G | $0.268 | 203.9 | 179.0 / 24.9 | 93.8 | PASS (2) | **$0.911** |
| `mistral5-nano-rtx5070ti-t1-v4-3b27ce2` | RTX 5070 Ti 16GB | 35565 | Intel(R) Core(TM) Ultra 7 27 (AVX2) | 120G / DDR5 (Intel) | G5x16 (41.2G/s) | 4.3G / 47.7G | $0.267 | 148.5 | 116.2 / 32.3 | 177.0 | PASS (2) | **$0.660** |
| `mistral5-nano-rtx5070ti-t2-v4-3b27ce2` | RTX 5070 Ti 16GB | 24815 | AMD EPYC 7452 32-Core Proces (AVX2) | 171G / DDR4 (platform) | G4x16 (26.7G/s) | 4.3G / 47.7G | $0.280 | 156.4 | 115.9 / 40.6 | 163.7 | PASS (2) | **$0.730** |
| `mistral5-nano-rtx5070ti-t3-v4-3b27ce2` | RTX 5070 Ti 16GB | 39238 | Intel(R) Xeon(R) Platinum 82 (AVX-512) | 1428G / DDR4 (platform) | G3x16 (13.1G/s) | 4.3G / 47.7G | $0.313 | 178.3 | 129.7 / 48.5 | 181.8 | PASS (2) | **$0.931** |
| `mistral5-nano-rtx5080-t1-v4-3b27ce2` | RTX 5080 16GB | 141974 | AMD Ryzen Threadripper 3960X (AVX2) | 139G / DDR4 (platform) | G4x16 (26.6G/s) | 4.3G / 47.7G | $0.227 | 133.4 | 111.8 / 21.6 | 146.0 | PASS (2) | **$0.504** |
| `mistral5-nano-rtx5080-t2-v4-3b27ce2` | RTX 5080 16GB | 152482 | AMD EPYC 7443 24-Core Proces (AVX2) | 483G / DDR4 (platform) | G4x16 (23.0G/s) | 4.3G / 47.7G | $0.444 | 154.6 | 111.4 / 43.2 | 187.8 | PASS (2) | **$1.144** |
| `mistral5-nano-rtx5080-t3-v4-3b27ce2` | RTX 5080 16GB | 161869 | AMD Ryzen Threadripper PRO 3 (AVX2) | 242G / DDR4 (platform) | G4x16 (26.7G/s) | 4.3G / 47.7G | $0.253 | 153.4 | 122.1 / 31.3 | 170.6 | PASS (2) | **$0.648** |
| `mistral5-nano-rtx5090-t1-v4-3b27ce2` | RTX 5090 32GB | 158628 | AMD EPYC 9555 64-Core Proces (AVX-512) | 104G / DDR5 (EPYC SP5) | G5x16 (54.3G/s) | 4.3G / 47.7G | $0.613 | 72.2 | 48.0 / 24.2 | 406.8 | PASS (2) | **$0.738** |
| `mistral5-nano-rtx5090-t2-v4-3b27ce2` | RTX 5090 32GB | 146028 | Intel(R) Core(TM) i9-14900K (AVX2) | 121G / DDR4/DDR5 (LGA1700) | G5x16 (21.3G/s) | 4.3G / 47.7G | $0.573 | 71.1 | 49.6 / 21.6 | 373.8 | FAIL (2) | **$0.680** |
| `mistral5-nano-rtx5090-t3-v4-3b27ce2` | RTX 5090 32GB | 33414 | AMD Ryzen Threadripper PRO 7 (AVX-512) | 170G / DDR5 (AM5/sTR5) | G5x16 (54.3G/s) | 4.3G / 47.7G | $0.664 | 71.2 | 51.3 / 19.9 | 399.0 | PASS (2) | **$0.787** |
