#!/usr/bin/env python3
"""Generate functions/mcp-data.json, the only data the /mcp endpoint can see.

    python3 scripts/mcp/build.py            # rewrite the file
    python3 scripts/mcp/build.py --check    # exit 1 if it is out of date

Standard library only. The input is the published HTML in this repo and nothing
else: sitemap.xml decides which pages exist, so a page kept out of the sitemap
(or marked noindex) never reaches the endpoint. Same pages in, same bytes out;
there is no timestamp in the output, only a hash of its content.

Two rules live here rather than in the endpoint, so that the endpoint cannot
break them: articles by other authors are written with a summary and their
attribution but no body text, and the build stops if anything that looks like
contact details or a local path is about to be written.
"""
import hashlib
import json
import re
import sys
import unicodedata
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'functions' / 'mcp-data.json'
SITE = 'https://lonloop.com'
# The badge /collection/ puts on pieces written by the site's own author. Any
# other badge, including one added later, is treated as someone else's work.
OWN_BADGE = '读书笔记'

VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}
SKIP = {'svg', 'script', 'style', 'noscript', 'template'}
BLOCKS = {'p', 'div', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'figure', 'figcaption',
          'blockquote', 'pre', 'hr', 'details', 'summary', 'section'}


def die(msg):
    sys.exit(f'build.py: {msg}')


# ---------- a very small DOM ----------

class Node:
    def __init__(self, tag, attrs=(), parent=None):
        self.tag, self.attrs, self.parent, self.kids = tag, dict(attrs), parent, []

    def classes(self):
        return (self.attrs.get('class') or '').split()

    def walk(self):
        for k in self.kids:
            if isinstance(k, Node):
                yield k
                yield from k.walk()

    def all(self, tag=None, cls=None, **attrs):
        return [n for n in self.walk()
                if (tag is None or n.tag == tag) and (cls is None or cls in n.classes())
                and all(n.attrs.get(k.replace('_', '-')) == v for k, v in attrs.items())]

    def one(self, tag=None, cls=None, **attrs):
        found = self.all(tag, cls, **attrs)
        if not found:
            die(f'expected <{tag or "*"} class={cls} {attrs}> inside <{self.tag} {self.attrs}>; page markup changed?')
        return found[0]


class Tree(HTMLParser):
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.root = self.cur = Node('#root')
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs, self.cur)
        self.cur.kids.append(n)
        if tag not in VOID:
            self.cur = n

    def handle_startendtag(self, tag, attrs):
        self.cur.kids.append(Node(tag, attrs, self.cur))

    def handle_endtag(self, tag):
        n = self.cur
        while n.parent and n.tag != tag:
            n = n.parent
        if n.parent:
            self.cur = n.parent

    def handle_data(self, data):
        self.cur.kids.append(data)


def parse(rel):
    return Tree((ROOT / rel).read_text('utf-8')).root


def clean(s):
    """One line of plain text: no layout-only characters, single spaces."""
    s = s.replace('\u00a0', ' ').replace('\u2011', '-').replace('\u200b', '')
    return re.sub(r'\s+', ' ', s).strip()


def text(node, skip=()):
    if isinstance(node, str):
        return node
    if node.tag in SKIP or node.attrs.get('aria-hidden') == 'true' or node in skip:
        return ''
    return '\n' if node.tag == 'br' else ''.join(text(k, skip) for k in node.kids)


def plain(node, skip=()):
    return clean(text(node, skip))


def page_url(base, href):
    return urljoin(base, href)


# ---------- article body -> markdown ----------

def inline(node, base):
    if isinstance(node, str):
        return re.sub(r'\s+', ' ', node.replace('\u00a0', ' '))
    if node.tag in SKIP:
        return ''
    if node.tag == 'br':
        return '\n'
    inner = ''.join(inline(k, base) for k in node.kids)
    body = inner.strip()
    if not body:
        return inner
    if node.tag in ('b', 'strong'):
        return f'**{body}**'
    if node.tag == 'code':
        return f'`{body}`'
    if node.tag == 'a' and node.attrs.get('href'):
        return f'[{body}]({page_url(base, node.attrs["href"])})'
    return inner


