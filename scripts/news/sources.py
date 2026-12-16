"""Free news sources for the News section: Google News RSS search, publisher RSS feeds and NSE filings.
Plain urllib, no keys. Google News answers 429 when asked too fast, so `google()` paces itself."""
import html
import http.cookiejar
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime

IST = timezone(timedelta(hours=5, minutes=30))
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
_op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

FEEDS = [
    ("Economic Times", "https://economictimes.indiatimes.com/markets/stocks/news/rssfeeds/2146842.cms"),
    ("Economic Times", "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms"),
    ("Business Standard", "https://www.business-standard.com/rss/markets-106.rss"),
    ("Business Standard", "https://www.business-standard.com/rss/companies-101.rss"),
    ("Livemint", "https://www.livemint.com/rss/markets"),
    ("Livemint", "https://www.livemint.com/rss/companies"),
    ("BusinessLine", "https://www.thehindubusinessline.com/markets/feeder/default.rss"),
    ("BusinessLine", "https://www.thehindubusinessline.com/companies/feeder/default.rss"),
]


def get(url, hdr=None, timeout=40, tries=3):
    h = {"User-Agent": UA, "Accept": "*/*", "Accept-Language": "en-IN,en;q=0.9"}
    h.update(hdr or {})
    for i in range(tries):
        try:
            with _op.open(urllib.request.Request(url, headers=h), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(20 * (i + 1))
                continue
            if e.code in (403, 404):
                raise
            time.sleep(3 * (i + 1))
        except Exception:
            time.sleep(3 * (i + 1))
    raise RuntimeError("failed: " + url[:120])


def _text(s):
    s = re.sub(r"<!\[CDATA\[|\]\]>", "", s or "")
    s = html.unescape(re.sub(r"<[^>]+>", " ", html.unescape(s)))
    return re.sub(r"\s+", " ", s).strip()


def _tag(item, name):
    m = re.search(r"<%s\b[^>]*>(.*?)</%s>" % (name, name), item, re.S)
    return m.group(1) if m else ""


def parse_rss(xml, source=None):
    """[{title, link, src, ts (UTC epoch sec), desc}] from an RSS document."""
    out = []
    for it in re.findall(r"<item\b[^>]*>(.*?)</item>", xml, re.S):
        title = _text(_tag(it, "title"))
        link = _text(_tag(it, "link")) or _text(_tag(it, "guid"))
        src = _text(_tag(it, "source")) or source or ""
        pub = _text(_tag(it, "pubDate"))
        try:
            ts = int(parsedate_to_datetime(pub).timestamp())
        except Exception:
            continue
        desc = _text(_tag(it, "description"))
        if src and title.endswith(" - " + src):
            title = title[: -len(src) - 3].strip()
        if desc.startswith(title[:40]):   # Google News descriptions repeat the title
            desc = ""
        if title and link:
            out.append({"title": title, "link": link, "src": src, "ts": ts, "desc": desc[:600]})
    return out


_last_google = [0.0]


def google(q, pace=1.1):
    """Google News search (India English edition). Paced to about one request a second."""
    wait = pace - (time.time() - _last_google[0])
    if wait > 0:
        time.sleep(wait)
    _last_google[0] = time.time()
    url = "https://news.google.com/rss/search?" + urllib.parse.urlencode(
        {"q": q, "hl": "en-IN", "gl": "IN", "ceid": "IN:en"})
    try:
        return parse_rss(get(url).decode("utf-8", "replace"))
    except Exception as e:
        print("google failed:", q, e, file=sys.stderr)
        return []


def feed(source, url):
    try:
        return parse_rss(get(url, timeout=60).decode("utf-8", "replace"), source)
    except Exception as e:
        print("feed failed:", url, e, file=sys.stderr)
        return []


NSE_H = {"Referer": "https://www.nseindia.com/companies-listing/corporate-filings-announcements",
         "Accept": "application/json"}


def nse_filings(day_from, day_to=None, symbol=None):
    """NSE corporate announcements between two dates (datetime.date), all companies unless symbol given."""
    day_to = day_to or day_from
    q = {"index": "equities", "from_date": day_from.strftime("%d-%m-%Y"), "to_date": day_to.strftime("%d-%m-%Y")}
    if symbol:
        q["symbol"] = symbol
    url = "https://www.nseindia.com/api/corporate-announcements?" + urllib.parse.urlencode(q)
    try:
        d = json.loads(get(url, NSE_H, timeout=60))
    except Exception as e:
        print("nse failed:", day_from, e, file=sys.stderr)
        return None
    out = []
    for x in d if isinstance(d, list) else []:
        try:
            t = datetime.strptime(x.get("an_dt") or x.get("exchdisstime"), "%d-%b-%Y %H:%M:%S").replace(tzinfo=IST)
        except Exception:
            continue
        out.append({"sym": x.get("symbol"), "desc": (x.get("desc") or "").strip(), "ts": int(t.timestamp()),
                    "text": (x.get("attchmntText") or "").strip(), "sum": (x.get("voiceSummary") or "").strip(),
                    "link": x.get("attchmntFile") or "", "name": x.get("sm_name") or "", "ind": x.get("smIndustry")})
    return out
