# GPU Cost Benchmark: `muse-glimmer-1.5-m1`

Generated: `2027-01-01T04:44:00.018518+00:00` | Trials recorded: `37`

> **Primary cost metric (`M1 Compute $`):** `(m1_duration_seconds / 3600) * dph_base` — isolates steady-state GPU compute cost during Milestone 1 (full role pipeline: RFC, build, review, QA, Playwright, remediation), excluding one-time fixed network ingress and disk storage that amortize over full 8-milestone runs. Compute+Disk and All-In reference costs are also recorded below.

## Summary by GPU Tier

| GPU | Passed / Total | Machines | Mean $/hr (base) | Mean M1 (min) | Inf / Tooling | Mean Decode tok/s | **Mean M1 Cost ($)** | Median M1 Cost ($) | Range ($) | M1 + Disk ($) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **RTX 5090 32GB** | 3/3 | 3 | $0.525 | 20.2 | 42% / 58% | 294.8 | **$0.177** | $0.185 | $0.081–$0.263 | $0.188 |
| **2x RTX 5060 Ti 16GB** | 3/3 | 3 | $0.187 | 57.5 | 54% / 46% | 92.2 | **$0.179** | $0.184 | $0.138–$0.215 | $0.253 |
| **2x RTX 5070 12GB** | 3/3 | 3 | $0.306 | 32.8 | 53% / 47% | 131.1 | **$0.169** | $0.147 | $0.133–$0.226 | $0.178 |
| **2x RTX 5070 Ti 16GB** | 3/3 | 3 | $0.302 | 48.0 | 60% / 40% | 91.1 | **$0.240** | $0.216 | $0.192–$0.313 | $0.258 |
| **2x RTX 5080 16GB** | 2/2 | 2 | $0.467 | 39.3 | 37% / 63% | 189.7 | **$0.293** | $0.293 | $0.252–$0.335 | $0.338 |
| **RTX 6000D 84GB** | 2/3 | 3 | $1.140 | 27.1 | 36% / 64% | 291.3 | **$0.513** | $0.513 | $0.506–$0.520 | $0.532 |
| **RTX PRO 4000 24GB** | 3/3 | 3 | $0.224 | 37.5 | 51% / 49% | 128.2 | **$0.140** | $0.144 | $0.124–$0.153 | $0.170 |
| **RTX PRO 4000 SFF 24GB** | 2/2 | 2 | $0.397 | 51.8 | 77% / 23% | 68.6 | **$0.360** | $0.360 | $0.184–$0.536 | $0.425 |
| **RTX PRO 4500 32GB** | 3/3 | 3 | $0.356 | 23.7 | 45% / 55% | 180.9 | **$0.140** | $0.147 | $0.107–$0.165 | $0.162 |
| **RTX PRO 5000 48GB+** | 3/3 | 3 | $0.613 | 18.2 | 46% / 54% | 250.0 | **$0.186** | $0.198 | $0.156–$0.203 | $0.198 |
| **RTX PRO 6000 Max-Q 96GB** | 2/3 | 3 | $1.100 | 13.2 | 44% / 56% | 293.0 | **$0.241** | $0.241 | $0.192–$0.291 | $0.247 |
| **RTX PRO 6000 S 96GB** | 3/3 | 3 | $1.359 | 31.8 | 35% / 65% | 310.8 | **$0.723** | $0.825 | $0.410–$0.934 | $0.756 |
| **RTX PRO 6000 WS 96GB** | 3/3 | 3 | $1.329 | 24.1 | 28% / 72% | 351.3 | **$0.533** | $0.470 | $0.460–$0.669 | $0.542 |

## Cost Decomposition & Token-Normalized Efficiency (`600,000` output tokens)

> Normalizing to a fixed output token budget separates GPU cost-efficiency from stochastic LLM remediation-round variance (`writtenTokens`). `Norm M1 min = (ref_tokens / eff_inf_tps + mean_tooling_s) / 60`.