def table(node, base):
    out = [f'**{plain(c)}**\n' for c in node.all('caption')]
    rows = [[inline(c, base).strip().replace('\n', ' ').replace('|', '\\|')
             for c in tr.kids if isinstance(c, Node) and c.tag in ('td', 'th')] for tr in node.all('tr')]
    for i, r in enumerate(rows):
        out.append('| ' + ' | '.join(r) + ' |')
        if i == 0:
            out.append('|' + ' --- |' * len(r))
    return '\n'.join(out)


def blocks(node, base, depth=0):
    """Markdown blocks for a container. Loose inline runs become paragraphs."""
    out, run = [], []

    def flush():
        s = ''.join(run).strip()
        run.clear()
        if s:
            out.append(s)

    for k in node.kids:
        if isinstance(k, str) or k.tag not in BLOCKS:
            run.append(inline(k, base))
            continue
        flush()
        t = k.tag
        if t in ('h2', 'h3', 'h4'):
            out.append('#' * int(t[1]) + ' ' + plain(k))
        elif t in ('ul', 'ol'):
            items = []
            for i, li in enumerate([x for x in k.kids if isinstance(x, Node) and x.tag == 'li'], 1):
                mark = f'{i}. ' if t == 'ol' else '- '
                body = '\n'.join(blocks(li, base, depth + 1))
                items.append(mark + body.replace('\n', '\n' + ' ' * len(mark)))
            out.append('\n'.join(items))
        elif t == 'dt':
            out.append('**' + plain(k) + '**')
        elif t == 'table':
            out.append(table(k, base))
        elif t == 'blockquote':
            out.append('\n'.join('> ' + x for x in '\n\n'.join(blocks(k, base)).split('\n')))
        elif t == 'figcaption':
            out.append('（图注）' + ''.join(inline(x, base) for x in k.kids).strip())
        elif t == 'summary':
            out.append('**' + plain(k) + '**')
        elif t == 'pre':
            out.append('```\n' + text(k).strip('\n') + '\n```')
        elif t == 'hr':
            continue
        else:
            out.extend(blocks(k, base, depth))
    flush()
    return out


# ---------- English strings from the home page's toggle ----------

class English:
    """The home page keeps its English copy in a JS object literal, one key per line."""

    def __init__(self, html):
        self.html = html

    def __call__(self, key):
        lit = r"'(?:[^'\\\n]|\\.)*'"
        m = re.search(rf"^\s*'{re.escape(key)}':\s*(\[[^\n]*\]|{lit})\s*,?\s*$", self.html, re.M)
        if not m:
            die(f'no English string for {key!r} in index.html')
        return clean(''.join(self.unquote(s) for s in re.findall(lit, m[1])))

    @staticmethod
    def unquote(s):
        s = s[1:-1].replace("\\'", "'").replace('"', '\\"')
        return json.loads(f'"{s}"')


# ---------- the collections ----------

def both(node, en):
    keyed = node if 'data-i18n' in node.attrs else (node.all()[0] if node.all() else node)
    zh = plain(node)
    return {'zh': zh, 'en': en(keyed.attrs['data-i18n']) if 'data-i18n' in keyed.attrs else zh}


def link_list(actions, base, en):
    out = []
    for a in actions.all('a'):
        out.append({'label': both(a, en), 'url': page_url(base, a.attrs['href'])})
    return out


