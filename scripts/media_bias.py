"""Approximate outlet-leaning lookup and coverage-distribution helpers.

IMPORTANT: the ratings below are *approximations* of an outlet's general editorial
positioning, summarised from widely published media-bias ratings (for example
AllSides, Ad Fontes Media and Media Bias/Fact Check). They are not an official
rating, they describe the outlet rather than any single story, and they can be
disputed. The site says so wherever the ratings are shown. Outlets that are not
listed are reported as "Unrated" instead of being guessed.
"""
import re
from urllib.parse import urlparse

LEANS = ["Left", "Lean Left", "Center", "Lean Right", "Right"]
SCORES = {"Left": -2, "Lean Left": -1, "Center": 0, "Lean Right": 1, "Right": 2}
UNRATED = "Unrated"

# domain -> (display name, lean)
_OUTLETS = {
    # Left
    "msnbc.com": ("MSNBC", "Left"), "ms.now": ("MS NOW", "Left"),
    "huffpost.com": ("HuffPost", "Left"), "vox.com": ("Vox", "Left"),
    "slate.com": ("Slate", "Left"), "motherjones.com": ("Mother Jones", "Left"),
    "thedailybeast.com": ("The Daily Beast", "Left"), "salon.com": ("Salon", "Left"),
    "theintercept.com": ("The Intercept", "Left"), "rollingstone.com": ("Rolling Stone", "Left"),
    "thenation.com": ("The Nation", "Left"), "newyorker.com": ("The New Yorker", "Left"),
    "vanityfair.com": ("Vanity Fair", "Left"), "rawstory.com": ("Raw Story", "Left"),
    "commondreams.org": ("Common Dreams", "Left"), "jacobin.com": ("Jacobin", "Left"),
    # Lean Left
    "cnn.com": ("CNN", "Lean Left"), "nytimes.com": ("The New York Times", "Lean Left"),
    "washingtonpost.com": ("The Washington Post", "Lean Left"), "theguardian.com": ("The Guardian", "Lean Left"),
    "nbcnews.com": ("NBC News", "Lean Left"), "abcnews.go.com": ("ABC News", "Lean Left"),
    "cbsnews.com": ("CBS News", "Lean Left"), "npr.org": ("NPR", "Lean Left"),
    "politico.com": ("Politico", "Lean Left"), "axios.com": ("Axios", "Lean Left"),
    "businessinsider.com": ("Business Insider", "Lean Left"), "insider.com": ("Insider", "Lean Left"),
    "time.com": ("TIME", "Lean Left"), "theatlantic.com": ("The Atlantic", "Lean Left"),
    "latimes.com": ("Los Angeles Times", "Lean Left"), "usatoday.com": ("USA Today", "Lean Left"),
    "news.yahoo.com": ("Yahoo News", "Lean Left"), "theverge.com": ("The Verge", "Lean Left"),
    "wired.com": ("Wired", "Lean Left"), "techcrunch.com": ("TechCrunch", "Lean Left"),
    "arstechnica.com": ("Ars Technica", "Lean Left"), "gizmodo.com": ("Gizmodo", "Lean Left"),
    "mashable.com": ("Mashable", "Lean Left"), "engadget.com": ("Engadget", "Lean Left"),
    "fastcompany.com": ("Fast Company", "Lean Left"), "independent.co.uk": ("The Independent", "Lean Left"),
    "aljazeera.com": ("Al Jazeera", "Lean Left"), "buzzfeednews.com": ("BuzzFeed News", "Lean Left"),
    "theconversation.com": ("The Conversation", "Lean Left"), "technologyreview.com": ("MIT Technology Review", "Lean Left"),
    "seattletimes.com": ("The Seattle Times", "Lean Left"), "sfchronicle.com": ("San Francisco Chronicle", "Lean Left"),
    # Center
    "reuters.com": ("Reuters", "Center"), "apnews.com": ("Associated Press", "Center"),
    "bbc.com": ("BBC News", "Center"), "bbc.co.uk": ("BBC News", "Center"),
    "forbes.com": ("Forbes", "Center"), "cnbc.com": ("CNBC", "Center"),
    "thehill.com": ("The Hill", "Center"), "newsweek.com": ("Newsweek", "Center"),
    "ft.com": ("Financial Times", "Center"), "bloomberg.com": ("Bloomberg", "Center"),
    "wsj.com": ("The Wall Street Journal", "Center"), "marketwatch.com": ("MarketWatch", "Center"),
    "barrons.com": ("Barron's", "Center"), "economist.com": ("The Economist", "Center"),
    "fortune.com": ("Fortune", "Center"), "finance.yahoo.com": ("Yahoo Finance", "Center"),
    "space.com": ("Space.com", "Center"), "spacenews.com": ("SpaceNews", "Center"),
    "dw.com": ("DW", "Center"), "france24.com": ("France 24", "Center"),
    "euronews.com": ("Euronews", "Center"), "news.sky.com": ("Sky News", "Center"),
    "realclearpolitics.com": ("RealClearPolitics", "Center"), "benzinga.com": ("Benzinga", "Center"),
    "investopedia.com": ("Investopedia", "Center"), "morningstar.com": ("Morningstar", "Center"),
    "scmp.com": ("South China Morning Post", "Center"), "nikkei.com": ("Nikkei Asia", "Center"),
    "asia.nikkei.com": ("Nikkei Asia", "Center"), "cnet.com": ("CNET", "Center"),
    "zdnet.com": ("ZDNET", "Center"), "pcmag.com": ("PCMag", "Center"),
    "theregister.com": ("The Register", "Center"), "venturebeat.com": ("VentureBeat", "Center"),
    # Lean Right
    "nypost.com": ("New York Post", "Lean Right"), "washingtonexaminer.com": ("Washington Examiner", "Lean Right"),
    "washingtontimes.com": ("The Washington Times", "Lean Right"), "theepochtimes.com": ("The Epoch Times", "Lean Right"),
    "telegraph.co.uk": ("The Telegraph", "Lean Right"), "thetimes.co.uk": ("The Times (UK)", "Lean Right"),
    "spectator.org": ("The American Spectator", "Lean Right"), "spectator.co.uk": ("The Spectator", "Lean Right"),
    "reason.com": ("Reason", "Lean Right"), "justthenews.com": ("Just the News", "Lean Right"),
    "foxbusiness.com": ("Fox Business", "Lean Right"), "city-journal.org": ("City Journal", "Lean Right"),
    "freebeacon.com": ("Washington Free Beacon", "Lean Right"),
    # Right
    "foxnews.com": ("Fox News", "Right"), "breitbart.com": ("Breitbart", "Right"),
    "dailywire.com": ("The Daily Wire", "Right"), "dailycaller.com": ("The Daily Caller", "Right"),
    "newsmax.com": ("Newsmax", "Right"), "thefederalist.com": ("The Federalist", "Right"),
    "nationalreview.com": ("National Review", "Right"), "townhall.com": ("Townhall", "Right"),
    "oann.com": ("OAN", "Right"), "theblaze.com": ("The Blaze", "Right"),
    "pjmedia.com": ("PJ Media", "Right"), "dailymail.co.uk": ("Daily Mail", "Right"),
    "express.co.uk": ("Daily Express", "Right"), "gatewaypundit.com": ("The Gateway Pundit", "Right"),
    "thepostmillennial.com": ("The Post Millennial", "Right"),
}

