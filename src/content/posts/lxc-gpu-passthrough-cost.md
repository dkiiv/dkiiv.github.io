---
title: "an LXC costs me 0.1% tok/s on a V100"
description: "Qwen4-35B-A3B, llama.cpp d264076, one V100 32GB: bare Proxmox host vs LXC. Decode 85.51 vs 85.41 tok/s. VM run failed, no number."
date: 2026-12-09
tags:
  - llm
  - benchmarks
  - self-hosting
  - proxmox
draft: false
# cover: ./nvtop-tg128.png
# coverAlt: "nvtop during the tg128 run."
---

llama.cpp decode on the same V100, same binary, same model: **85.51 ± 0.21 tok/s on the bare Proxmox host, 85.41 ± 0.19 tok/s inside an LXC.** That's −0.12%. Prefill at 4096 tokens is −0.09%. Five runs each. I could not get a VM number, see below.

People under my Proxmox GPU passthrough demo asked which layer costs how much. On this box the LXC cost is below what I can measure with five repetitions.

## setup

| Part | Value |
| --- | --- |
| Host | Proxmox, kernel 6.14.11-9-pve, 2× Xeon E5-2630L v2 (24 logical CPUs) |
| GPU | Tesla V100-PCIE-32GB, NUMA node 1, one card only |
| Driver | 580.178.04 proprietary, same on host and in the LXC (LXC gets it through a host mount) |
| Power / clocks | 200 W limit (default 250), SM up to 1380 MHz, memory clock 1053 MHz |
| Storage | PERC H730 RAID, rotational, LVM thin pool. No NVMe in this machine |
| llama.cpp | mainline `d264076` (`d2640767401fd480bd939b18209b460b57a648a4`), CUDA 12.4, `sm_70`, gcc-13 |
| Model | Qwen4-35B-A3B `UD-Q4_K_XL`, two GGUF shards, 36,228,357,632 bytes total, same sha256 on host and in the LXC |

Memory clock note: `nvidia-smi` lists max memory clock as 877 MHz on this card and it's running at 1053. That's my standing lab setting, not stock. Same in every run here.

I used the mainline build because my older Unsloth-fork build (`ca1426903`) can't load the file: `unknown pre-tokenizer type: 'qwen4'`.

The model has a big n-gram embedding table (the "engram"). I keep it on the CPU side with `-ot per_layer_token_embd=CPU -lm mmap -lzm on`. llama-bench reports 56.4B params for the file. About 23.9 GB of VRAM was in use during the run.

## making host and LXC actually comparable

The host is Debian 13 and the container is Ubuntu 26.04. The container binary needs `GLIBC_2.43`, which the host doesn't have. Rebuilding on the host would have changed the binary, so instead I packaged one runtime tarball (llama.cpp build, CUDA 12.4 libs, R580 userspace, the container's glibc and dynamic loader) and ran it through the same bundled loader in both places. That means the test measures the container boundary, not "whatever my distro ships".

Other pins, all identical in both arms:

- `CUDA_DEVICE_ORDER=PCI_BUS_ID`, `CUDA_VISIBLE_DEVICES=3`. Without PCI ordering, CUDA's fastest-first order can put this card first.
- `numactl --cpunodebind=1 --membind=1` and `taskset -c 6-11`, `-t 6`. Those are the six physical cores on the GPU's NUMA node.
- 30 s cooldown before each run, flash attention on, warmup left on, `-r 5`.

## commands

Host arm, from `run-bench-gpu3.sh`:

```bash
export CUDA_DEVICE_ORDER=PCI_BUS_ID CUDA_VISIBLE_DEVICES=3
numactl --cpunodebind=1 --membind=1 taskset -c 6-11 \
  "$LLAMA_BIN/ld-linux-x86-64.so.2" --library-path "$LLAMA_BIN" "$LLAMA_BIN/llama-bench" \
  -m Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf \
  -ngl 99 -t 6 -fa on -lm mmap -lzm on -ot per_layer_token_embd=CPU \
  -p 512,4096 -n 128 -r 5 -o json
```

