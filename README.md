# RentRecon AI

Rent reconciliation for a synthetic Hyderabad portfolio in December 2026. Tenants pay by UPI, bank transfer, and Razorpay-style references. The app matches those payments to the rent ledger, holds anything ambiguous for a person, and drafts the tenant message.

The model never calculates a balance and never inserts a ledger row. `applyCredit` is the only write. It runs in an immediate SQLite transaction and uses the UTR as an idempotency key, so a second confirm does nothing.

## Run

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). The database file is `data/rentrecon.db` and is created on first launch.

```bash
pnpm test          # ledger guards and the fixture suite
pnpm eval          # the same suite, which is what the Evaluations page runs
pnpm eval:live     # one live Bedrock investigation, refuses to run without a key
pnpm db:seed       # rebuild the demo portfolio
```

Copy `.env.example` to `.env.local` when you want live investigations and message rewrites:

```bash
BEDROCK_API_KEY=
BEDROCK_BASE_URL=https://bedrock-mantle.ap-south-1.api.aws/v1
BEDROCK_MODEL=openai.gpt-oss-120b
BEDROCK_PROJECT_ID=default
AWS_REGION=ap-south-1
```

Live calls go to the Bedrock Mantle chat API. `BEDROCK_API_KEY` is sent as a bearer token, `BEDROCK_MODEL` selects the model, and `BEDROCK_PROJECT_ID` is sent as `OpenAI-Project`. `BEDROCK_BASE_URL` wins over `AWS_REGION`. A rejected model id is traced and the payment stays uncredited.

## What is allowed to call the model

| Work | Who does it |
| --- | --- |
| Outstanding rent, duplicate UTRs, verified references, late fees, ledger writes | Code and SQL |
| Messy payer names, surname collisions, identical open amounts | Bedrock, read-only tools, then a person |
| Lease clauses | Extracted once, validated, then loaded by tenant and clause type |
| English, Hindi, and Hinglish wording | Bedrock, with a template if the call fails or invents an amount |

Read tools are `getOutstanding`, `searchTenantsByName`, `getLeaseClauses`, and `listCandidatesByAmount`. The model finishes by calling `submitRecommendation`. There is no write tool. Lease clauses that look like instructions are stored and are not returned to the model.

## Pages

- Overview: expected rent, reconciled total, unmatched payments, blocked duplicates.
- Transactions: CSV import. A sample file is at `/sample-statement.csv`.
- Review: evidence, confirm, reject. Confirm is closed until a tenant is named.
- Messages: confirmation, partial reminder, and unknown-sender drafts.
- Evaluations: precision, recall, incorrect credits, duplicate prevention, human review, tool accuracy, latency, and estimated cost.

## Moving the ledger to Postgres

The money rules do not depend on SQLite. Keep a unique constraint on the UTR, and keep the credit in one transaction: lock the charge, insert the ledger row, reduce the outstanding balance, and treat a unique violation as "already credited." Clause retrieval stays a query by tenant and clause type. Embeddings are unnecessary for a few hundred short leases.
