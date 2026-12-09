# dkiiv.github.io

Personal notes. Homelab, local models, on-prem platform work, retro hardware.

Static [Astro](https://astro.build) site, deployed to GitHub Pages at <https://dkiiv.github.io>.

## Run locally

Node.js 22.23 or newer.

```bash
npm install
npm run dev
```

- `npm run dev` includes drafts, so the benchmark template is visible.
- `npm run build` omits anything with `draft: true`.
- `npm run preview` serves the production build.
- `npm run check` typechecks the project.

## Write a post

Add a Markdown or MDX file under `src/content/posts/`. The filename is the URL:

`src/content/posts/v100-batch.md` → <https://dkiiv.github.io/posts/v100-batch/>

Local URLs use that trailing slash (`astro dev` will not serve the page without it). GitHub Pages redirects the no-slash path to the directory.

```yaml
---
title: V100 batch size, measured
description: One sentence. Used on the index, in RSS, and when the link unfurls.
date: 2026-12-09
tags:
  - llm
  - benchmarks
draft: false
# cover: ./rack.jpg
# coverAlt: "Front of the rack, host second from the top."
---
```

| Field | Required | Notes |
| --- | --- | --- |
| `title` | yes | Page heading. Do not repeat it as a `#` in the body. |
| `description` | yes | Shown under the title, and used for RSS and social cards. |
| `date` | yes | `YYYY-MM-DD`. Sorted newest first. |
| `tags` | no | Lowercase. Each tag gets a page under `/tags/`. |
| `draft` | no | Defaults to `false`. `true` is dev-only. |
| `cover` | no | Path relative to the post file. Optimized at build. |
| `coverAlt` | no | Set this whenever you set `cover`. |

`draft: true` keeps the file on the dev server and drops it from the production HTML, sitemap, RSS feed, and tag index.

Copy [`src/content/posts/example-benchmark-writeup.md`](src/content/posts/example-benchmark-writeup.md) when starting a benchmark note. Every figure in that file is `TBD` on purpose. Replace them with numbers from a run you actually did before setting `draft: false`.

Use `##` for sections. Fenced code is highlighted with Shiki. Languages that come up often: `bash`, `yaml`, `ini` (`conf` and `cfg` too), `python`, `dockerfile`, plus `json`, `toml`, and `ts`. Tables scroll sideways on a narrow window. Put images next to the markdown file and embed them with a relative path.

MDX works the same way if a post needs a component. Plain Markdown is enough for notes.

## Deploy

Pushes to `main` run [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) (`withastro/action` and `actions/deploy-pages`). Commit `package-lock.json`; the action uses it to pick npm.

GitHub settings, once:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.** The workflow cannot publish until this is set.
2. Merge to `main`. The first successful run creates the `github-pages` environment.
3. The site is served at <https://dkiiv.github.io>. This repository is a user site, so there is no project base path.

`site` in `astro.config.mjs` is `https://dkiiv.github.io`. Change that if you add a custom domain, and set the domain in Pages as well.

## Layout

```
src/content/posts/     Markdown and MDX notes
src/pages/             routes, RSS, per-post Open Graph images
src/styles/global.css  the whole theme
.github/workflows/     GitHub Pages deploy
```

Type is Source Serif 4 and IBM Plex Mono (SIL Open Font License). Open Graph images use IBM Plex Sans, vendored with its license in `src/assets/fonts/`.
