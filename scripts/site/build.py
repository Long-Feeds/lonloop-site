#!/usr/bin/env python3
"""Site base layer: feeds, changelog, llms.txt and the search index.

    python3 scripts/site/build.py           write everything
    python3 scripts/site/build.py --check   write nothing; exit 1 if anything is stale

Standard library only. Output depends on the committed content, git history and
nothing else (no clock, no network), so a second run changes no byte.

Reads   sitemap.xml                     which pages exist; also the search scope
        collection/ radar/ and all listed pages
        english/data/course.json        lesson text those pages render with JS
        scripts/site/changelog.json     visitor-facing entries, written by hand
        scripts/site/pages.json         English titles, one-liners, extra search words (kw),
                                        a replacement for the page intro in search (lead)
Writes  feed.xml feed.json llms.txt changelog/index.html search/index.html search/index.json
Edits   hand-written pages, two mechanical things only: the ?v= hash on
        /search/search.(css|js), and an id on any radar card that has none.
"""
import hashlib
import html
import json
import re
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone
from email.utils import format_datetime
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote, urljoin, urlsplit

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SITE = "https://lonloop.com"
FEED_TITLE = "lonX"
FEED_DESC = "lonloop.com 的更新：文章与笔记、雷达收藏、新板块。"
KINDS = {"": ("主页", "Home"), "collection": ("收藏夹", "Collection"), "radar": ("雷达", "Radar"), "travel": ("旅行", "Travel"),
         "japanese": ("日语", "Japanese"), "english": ("英语", "English"), "games": ("游戏", "Games")}
OTHER = ("本站", "Site")
BRIEF = {"/japanese/verification/"}     # long tables of measurements; index the opening of each section only


def die(msg):
    sys.exit(f"build.py: {msg}")


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def page_file(url):
    return ROOT / url.strip("/") / "index.html"


def strip_comments(s):
    return re.sub(r"<!--.*?-->", "", s, flags=re.S)


def text_of(fragment):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", fragment))).strip()


def first(pattern, s, where):
    m = re.search(pattern, s, re.S)
    if not m:
        die(f"{where}: nothing matches {pattern!r}; the page markup changed, update the parser")
    return m.group(1)


# ------------------------------------------------------------- page text ---
EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")      # addresses stay on their page, out of the index
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
SKIP = {"script", "style", "noscript", "svg", "nav", "template", "button", "select", "textarea", "video", "iframe", "rt", "rp", "footer"}
INLINE = {"a", "b", "strong", "em", "i", "code", "sub", "sup", "small", "mark", "ruby", "rb", "u", "abbr", "cite", "q", "kbd", "span", "s", "wbr", "time"}


