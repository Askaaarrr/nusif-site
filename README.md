# NUSIF website

Static site for GitHub Pages. No build step. Dollar amounts never reach the public repo.

- `index.html`, `assets/` : the page.
- `data/portfolio.json`, `data/nav_index.csv` : public output, weights, prices, returns and a fund index (100 = 1 Nov 2026). Written every weekday at 22:30 UTC by `.github/workflows/update-prices.yml`.
- Holdings with quantities, cash and base NAV live only in the repo secret `HOLDINGS_JSON` (Settings > Secrets and variables > Actions). Locally: `private/holdings.json` (gitignored). After every trade update qty, cost and cash there and paste the new JSON into the secret.
- Solidcore (AIX) is not on Yahoo: update `manual_price` in the holdings JSON.
- `data/site.json` : board, departments, research cards. `research/` : PDFs.

Publish: Settings > Pages > Deploy from branch `main` / root. Settings > Actions > General > Workflow permissions: Read and write.