The wrapper also writes env, `nvidia-smi` before/after, a 1 s `nvidia-smi dmon -s pucvmt` log, and model/binary sha256s. LXC arm is the same script with `ENV_NAME=lxc`:

```bash
ENV_NAME=lxc LLAMA_BIN=/opt/bench/runtime \
MODEL_DIR=/opt/models/qwen4-35b-a3b OUTROOT=/opt/bench/results \
bash run-bench-gpu3.sh
# paths are generic stand-ins for the real locations
```

Build:

```bash
cmake -S "$SRC" -B "$BUILD" -DCMAKE_BUILD_TYPE=Release -DGGML_CUDA=ON \
  -DCMAKE_CUDA_ARCHITECTURES=70 -DCMAKE_CUDA_COMPILER=/usr/bin/nvcc \
  -DCMAKE_C_COMPILER=/usr/bin/gcc-13 -DCMAKE_CXX_COMPILER=/usr/bin/g++-13 \
  -DCMAKE_CUDA_HOST_COMPILER=/usr/bin/g++-13
cmake --build "$BUILD" --config Release --target llama-bench llama-server
```

CUDA 12.4 rejects GCC 15, hence gcc-13. llama-bench timings exclude tokenization and sampling.

## results

Mean ± stddev of 5 repetitions, tok/s. Deltas are mine, computed from the per-run samples in the raw CSV.

| Layer | pp512 | pp4096 | tg128 |
| --- | ---: | ---: | ---: |
| host | 2214.03 ± 31.29 | 1978.96 ± 0.79 | 85.51 ± 0.21 |
| host, repeat | 2219.61 ± 25.49 | 1978.82 ± 1.77 | 84.99 ± 0.54 |
| LXC | 2197.98 ± 32.38 | 1977.16 ± 1.25 | 85.41 ± 0.19 |
| VM | no result | no result | no result |

| Delta | pp512 | pp4096 | tg128 |
| --- | ---: | ---: | ---: |
| LXC vs host | −0.73% (−16.1 tok/s) | −0.09% (−1.8) | −0.12% (−0.11) |
| host repeat vs host | +0.25% | −0.01% | −0.61% |
| LXC vs host repeat | −0.97% | −0.08% | +0.49% |

How I read it:

- **pp512:** the LXC mean is 16 tok/s lower, but the stddev is about 31. In all three runs the first repetition is the slow one (2161.64 host, 2140.32 LXC, 2175.58 repeat). Dropping it, LXC is −0.66% vs host and the spread collapses to 3.7 to 12.7. I'd still call that noise-level. I haven't tested whether the first-rep dip is a warmup effect.
- **pp4096:** the tightest numbers. LXC is 1.8 tok/s lower, about −0.09%. The host repeat matches the host to 0.01%, so there may be a real ~0.1% LXC cost here. A Welch t-test on 5 vs 5 gives t ≈ −2.7. I wouldn't put weight on it with n=5.
- **tg128:** the LXC sits between the two host runs once you take the repeat into account (host 85.51, host repeat 84.99, LXC 85.41). Whether the LXC is 0.1% slower or 0.5% faster depends on which host run you call the baseline.

So the honest summary is "no layer cost I can resolve, and any cost is well under 1%".

## the host repeat

I ran the host a second time 13 minutes later to see how much the number moves on its own. Prefill matched. Decode dropped 0.52 tok/s (−0.61%), more than the first run's stddev of 0.21. One of the five samples, 84.12, is an outlier (the other four are 84.99 to 85.55). Without it the mean is 85.20.

It started 7 °C warmer (39 vs 32 °C) and peaked at 48 vs 47 °C. No thermal-violation samples in either. Run-to-run drift on this box is therefore about 0.6% at tg128, bigger than the host-vs-LXC gap.

## telemetry

From the dmon logs, 33 one-second samples per run. The window includes about 11 s of model load at the start, so the means below are diluted.

| Run | Power mean / max | GPU temp max | SM clock max | Mem clock | Thermal violations |
| --- | --- | --- | --- | --- | --- |
| host | 111.9 / 200 W | 47 °C | 1380 MHz | 1053 | 0 |
| LXC | 114.5 / 201 W | 47 °C | 1380 MHz | 1053 | 0 |
| host repeat | 111.7 / 202 W | 48 °C | 1380 MHz | 1053 | 0 |

