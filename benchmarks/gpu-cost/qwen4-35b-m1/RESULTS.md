# GPU Cost Benchmark: `qwen4-35b-m1`

Generated: `2026-12-31T02:41:49.824949+00:00` | Trials recorded: `12`

> **Primary cost metric (`M1 Compute $`):** `(m1_duration_seconds / 3600) * dph_base` — isolates steady-state GPU compute cost during Milestone 1 (full role pipeline: RFC, build, review, QA, Playwright, remediation), excluding one-time fixed network ingress and disk storage that amortize over full 8-milestone runs. Compute+Disk and All-In reference costs are also recorded below.

## Summary by GPU Tier

| GPU | Passed / Total | Machines | Mean $/hr (base) | Mean M1 (min) | Inf / Tooling | Mean Decode tok/s | **Mean M1 Cost ($)** | Median M1 Cost ($) | Range ($) | M1 + Disk ($) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **RTX 5060 Ti 16GB** | 3/3 | 3 | $0.196 | 90.5 | 73% / 27% | 206.0 | **$0.280** | $0.261 | $0.245–$0.334 | $0.319 |
| **RTX 5070 Ti 16GB** | 3/3 | 3 | $0.202 | 96.9 | 63% / 37% | 255.6 | **$0.326** | $0.294 | $0.235–$0.448 | $0.379 |
| **RTX 5080 16GB** | 3/3 | 3 | $0.269 | 44.3 | 63% / 37% | 358.8 | **$0.199** | $0.218 | $0.129–$0.248 | $0.255 |
| **RTX 5090 32GB** | 3/3 | 3 | $0.516 | 35.8 | 44% / 56% | 621.8 | **$0.308** | $0.294 | $0.218–$0.413 | $0.347 |

## Cost Decomposition & Token-Normalized Efficiency (`600,000` output tokens)

> Normalizing to a fixed output token budget separates GPU cost-efficiency from stochastic LLM remediation-round variance (`writtenTokens`). `Norm M1 min = (ref_tokens / eff_inf_tps + mean_tooling_s) / 60`.

| GPU | Inf $ | Tool $ | Mean Tokens | Mean Rem | Eff Inf t/s | Decode t/s per $/hr | Inf M tok/$ | Norm M1 (min) | **Norm M1 $** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **RTX 5060 Ti 16GB** | $0.205 | $0.075 | 740k | 1.00 | 189.7 | 1130 | 3.75M | 77.9 | **$0.254** |
| **RTX 5070 Ti 16GB** | $0.211 | $0.115 | 773k | 1.33 | 231.8 | 1262 | 4.12M | 77.2 | **$0.260** |
| **RTX 5080 16GB** | $0.127 | $0.071 | 579k | 0.67 | 332.4 | 1335 | 4.45M | 46.0 | **$0.206** |
| **RTX 5090 32GB** | $0.135 | $0.173 | 545k | 0.67 | 584.6 | 1201 | 4.06M | 37.3 | **$0.321** |

## Break-Even $/hr Multipliers (Normalized M1 Time)

> Pick the **row** GPU over the **column** GPU when `dph_row <= dph_col * multiplier`.
> Example: run `python3 scripts/run-vast-cost-matrix.py advise --campaign qwen4-35b-m1 --live` to evaluate live Vast.ai prices.

| Target GPU | vs RTX 5060 Ti 16GB | vs RTX 5070 Ti 16GB | vs RTX 5080 16GB | vs RTX 5090 32GB |
| :--- | :---: | :---: | :---: | :---: |
| **RTX 5060 Ti 16GB** | 1.00× | 0.99× | 0.59× | 0.48× |
| **RTX 5070 Ti 16GB** | 1.01× | 1.00× | 0.60× | 0.48× |
| **RTX 5080 16GB** | 1.69× | 1.68× | 1.00× | 0.81× |
| **RTX 5090 32GB** | 2.09× | 2.07× | 1.23× | 1.00× |

## Per-Trial Hardware & Cost Breakdown

