# WA ESSB 5814 Sales Tax & B&O Triage

## Commands

- **Local dev:** `npx wrangler dev`
- **Validate rules:** `npm run validate`
- **Deploy:** `npx wrangler deploy`

## Monthly Update Runbook (<10 min)

1. **Automated check:** Every Monday, `.github/workflows/dor-watch.yml` diffs WA DOR ESSB 5814 hub links against `scripts/dor-snapshot.json` and opens a GitHub Issue if any link is added, removed, or renamed.
2. **Edit affected rules:** Review the changed WA DOR guidance, update the affected scenario(s) in `public/data/rules.json`, bump `meta.last_verified`, and update `scripts/dor-snapshot.json`.
3. **Validate & ship:** Run `npm run validate` and `npx wrangler deploy`.