During prefill the card draws 160 to 200 W and touches its 200 W cap. During decode it draws mostly 120 to 125 W. SM utilization is mostly 94 to 100% in both phases.

## what surprised me

- The run-to-run noise on the host (0.6% on decode) is larger than the layer effect.
- The first host launch failed on a missing `GLIBC_2.43`, not on anything GPU related. Getting an identical userspace on both sides was most of the setup work.
- `nvidia-smi` inside the LXC reports persistence mode `Disabled` for the same card the host reports `Enabled`. I didn't touch it. It didn't visibly matter, but I only have the one arm with it in that state.

## what I did not get: the VM

I built a throwaway Ubuntu 26.04 VM (q35, 6 vCPUs pinned to host cores 6-11, 16 GiB RAM bound to NUMA node 1) and passed the V100 through with `hostpci0`. Releasing the card meant stopping my three production inference lanes for the window, because their processes hold the NVIDIA device nodes open. The card bound to `vfio-pci` and the VM booted. The guest R580 driver then crashed during init:

```
NVRM: GPU 0000:01:00.0: Failed to enable MSI; falling back to PCIe virtual-wire interrupts.
Oops: general protection fault ... nv_init_msi / nv_open_device / __setup_irq
```

No benchmark rows came out of it. I restored the card to the host driver and checked all four service endpoints before calling it done. I have a candidate fix (`NVreg_EnableMSI=0` in the guest) but did not run it. So **I have no VM number, and the title is not a claim about VMs.**

## caveats

- n=5 per arm, one GPU, one box, one model, one quant. One host repeat, no LXC repeat.
- The runs are single-stream with a short context: pp512, pp4096, tg128 starting from an empty cache. No long-context, no KV-cache quantization, no concurrent requests. The `llama-server` 1/2/4 concurrency test was skipped.
- The three other GPUs in the machine were serving production the whole time. I only touched GPU 3, but I didn't measure load on the other lanes, PCIe, or the CPU during the runs.
- Host and LXC start temperatures differed (32 °C vs 38 °C). Both peaked at 47 °C with no thermal throttling flagged.
- Host and LXC share one rotational RAID pool, so there's no disk difference between them, but also this isn't the NVMe setup the engram design assumes. I didn't measure disk I/O on the engram table.
- The binary runs through a bundled glibc and loader in both places. A stock install on the host could differ.
- This is Q4_K_XL of one model. It's not my production serving stack, which uses a different runtime and format.
- The memory clock is raised from stock (1053 vs 877 MHz listed max), which probably helps decode.

## reproduce

The llama-bench CSV and markdown for each arm, plus an environment and telemetry summary (GPU, driver, CUDA, llama.cpp commit, model hashes, flags, power limit, temps, clocks, power stats), are at [dkiiv.github.io/data/proxmox-layer-benchmark](https://dkiiv.github.io/data/proxmox-layer-benchmark/) ([repo](https://github.com/dkiiv/dkiiv.github.io/tree/main/public/data/proxmox-layer-benchmark)).

To repeat it on your own box:

1. Build mainline llama.cpp at `d264076` with CUDA 12.x and `-DCMAKE_CUDA_ARCHITECTURES=70`.
2. Use the same GGUF, the same bundled runtime and loader, and the same flags in every arm (see commands above). Pin CPU affinity and NUMA to the GPU's node.
3. Run host, then LXC, then host again for drift, with a short cooldown before each run.
4. Compare `avg_ts` per test and look at the per-repetition `samples_ts`.

Pin the test GPU with `CUDA_DEVICE_ORDER=PCI_BUS_ID` and an explicit `CUDA_VISIBLE_DEVICES`, and don't touch cards that are serving something else.

## open

- VM arm with `NVreg_EnableMSI=0`.
- More repetitions on the LXC to see if the pp4096 gap is real.
- Concurrency (1/2/4 parallel requests) and 32K+ context, where a container's memory handling would be more likely to show up.
- Same test on a model without the engram table, to take the CPU-side table out of the picture.
