# brewery-list-app — Developer Guide

Brewery + bourbon trail visit tracker. AWS account `143237551823`, us-east-1. Read `README.md` first.
Sister projects with the same deploy shape: `~/Personal/cholesterol-app` (healthagent) — SAM + CodePipeline,
Python 3.13 Lambdas, Strands on AgentCore Runtime (direct code zip), React+Vite+TS SPA on S3/CloudFront, Cognito
Google login, SSM secrets.

## Layout
- `src/brewery/` — `sheet.py` (Sheets read/parse, yellow = Ashley not been), `visits.py` (upsert/archive/rename,
  app-owned fields), `directory.py` (BA import + candidate search), `bourbon.py` (trail catalog), `matching.py`
  (policy — code decides, the model only proposes), `snapshot.py` (public JSON in S3 /data), `syncs.py` (run records),
  `db.py` (single table + in-memory twin), `geo.py` (Amazon Location geocoding), `agentcore.py` (runtime invoke)
- `src/brewery/agent/` — AgentCore Runtime: `app.py` tasks `match`, `bourbon_catalog`; `web.py` search/fetch;
  prompts in `src/brewery/prompts/`
- `src/brewery/handlers/` — `jobs` (sync, ba_import, bourbon_rebuild), `match_worker` (SQS), `admin_api`,
  `web_auth` (pre-sign-up allowlist), `cognito_google` + `site_deployer` (custom resources)
- `web/` — brewery site (Home, States, State, Map, Nearby, Timeline, World, Search) + `/admin`; the bourbon(trail).
  hosts are a separate site in the same SPA (`BourbonLayout`, `pages/bourbon/`, own palette via `data-site`).
  Preview it locally with `?site=bourbon`.
- `infra/` — `template.yaml` (app), `pipeline.yaml`, `buildspec.yml`, `stack-params.json` (aliases, Google on/off)
- `scripts/migrate_legacy.py` — one-time seed from the 2023 tables

## Rules
- Never delete visits, directory rows or catalog rows: archive / delist with a timestamp.
- The sheet stays the source of truth for which places were visited until it's retired; the app owns dates, notes,
  ratings, matches, locations.
- Model IDs live in `settings.MODELS` (Sonnet 4.6 — 5.5 isn't enabled in this account).
- Coordinates come from the BA feed, the catalog or Amazon Location — never from the model.
- Public data is static snapshots; the admin API is the only API. Keep idle cost near zero (no always-on compute).
- Deploy: push to `master` → pipeline `brewery` → stack `brewery-prod`. Check: `ruff check src tests scripts && pytest -q`.
- AWS CLI: `--profile 143237551823_AWSAdministratorAccess --region us-east-1`. Git remote uses the `github.com-davis190` alias.
