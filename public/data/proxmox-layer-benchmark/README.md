# Proxmox layer benchmark data (host vs LXC, one V100 32GB)

Raw numbers behind the blog post "an LXC costs me 0.1% tok/s on a V100".

| Path | Contents |
| --- | --- |
| `host/llama-bench.{csv,md}` | bare Proxmox host, pp512 / pp4096 / tg128, 5 repetitions |
| `host-repeat/llama-bench.{csv,md}` | second host run, 13 minutes later, drift check |
| `lxc/llama-bench.{csv,md}` | same benchmark inside an LXC |
| `env-telemetry-summary.md` | GPU, driver, CUDA, llama.cpp commit, model, flags, power limit, temps, clocks, power stats |

CSV columns are llama-bench's own. `samples_ts` holds the five per-repetition tok/s values.

There is no VM result: the VM arm failed during guest driver initialization.

This is a sanitized copy. Hostnames, filesystem paths, container and VM identifiers, GPU UUIDs, PCI bus IDs, and timestamps were removed; numbers are unchanged. In the CSV the `model_filename` column is the file name only.