class Page(HTMLParser):
    """Splits a page's <main> into sections: one per h2/h3, or per card."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.off, self.in_main, self.head = [], 0, 0, None
        self.sections = [self.new()]
        self.title = self.desc = ""
        self.noindex = self.in_title = False

    @staticmethod
    def new(anchor="", href="", box=False):
        return {"id": anchor, "href": href, "box": box, "h": "", "x": [], "keys": []}

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "title" and not self.in_main:
            self.in_title = True
        if tag == "meta":
            if a.get("name") == "description":
                self.desc = a.get("content", "")
            if a.get("name") == "robots" and "noindex" in a.get("content", ""):
                self.noindex = True
        if tag in VOID:
            if self.in_main and not self.off:
                self.put(" ")
            return
        cls = (a.get("class") or "").split()
        skip = tag in SKIP or "hidden" in a or a.get("aria-hidden") == "true" or "crumb" in cls or "back" in cls or (self.head is not None and "badge" in cls)
        box = tag == "article" or (tag == "a" and any(c == "game" or c.endswith("-card") for c in cls))
        self.stack.append((tag, skip))
        if tag == "main":
            self.in_main += 1
        if skip:
            self.off += 1
        if not self.in_main or self.off:
            return
        if box:
            self.sections.append(self.new(a.get("id", ""), a.get("href", ""), True))
        elif tag in ("h2", "h3"):
            cur = self.sections[-1]
            if cur["box"] and not cur["h"]:             # a card's own title names the card
                cur["id"] = cur["id"] or a.get("id", "")
            else:
                self.sections.append(self.new(a.get("id", "")))
        if tag in ("h1", "h2", "h3"):
            self.head = []
        elif tag not in INLINE:
            self.put(" ")
        if a.get("data-i18n"):
            self.sections[-1]["keys"].append((a["data-i18n"], self.head is not None))

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        if tag in VOID or tag not in [t for t, _ in self.stack]:
            return
        while True:
            t, skip = self.stack.pop()
            self.off -= skip
            if t == "main":
                self.in_main -= 1
            if t == tag:
                break
        if self.off or not self.in_main:
            return
        if tag in ("h1", "h2", "h3") and self.head is not None:
            words = re.sub(r"\s+", " ", "".join(self.head)).strip()
            self.head = None
            if tag != "h1":
                self.sections[-1]["h"] = words
        elif tag not in INLINE:
            self.put(" ")

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        elif self.in_main and not self.off:
            self.put(data)

    def put(self, s):
        (self.sections[-1]["x"] if self.head is None else self.head).append(s)


def parse(url, fresh):
    """fresh: pages this run has just rendered, which the disk may not have yet."""
    f = page_file(url)
    rel = f.relative_to(ROOT).as_posix()
    if rel not in fresh and not f.exists():
        die(f"sitemap.xml lists {url} but {rel} does not exist")
    p = Page()
    p.feed(fresh.get(rel) or f.read_text(encoding="utf-8"))
    for s in p.sections:
        s["x"] = re.sub(r"\s+", " ", EMAIL.sub("", "".join(s["x"]))).strip()
    return p


def home_english():
    """The home page keeps its English in a JS object, one 'key': 'value' per line."""
    out = {}
    for key, val in re.findall(r"^\s*'([\w.]+)': (\[.*\]|'.*'),?\s*$", read("index.html"), re.M):
        parts = re.findall(r"'((?:[^'\\]|\\.)*)'", val)
        out[key] = re.sub(r"\\u([0-9a-fA-F]{4})|\\(.)", lambda m: chr(int(m[1], 16)) if m[1] else m[2], "".join(parts))
    if len(out) < 40:
        die(f"index.html: read only {len(out)} English strings, expected 40+; did the EN object change shape?")
    return out


# ---------------------------------------------------------------- content ---
def collection():
    s, out = strip_comments(read("collection/index.html")), []
    cards = re.findall(r'<a class="bm-card" href="\./([\w-]+)/">(.*?)</a>', s, re.S)
    if len(cards) != s.count('class="bm-card"') or not cards:
        die("collection/index.html: a card does not match the expected markup")
    for slug, c in cards:
        out.append({"url": f"/collection/{slug}/", "title": text_of(first(r"<h2>(.*?)</h2>", c, slug)),
                    "date": first(r"(?:收藏|写)于 (\d{4}-\d\d-\d\d)", c, slug), "tags": ["收藏夹", text_of(first(r'class="badge">(.*?)<', c, slug))],
                    "paras": [text_of(first(r'class="excerpt">(.*?)</p>', c, slug)), text_of(first(r'class="by">(.*?)</div>', c, slug))]})
    return out


CARD = re.compile(r'<a class="rd-card" data-type="([^"]+)" href="([^"]+)"([^>]*)>(.*?)</a>', re.S)


def card_id(attrs):
    m = re.search(r'\bid="([\w-]+)"', attrs)
    return m and m[1]


def slug_for(href):
    u = urlsplit(href)
    parts = [x for x in u.path.split("/") if x]
    base = parts[-1] if parts else u.netloc.split(".")[0]
    if u.netloc in ("youtube.com", "www.youtube.com"):
        base = "yt-" + u.query.removeprefix("v=")
    return "r-" + (re.sub(r"[^a-z0-9]+", "-", base.lower()).strip("-") or "item")


def with_radar_ids(s):
    """Give every radar card a permalink. An id already there is never touched, so
    links keep working when a project moves to another address."""
    plain = strip_comments(s)
    if len(CARD.findall(plain)) != plain.count('class="rd-card"'):
        die("radar/index.html: a card does not match the expected markup")
    used = {card_id(c[2]) for c in CARD.findall(plain)} - {None}

    def add(m):
        if m[0].startswith("<!--") or card_id(m[2]):    # comments hold sample cards; leave them alone
            return m[0]
        base = slug = slug_for(html.unescape(m[1]))
        n = 2
        while slug in used:
            slug, n = f"{base}-{n}", n + 1
        used.add(slug)
        return f'{m[0][:-1]} id="{slug}">'

    return re.sub(r'<!--.*?-->|<a class="rd-card" data-type="[^"]+" href="([^"]+)"([^>]*)>', add, s, flags=re.S)


def radar(s):
    out = []
    for kind, href, attrs, c in CARD.findall(strip_comments(s)):
        cid = card_id(attrs)
        why = re.search(r'class="why">(.*?)</p>', c, re.S)
        out.append({"url": f"/radar/#{cid}", "id": cid, "external": html.unescape(href),
                    "title": text_of(re.sub(r'<span class="out".*?</span>', "", first(r"<h2>(.*?)</h2>", c, cid))),
                    "date": first(r"收藏于 (\d{4}-\d\d-\d\d)", c, cid), "tags": ["雷达", kind],
                    "paras": [text_of(first(r'class="excerpt">(.*?)</p>', c, cid))] + ([text_of(why[1])] if why else [])})
    return out


def git(*args):
    r = subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else None


def changelog():
    out = json.loads(read("scripts/site/changelog.json"))
    for e in out:
        if "commit" in e:
            e["date"] = git("show", "-s", "--format=%as", e["commit"]) or die(f"changelog.json: no commit {e['commit']} here (shallow clone?)")
        date.fromisoformat(e["date"])
        e["title"], e["paras"] = e["zh"][0], [e["zh"][1]]
        e["tags"] = [KINDS.get(e["url"].strip("/").split("/")[0], OTHER)[0]]
    if [e["date"] for e in out] != sorted((e["date"] for e in out), reverse=True):
        die("changelog.json: entries must be newest first")
    return out


def remind(log):
    """New pages and features that no entry mentions. A hint, not an error."""
    listed = {e["commit"] for e in log if "commit" in e}
    newest = max((e["date"] for e in log if "commit" in e), default="")
    rows = (git("log", "--format=%h%x09%as%x09%s") or "").splitlines()
    for h, d, subject in (r.split("\t", 2) for r in rows):
        if d > newest and subject.startswith("feat") and not any(h.startswith(c) or c.startswith(h) for c in listed):
            print(f"  not in changelog.json: {h} {d} {subject}")


# ---------------------------------------------------------------- outputs ---
def feeds(items):
    """items: url, title, date, tags, paras, optional external. Newest first."""
    items = sorted(items, key=lambda i: i["url"])
    items.sort(key=lambda i: i["date"], reverse=True)
    if len({i["url"] for i in items}) != len(items):
        die("two feed items share a URL")
    # The sources record days, not times; noon Singapore time keeps the day the same almost everywhere.
    sgt = timezone(timedelta(hours=8))
    e = lambda s: html.escape(s, quote=False)
    rss, js = [], []
    for i in items:
        when = datetime.combine(date.fromisoformat(i["date"]), datetime.min.time(), sgt).replace(hour=12)
        url, ext = SITE + i["url"], i.get("external")
        body = "".join(f"<p>{e(p)}</p>" for p in i["paras"])
        if ext:
            body += f'<p><a href="{html.escape(ext)}">{e(urlsplit(ext).netloc.removeprefix("www."))} ↗</a></p>'
        cats = "".join(f"\n      <category>{e(t)}</category>" for t in i["tags"])
        rss.append(f"""    <item>
      <title>{e(i['title'])}</title>
      <link>{e(url)}</link>
      <guid isPermaLink="true">{e(url)}</guid>
      <pubDate>{format_datetime(when)}</pubDate>{cats}
      <description>{e(body)}</description>
    </item>""")
        js.append({"id": url, "url": url, **({"external_url": ext} if ext else {}), "title": i["title"], "summary": i["paras"][0],
                   "content_html": body, "date_published": when.isoformat(), "tags": i["tags"]})
        i["when"] = when
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>{FEED_TITLE}</title>
    <link>{SITE}/</link>
    <description>{FEED_DESC}</description>
    <language>zh-cn</language>
    <lastBuildDate>{format_datetime(items[0]['when'])}</lastBuildDate>
    <atom:link href="{SITE}/feed.xml" rel="self" type="application/rss+xml" />
""" + "\n".join(rss) + "\n  </channel>\n</rss>\n"
    feed = {"version": "https://jsonfeed.org/version/1.1", "title": FEED_TITLE, "home_page_url": SITE + "/", "feed_url": SITE + "/feed.json",
            "description": FEED_DESC, "favicon": SITE + "/favicon.svg", "authors": [{"name": "lonX", "url": SITE + "/"}], "language": "zh-CN", "items": js}
    return xml, json.dumps(feed, ensure_ascii=False, indent=1) + "\n"


