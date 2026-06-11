# Browser Scripts

Userscripts for browser automation and analysis.

## Scripts

| Script | Description |
|--------|-------------|
| [ollama-cloud-usage-cost-analyzer.user.js](./ollama-cloud-usage-cost-analyzer.user.js) | Adds cost, intelligence, and combined value analysis to the Ollama settings usage page with weekly and long-term tracking. |

## Installation (Tampermonkey)

1. Install [Tampermonkey](https://www.tampermonkey.net/) for your browser.
2. Click the raw script link:
   [ollama-cloud-usage-cost-analyzer.user.js](https://raw.githubusercontent.com/joshua-lehmann/browser-scripts/main/ollama-cloud-usage-cost-analyzer.user.js)
3. Tampermonkey will detect the userscript — click **Install**.
4. Visit [https://ollama.com/settings](https://ollama.com/settings) to use it.

## Updating

- New versions are published to this repo.
- Tampermonkey checks for updates automatically (via `@updateURL`).
- Manual check: Tampermonkey Dashboard → Utilities → Check for userscript updates.
- To trigger an update, bump `@version` in the script header and push to `main`.
