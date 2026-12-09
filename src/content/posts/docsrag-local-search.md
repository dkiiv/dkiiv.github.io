---
title: "local semantic search over my infra docs, hit@10 0.95"
description: "bge-m3 embeddings plus a local chat model behind MCP: hit@10 0.95 on the Hermes docs and 0.957 on my private runbooks, with cited answers in about three seconds."
date: 2026-11-24
tags:
  - llm
  - self-hosting
  - rag
draft: false
---

My AI agent kept answering questions about my own infrastructure from memory, and memory is where wrong answers come from. So I built a small search layer over my docs that runs entirely on local models: bge-m3 for embeddings, a mixture-of-experts chat model for answers, served to the agent over MCP. On the Hermes Agent docs it retrieves the right file at hit@10 0.95. On my private runbooks, hit@10 0.957. Answers cite the exact file and line ranges, and take about three seconds.

The code is public: [dkiiv/docs-rag-mcp](https://github.com/dkiiv/docs-rag-mcp). The Hermes-docs eval is reproducible from it. The runbook eval is not, because those questions describe my network.

## why

The agent answers questions about hosts, services and recovery steps. When it answers from training data or from a stale guess, it sounds confident and is wrong. I wanted it to search first, read the exact lines, and only then answer, with a citation for each claim and an explicit "not found" when the docs do not cover something.

The constraint was that nothing leaves my network. No hosted embedding API, no hosted chat API. Both models run on my own GPUs.

## how it works

- **Chunking.** Each markdown file is split at its headings. A long section is split again at blank lines, never inside a code block. Every chunk keeps its heading path (`Page > Section > Subsection`) and its line range, so a result points at an exact place in a file.
- **Index.** One SQLite file holds documents, chunks, float32 vectors and an FTS5 full-text index. Re-indexing skips files whose sha256 has not changed, re-embeds changed files, and drops deleted ones.
- **Search.** Three modes. `dense` is cosine similarity on bge-m3 vectors and finds paraphrases. `bm25` is SQLite FTS5 and finds exact tokens such as flag names, error strings and port numbers. `hybrid` (the default) fuses both rankings with reciprocal rank fusion, so neither score needs calibrating against the other. Vectors are scanned exactly with numpy. At ten thousand chunks that takes milliseconds, so there is no approximate index to tune.
- **Answers.** `ask` retrieves six sections, numbers them, and asks the chat model to answer only from them, cite each claim as `[n]`, and reply "The docs don't say." when they do not. The reply lists which files and lines the citations point to.
- **MCP.** One read-only server per corpus. Tools: `search_docs`, `read_doc`, `ask_docs`, `recent_changes`, `index_info`. `read_doc` and `recent_changes` only reach files that are in the index.

## what runs where

| Piece | Where |
| --- | --- |
| Embeddings | bge-m3 (FP16 GGUF) on llama.cpp, sharing one V100 with the chat model |
| Chat model | a mixture-of-experts model on three V100s, behind an OpenAI-compatible server |
| Search and index | CPU, in a separate container |

Two corpora are indexed:

| Corpus | Files | Chunks | Tokens embedded | Embed time |
| --- | ---: | ---: | ---: | ---: |
| Hermes Agent docs, `v0.22.5` tag | 455 | 10,709 | 2,714,261 | 172 s (~15,700 tok/s) |
| My homelab runbooks (private) | 31 | 334 | 117,040 | 8.0 s (~14,700 tok/s) |

Re-indexing the runbooks with nothing changed takes 0.08 s. A daily timer refreshes both.

## measured

Questions were machine-written: the chat model read one randomly chosen section per file (seed 7) and wrote a question the section answers. A result counts as a hit when it comes from the same file. Latency is one search call including embedding the query.

Hermes docs, 40 questions:

| Mode | Hit@1 | Hit@5 | Hit@10 | MRR@10 | p50 | p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| bm25 | 0.825 | 0.90 | 0.925 | 0.848 | 7.0 ms | 12.7 ms |
| dense | 0.75 | 0.80 | 0.80 | 0.775 | 13.4 ms | 18.6 ms |
| hybrid | 0.80 | 0.90 | 0.95 | 0.833 | 21.3 ms | 30.9 ms |

Runbooks, 23 questions:

| Mode | Hit@1 | Hit@5 | Hit@10 | MRR@10 | p50 | p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| bm25 | 0.652 | 0.87 | 0.87 | 0.732 | 1.2 ms | 1.5 ms |
| dense | 0.783 | 0.87 | 0.913 | 0.824 | 11.4 ms | 15.5 ms |
| hybrid | 0.783 | 0.913 | 0.957 | 0.837 | 12.4 ms | 14.4 ms |

How I read it:

- Hybrid is the most reliable mode at depth. It ties or beats both other modes at hit@5 and hit@10 on both corpora.
- It does not win hit@1. BM25 is ahead on the Hermes docs, and dense ties it on the runbooks.
- BM25's hit@1 lead is partly an artifact. The generated questions reuse the section's own words, which favors keyword matching. See caveats.
- The runbooks are smaller and harder. BM25 drops to 0.652 hit@1 there while dense and hybrid hold 0.783, so paraphrase matters more on that set.

For answers, `ask` uses hybrid retrieval with k=6. I ran it twice, once with the model's reasoning on and once with it off. There are also 6 questions per corpus that the docs do not answer, checked with grep; the right reply is "The docs don't say."

| | Hermes, reasoning on | Hermes, reasoning off | Runbooks, reasoning on | Runbooks, reasoning off |
| --- | ---: | ---: | ---: | ---: |
| Cited the source | 35/40 | 35/40 | 20/23 | 20/23 |
| Said "not found" on an answerable question | 2 | 2 | 1 | 0 |
| Empty answer (ran out of tokens while reasoning) | 1 | 0 | 0 | 0 |
| Unanswerable questions answered "not found" | 6/6 | 6/6 | 6/6 | 6/6 |
| Answer time, p50 / p95 | 3.6 s / 5.5 s | 2.6 s / 3.6 s | 3.8 s / 5.5 s | 3.1 s / 4.1 s |
| Decode speed reported by the server, median | 106 tok/s | 76 tok/s | 105 tok/s | 77 tok/s |
| Prompt size, median | 1,622 tokens | 1,586 tokens | 2,433 tokens | 2,397 tokens |

How I read it:

- With reasoning off, answers came back about a second faster at the same citation rate, and none came back empty. My connectors run with it off.
- The server reported a lower decode speed with reasoning off, but it generated about a third as many tokens, so answers still finished sooner.

## what broke

- **MCP reconcile race.** The first `hermes chat` right after editing the config ran before the gateway had registered the new MCP servers, which landed 38 s later. The agent saw no tools and answered from memory anyway. Wait for the reconcile line in the agent log, or re-ask.
- **llama.cpp embedding server.** bge-m3 needs `--embedding --pooling cls` and a physical batch at least as large as the context (`--ubatch-size 8192`). Otherwise inputs longer than the batch fail with HTTP 500.
- **Question generator.** It skips a section when the reply is not valid JSON. The Hermes set was made with a 400-token reply budget, and many replies ran out of room while the model was still reasoning, so those sections were skipped. The script now allows 1,000 tokens, which the runbook set used.

## caveats

- **The questions are machine-written.** They tend to reuse the section's words, which favors BM25. That probably explains BM25's hit@1 on the Hermes docs.
- **One right file.** A result from another page that says the same thing counts as a miss. In one Hermes miss the answer gave the right command but cited a different page.
- **Small sets.** One question is 2.5 points on the Hermes set and 4.3 on the runbooks.
- **Grounding, not correctness.** "Cited the source" checks where the answer came from. Nobody graded the answers by hand.
- The runbook questions stay private because they describe my network. The Hermes questions and negatives are in `eval/`, so those numbers can be reproduced.

## reproduce

The code, the eval harness, and the Hermes questions and negatives are in [dkiiv/docs-rag-mcp](https://github.com/dkiiv/docs-rag-mcp).

```bash
uv tool install git+https://github.com/dkiiv/docs-rag-mcp   # gives docsrag and docsrag-mcp

export DOCSRAG_DB=~/.local/share/docsrag/mydocs.sqlite
export DOCSRAG_EMBED_URL=http://localhost:8081/v1     # serves bge-m3 at /v1/embeddings
export DOCSRAG_LLM_URL=http://localhost:8080/v1       # any OpenAI-compatible chat server
export DOCSRAG_LLM_MODEL=my-model
export DOCSRAG_LLM_THINKING=off

docsrag index ~/notes --exclude 'drafts/*'       # run again any time; unchanged files are skipped
docsrag search "how do I restart the embedding server"
docsrag ask "which GPU does the embedding model run on?"
```

Checked end to end on 2026-11-24: asked through `hermes chat` which GPU the embedding server uses, the agent called `search_docs` twice (0.04 s, 0.02 s) and `ask_docs` once (3.9 s), and answered with the right card, its VRAM use, and the file and line ranges it came from.

## open

- Concurrency: how search and answers behave under parallel requests.
- A bigger runbook corpus: re-run the eval as the docs grow.
- A reranking pass on top of hybrid retrieval.