| GPU | Inf $ | Tool $ | Mean Tokens | Mean Rem | Eff Inf t/s | Decode t/s per $/hr | Inf M tok/$ | Norm M1 (min) | **Norm M1 $** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **RTX 5090 32GB** | $0.077 | $0.100 | 113k | 0.67 | 267.3 | 564 | 1.84M | 48.9 | **$0.428** |
| **2x RTX 5060 Ti 16GB** | $0.096 | $0.083 | 156k | 1.33 | 84.2 | 494 | 1.62M | 145.3 | **$0.452** |
| **2x RTX 5070 12GB** | $0.088 | $0.081 | 121k | 1.00 | 117.2 | 433 | 1.39M | 100.8 | **$0.514** |
| **2x RTX 5070 Ti 16GB** | $0.144 | $0.096 | 143k | 1.33 | 82.3 | 302 | 0.98M | 140.8 | **$0.709** |
| **2x RTX 5080 16GB** | $0.108 | $0.185 | 145k | 1.50 | 170.8 | 411 | 1.33M | 83.5 | **$0.649** |
| **RTX 6000D 84GB** | $0.186 | $0.327 | 148k | 1.50 | 251.9 | 256 | 0.80M | 57.0 | **$1.083** |
| **RTX PRO 4000 24GB** | $0.072 | $0.068 | 135k | 1.00 | 116.6 | 574 | 1.88M | 104.0 | **$0.388** |
| **RTX PRO 4000 SFF 24GB** | $0.283 | $0.076 | 155k | 1.50 | 63.1 | 194 | 0.64M | 169.9 | **$1.123** |
| **RTX PRO 4500 32GB** | $0.062 | $0.078 | 101k | 0.67 | 161.3 | 510 | 1.64M | 75.2 | **$0.446** |
| **RTX PRO 5000 48GB+** | $0.085 | $0.101 | 112k | 0.67 | 226.0 | 408 | 1.33M | 54.1 | **$0.553** |
| **RTX PRO 6000 Max-Q 96GB** | $0.100 | $0.141 | 86k | 0.50 | 262.2 | 267 | 0.86M | 45.9 | **$0.842** |
| **RTX PRO 6000 S 96GB** | $0.253 | $0.470 | 184k | 1.67 | 278.5 | 229 | 0.74M | 56.6 | **$1.281** |
| **RTX PRO 6000 WS 96GB** | $0.147 | $0.386 | 125k | 1.00 | 314.9 | 264 | 0.85M | 49.2 | **$1.089** |

## Break-Even $/hr Multipliers (Normalized M1 Time)

> Pick the **row** GPU over the **column** GPU when `dph_row <= dph_col * multiplier`.
> Example: run `python3 scripts/run-vast-cost-matrix.py advise --campaign muse-glimmer-1.5-m1 --live` to evaluate live Vast.ai prices.

| Target GPU | vs RTX 5090 32GB | vs 2x RTX 5060 Ti 16GB | vs 2x RTX 5070 12GB | vs 2x RTX 5070 Ti 16GB | vs 2x RTX 5080 16GB | vs RTX 6000D 84GB | vs RTX PRO 4000 24GB | vs RTX PRO 4000 SFF 24GB | vs RTX PRO 4500 32GB | vs RTX PRO 5000 48GB+ | vs RTX PRO 6000 Max-Q 96GB | vs RTX PRO 6000 S 96GB | vs RTX PRO 6000 WS 96GB |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **RTX 5090 32GB** | 1.00× | 2.97× | 2.06× | 2.88× | 1.71× | 1.16× | 2.13× | 3.47× | 1.54× | 1.11× | 0.94× | 1.16× | 1.00× |
| **2x RTX 5060 Ti 16GB** | 0.34× | 1.00× | 0.69× | 0.97× | 0.57× | 0.39× | 0.72× | 1.17× | 0.52× | 0.37× | 0.32× | 0.39× | 0.34× |
| **2x RTX 5070 12GB** | 0.49× | 1.44× | 1.00× | 1.40× | 0.83× | 0.56× | 1.03× | 1.69× | 0.75× | 0.54× | 0.46× | 0.56× | 0.49× |
| **2x RTX 5070 Ti 16GB** | 0.35× | 1.03× | 0.72× | 1.00× | 0.59× | 0.40× | 0.74× | 1.21× | 0.53× | 0.38× | 0.33× | 0.40× | 0.35× |
| **2x RTX 5080 16GB** | 0.59× | 1.74× | 1.21× | 1.69× | 1.00× | 0.68× | 1.25× | 2.04× | 0.90× | 0.65× | 0.55× | 0.68× | 0.59× |
| **RTX 6000D 84GB** | 0.86× | 2.55× | 1.77× | 2.47× | 1.47× | 1.00× | 1.83× | 2.98× | 1.32× | 0.95× | 0.81× | 0.99× | 0.86× |
| **RTX PRO 4000 24GB** | 0.47× | 1.40× | 0.97× | 1.35× | 0.80× | 0.55× | 1.00× | 1.63× | 0.72× | 0.52× | 0.44× | 0.54× | 0.47× |
| **RTX PRO 4000 SFF 24GB** | 0.29× | 0.86× | 0.59× | 0.83× | 0.49× | 0.34× | 0.61× | 1.00× | 0.44× | 0.32× | 0.27× | 0.33× | 0.29× |
| **RTX PRO 4500 32GB** | 0.65× | 1.93× | 1.34× | 1.87× | 1.11× | 0.76× | 1.38× | 2.26× | 1.00× | 0.72× | 0.61× | 0.75× | 0.65× |
| **RTX PRO 5000 48GB+** | 0.90× | 2.68× | 1.86× | 2.60× | 1.54× | 1.05× | 1.92× | 3.14× | 1.39× | 1.00× | 0.85× | 1.04× | 0.91× |
| **RTX PRO 6000 Max-Q 96GB** | 1.07× | 3.17× | 2.20× | 3.07× | 1.82× | 1.24× | 2.27× | 3.70× | 1.64× | 1.18× | 1.00× | 1.23× | 1.07× |
| **RTX PRO 6000 S 96GB** | 0.87× | 2.57× | 1.78× | 2.49× | 1.48× | 1.01× | 1.84× | 3.00× | 1.33× | 0.96× | 0.81× | 1.00× | 0.87× |
| **RTX PRO 6000 WS 96GB** | 1.00× | 2.96× | 2.05× | 2.86× | 1.70× | 1.16× | 2.12× | 3.46× | 1.53× | 1.10× | 0.93× | 1.15× | 1.00× |

