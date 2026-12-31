#!/usr/bin/env python3
"""Extract upcoming Edinburgh family & kids events into data/edinburgh-events.json.

Uses only the Python standard library so it can run locally or in GitHub Actions.
"""

from datetime import date, datetime, timedelta
from html import unescape
from pathlib import Path
import json
import re
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "edinburgh-events.json"
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; homedash-events/1.0)"}

MONTHS = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}

NOT_CHILDREN = re.compile(
    r"\b(adults? only|for adults|over[- ]18s?|18\+|dementia|wedding|webinar|online|burlesque|whisky|gin tasting)\b",
    re.I,
)
OFF = re.compile(r"\b(cancelled|canceled|postponed|sold out|fully booked)\b", re.I)


def fetch(url):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=15) as r:
        return r.read().decode("utf-8", "ignore")


def clean(text):
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def clean_place(place):
    place = clean(place)
    # Strip trailing ", Edinburgh ..." area labels and " Events" suffixes
    place = re.sub(r",\s*Edinburgh(?:\s+(?:Old Town|New Town|North|South|East|West|Central))?$", "", place, flags=re.I)
    place = re.sub(r"\s+Events$", "", place)
    return place.strip(" ,-")


def read_ages(text):
    m = re.search(r"\bage[sd]?:?\s*\(?(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})\b", text, re.I) or re.search(
        r"\b(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})[\s-]*(?:years?|yrs?)\b", text, re.I
    )
    if m:
        return [int(m.group(1)), min(int(m.group(2)), 18)]
    m = re.search(r"\bage[sd]?:?\s*(\d{1,2})\s*(?:\+|and (?:over|up|above))", text, re.I) or re.search(
        r"(?<![£$€\d.])\b(\d{1,2})(?:\+|\s*(?:years|yrs) and (?:over|up|above))", text, re.I
    )
    if m:
        return [min(int(m.group(1)), 18), 18]
    m = re.search(r"\bunder[- ]?(\d)s?\b", text, re.I)
    if m:
        return [0, int(m.group(1)) - 1]
    return None


def parse_dmy(text, default_year=None):
    m = re.search(r"(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)(?:\s+(\d{4}))?", text)
    if not m:
        return None
    day = int(m.group(1))
    month = MONTHS.get(m.group(2).lower())
    year = int(m.group(3)) if m.group(3) else default_year
    if not month or not year:
        return None
    try:
        return date(year, month, day)
    except ValueError:
        return None


def parse_date_range(text, today):
    text = clean(text)
    # Match two dates separated by - / – / to
    parts = re.split(r"\s*(?:-|–|—|\bto\b)\s*", text, maxsplit=1)
    if len(parts) == 2:
        end = parse_dmy(parts[1])
        if end:
            start = parse_dmy(parts[0], default_year=end.year)
            if start and start > end:
                try:
                    start = date(end.year - 1, start.month, start.day)
                except ValueError:
                    start = end
            if start:
                return start, end
    single = parse_dmy(text, default_year=today.year)
    if single:
        return single, single
    return None, None


def parse_time(text):
    m = re.search(r"(\d{1,2})(?::(\d{2}))?\s*(am|pm)", text or "", re.I)
    if not m:
        return None
    hour = int(m.group(1))
    minute = int(m.group(2) or 0)
    ampm = m.group(3).lower()
    if ampm == "pm" and hour != 12:
        hour += 12
    if ampm == "am" and hour == 12:
        hour = 0
    return f"{hour:02d}:{minute:02d}"


def make_event(title, start_date, end_date, place, url, desc="", start_time=None, source=""):
    title = clean(title)
    title = re.sub(r"\s*\([^)]*\b(?:ages?|years?|yrs?)\b[^)]*\)", "", title, flags=re.I).strip()
    if not title or OFF.search(title) or NOT_CHILDREN.search(title):
        return None
    all_day = start_time is None
    start = f"{start_date.isoformat()}T{start_time or '09:00'}"
    end = f"{end_date.isoformat()}T23:59" if all_day else f"{end_date.isoformat()}T23:59"
    return {
        "title": title,
        "start": start,
        "end": end,
        "allDay": all_day,
        "place": clean_place(place),
        "url": url,
        "ages": read_ages(title) or read_ages(desc),
        "children": True,
        "grownUp": False,
        "off": False,
        "source": source,
    }


def fetch_whatson(today):
    html = fetch("https://www.whatsoninedinburgh.co.uk/events/family-and-kids/")
    cards = re.findall(r'<div class="card-body p-0">(.*?)</div>\s*</div>\s*</div>', html, re.S)
    events = []
    for card in cards:
        card = re.sub(r"<svg.*?</svg>", "", card, flags=re.S)
        m_title = re.search(r'<h4[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', card, re.S)
        if not m_title:
            continue
        href, title = m_title.group(1), m_title.group(2)
        divs = re.findall(r'<div[^>]+class="[^"]*border-bottom-light-grey[^"]*"[^>]*>(.*?)</div>', card, re.S)
        if not divs:
            continue
        start_d, end_d = parse_date_range(divs[0], today)
        if not start_d or end_d < today:
            continue
        place = divs[1] if len(divs) > 1 else ""
        # Skip events outside the Edinburgh area (e.g. North Berwick, Linlithgow, Bathgate, Haddington)
        if re.search(r"\b(North Berwick|Linlithgow|Bathgate|Haddington|Dunfermline|Livingston|Peebles)\b", place, re.I):
            continue
        m_desc = re.search(r'<p[^>]+class="card-text[^"]*"[^>]*>(.*?)</p>', card, re.S)
        desc = clean(m_desc.group(1)) if m_desc else ""
        url = href if href.startswith("http") else f"https://www.whatsoninedinburgh.co.uk{href}"
        ev = make_event(title, start_d, end_d, place, url, desc=desc, source="What’s On Edinburgh")
        if ev:
            events.append(ev)
    return events