def wrap(name, ver, **kw):
    s = read("scripts/site/templates/base.html")
    main = read(f"scripts/site/templates/{name}.html").rstrip("\n")
    main = main.replace("{{ENTRIES}}", kw.pop("ENTRIES", ""))
    title_en = json.dumps(kw.pop("TITLE_EN") + " · lonX", ensure_ascii=False)
    for k, v in {"ROBOTS": "", "CSS": "", **kw, "TITLE_EN_JS": title_en, "CSS_V": ver["css"], "JS_V": ver["js"], "MAIN": main}.items():
        s = s.replace("{{" + k + "}}", v)
    if left := re.search(r"\{\{\w+\}\}", s):
        die(f"template {name}: {left[0]} was not filled in")
    return s


CHANGELOG_CSS = """  .subs{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}
  .subs a{font-size:13.5px;font-weight:600;text-decoration:none;color:var(--muted);background:var(--chip);border:1px solid var(--line);border-radius:999px;padding:6px 14px;transition:color .15s ease,border-color .15s ease}
  .subs a:hover{color:var(--txt);border-color:var(--accent)}
  .month{margin-top:44px}
  .month h2{font-size:14px;letter-spacing:.08em;color:var(--dim);font-weight:700;margin-bottom:6px}
  .entry{display:grid;grid-template-columns:64px 1fr;gap:4px 20px;padding:18px 0;border-top:1px solid var(--line);scroll-margin-top:16px}
  .entry time{color:var(--dim);font-size:13px;line-height:28px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
  .entry h3{font-size:17.5px;line-height:28px;font-weight:700}
  .entry h3 a{text-decoration:none}
  .entry h3 a:hover{color:var(--accent)}
  .entry.new time::after{content:"";display:inline-block;width:6px;height:6px;margin-left:8px;border-radius:50%;background:var(--accent2);vertical-align:2px}
  .entry p{color:var(--muted);font-size:15px;margin-top:4px;max-width:640px}
  @media (max-width:560px){.entry{grid-template-columns:1fr}}
"""