def profile(home, en):
    head = home.one('header')
    return {
        'name': plain(home.one('h1')).rstrip('.'),
        'role': home.one('meta', property='og:title').attrs['content'].split('·', 1)[1].strip(),
        'tagline': both(head.one(cls='tagline'), en),
        'intro': both(head.one(cls='intro'), en),
        'topics': [plain(c) for c in head.one(cls='chips').all('span', 'chip')],
        'links': [{'label': 'Website', 'url': SITE + '/'},
                  {'label': 'GitHub', 'url': next(a.attrs['href'] for a in head.all('a')
                                                  if a.attrs.get('href', '').startswith('https://github.com/'))}],
    }


def projects(home, games, en):
    out = []
    for card in home.all('article', 'card'):
        kind = 'writing' if 'card-writing' in card.classes() else 'project'
        name = card.one('h3', 'name')
        badges = name.all(cls='badge')
        label = {'zh': plain(name, badges), 'en': None}
        keyed = [n for n in name.all() if 'data-i18n' in n.attrs and n not in badges]
        label['en'] = en(keyed[0].attrs['data-i18n']) if keyed else label['zh']
        tags = card.all(cls='tags')
        split = lambda s: [t.strip() for t in s.split('·') if t.strip()]
        t = both(tags[0], en) if tags else None
        out.append({
            'kind': kind, 'name': label,
            'description': both(card.one('p', 'desc'), en),
            'tags': {'zh': split(t['zh']), 'en': split(t['en'])} if t else {'zh': [], 'en': []},
            'links': link_list(card.one(cls='actions'), SITE + '/', en),
        })
    for g in games.all('a', 'game'):
        h2 = g.one('h2')
        latin = h2.one('span')
        out.append({
            'kind': 'game', 'name': {'zh': plain(h2, [latin]), 'en': plain(latin)},
            'description': {'zh': plain(g.one('p')), 'en': None},
            'tags': {'zh': [plain(s) for s in g.one(cls='tags').all('span')], 'en': []},
            'links': [{'label': {'zh': '开始玩', 'en': 'Play'}, 'url': page_url(SITE + '/games/', g.attrs['href'])}],
        })
    return out


def dated(node, prefix):
    m = re.search(prefix + r'\s*(\d{4}-\d{2}-\d{2})', plain(node))
    return m[1] if m else None


def radar(page):
    out = []
    for c in page.all('a', 'rd-card'):
        meta = c.one(cls='rd-meta')
        why = c.all('p', 'why')
        out.append({
            'title': plain(c.one('h2')), 'type': c.attrs['data-type'], 'url': c.attrs['href'],
            'source': plain(meta.one(cls='src')), 'added': dated(meta, '收藏于'),
            'summary': plain(c.one('p', 'excerpt')), 'note': plain(why[0]) if why else None,
        })
    return out


def article(card):
    slug = card.attrs['href'].strip('./')
    url = f'{SITE}/collection/{slug}/'
    page = parse(f'collection/{slug}/index.html')
    attrib = page.one(cls='attrib')
    rows = {}
    for row in attrib.all(cls='row'):
        for k, v in zip(row.all(cls='k'), row.all(cls='v')):
            rows[plain(k)] = v
    pick = lambda *keys: next((rows[k] for k in keys if k in rows), None)
    val = lambda n: plain(n) if n else None
    external = [a.attrs['href'] for r in rows.values() for a in r.all('a') if a.attrs.get('href', '').startswith('http')]
    if not external:
        die(f'{slug}: no link to the original in its attribution block')
    own = plain(card.one(cls='badge')) == OWN_BADGE
    title = pick('原文', '原书')
    out = {
        'slug': slug, 'title': plain(card.one('h2')), 'type': plain(card.one(cls='badge')),
        'authorship': 'own' if own else 'third_party', 'url': url,
        'added': dated(card.one(cls='bm-meta'), '(?:收藏于|写于)'),
        'summary': plain(card.one('p', 'excerpt')),
        'original': {
            'title': val(title), 'author': val(pick('作者', '转自')), 'source': val(pick('来源', '出品')),
            'published': val(pick('发布', '提交')), 'url': external[0],
            'available': '已删除' not in plain(attrib), 'notice': plain(attrib.one(cls='note')),
        },
    }
    if not out['original']['author']:
        die(f'{slug}: no author in its attribution block')
    if own:
        out['text'] = '\n\n'.join(blocks(page.one('article', 'prose'), url))
    return out


