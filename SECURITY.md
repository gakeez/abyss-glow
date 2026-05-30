# Security Policy

## Reporting a Vulnerability

Please do not open a public issue for a suspected vulnerability.

Email the maintainer with:

- a short description of the issue
- affected files or routes
- reproduction steps
- expected impact

Do not include real user transcripts, API keys, OAuth secrets, service account keys, or production database exports in reports.

## Secrets

Never commit:

- `GEMINI_API_KEY`
- `AUTH_SECRET`
- OAuth client secrets
- Google service account private keys
- Cloudflare API tokens
- production D1 database identifiers if they are sensitive in your environment

Use `.env.local` for local development and Wrangler secrets for deployed environments.