def fetch_primarytimes(today):
    html = fetch("https://www.primarytimes.co.uk/edinburgh/listings/")
    items = re.findall(r"<div class=['\"]news-item cf['\"]>(.*?)<div class=['\"]more['\"]>", html, re.S)
    events = []
    for item in items:
        m_title = re.search(r"<h2>\s*<a[^>]+href=['\"]([^'\"]+)['\"][^>]*>(.*?)</a>", item, re.S)
        m_date = re.search(r"<div class=['\"]news-date['\"]>(.*?)</div>", item, re.S)
        if not m_title or not m_date:
            continue
        href, title = m_title.group(1), m_title.group(2)
        start_d, end_d = parse_date_range(m_date.group(1), today)
        if not start_d or end_d < today:
            continue
        m_venue = re.search(r"<b>Venue:</b>\s*(.*?)</p>", item, re.S)
        place = m_venue.group(1) if m_venue else ""
        if re.search(r"\b(Haddington|Livingston|Howden|North Berwick|Linlithgow)\b", place, re.I):
            continue
        desc = clean(item)
        url = href if href.startswith("http") else f"https://www.primarytimes.co.uk{href}"
        ev = make_event(title, start_d, end_d, place, url, desc=desc, source="Primary Times")
        if ev:
            events.append(ev)
    return events


def fetch_edinburgh247(today):
    html = fetch("https://edinburgh247.com/event-category/family-events-edinburgh/")
    arts = re.findall(r'<article[^>]+lsvr_event.*?</article>', html, re.S)
    events = []
    for art in arts:
        m_date = re.search(r'class="post-info__date"[^>]+title="([^"]+)"', art)
        m_title = re.search(r'<h3 class="post__title">\s*<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', art, re.S)
        if not m_date or not m_title:
            continue
        try:
            start_d = datetime.strptime(clean(m_date.group(1)), "%B %d, %Y").date()
        except ValueError:
            continue
        if start_d < today:
            continue
        href, title = m_title.group(1), m_title.group(2)
        m_time = re.search(r'class="post-info__time"[^>]*>(.*?)</span>', art, re.S)
        start_time = parse_time(clean(m_time.group(1))) if m_time else None
        m_loc = re.search(r'class="post__location-link"[^>]*>(.*?)</a>', art, re.S)
        place = m_loc.group(1) if m_loc else ""
        ev = make_event(title, start_d, start_d, place, href, start_time=start_time, source="Edinburgh247")
        if ev:
            events.append(ev)
    return events


def fetch_buzzkids(today):
    html = fetch("https://www.thebuzzkids.co.uk/edinburgh/whats-on")
    links = re.findall(r'<a[^>]+href="(/edinburgh/events/[^"]+)"[^>]*>(.*?)</a>', html, re.S)
    events = []
    for href, body in links:
        if "WRONG VENUE" in body:
            continue
        m_title = re.search(r"<h3[^>]*>(.*?)</h3>", body, re.S)
        if not m_title:
            continue
        title = m_title.group(1)
        plain = clean(body)
        # Look for "until 16 May" or similar end date
        m_until = re.search(r"until\s+(\d{1,2}\s+[A-Za-z]+(?:\s+\d{4})?)", plain, re.I)
        if m_until:
            end_d = parse_dmy(m_until.group(1), default_year=today.year)
            if end_d and end_d < today:
                end_d = parse_dmy(m_until.group(1), default_year=today.year + 1)
            if not end_d or end_d < today:
                continue
            start_d = today
        else:
            continue
        m_place = re.search(r"at\s+<span[^>]*>(.*?)</span>", body, re.S)
        place = m_place.group(1) if m_place else ""
        url = f"https://www.thebuzzkids.co.uk{href}"
        ev = make_event(title, start_d, end_d, place, url, desc=plain, source="The Buzz Kids")
        if ev:
            events.append(ev)
    return events


def deduplicate(events):
    seen = set()
    out = []
    for ev in events:
        norm = re.sub(r"['’]s\b", "", ev["title"].lower())
        norm = re.sub(r"[^a-z0-9]+", " ", norm).strip()
        key = (norm, ev["start"][:10])
        if key in seen:
            continue
        seen.add(key)
        out.append(ev)
    out.sort(key=lambda e: (e["start"], e["end"], e["title"]))
    return out


def collect_events(today=None, days_ahead=90):
    today = today or date.today()
    horizon = today + timedelta(days=days_ahead)
    all_events = []
    sources = {}
    for name, fn in (
        ("What's On Edinburgh", fetch_whatson),
        ("Primary Times", fetch_primarytimes),
        ("Edinburgh247", fetch_edinburgh247),
        ("The Buzz Kids", fetch_buzzkids),
    ):
        try:
            found = fn(today)
            sources[name] = len(found)
            all_events.extend(found)
        except Exception as err:
            sources[name] = f"error: {err}"

    filtered = [
        e for e in all_events
        if e["end"][:10] >= today.isoformat() and e["start"][:10] <= horizon.isoformat()
    ]
    events = deduplicate(filtered)
    return {
        "updatedAt": datetime.now().astimezone().isoformat(timespec="seconds"),
        "area": {"lat": 55.9533, "lon": -3.1883, "km": 20},
        "sources": sources,
        "events": events,
    }


def main():
    payload = collect_events()
    for name, count in payload["sources"].items():
        print(f"{name:22s}: {count}")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(payload['events'])} unique upcoming events to {OUT}")


if __name__ == "__main__":
    main()