def sections():
    xml = re.sub(r'<!--.*?-->', '', (ROOT / 'sitemap.xml').read_text('utf-8'), flags=re.S)
    out = {}
    for loc in re.findall(r'<loc>(.*?)</loc>', xml):
        path = urlsplit(loc).path
        if not path.endswith('/'):
            continue  # a feed or a data file, not a page
        page = parse(path.lstrip('/') + 'index.html')
        if any('noindex' in m.attrs.get('content', '') for m in page.all('meta', name='robots')):
            die(f'{path} is in sitemap.xml but marked noindex')
        title = plain(page.one('title'))
        if path != '/':
            title = re.sub(r'(\s*·\s*(收藏夹|旅行|日语|英语|lonX 游戏|lonX))+$', '', title)
        desc = clean(page.one('meta', name='description').attrs['content'])
        entry = {'title': title, 'url': loc, 'description': desc}
        sid = path.split('/')[1] or 'home'
        if sid not in out:
            out[sid] = {'id': sid, **entry, 'pages': []}
            if loc != f'{SITE}/' and path.count('/') != 2:
                die(f'{path} is listed before its section page /{sid}/')
        else:
            out[sid]['pages'].append(entry)
    return list(out.values())


# ---------- output ----------

LEAKS = {
    'email address': r'[\w.+-]+@[\w-]+\.[a-z]{2,}',
    'mailto/tel link': r'(?:mailto|tel):',
    'phone number': r'(?<![\d.\-/])(?:\+\d{1,3}[ -]?)?(?:1[3-9]\d{9}|\d{4}[ -]\d{4}|\d{3}-\d{3}-\d{4})(?![\d.\-/])',
    'local path or private address': r'/Users/\w|/home/\w|\b192\.168\.\d',
}


def guard(data):
    blob = json.dumps(data, ensure_ascii=False)
    for what, pattern in LEAKS.items():
        m = re.search(pattern, blob, re.I)
        if m:
            die(f'refusing to write: found {what}: {blob[max(0, m.start() - 30):m.end() + 30]!r}')
    for a in data['collection']:
        if a['authorship'] != 'own' and 'text' in a:
            die(f'refusing to write: full text of a third-party article ({a["slug"]})')


def build():
    home_html = (ROOT / 'index.html').read_text('utf-8')
    home = Tree(home_html).root
    en = English(home_html)
    data = {
        'profile': profile(home, en),
        'projects': projects(home, parse('games/index.html'), en),
        'radar': radar(parse('radar/index.html')),
        'collection': [article(c) for c in parse('collection/index.html').all('a', 'bm-card')],
        'sections': sections(),
    }
    for k, v in data.items():
        if not v:
            die(f'{k} came out empty; page markup changed?')
    guard(data)
    body = json.dumps(data, ensure_ascii=False, sort_keys=True)
    data = {'revision': hashlib.sha256(body.encode()).hexdigest()[:12], **data}
    return unicodedata.normalize('NFC', json.dumps(data, ensure_ascii=False, indent=1)) + '\n'


def main():
    out = build()
    if '--check' in sys.argv[1:]:
        if not OUT.exists() or OUT.read_text('utf-8') != out:
            die('functions/mcp-data.json is out of date; run python3 scripts/mcp/build.py')
        print('functions/mcp-data.json is up to date')
        return
    OUT.write_text(out, 'utf-8')
    d = json.loads(out)
    print(f'{OUT.relative_to(ROOT)}: revision {d["revision"]}, {len(out.encode()):,} bytes; '
          + ', '.join(f'{len(d[k])} {k}' for k in ('projects', 'radar', 'collection', 'sections')))


if __name__ == '__main__':
    main()