# Outlets people often confuse with mainstream news; shown as Unrated with a note.
ENTHUSIAST_NOTES = {
    "electrek.co": "EV news site",
    "teslarati.com": "Tesla-focused fan/news site",
    "notateslaapp.com": "Tesla-focused fan/news site",
    "insideevs.com": "EV news site",
    "drivetesla.ca": "Tesla-focused fan/news site",
    "carscoops.com": "Auto news site",
    "nasaspaceflight.com": "Spaceflight news site",
}

_NAME_INDEX = {}
for _domain, (_name, _lean) in _OUTLETS.items():
    _NAME_INDEX[re.sub(r"[^a-z0-9]", "", _name.lower())] = _domain
# A few extra spellings seen in Google News `source` titles.
for _alias, _domain in {
    "nbcnews": "nbcnews.com", "cnbc": "cnbc.com", "foxnews": "foxnews.com",
    "theguardian": "theguardian.com", "guardian": "theguardian.com",
    "nytimes": "nytimes.com", "newyorktimes": "nytimes.com", "thenewyorktimes": "nytimes.com",
    "washingtonpost": "washingtonpost.com", "thewashingtonpost": "washingtonpost.com",
    "wsj": "wsj.com", "thewallstreetjournal": "wsj.com", "wallstreetjournal": "wsj.com",
    "ap": "apnews.com", "ap news": "apnews.com", "apnews": "apnews.com",
    "bbc": "bbc.com", "bbcnews": "bbc.com", "reuters": "reuters.com",
    "nypost": "nypost.com", "newyorkpost": "nypost.com", "usatoday": "usatoday.com",
    "yahoonews": "news.yahoo.com", "yahoofinance": "finance.yahoo.com",
    "abcnews": "abcnews.go.com", "cbsnews": "cbsnews.com", "latimes": "latimes.com",
    "insider": "insider.com", "bloomberg": "bloomberg.com", "bloombergcom": "bloomberg.com",
    "financialtimes": "ft.com", "ft": "ft.com", "thehill": "thehill.com", "hill": "thehill.com",
    "theverge": "theverge.com", "verge": "theverge.com", "techcrunch": "techcrunch.com",
    "wired": "wired.com", "time": "time.com", "timemagazine": "time.com",
    "dailymail": "dailymail.co.uk", "thedailymail": "dailymail.co.uk",
    "msnbc": "msnbc.com", "msnow": "ms.now", "spacecom": "space.com",
    "foxbusiness": "foxbusiness.com", "newsweek": "newsweek.com", "forbes": "forbes.com",
    "axios": "axios.com", "politico": "politico.com", "npr": "npr.org",
    "theindependent": "independent.co.uk", "independent": "independent.co.uk",
    "thetelegraph": "telegraph.co.uk", "telegraph": "telegraph.co.uk",
    "theeconomist": "economist.com", "economist": "economist.com",
}.items():
    _NAME_INDEX.setdefault(re.sub(r"[^a-z0-9]", "", _alias.lower()), _domain)


