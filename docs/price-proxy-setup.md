# Set up the free price proxy (about 5 minutes, mostly automatic)

Crypto prices work without this. NSE stocks, indices and US stocks need it,
because browsers are not allowed to read Yahoo Finance or NSE directly.
The proxy is a tiny Cloudflare Worker (`worker/price-proxy.js`) that fetches the price
and hands it to the site. Cloudflare's free plan allows 100,000 requests a day.

A GitHub Action (`.github/workflows/deploy-price-proxy.yml`) does the deploying,
creates your `workers.dev` address if you have none, checks the worker answers, and
saves its URL into the site. You only do these four steps:

1. **Make a Cloudflare account.** Go to https://dash.cloudflare.com/sign-up, sign up with
   email and password (no card), and click the link in the verification email.
2. **Make an API token.** Open https://dash.cloudflare.com/profile/api-tokens →
   **Create Token** → next to **Edit Cloudflare Workers**, click **Use template** →
   under **Account Resources** pick your account, under **Zone Resources** pick **All zones** →
   **Continue to summary** → **Create Token** → **Copy**.
   (Cloudflare shows the token only once. If you lose it, just make another.)
3. **Give it to GitHub.** Open
   https://github.com/utkarshup49/MarketPalace/settings/secrets/actions/new →
   Name: `CLOUDFLARE_API_TOKEN` → Secret: paste the token → **Add secret**.
4. **Run the deploy.** Open
   https://github.com/utkarshup49/MarketPalace/actions/workflows/deploy-price-proxy.yml →
   **Run workflow** → **Run workflow**. Wait for the green tick (about 2 minutes).

That's it. The site picks up the proxy by itself after GitHub Pages rebuilds (about a
minute). Check it under **Trade → Prices and backup → Test it**.

## If something goes wrong
- The run's red error message says what to fix. The common ones:
  - "Add the repository secret CLOUDFLARE_API_TOKEN first": step 3 was skipped or the name is misspelled.
  - "The token cannot see any Cloudflare account": make the token again from the **Edit Cloudflare Workers** template.
  - "The token sees N accounts": add a second secret `CLOUDFLARE_ACCOUNT_ID` (Cloudflare dashboard → Account home → the ⋯ next to your account → Copy account ID).
- A brand-new `workers.dev` address can take a few minutes to answer. Wait and press **Test it** again.

## Notes
- Later changes to `worker/` deploy automatically when they reach `main`.
- The worker only answers the MarketPractice site (`utkarshup49.github.io`) and localhost.
  If the site ever moves, add the new address to `ALLOWED_ORIGINS` at the top of the worker.
- To use a different worker, paste its URL under Trade → Prices and backup. Your URL wins over the deployed one.
- Yahoo prices for NSE are usually a few minutes behind; US prices are 15 minutes behind.
- NSE futures and options come from NSE's own website, which often blocks Cloudflare. If the order screen says
  "NSE did not answer", type the price from your broker app. Everything else keeps working.
