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

## Bugs & ideas (App Hub feedback)
When asked "any bugs to fix?", "what's on the list?" or similar: read this app's open items from DynamoDB
`apphub-feedback` in this app's own AWS account (us-east-1). Items: `pk` = `brewery`, `sk` = id (`FB-XXXXXX`), `text`,
`status` (open | done | wontfix), `source`, `context` (Slack thread messages, page), `files` (keys in
`s3://apphub-feedback-<account>/brewery/<id>/`). They come from the admin page footer's "Report a problem or idea" and App Hub. Use your AWS profile for this app's account (this repo is public: no account ids here). Bugs and ideas aren't split: decide when fixing.
- List open: `aws dynamodb query --table-name apphub-feedback --key-condition-expression "pk = :a" --filter-expression "#s = :o" --expression-attribute-names '{"#s":"status"}' --expression-attribute-values '{":a":{"S":"brewery"},":o":{"S":"open"}}' --profile "$AWS_PROFILE"`
- Files: `aws s3 cp s3://apphub-feedback-<account>/brewery/<id>/ . --recursive --profile "$AWS_PROFILE"`
- After the fix is pushed: `aws dynamodb update-item --table-name apphub-feedback --key '{"pk":{"S":"brewery"},"sk":{"S":"FB-XXXXXX"}}' --update-expression "SET #s = :d, note = :n, updated_at = :t" --expression-attribute-names '{"#s":"status"}' --expression-attribute-values '{":d":{"S":"done"},":n":{"S":"<commit sha>: <what changed>"},":t":{"S":"<ISO time>"}}' --profile "$AWS_PROFILE"`
  (`wontfix` + a note for ones you decide against). Everyone's list, across apps: https://hub.claytondavis.dev/feedback