def changelog_html(log):
    a = lambda s: html.escape(s, quote=True)
    out, month, seen = [], None, {}
    for e in log:
        y, m, d = e["date"].split("-")
        if (y, m) != month:
            if month:
                out.append("    </section>")
            month = (y, m)
            en = date(int(y), int(m), 1).strftime("%B %Y")
            out.append(f'    <section class="month">\n      <h2 data-en="{en}">{y} 年 {int(m)} 月</h2>')
        n = seen[e["date"]] = seen.get(e["date"], 0) + 1
        # numbered from the oldest entry of the day, so a later addition moves no anchor
        total = sum(x["date"] == e["date"] for x in log)
        eid = e["date"] + (f"-{total - n + 1}" if total - n else "")
        out.append(f"""      <article class="entry {e['kind']}" id="{eid}">
        <time datetime="{e['date']}">{m}-{d}</time>
        <div>
          <h3><a href="{a(e['url'])}" data-en="{a(e['en'][0])}">{a(e['zh'][0])}</a></h3>
          <p data-en="{a(e['en'][1])}">{a(e['zh'][1])}</p>
        </div>
      </article>""")
    return "\n".join(out + ["    </section>"])


def llms(meta, writing):
    line = lambda u, extra="": f"- [{meta[u]['en']}]({SITE}{u}): {meta[u]['en_desc']}{extra}"
    kids = lambda top: [u for u in meta if u.startswith(top) and u != top]
    dates = {w["url"]: w["date"] for w in writing}
    out = [
        "# lonX (lonloop.com)", "",
        "> Personal site of lonX, an engineer building LLM agents, tools around Claude Code, and backend systems. "
        "Projects, notes, a curated radar of AI-agent tooling, free language courses, and original browser games.", "",
        "Most pages are written in Chinese; the home page, changelog and search page also have an English version (`?lang=en`). "
        "Every page listed here is static HTML and reads without JavaScript, except the games, the practice tools and search.", "",
        "## Start here", "", line("/"),
        f"- [Changelog]({SITE}/changelog/): what is new on the site, newest first.",
        f"- [JSON Feed]({SITE}/feed.json): writing, every radar pick in full, and new sections, with dates. The easiest way to read the radar.",
        f"- [RSS]({SITE}/feed.xml): the same items as RSS 2.0.",
        f"- [MCP endpoint]({SITE}/mcp/): a public, read-only MCP server at {SITE}/mcp for looking up projects, radar picks and articles.", "",
        "## Projects", "",
        "- [Daily Tools](https://long-feeds.github.io/daily-tools/): 156 small browser tools that an agent picked, built, tested and shipped, June to November 2026.",
        "- [Decoding Claude Code](https://long-feeds.github.io/claude-code-book/): a 12-chapter source-level study of the Claude Code CLI, in Chinese.",
        "- [Always-On Agent Kit](https://long-feeds.github.io/feishu-claude-landing/): templates and a playbook for agents that run for months.", "",
        "## Writing and picks", "", line("/collection/"),
        *[line(u, f" Added {dates[u]}.") for u in kids("/collection/")], line("/radar/"), "",
        "## Courses", "", line("/japanese/"), *[line(u) for u in kids("/japanese/")], line("/english/"), *[line(u) for u in kids("/english/")], "",
        "## Optional", "", line("/travel/"), *[line(u) for u in kids("/travel/")], line("/games/"), *[line(u) for u in kids("/games/")], "",
        "## Notes", "",
        "- Archived and digested articles in the collection belong to their original authors; each page names and links the source. Cite the original, not this copy.",
        "- Reading notes, radar comments and courses are lonX's own.", "",
    ]
    return "\n".join(out)


