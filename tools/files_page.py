#!/usr/bin/env python3
"""Builds docs/FILES.html from tools/files_page.json. The same script in every project.
Run from the project root:  python3 tools/files_page.py
- Fails if a file tracked by git is missing from the JSON, so the map always lists every file.
- Makes the small example pictures in docs/images/files/ from images already in the project.
JSON per file: [name, kind, what, why, look]. look is optional:
  {"img": "path.png", "crop": [x, y, w, h], "fit": "cover"|"contain"}   one picture, or
  {"img": ["a.png", "b.png"]}                                          pictures side by side, or
  {"peek": "text of the first line to show"}                            a few lines of the file itself.
  {"img": "docs/images/files/shot-x.png"}                               a screenshot taken for this page (480x270), used as it is.
With no look: a .png file shows itself, a folder shows its first picture, any other file shows its first lines."""
import html, json, re, subprocess, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
D = json.loads((ROOT / 'tools/files_page.json').read_text(encoding='utf-8'))
THUMBS = 'docs/images/files/'
TW, TH = 480, 270
KIND = {'core': ('t-core', 'הקוד הראשי'), 'fx': ('t-fx', 'אפקטים וצליל'), 'cfg': ('t-cfg', 'הגדרות'),
        'dev': ('t-dev', 'כלים ובדיקות'), 'doc': ('t-doc', 'תיעוד ותמונות')}
e = html.escape

def full(f, n):
    return (n if f['dir'] == '/' else f['dir'].rstrip('/') + '/' + n).lstrip('/')

