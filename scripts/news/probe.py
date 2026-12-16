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
        with op.open(urllib.request.Request(url, headers=h), timeout=30) as r:
            b = r.read()
        open(os.path.join(OUT, name), "wb").write(b)
        print("OK  %-14s %7d bytes %.1fs" % (name, len(b), time.time() - t))
    except Exception as e:
        print("ERR %-14s %s" % (name, e))
gn = lambda q: "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": q, "hl": "en-IN", "gl": "IN", "ceid": "IN:en"})
get("gn_mahabank", gn('"Bank of Maharashtra" when:7d'))
get("gn_waiver_hist", gn('farm loan waiver bank shares after:2021-01-01 before:2021-12-31'))
get("gn_orderwin", gn('"bags order" shares after:2024-01-01 before:2024-04-01'))
for i in range(20):
    get("gn_burst%d" % i, gn('"%s" stock when:2d' % ["Infosys","TCS","HDFC Bank","ITC","Wipro"][i % 5]))
get("et_markets", "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms")
get("et_stocks", "https://economictimes.indiatimes.com/markets/stocks/news/rssfeeds/2146842.cms")
get("mc_buzz", "https://www.moneycontrol.com/rss/buzzingstocks.xml")
get("mc_latest", "https://www.moneycontrol.com/rss/latestnews.xml")
get("bs_markets", "https://www.business-standard.com/rss/markets-106.rss")
get("bs_companies", "https://www.business-standard.com/rss/companies-101.rss")
get("mint_markets", "https://www.livemint.com/rss/markets")
get("mint_companies", "https://www.livemint.com/rss/companies")
get("hbl_markets", "https://www.thehindubusinessline.com/markets/feeder/default.rss")
get("nse_home", "https://www.nseindia.com/")
get("nse_ann", "https://www.nseindia.com/api/corporate-announcements?index=equities", {"Referer": "https://www.nseindia.com/companies-listing/corporate-filings-announcements", "Accept": "application/json"})
get("nse_ann_hist", "https://www.nseindia.com/api/corporate-announcements?index=equities&symbol=MAHABANK&from_date=01-01-2023&to_date=31-12-2023", {"Referer": "https://www.nseindia.com/", "Accept": "application/json"})
get("bse_ann", "https://api.bseindia.com/BseIndiaAPI/api/AnnSubCategoryGetData/w?pageno=1&strCat=-1&strPrevDate=20261216&strScrip=&strSearch=P&strToDate=20261216&strType=C&subcategory=-1", {"Referer": "https://www.bseindia.com/", "Origin": "https://www.bseindia.com", "Accept": "application/json"})
get("nifty500", "https://www.niftyindices.com/IndexConstituent/ind_nifty500list.csv")
get("nse_equity_l", "https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv")
