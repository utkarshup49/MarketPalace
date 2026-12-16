"""One-off check of which free news sources answer from GitHub Actions. Saves raw samples to /tmp/probe."""
import os, time, urllib.request, urllib.parse, http.cookiejar
OUT = "/tmp/probe"; os.makedirs(OUT, exist_ok=True)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
cj = http.cookiejar.CookieJar()
op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
def get(name, url, hdr=None):
    h = {"User-Agent": UA, "Accept": "*/*", "Accept-Language": "en-US,en;q=0.9"}; h.update(hdr or {})
    t = time.time()
    try:
        with op.open(urllib.request.Request(url, headers=h), timeout=40) as r:
            b = r.read()
        open(os.path.join(OUT, name), "wb").write(b)
        print("OK  %-14s %7d bytes %.1fs" % (name, len(b), time.time() - t), flush=True)
    except Exception as e:
        print("ERR %-14s %s" % (name, e), flush=True)
NH = {"Referer": "https://www.nseindia.com/", "Accept": "application/json"}
get("nse_day", "https://www.nseindia.com/api/corporate-announcements?index=equities&from_date=15-12-2026&to_date=15-12-2026", NH)
get("nse_day21", "https://www.nseindia.com/api/corporate-announcements?index=equities&from_date=10-03-2021&to_date=10-03-2021", NH)
get("nse_quote", "https://www.nseindia.com/api/quote-equity?symbol=MAHABANK", NH)
get("nse_quote2", "https://www.nseindia.com/api/quote-equity?symbol=HDFCBANK", NH)
gn = lambda q: "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": q, "hl": "en-IN", "gl": "IN", "ceid": "IN:en"})
get("gn_relief_hist", gn('"loan waiver" bank shares fall after:2017-01-01 before:2026-12-01'))
get("gn_psu_hist", gn('PSU bank shares fall "loan waiver"'))
names = open(os.path.join(os.path.dirname(__file__), "names.txt")).read().split("\n")
t = time.time(); bad = 0
for i, n in enumerate(names[:150]):
    get("gn_s%03d" % i, gn('"%s" when:2d' % n))
print("150 stock queries took %.0fs" % (time.time() - t))
get("et_stocks", "https://economictimes.indiatimes.com/markets/stocks/news/rssfeeds/2146842.cms")