def domain_of(value):
    """Return a bare registrable-ish host (no www.) for a URL or hostname."""
    raw = str(value or "").strip()
    if not raw:
        return ""
    if "//" not in raw:
        raw = "//" + raw
    try:
        host = (urlparse(raw).hostname or "").lower()
    except ValueError:
        return ""
    return host[4:] if host.startswith("www.") else host


def _match_domain(host):
    """Match a host against the table, trying parent domains (m.cnn.com -> cnn.com)."""
    parts = host.split(".")
    for i in range(len(parts) - 1):
        candidate = ".".join(parts[i:])
        if candidate in _OUTLETS or candidate in ENTHUSIAST_NOTES:
            return candidate
    return ""


def lookup_outlet(name="", url=""):
    """Return {publisher, domain, lean, rated, note} for an outlet name and/or URL."""
    host = domain_of(url)
    matched = _match_domain(host) if host else ""
    if not matched and name:
        matched = _NAME_INDEX.get(re.sub(r"[^a-z0-9]", "", str(name).lower()), "")
        if not matched:
            as_host = domain_of(name) if "." in str(name) else ""
            matched = _match_domain(as_host) if as_host else ""
    if matched in _OUTLETS:
        display, lean = _OUTLETS[matched]
        return {"publisher": display, "domain": matched, "lean": lean, "rated": True, "note": ""}
    cleaned = re.sub(r"\s+", " ", str(name or "")).strip()
    publisher = cleaned or (host or "Unknown publisher")
    return {
        "publisher": publisher[:80], "domain": host or matched, "lean": UNRATED, "rated": False,
        "note": ENTHUSIAST_NOTES.get(matched, ""),
    }


def coverage_summary(outlets):
    """Summarise a list of lookup_outlet() dicts (one per distinct publisher).

    Returns lean counts, percentages of *rated* outlets, the lean group covering the
    story most, and a deterministic overall lean computed from the outlet ratings.
    """
    seen, unique = set(), []
    for outlet in outlets:
        key = outlet.get("domain") or outlet.get("publisher", "").lower()
        if key and key not in seen:
            seen.add(key)
            unique.append(outlet)

    counts = {lean: 0 for lean in LEANS}
    counts[UNRATED] = 0
    for outlet in unique:
        counts[outlet["lean"] if outlet["lean"] in counts else UNRATED] += 1
    rated = sum(counts[lean] for lean in LEANS)
    percents = {lean: (round(100 * counts[lean] / rated) if rated else 0) for lean in LEANS}

    left_side = counts["Left"] + counts["Lean Left"]
    right_side = counts["Right"] + counts["Lean Right"]
    center = counts["Center"]
    side_counts = {"Left-leaning": left_side, "Center": center, "Right-leaning": right_side}
    covered_most_by = ""
    if rated:
        top_value = max(side_counts.values())
        leaders = [name for name, value in side_counts.items() if value == top_value]
        covered_most_by = leaders[0] if len(leaders) == 1 else "Evenly split"

    if rated == 0:
        overall = "Unrated"
        average = 0.0
    else:
        average = sum(SCORES[lean] * counts[lean] for lean in LEANS) / rated
        both_sides = left_side >= max(1, round(rated * 0.25)) and right_side >= max(1, round(rated * 0.25))
        if rated >= 3 and both_sides:
            overall = "Balanced"
        elif average <= -1.25:
            overall = "Left"
        elif average <= -0.4:
            overall = "Lean Left"
        elif average < 0.4:
            overall = "Center"
        elif average < 1.25:
            overall = "Lean Right"
        else:
            overall = "Right"

    return {
        "outlet_count": len(unique),
        "rated_count": rated,
        "lean_counts": counts,
        "lean_percents": percents,
        "side_counts": side_counts,
        "covered_most_by": covered_most_by,
        "outlet_lean": overall,
        "outlet_lean_score": round(average, 2),
    }
