# Brewery List

Every brewery (and Kentucky Bourbon Trail distillery) Clayton and Ashley have visited, compared against the
[Brewers Association](https://www.brewersassociation.org/directories/breweries/) directory and the official
Bourbon Trail / Craft Tour lists.

| Site | Shows |
|---|---|
| https://brewery.claytondavis.dev | Clayton's list (toggle to Ashley), admin at `/admin` |
| https://ashley-brewery.claytondavis.dev | Ashley's list by default |
| https://bourbon.claytondavis.dev, https://bourbontrail.claytondavis.dev | Opens on the bourbon trail |

## How it works

```
Google Sheet (USA / Not USA / Bourbon Trail tabs) ──monthly + "Sync now"──► jobs Lambda ──► DynamoDB (visits)
BA directory JSON ──monthly──► jobs Lambda ──► DynamoDB (directory)                     │
Bourbon trail (agent web research) ──quarterly + "Rebuild"──► DynamoDB (catalog)        ▼
                                              SQS ─► match worker ─► AgentCore Runtime (Strands, Claude Sonnet 4.6
                                                                     on Bedrock, AgentCore web search, Amazon Location)
DynamoDB ──► snapshot JSON (S3 /data/*) ──► CloudFront ──► React site (public, no API)
Admin: Cognito (Google) ─► HTTP API (JWT) ─► admin Lambda (review queue, edits, first-visit dates, syncs)
```

* **The sheet is the source of truth** for *where* we've been (for now). A yellow cell on the USA tab = Ashley
  hasn't been. The app owns everything the sheet doesn't have: first-visit dates, notes, ratings, matches,
  locations. Nothing is ever deleted — removed rows are archived, delisted directory rows are flagged.
* **Matching**: a unique exact name match in the state's directory is accepted without a model. Everything else
  goes to the agent, which proposes a match or a location with confidence + reasoning + sources. High-confidence
  matches are applied; the rest land in the admin **Review** queue. Closed breweries keep their pin.
* **First-visit dates**: set in admin, or import Google Timeline exports (parsed in the browser — location history
  is never uploaded; only approved dates are saved).

## Development

```bash
uv venv -p 3.13 --python-preference only-managed .venv
uv pip install -p .venv -e '.[dev]' -r infra/requirements-agent.txt
.venv/bin/ruff check src tests scripts && .venv/bin/pytest -q
cd web && npm ci && npm run dev        # VITE_API_TARGET=https://brewery.claytondavis.dev to proxy /data + /api
```

## Deploy

Push to `master` → CodePipeline `brewery` → CloudFormation stack `brewery-prod` (account 143237551823, us-east-1).
Never `sam deploy` by hand. Bootstrap (once):

```bash
aws cloudformation deploy --stack-name brewery-pipeline --template-file infra/pipeline.yaml --capabilities CAPABILITY_IAM \
  --parameter-overrides ConnectionArn=arn:aws:codeconnections:us-east-1:143237551823:connection/21c1600b-6427-4105-b81b-6c6e387635b0 \
  --profile 143237551823_AWSAdministratorAccess --region us-east-1
```

SSM (`/brewery-app/…`): `sheet-id`, `api-key` (SecureString, Google Sheets API key), `alert_email`,
`web/admin_emails` (comma list), and for Google sign-in `web/google_client_id` + `google-oauth`
(`{"client_secret": "…"}`) — then set `GoogleEnabled` to `true` in `infra/stack-params.json`.
Domain aliases on the CloudFront distribution are also in `infra/stack-params.json`; DNS (Google Cloud DNS) is
managed by hand — CNAME each alias to the `SiteDistributionDomain` stack output.
