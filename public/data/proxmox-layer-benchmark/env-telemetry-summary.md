# environment and telemetry summary

Sanitized summary of the three measured arms: host, host repeat, LXC. One physical GPU (nvidia-smi index 3) in every arm. No VM result exists.

## software and hardware

| Item | Value |
| --- | --- |
| GPU | Tesla V100-PCIE-32GB (32 GiB, compute capability 7.0), NUMA node 1 |
| NVIDIA driver | 580.178.04, proprietary, same on host and in the LXC |
| CUDA toolkit used to build | 12.4 (`cuda_12.4.r12.4/compiler.34097967_4`), target `sm_70`, gcc/g++-13 |
| llama.cpp | mainline commit `d264076` (`d2640767401fd480bd939b18209b460b57a648a4`), version `1.1.1-dev` (build 1) |
| Host kernel | 6.14.11-9-pve |
| CPU | 2x Intel Xeon E5-2630L v2 @ 2.40 GHz, 6 cores / 12 threads per socket, 24 logical CPUs, 2 NUMA nodes |
| Model | Qwen4-35B-A3B `UD-Q4_K_XL`, two GGUF shards (24,719,106,144 + 11,520,258,240 bytes = 36,228,357,632 bytes) |
| llama-bench model_type / n_params | `qwen4exp 35B.A3B Q4_K - Medium` / 56,376,690,560 |
| Backing storage | PERC H730 RAID, rotational, LVM thin pool. No NVMe |

## hashes (to show both arms used the same files)

| File | sha256 |
| --- | --- |
| llama-bench | `c062d66b62cbb2bd67137e0fb439335068832abfe3a69f2ff3c62782f6e839e5` |
| libggml-cuda.so | `266b9099206ccaddd44e3a05144a6f327504260a5f0c623cc9276e4ce753e09b` |
| GGUF shard 1 of 2 | `c70ce391c1a6bb464837e52c5c5648292cb48b7ab38fb01b2238ed0676b97cb8` |
| GGUF shard 2 of 2 | `419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4` |

The runtime manifest (llama.cpp build, CUDA 12.4 runtime libraries, R580 userspace, bundled glibc and dynamic loader) has the same file hashes in the host and LXC arms.

## benchmark flags

```
-p 512,4096 -n 128 -r 5 -ngl 99 -t 6 -fa on -lm mmap -lzm on -ot per_layer_token_embd=CPU
CUDA_DEVICE_ORDER=PCI_BUS_ID CUDA_VISIBLE_DEVICES=3
numactl --cpunodebind=1 --membind=1 taskset -c 6-11
```

30 s cooldown before each run. Output: JSON, converted to the CSV and markdown in each arm folder. Values recorded by llama-bench: `n_batch=2048`, `n_ubatch=512`, `flash_attn=1`, `n_gpu_layers=99`, `load_mode=mmap`, `lazy_mode=on`, `tensor_buft_overrides=per_layer_token_embd=CPU`.

## GPU state before each run

| Run | Persistence mode (as reported in that environment) | Power limit | Memory used | GPU temp | SM clock | Memory clock |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| host | Enabled | 200 W | 4 MiB | 32 °C | 135 MHz | 1053 MHz |
| host repeat | Enabled | 200 W | 4 MiB | 39 °C | 135 MHz | 1053 MHz |
| LXC | Disabled (host reports Enabled for the same card) | 200 W | 4 MiB | 38 °C | 135 MHz | 1053 MHz |

Default power limit is 250 W (valid range 100-250 W). `nvidia-smi` lists max memory clock 877 MHz; the card runs at 1053 MHz, a standing lab setting.

## telemetry during each run

From 1 s `nvidia-smi dmon -s pucvmt` logs, 33 samples per run. The window starts before the model is loaded, so means are diluted by about 11 s of idle/load.

| Run | Power min / mean / max (W) | GPU temp min / max (°C) | SM clock max (MHz) | Memory clock (MHz) | Thermal violations | Power-violation max |
| --- | --- | --- | --- | --- | ---: | ---: |
| host | 23 / 111.88 / 200 | 31 / 47 | 1380 | 1053 | 0 | 1% |
| host repeat | 23 / 111.67 / 202 | 32 / 48 | 1380 | 1053 | 0 | 100% |
| LXC | 24 / 114.45 / 201 | 31 / 47 | 1380 | 1053 | 0 | 0% |

The host repeat's 100% power-violation sample is in the idle ramp before the model loaded, not inside the benchmark itself. No thermal throttling was flagged in any run. Peak VRAM in use was 23,882 MiB in every run.

## VM arm

Attempted, no result. The GPU was bound to `vfio-pci` and the test VM booted, then the guest R580 driver crashed in `nv_init_msi` ("Failed to enable MSI") before any benchmark row. A proposed `NVreg_EnableMSI=0` follow-up was not run.