## Per-Trial Hardware & Cost Breakdown

| Run | GPU | Machine | CPU (AVX-512) | Eff RAM / Platform | PCIe | Basalt VRAM/RAM | $/hr Base | M1 (min) | Inf / Tool (min) | Decode t/s | Gates (Rem) | **M1 Cost ($)** |
| :--- | :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `muse-glimmer-1.5-rtx5090-t1-v4-3b27ce2` | RTX 5090 32GB | 152645 | AMD EPYC 7V12 64-Core Proces (AVX2) | 121G / DDR4 (platform) | G4x16 (9.1G/s) | 16.3G / - | $0.507 | 21.9 | 5.4 / 16.5 | 369.0 | PASS (1) | **$0.185** |
| `muse-glimmer-1.5-rtx5090-t2-v4-3b27ce2` | RTX 5090 32GB | 11716 | AMD Ryzen 7 7700X 8-Core Pro (AVX-512) | 63G / DDR5 (AM5/sTR5) | G5x8 (27.5G/s) | 16.3G / - | $0.536 | 9.1 | 4.3 / 4.9 | 347.5 | PASS (0) | **$0.081** |
| `muse-glimmer-1.5-rtx5090-t3-v4-3b27ce2` | RTX 5090 32GB | 30121 | AMD EPYC 9554 64-Core Proces (AVX-512) | 45G / DDR5 (EPYC SP5) | G4x16 (27.0G/s) | 16.3G / - | $0.532 | 29.7 | 16.5 / 13.2 | 168.0 | PASS (1) | **$0.263** |
| `muse-glimmer-1.5-2xrtx5060ti-t1-v4-3b27ce2` | 2x RTX 5060 Ti 16GB | 105948 | AMD EPYC 7302P 16-Core Proce (AVX2) | 67G / DDR4 (platform) | G4x8 (13.8G/s) | 11.8G / - | $0.187 | 44.2 | 23.5 / 20.7 | 96.4 | PASS (1) | **$0.138** |
| `muse-glimmer-1.5-2xrtx5060ti-t2-v4-3b27ce2` | 2x RTX 5060 Ti 16GB | 55659 | AMD EPYC 7B12 64-Core Proces (AVX2) | 121G / DDR4 (platform) | G4x8 (13.5G/s) | 11.8G / - | $0.187 | 59.2 | 30.0 / 29.2 | 90.1 | PASS (1) | **$0.184** |
| `muse-glimmer-1.5-2xrtx5060ti-t3-v4-3b27ce2` | 2x RTX 5060 Ti 16GB | 157272 | Intel(R) Xeon(R) CPU E5-2696 (AVX2) | 45G / DDR4 (platform) | G3x8 (6.6G/s) | 11.8G / - | $0.187 | 69.2 | 39.4 / 29.7 | 90.0 | PASS (2) | **$0.215** |
| `muse-glimmer-1.5-2xrtx5070-t1-v4-3b27ce2` | 2x RTX 5070 12GB | 17968 | AMD Ryzen Threadripper PRO 3 (AVX2) | 85G / unknown | G4x16 (26.9G/s) | 8.2G / - | $0.277 | 31.8 | 19.9 / 11.9 | 124.7 | PASS (1) | **$0.147** |
| `muse-glimmer-1.5-2xrtx5070-t2-v4-3b27ce2` | 2x RTX 5070 12GB | 159863 | AMD EPYC 7453 28-Core Proces (AVX2) | 104G / DDR4 (platform) | G4x16 (26.5G/s) | 8.2G / - | $0.293 | 27.3 | 14.8 / 12.5 | 140.7 | PASS (1) | **$0.133** |
| `muse-glimmer-1.5-2xrtx5070-t3-v4-3b27ce2` | 2x RTX 5070 12GB | 39248 | Intel(R) Xeon(R) CPU E5-2673 (AVX2) | 242G / DDR4 (platform) | G3x16 (11.5G/s) | 8.2G / - | $0.347 | 39.2 | 17.2 / 22.0 | 127.8 | PASS (1) | **$0.226** |
| `muse-glimmer-1.5-2xrtx5070ti-t1-v4-3b27ce2` | 2x RTX 5070 Ti 16GB | 29600 | Intel(R) Xeon(R) CPU E5-2620 (AVX2) | 42G / DDR4 (platform) | G3x8 (6.6G/s) | 11.8G / - | $0.293 | 44.2 | 25.9 / 18.2 | 91.7 | PASS (1) | **$0.216** |
| `muse-glimmer-1.5-2xrtx5070ti-t2-v4-3b27ce2` | 2x RTX 5070 Ti 16GB | 28072 | Intel(R) Xeon(R) CPU E5-2680 (AVX2) | 42G / DDR4 (platform) | G3x8 (6.6G/s) | 11.8G / - | $0.293 | 64.0 | 37.8 / 26.3 | 94.4 | PASS (2) | **$0.313** |
| `muse-glimmer-1.5-2xrtx5070ti-t3-v4-3b27ce2` | 2x RTX 5070 Ti 16GB | 28852 | Intel(R) Xeon(R) CPU E5-2630 (AVX2) | 42G / DDR4 (platform) | G3x16 (13.1G/s) | 11.8G / - | $0.320 | 35.9 | 22.7 / 13.2 | 87.1 | PASS (1) | **$0.192** |
| `muse-glimmer-1.5-2xrtx5080-t1-v4-3b27ce2` | 2x RTX 5080 16GB | 161539 | AMD Ryzen Threadripper PRO 3 (AVX2) | 242G / unknown | G4x16 (25.5G/s) | 11.5G / - | $0.533 | 28.4 | 11.5 / 16.9 | 200.9 | PASS (1) | **$0.252** |
| `muse-glimmer-1.5-2xrtx5080-t3-v4-3b27ce2` | 2x RTX 5080 16GB | 161963 | AMD EPYC 7K62 48-Core Proces (AVX2) | 121G / DDR4 (platform) | G4x16 (26.4G/s) | 11.5G / - | $0.400 | 50.2 | 17.2 / 33.0 | 178.4 | PASS (2) | **$0.335** |
| `muse-glimmer-1.5-rtx6000d-t1-v4-3b27ce2` | RTX 6000D 84GB | 159589 | AMD EPYC 7402P 24-Core Proce (AVX2) | 214G / DDR4 (platform) | G4x16 (27.0G/s) | 16.3G / - | $1.080 | 28.9 | 10.5 / 18.4 | 285.0 | PASS (2) | **$0.520** |
| `muse-glimmer-1.5-rtx6000d-t2-v4-3b27ce2` | RTX 6000D 84GB | 151950 | AMD EPYC 9354 32-Core Proces (AVX-512) | 268G / DDR5 (EPYC SP5) | G5x16 (54.7G/s) | 16.3G / - | $1.200 | 25.3 | 9.2 / 16.1 | 297.7 | PASS (1) | **$0.506** |
| `muse-glimmer-1.5-rtx6000d-t3-v4-3b27ce2` | RTX 6000D 84GB | 149788 | AMD EPYC 9J14 96-Core Proces (AVX-512) | 256G / DDR5 (EPYC SP5) | G5x16 (54.4G/s) | 16.3G / - | $1.419 | 21.6 | 8.2 / 13.5 | 300.4 | FAIL (1) | **$0.512** |
| `muse-glimmer-1.5-rtxpro4000-t1-v4-3b27ce2` | RTX PRO 4000 24GB | 83874 | Intel(R) Xeon(R) Gold 5218 C (AVX-512) | 121G / unknown | G3x16 (13.1G/s) | 16.3G / - | $0.227 | 40.4 | 19.2 / 21.2 | 130.4 | PASS (1) | **$0.153** |
| `muse-glimmer-1.5-rtxpro4000-t2-v4-3b27ce2` | RTX PRO 4000 24GB | 141939 | AMD EPYC 7513 32-Core Proces (AVX2) | 85G / DDR4 (platform) | G4x16 (26.7G/s) | 16.3G / - | $0.231 | 37.2 | 20.0 / 17.2 | 127.1 | PASS (1) | **$0.144** |
| `muse-glimmer-1.5-rtxpro4000-t3-v4-3b27ce2` | RTX PRO 4000 24GB | 149918 | Intel(R) Xeon(R) CPU E5-2683 (AVX2) | 85G / DDR4 (platform) | G3x16 (12.3G/s) | 16.3G / - | $0.213 | 35.0 | 18.5 / 16.5 | 127.2 | PASS (1) | **$0.124** |
| `muse-glimmer-1.5-rtxpro4000sff-t1-v4-3b27ce2` | RTX PRO 4000 SFF 24GB | 162052 | AMD Ryzen 7 5700X 8-Core Pro (AVX2) | 60G / DDR4 (platform) | G4x8 (13.4G/s) | 16.3G / - | $0.247 | 44.8 | 33.5 / 11.3 | 61.2 | PASS (1) | **$0.184** |
| `muse-glimmer-1.5-rtxpro4000sff-t2-v4-3b27ce2` | RTX PRO 4000 SFF 24GB | 159921 | 13th Gen Intel(R) Core(TM) i (AVX2) | 60G / DDR4 (mobo) | G4x8 (12.3G/s) | 16.3G / - | $0.547 | 58.8 | 47.1 / 11.7 | 76.1 | PASS (2) | **$0.536** |
| `muse-glimmer-1.5-rtxpro4500-t1-v4-3b27ce2` | RTX PRO 4500 32GB | 33132 | AMD Ryzen 9 5950X 16-Core Pr (AVX2) | 60G / DDR4 (platform) | G4x16 (26.9G/s) | 16.3G / - | $0.360 | 27.4 | 12.2 / 15.2 | 182.1 | PASS (1) | **$0.165** |
| `muse-glimmer-1.5-rtxpro4500-t2-v4-3b27ce2` | RTX PRO 4500 32GB | 156594 | AMD Ryzen Threadripper PRO 3 (AVX2) | 342G / unknown | G4x16 (26.9G/s) | 16.3G / - | $0.373 | 17.2 | 9.2 / 8.0 | 181.7 | PASS (1) | **$0.107** |
| `muse-glimmer-1.5-rtxpro4500-t3-v4-3b27ce2` | RTX PRO 4500 32GB | 159313 | Intel(R) Xeon(R) CPU E5-2640 (AVX2) | 58G / DDR4 (platform) | G3x16 (13.1G/s) | 16.3G / - | $0.333 | 26.4 | 9.9 / 16.5 | 179.0 | PASS (0) | **$0.147** |
| `muse-glimmer-1.5-rtxpro5000-t1-v4-3b27ce2` | RTX PRO 5000 48GB+ | 36993 | AMD Ryzen 7 5800X 8-Core Pro (AVX2) | 49G / DDR4 (platform) | G4x16 (27.0G/s) | 16.3G / - | $0.627 | 19.5 | 8.6 / 10.9 | 256.2 | PASS (1) | **$0.203** |
| `muse-glimmer-1.5-rtxpro5000-t2-v4-3b27ce2` | RTX PRO 5000 48GB+ | 151609 | AMD EPYC 7532 32-Core Proces (AVX2) | 85G / DDR4 (platform) | G4x16 (27.0G/s) | 16.3G / - | $0.613 | 19.4 | 7.2 / 12.3 | 249.3 | PASS (0) | **$0.198** |
| `muse-glimmer-1.5-rtxpro5000-t3-v4-3b27ce2` | RTX PRO 5000 48GB+ | 149412 | AMD Ryzen Threadripper PRO 9 (AVX-512) | 181G / DDR5 (AM5/sTR5) | G5x16 (54.3G/s) | 16.3G / - | $0.600 | 15.6 | 9.1 / 6.5 | 244.5 | PASS (1) | **$0.156** |
| `muse-glimmer-1.5-rtxpro6000maxq-t1-v4-3b27ce2` | RTX PRO 6000 Max-Q 96GB | 150671 | AMD Ryzen 9 9950X 16-Core Pr (AVX-512) | 126G / DDR5 (AM5/sTR5) | G5x8 (27.5G/s) | 16.3G / - | $1.120 | 10.3 | 5.6 / 4.7 | 286.9 | PASS (0) | **$0.192** |
| `muse-glimmer-1.5-rtxpro6000maxq-t2-v4-3b27ce2` | RTX PRO 6000 Max-Q 96GB | 154685 | Xeon® Platinum 8280M  (?) | 96G / DDR4 (platform) | G3x16 (13.1G/s) | - | $1.053 | - | - | - | FAIL (-) | **-** |
| `muse-glimmer-1.5-rtxpro6000maxq-t3-v4-3b27ce2` | RTX PRO 6000 Max-Q 96GB | 113155 | AMD Ryzen Threadripper PRO 3 (AVX2) | 171G / DDR4 (platform) | G4x16 (26.6G/s) | 16.3G / - | $1.080 | 16.2 | 5.3 / 10.9 | 299.1 | PASS (1) | **$0.291** |
| `muse-glimmer-1.5-rtxpro6000s-t1-v4-3b27ce2` | RTX PRO 6000 S 96GB | 149100 | AMD EPYC 7542 32-Core Proces (AVX2) | 342G / DDR4 (platform) | G4x16 (27.0G/s) | 16.3G / - | $1.409 | 39.8 | 12.5 / 27.3 | 308.6 | PASS (2) | **$0.934** |
| `muse-glimmer-1.5-rtxpro6000s-t2-v4-3b27ce2` | RTX PRO 6000 S 96GB | 159256 | AMD EPYC 9754 128-Core Proce (AVX-512) | 256G / DDR5 (EPYC SP5) | G5x16 (54.4G/s) | 16.3G / - | $1.333 | 18.4 | 6.2 / 12.2 | 328.1 | PASS (1) | **$0.410** |
| `muse-glimmer-1.5-rtxpro6000s-t3-v4-3b27ce2` | RTX PRO 6000 S 96GB | 160333 | Intel(R) Xeon(R) 6530P (AVX-512) | 342G / DDR5 (Intel) | G5x16 (53.8G/s) | 16.3G / - | $1.333 | 37.1 | 14.8 / 22.4 | 295.8 | PASS (2) | **$0.825** |
| `muse-glimmer-1.5-rtxpro6000ws-t1-v4-3b27ce2` | RTX PRO 6000 WS 96GB | 150636 | AMD EPYC 9334 32-Core Proces (AVX-512) | 181G / DDR5 (EPYC SP5) | G5x16 (54.2G/s) | 16.3G / - | $1.320 | 21.4 | 7.8 / 13.6 | 328.4 | PASS (1) | **$0.470** |
| `muse-glimmer-1.5-rtxpro6000ws-t2-v4-3b27ce2` | RTX PRO 6000 WS 96GB | 160636 | AMD EPYC 7542 32-Core Proces (AVX2) | 212G / DDR4 (platform) | G4x16 (26.4G/s) | 16.3G / - | $1.333 | 20.7 | 5.5 / 15.2 | 373.6 | PASS (1) | **$0.460** |
| `muse-glimmer-1.5-rtxpro6000ws-t3-v4-3b27ce2` | RTX PRO 6000 WS 96GB | 160671 | AMD EPYC 7T83 64-Core Proces (AVX2) | 342G / DDR4 (platform) | G4x16 (26.9G/s) | 16.3G / - | $1.333 | 30.1 | 6.7 / 23.4 | 351.8 | PASS (1) | **$0.669** |
