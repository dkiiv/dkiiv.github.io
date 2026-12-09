---
title: "Example: benchmark write-up (template)"
description: "Draft template for a benchmark note. Every value in this file is TBD. These are not measurements."
date: 2026-12-08
tags:
  - llm
  - benchmarks
  - homelab
draft: true
# cover: ./rack.jpg
# coverAlt: "Front of the rack, host second from the top."
---

> Template, not a result. This file is `draft: true`, so production builds omit it. Replace every `TBD` with a figure from a run you actually did. Do not publish a cell that still says `TBD`.

## Hardware

| Part | Value |
| --- | --- |
| Host | TBD |
| GPU | TBD |
| VRAM | TBD |
| Driver | TBD |
| OS | TBD |

## Serving stack

Runtime, build, quant format, and how the model was split. Swap the block below for the file you ran.

```yaml
# placeholder config — not a run
model: TBD
quant: TBD
tensor_parallel: TBD
max_model_len: TBD
gpu_memory_utilization: TBD
```

## Method

Prompt length, generation length, concurrency, warm-up, and what was thrown out. Specific enough to repeat.

```bash
# placeholder invocation — not a command that was run
echo "TBD"
```

```ini
# placeholder unit or container config
memory = TBD
```

## Results

No measured results in this template.

| Model | Quant | Batch | Prompt tokens | Output tokens | tok/s | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| TBD | TBD | TBD | TBD | TBD | TBD | placeholder |
| TBD | TBD | TBD | TBD | TBD | TBD | placeholder |

## What broke

The thing that looked fine in the README and was not fine on this box.

```python
# placeholder: one-off used to parse a log
print("TBD")
```

```dockerfile
# placeholder image — not a recipe that was run
FROM scratch
# TBD
```

## Photo

Put a picture next to this file and embed it as `![Front of the rack](./rack.jpg)`, or set `cover` and `coverAlt` in the frontmatter.

## Open questions

- TBD
