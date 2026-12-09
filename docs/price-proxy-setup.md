# Set up the free price proxy (about 5 minutes)

Crypto prices work without this. NSE stocks, indices and US stocks need it,
because browsers are not allowed to read Yahoo Finance or NSE directly.
The proxy is a tiny Cloudflare Worker that fetches the price and hands it to
the site. Cloudflare's free plan allows 100,000 requests a day, far more than you need.

1. Go to https://dash.cloudflare.com/sign-up and create a free account (email and password; no card needed). Verify your email.
2. In the left menu, open **Compute (Workers)** → **Workers & Pages**. (On older layouts it is just **Workers & Pages**.)
3. Click **Create** (or **Create application**), then **Start with Hello World!** (or **Create Worker**).
4. Name it `mp-prices` and click **Deploy**. Cloudflare shows a URL like
   `https://mp-prices.<your-subdomain>.workers.dev`. Copy it.
5. Click **Edit code**. Select everything in the editor and delete it.
6. Open [`worker/price-proxy.js`](../worker/price-proxy.js) in this repo, click **Raw** (or the copy button), copy the whole file and paste it into the editor.
7. Click **Deploy** (top right), and confirm.
8. Check it: open `https://mp-prices.<your-subdomain>.workers.dev/health` in your browser. It should show `"ok"`.
9. On the site, go to **Trade** → **Prices and backup**, paste the worker URL and click **Save and test**.
   You should see "Working: NIFTY 50 = …".

The URL is saved with your trading data, so it syncs to your other devices when you are signed in.

## Notes
- The worker only answers the MarketPractice site (`utkarshup49.github.io`) and localhost. If you ever host the site somewhere else, add that address to `ALLOWED_ORIGINS` at the top of the worker and deploy again.
- Yahoo prices for NSE are usually a few minutes behind; US prices are 15 minutes behind.
- NSE futures and options come from NSE's own website, which often blocks Cloudflare. If the ticket says "NSE did not answer", type the price from your broker app. Everything else keeps working.
- To update the worker later, repeat steps 5-7 with the new file.
