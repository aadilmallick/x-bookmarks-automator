# OpenAEO — provenance

This folder is a vendored copy of the skill from
[wespreadjam/openaeo](https://github.com/wespreadjam/openaeo), MIT licensed (see
`LICENSE` next to this file).

| | |
|---|---|
| Upstream commit | `c2ceed6613c58da37aea4b5e1e4df97f8fb3d659` (2026-12-01) |
| Vendored | 2026-12-07 |
| Contents | `SKILL.md`, `references/`, `scripts/`, the full upstream `knowledge/` base |

## Why it is vendored and not a dependency

The skill is prose plus three standard-library Python scripts. There is nothing to
install, nothing to keep in `package.json`, and it must work when the agent host
has no network. Vendoring keeps a reviewed snapshot in the repo, which matters
more here than automatic updates: the skill tells an agent how to audit the live
site and what to write into `aeo/`.

## What it does

A one-pass AI-search (AEO) audit: build 20-30 buyer questions, collect answers per
engine, score mentions vs citations vs recommendations, check the site with
`scripts/site_check.py`, and write a ranked fix list to `aeo/report.md`.

## Running it

```bash
# technical site checks only (Python 3, no dependencies)
python3 -I .agents/skills/openaeo/scripts/site_check.py x-bookmarks-automator.vercel.app --crawl 40

# the scripts' own tests
python3 -I .agents/skills/openaeo/scripts/tests/test_scripts.py
```

`aeo/` is gitignored: the audit output contains sampled AI answers and belongs to
whoever ran it, not to the repo.

## Updating

```bash
git clone --depth 1 https://github.com/wespreadjam/openaeo /tmp/openaeo
rsync -a --delete /tmp/openaeo/skills/openaeo/ .agents/skills/openaeo/
cp -R /tmp/openaeo/knowledge .agents/skills/openaeo/knowledge
cp /tmp/openaeo/LICENSE .agents/skills/openaeo/LICENSE
```

The site fixes this audit drove are recorded in `DOCS/codebase/seo.md`.