# 1. every tracked file must be covered by an exact entry or a folder entry ending in /
tracked = subprocess.run(['git', 'ls-files'], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
entries = [full(f, r[0]) for f in D['folders'] for r in f['files']]
covers = lambda t, x: t == x or (x.endswith('/') and t.startswith(x))
missing = [t for t in tracked if not t.startswith(THUMBS) and not any(covers(t, x) for x in entries)]
extra = [x for x in entries if not (ROOT / x).exists()]
if missing or extra:
    sys.exit('files_page.json is out of date.\n  missing: ' + ', '.join(missing) + '\n  not found: ' + ', '.join(extra))

# 2. example pictures
(ROOT / THUMBS).mkdir(parents=True, exist_ok=True)
made = set()
BG = (18, 15, 39)

def fit(im, w, h, mode):
    im = im.convert('RGB')
    if mode == 'contain':
        im.thumbnail((w, h), Image.LANCZOS)
        out = Image.new('RGB', (w, h), BG); out.paste(im, ((w - im.width) // 2, (h - im.height) // 2)); return out
    s = max(w / im.width, h / im.height)
    im = im.resize((max(w, round(im.width * s)), max(h, round(im.height * s))), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2
    return im.crop((x, y, x + w, y + h))

def thumb(key, look):
    if isinstance(look['img'], str) and look['img'].startswith(THUMBS + 'shot-'):
        made.add(look['img'][len(THUMBS):]); return look['img']   # a screenshot made for this page, used as it is
    imgs = look['img'] if isinstance(look['img'], list) else [look['img']]
    tiles = []
    for i, p in enumerate(imgs):
        im = Image.open(ROOT / p)
        if 'crop' in look and len(imgs) == 1:
            x, y, w, h = look['crop']; im = im.crop((x, y, x + w, y + h))
        tiles.append(im)
    W, H = look.get('size', (TW, TH))
    gap = 6; n = len(tiles); tw = (W - gap * (n - 1)) // n
    out = Image.new('RGB', (W, H), BG)
    for i, im in enumerate(tiles):
        out.paste(fit(im, tw, H, look.get('fit', 'cover' if n == 1 else 'contain')), (i * (tw + gap), 0))
    name = re.sub(r'[^a-z0-9]+', '-', key.lower()).strip('-') + '.png'
    out.save(ROOT / THUMBS / name, optimize=True)
    made.add(name)
    return THUMBS + name

def peek(path, start=None, n=7):
    p = ROOT / path
    if p.is_dir() or p.suffix.lower() in ('.png', '.jpg', '.mp3', '.zip'):
        return None
    lines = p.read_text(encoding='utf-8', errors='replace').splitlines()
    i = 0
    if start:
        i = next((k for k, l in enumerate(lines) if start in l), 0)
    else:
        skip = re.compile(r'^\s*($|//|/\*|\*|#|import |<!DOCTYPE|<html|<head|<meta|---)')
        i = next((k for k, l in enumerate(lines) if not skip.match(l)), 0)
    out = [l.rstrip()[:70] for l in lines[i:i + n]]
    return '\n'.join(out)

def visual(f, row):
    n = row[0]; path = full(f, n); look = row[4] if len(row) > 4 else {}
    if 'img' in look:
        return f'<img src="{e(thumb(path, look)[5:])}" alt="">'
    if 'peek' not in look:
        if path.endswith('.png'):
            return f'<img src="{e(thumb(path, {"img": path, "fit": "contain"})[5:])}" alt="">'
        if path.endswith('/'):
            pics = sorted(t for t in tracked if t.startswith(path) and t.endswith('.png'))
            if pics:
                return f'<img src="{e(thumb(path, {"img": pics[0], "fit": "contain"})[5:])}" alt="">'
            return '<div class="peek empty">' + e(' · '.join(sorted({t[len(path):].split('/')[0] for t in tracked if t.startswith(path)})[:6])) + '</div>'
    text = peek(path, look.get('peek'))
    return f'<pre class="peek">{e(text)}</pre>' if text else ''

def count(x):
    return sum(1 for t in tracked if t.startswith(x))

def card(f, row):
    n, kind, what, why = row[:4]
    path = full(f, n)
    cls, lbl = KIND[kind]
    size = f'<span class="size">{count(path)} קבצים</span>' if n.endswith('/') else ''
    return (f'<article class="card k-{kind}"><div class="top"><span class="en name">{e(n)}</span><span class="pill {cls}">{lbl}</span></div>'
            f'<div class="look">{visual(f, row)}</div>'
            f'<div class="row"><span>מה הוא עושה</span>{what}</div><div class="row"><span>למה צריך אותו</span>{why}</div>{size}</article>')

def fid(f):
    return 'f-' + (f['dir'].strip('/').replace('/', '-') or 'root')

folders = ''.join(
    f'<div class="folder" id="{fid(f)}"><div class="fhead"><span class="en">{e(f["dir"])}</span><p>{f["role"]}</p></div>'
    f'<div class="cards">{"".join(card(f, r) for r in f["files"])}</div></div>' for f in D['folders'])

for old in (ROOT / THUMBS).glob('*.png'):
    if old.name not in made:
        old.unlink()
n_files = len([t for t in tracked if not t.startswith(THUMBS)])

page = f'''<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>מפת הקבצים של {e(D["project"])}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Rubik:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="theme.css">
<style>
/* generated by tools/files_page.py: edit tools/files_page.json, not this file */
.about{{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}}
.about .card h3{{margin-bottom:6px;color:var(--gold)}}
.about .card p{{margin:0}}
.hero{{margin:0 0 22px;border-radius:16px;overflow:hidden;border:1px solid var(--line);max-width:760px}}
.hero img{{display:block;width:100%;height:auto}}
.chips{{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}}
.chips span{{direction:ltr;font-size:14px;border:1px solid var(--line);background:var(--card);border-radius:99px;padding:3px 12px}}
.toc{{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 4px}}
.toc a{{direction:ltr;font:14px ui-monospace,Consolas,monospace;color:var(--blue);text-decoration:none;border:1px solid var(--line);border-radius:9px;padding:3px 10px}}
.toc a:hover{{background:var(--card)}}
.folder{{margin-top:38px;scroll-margin-top:70px}}
.fhead{{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 14px;margin-bottom:12px}}
.fhead .en{{font:600 21px Fredoka,ui-monospace,monospace;color:#fff}}
.fhead p{{margin:0;color:var(--mute)}}
.cards{{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:16px}}
.cards .card{{display:flex;flex-direction:column;gap:8px;padding:14px;border-top:3px solid}}
.cards .k-core{{border-top-color:var(--gold)}}.cards .k-fx{{border-top-color:var(--pink)}}.cards .k-cfg{{border-top-color:var(--blue)}}
.cards .k-dev{{border-top-color:var(--teal)}}.cards .k-doc{{border-top-color:var(--violet)}}
.cards .card{{background:var(--card)}}
.card .top{{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}}
.card .name{{color:#fff;font-weight:600;font-size:15px;word-break:break-word}}
.look{{aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:#0c0a1d;border:1px solid var(--line)}}
.look img{{display:block;width:100%;height:100%;object-fit:cover}}
.peek{{margin:0;height:100%;padding:10px 12px;direction:ltr;text-align:left;font:12px/1.55 ui-monospace,Consolas,monospace;color:#bfe9ff;white-space:pre;overflow:hidden;unicode-bidi:plaintext}}
.peek.empty{{display:grid;place-items:center;white-space:normal;text-align:center;color:var(--mute)}}
.card .row{{font-size:14.5px}}
.card .row span{{color:var(--mute);font-size:12.5px;display:block}}
.card .size{{color:var(--mute);font-size:12.5px;margin-top:auto}}
</style>
</head>
<body>
<nav><div class="wrap">
  <a class="page" href="GUIDE.html">מדריך</a><a class="page" aria-current="page" href="FILES.html">מפת קבצים</a><span class="sep"></span><a href="#top">הפרויקט</a><a href="#map">איך החלקים מתחברים</a><a href="#files">כל הקבצים</a>
</div></nav>

<section id="top" class="pagehead"><div class="wrap">
  <h1>מפת הקבצים</h1>
  <div class="project">{e(D["project"])}</div>
  <p class="lead">{D["lead"]}</p>
  <figure class="hero"><img src="{e(thumb('project', D['hero'])[5:])}" alt=""></figure>
  <div class="about">{"".join(f'<div class="card"><h3>{c["h"]}</h3><p>{c["p"]}</p></div>' for c in D["about"])}</div>
  <div class="chips">{"".join(f"<span>{e(s)}</span>" for s in D["stack"])}</div>
</div></section>

<section id="map"><div class="wrap">
  <h2>איך החלקים מתחברים</h2>
  <p class="lead">{D["map_lead"]}</p>
  <div class="wide">{D["map_svg"]}</div>
</div></section>

<section id="files"><div class="wrap">
  <h2>כל הקבצים</h2>
  <p class="lead">כל {n_files} הקבצים שנשמרים בגיט, תיקייה אחרי תיקייה. לכל קובץ קובייה: דוגמה ממה שהוא עושה, מה הוא עושה ולמה צריך אותו. כשהקובץ מצייר משהו רואים תמונה, וכשהוא חישוב או הגדרה רואים כמה שורות מתוכו. תיקייה של תמונות מופיעה כקובייה אחת.</p>
  <div class="legend">{"".join(f'<span class="pill {c}">● {l}</span>' for c, l in KIND.values())}</div>
  <div class="toc">{"".join(f'<a href="#{fid(f)}">{e(f["dir"])}</a>' for f in D["folders"])}</div>
  {folders}
</div></section>

<footer><div class="wrap">{e(D["project"])} · עודכן {D["updated"]} · שמירה בגיט: ראי יומן התהליך, שלב {D["step"]}</div></footer>
</body>
</html>
'''
(ROOT / 'docs/FILES.html').write_text(page, encoding='utf-8')
print(f'docs/FILES.html: {n_files} files, {len(D["folders"])} folders, {len(made)} pictures')
