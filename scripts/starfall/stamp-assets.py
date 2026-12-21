#!/usr/bin/env python3
"""Stamp ?v=<content hash> onto games/starfall/index.html script/style links.

JS/CSS are served with a 4h browser cache while HTML is not, so without this a
returning visitor can get the new page with stale scripts. Re-run after editing
any file under games/starfall/js or style.css:  python3 scripts/starfall/stamp-assets.py
"""
import hashlib, os, re

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'games', 'starfall')
page = os.path.join(root, 'index.html')
html = open(page, encoding='utf-8').read()

def stamp(m):
    attr, path = m.group(1), m.group(2)
    digest = hashlib.md5(open(os.path.join(root, path), 'rb').read()).hexdigest()[:8]
    return f'{attr}="./{path}?v={digest}"'

html, n = re.subn(r'(src|href)="\./((?:js/[\w-]+\.js)|(?:style\.css))(?:\?v=\w+)?"', stamp, html)
open(page, 'w', encoding='utf-8').write(html)
print(f'stamped {n} links')