def search_index(urls, meta, picks, fresh):
    en, pages, recs, cards = home_english(), [], [], {}
    kinds = [*KINDS.values(), OTHER]
    parsed = {u: parse(u, fresh) for u in urls}
    for u, p in parsed.items():
        if p.noindex:
            die(f"{u} is noindex but listed in sitemap.xml")

    def anchor(sec):
        if sec["id"]:
            return "#" + sec["id"]
        return "#:~:text=" + quote(sec["h"], safe="").replace("-", "%2D")

    # A hub's card about a page we also index is that page's summary, not a result of its own.
    for u, p in parsed.items():
        for s in p.sections:
            full = urljoin(SITE + u, s["href"])
            to = urlsplit(full).path if s["href"] and full.startswith(SITE + "/") else None
            if to in parsed:
                s["drop"], cards[to] = True, s["x"]
    course = json.loads(read("english/data/course.json"))
    extra = {
        "/english/phrases/": [(c["title"], " ".join(f"{i['en']} {i['zh']}" for i in c["items"])) for c in course["chunks"]],
        "/english/sounds/": [(c["title"], c["explain"]) for c in course["connected"]],
        "/english/speak/": [(c["title"], c["prompt"]) for c in course["speaking"]],
        "/english/resources/": [(i["name"], i["why"]) for g in course["resources"] for i in g["items"]],
    }
    for u, p in parsed.items():
        m = meta.get(u, {})
        k = u.strip("/").split("/")[0]
        n = len(pages)
        title = m.get("title") or html.unescape(p.title).split(" · ")[0]
        pages.append({"u": u, "t": title, **({"te": m["en"]} if m.get("en") else {}), **({"kw": m["kw"]} if m.get("kw") else {}), "k": list(KINDS).index(k) if k in KINDS else len(KINDS)})
        lead = " ".join(filter(None, [cards.get(u, html.unescape(p.desc)), "" if k == "games" and u != "/games/" else p.sections[0]["x"]]))
        recs.append({"p": n, "x": m.get("lead", lead), **({"xe": m["en_desc"]} if m.get("en_desc") else {})})
        if u == "/radar/":
            recs += [{"p": n, "c": 1, "a": "#" + r["id"], "h": r["title"], "x": " ".join(r["paras"])} for r in picks]
            continue
        if u == "/changelog/" or (k == "games" and u != "/games/"):     # one result each; a game's body is interface text
            continue
        for s in p.sections[1:]:
            if s.get("drop") or not s["h"] or (u == "/" and not s["x"]):
                continue
            r = {"p": n, "a": anchor(s), "h": s["h"], "x": s["x"][:300] if u in BRIEF else s["x"]}
            if u == "/":
                he = " ".join(en[key] for key, head in s["keys"] if head and key in en)
                xe = " ".join(en[key] for key, head in s["keys"] if not head and key in en)
                r.update({**({"he": he} if he else {}), **({"xe": xe} if xe else {})})
            recs.append(r)
        recs += [{"p": n, "h": h, "x": x} for h, x in extra.get(u, [])]
    return json.dumps({"kinds": kinds, "pages": pages, "records": recs}, ensure_ascii=False, separators=(",", ":")) + "\n"