| Run | GPU | Machine | CPU (AVX-512) | Eff RAM / Platform | PCIe | Basalt VRAM/RAM | $/hr Base | M1 (min) | Inf / Tool (min) | Decode t/s | Gates (Rem) | **M1 Cost ($)** |
| :--- | :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `qwen4-35b-a3b-nvfp4-rtx5060ti-t1-v4-3b27ce2` | RTX 5060 Ti 16GB | 148527 | AMD EPYC 7B13 64-Core Proces (AVX2) | 171G / DDR4 (platform) | G4x8 (13.5G/s) | 13.8G / 17.1G | $0.133 | 117.6 | 75.6 / 42.0 | 198.0 | PASS (1) | **$0.261** |
| `qwen4-35b-a3b-nvfp4-rtx5060ti-t2-v4-3b27ce2` | RTX 5060 Ti 16GB | 23198 | Intel(R) Core(TM) Ultra 9 28 (AVX2) | 85G / DDR5 (Intel) | G5x8 (25.5G/s) | 13.7G / 17.2G | $0.187 | 78.9 | 66.3 / 12.6 | 206.3 | PASS (1) | **$0.245** |
| `qwen4-35b-a3b-nvfp4-rtx5060ti-t3-v4-3b27ce2` | RTX 5060 Ti 16GB | 14955 | AMD EPYC 7R32 48-Core Proces (AVX2) | 242G / DDR4 (platform) | G4x8 (13.5G/s) | 13.8G / 17.1G | $0.267 | 75.0 | 54.1 / 20.9 | 213.7 | PASS (1) | **$0.334** |
| `qwen4-35b-a3b-nvfp4-rtx5070ti-t1-v4-3b27ce2` | RTX 5070 Ti 16GB | 56278 | Intel(R) Xeon(R) CPU E5-2650 (AVX2) | 60G / DDR4 (platform) | G3x16 (12.3G/s) | 13.7G / 17.2G | $0.200 | 134.4 | 97.9 / 36.6 | 141.8 | PASS (1) | **$0.448** |
| `qwen4-35b-a3b-nvfp4-rtx5070ti-t2-v4-3b27ce2` | RTX 5070 Ti 16GB | 55941 | Intel(R) Xeon(R) CPU E5-2630 (AVX2) | 60G / DDR4 (platform) | G3x16 (12.7G/s) | 13.7G / 17.2G | $0.207 | 68.3 | 38.3 / 30.0 | 300.2 | PASS (1) | **$0.235** |
| `qwen4-35b-a3b-nvfp4-rtx5070ti-t3-v4-3b27ce2` | RTX 5070 Ti 16GB | 137074 | Intel(R) Xeon(R) CPU E5-2680 (AVX2) | 60G / DDR4 (platform) | G3x16 (12.4G/s) | 13.7G / 17.2G | $0.200 | 88.1 | 52.5 / 35.6 | 324.8 | PASS (2) | **$0.294** |
| `qwen4-35b-a3b-nvfp4-rtx5080-t1-v4-3b27ce2` | RTX 5080 16GB | 161869 | AMD Ryzen Threadripper PRO 3 (AVX2) | 242G / DDR4 (platform) | G4x16 (26.7G/s) | 13.6G / 17.3G | $0.253 | 58.8 | 39.9 / 18.9 | 360.9 | PASS (1) | **$0.248** |
| `qwen4-35b-a3b-nvfp4-rtx5080-t2-v4-3b27ce2` | RTX 5080 16GB | 155368 | AMD Ryzen 7 9800X3D 8-Core P (AVX-512) | 58G / DDR5 (AM5/sTR5) | G5x16 (47.6G/s) | 13.7G / 17.2G | $0.300 | 43.6 | 28.5 / 15.1 | 396.2 | PASS (1) | **$0.218** |
| `qwen4-35b-a3b-nvfp4-rtx5080-t3-v4-3b27ce2` | RTX 5080 16GB | 154813 | Intel(R) Xeon(R) CPU E5-2699 (AVX2) | 60G / DDR4 (platform) | G3x16 (13.1G/s) | 13.7G / 17.2G | $0.253 | 30.7 | 16.8 / 13.8 | 319.3 | PASS (0) | **$0.129** |
| `qwen4-35b-a3b-nvfp4-rtx5090-t1-v4-3b27ce2` | RTX 5090 32GB | 20123 | AMD Ryzen 9 7900X 12-Core Pr (AVX-512) | 60G / DDR5 (AM5/sTR5) | G5x16 (46.5G/s) | 19.1G / 11.8G | $0.533 | 24.6 | 11.4 / 13.1 | 692.1 | PASS (0) | **$0.218** |
| `qwen4-35b-a3b-nvfp4-rtx5090-t2-v4-3b27ce2` | RTX 5090 32GB | 153121 | Intel(R) Core(TM) Ultra 5 23 (AVX2) | 60G / DDR5 (Intel) | G5x16 (45.4G/s) | 19.1G / 11.8G | $0.549 | 45.1 | 20.0 / 25.1 | 650.9 | PASS (1) | **$0.413** |
| `qwen4-35b-a3b-nvfp4-rtx5090-t3-v4-3b27ce2` | RTX 5090 32GB | 40271 | AMD EPYC 9654 96-Core Proces (AVX-512) | 385G / DDR5 (EPYC SP5) | G5x8 (27.0G/s) | 19.1G / 11.8G | $0.467 | 37.8 | 15.4 / 22.3 | 522.5 | PASS (1) | **$0.294** |