# ------------------------------------------------------------------- main ---
def main():
    check = "--check" in sys.argv[1:]
    ver = {x: hashlib.sha1((ROOT / f"search/search.{x}").read_bytes()).hexdigest()[:8] for x in ("css", "js")}
    out = {}

    # hand-written pages: version stamps, radar ids
    for f in sorted(ROOT.glob("**/*.html")):
        rel = f.relative_to(ROOT).as_posix()
        if rel.split("/")[0] in ("japanese", "english", "worldmonitor", "scripts", "changelog", "search") or "node_modules" in rel or rel.startswith("."):
            continue
        old = s = f.read_text(encoding="utf-8")
        s = re.sub(r"/search/search\.(css|js)(\?v=\w+)?(?=\")", lambda m: f"/search/search.{m[1]}?v={ver[m[1]]}", s)
        if rel == "radar/index.html":
            s = with_radar_ids(s)
        if s != old:
            out[rel] = s

    urls = [u.removeprefix(SITE) for u in re.findall(r"<loc>(.*?)</loc>", strip_comments(read("sitemap.xml")))]
    meta = json.loads(read("scripts/site/pages.json"))
    writing, picks, log = collection(), radar(out.get("radar/index.html") or read("radar/index.html")), changelog()

    out["feed.xml"], out["feed.json"] = feeds(writing + [{**r, "title": f"雷达：{r['title']}"} for r in picks] + [e for e in log if e.get("feed")])
    out["changelog/index.html"] = wrap("changelog", ver, TITLE="更新日志", TITLE_EN="Changelog", PATH="/changelog/", CSS=CHANGELOG_CSS,
                                       DESC="lonloop.com 最近多了什么：新板块、新文章、新游戏，按时间倒序。", ENTRIES=changelog_html(log))
    out["search/index.html"] = wrap("search", ver, TITLE="搜索", TITLE_EN="Search", PATH="/search/", ROBOTS='<meta name="robots" content="noindex, follow" />\n',
                                    CSS="  .nojs{color:var(--muted)}\n  .nojs a{color:var(--accent)}\n", DESC="搜索 lonloop.com：收藏夹、雷达、日语、英语、游戏、旅行。")
    listed = {u: meta[u] for u in urls if u in meta}
    out["llms.txt"] = llms(listed, writing)
    out["search/index.json"] = search_index(urls, meta, picks, out)

    stale = [rel for rel, s in out.items() if not (ROOT / rel).exists() or (ROOT / rel).read_text(encoding="utf-8") != s]
    if not check:
        for rel in stale:
            (ROOT / rel).parent.mkdir(exist_ok=True)
            (ROOT / rel).write_text(out[rel], encoding="utf-8")
    print(f"{'stale' if check else 'wrote'}: {', '.join(stale) or 'nothing, all up to date'}")
    for u in urls:
        if u not in meta and u != "/changelog/":
            print(f"  no English title for {u} in pages.json (search works; llms.txt leaves it out)")
    remind(log)
    sys.exit(1 if check and stale else 0)


if __name__ == "__main__":
    main()
