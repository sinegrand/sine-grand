"""Build the web site into dist/site: index.html (English), zh.html (繁體中文) and play.html (the piano itself).
usage: python tools/build_site.py                   to look at. The download button only says that the shop is not connected yet
       python tools/build_site.py --shop <address>  to publish"""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE, OUT = ROOT / "site", ROOT / "dist" / "site"
HOME, REPO, VIDEO = "https://sinegrand.github.io/", "https://github.com/sinegrand/sine-grand", "af-yaaZHm4U"        # where the site lives, the code, the video on YouTube
NOT_YET = {"en": ("The shop is not connected yet", "This button will open the pay-what-you-want page.", "OK"), "zh": ("金流還沒接", "之後按這裡會打開隨意付的頁面。", "知道了")}
text = lambda f: (ROOT / f).read_text(encoding="utf-8")

shop = sys.argv[2] if sys.argv[1:2] == ["--shop"] else None
assert shop is None or shop.startswith("https://"), "the shop needs a full https address"
version = re.search(r'PLUG_VERSION_STR "([\d.]+)"', text("plugin/config.h"))[1]
wordbox, wordpath = text("ui/wordmark.txt").strip().split("\n")
sounds = re.findall(r'^  \["(\w+)", "([^"]+)", \{', text("engine/settings.js"), re.M)
words, note = json.loads(text("site/words.json")), text("site/note.json")
assert not shop or not (ROOT / "data/STAND-IN.txt").exists(), "data/ holds stand-in numbers, not the measured ones: nothing to publish yet"
assert len(sounds) == 18 and words["en"].keys() == words["zh"].keys()
subprocess.run([sys.executable, str(ROOT / "tools/build.py")], check=True, stdout=subprocess.DEVNULL)

marks = json.loads(note)["marks"]; counted = {"n1": marks[0], "n2": marks[1] - marks[0], "n3": marks[2] - marks[1], "about": marks[2] // 100 * 100, "half": json.loads(note)["half"]}      # what the words say about one middle C and about the size is counted, not typed
counted |= {"size": f"{(ROOT / 'dist/sine-grand.html').stat().st_size / 1e6:.1f}", "settings": len(re.findall(r"\w+: \[\d", text("engine/settings.js").split("const SETTINGS")[1].split("};")[0]))}
OUT.mkdir(parents=True, exist_ok=True)
shutil.copytree(SITE / "img", OUT / "img", dirs_exist_ok=True)
for f in ("site.css", "site.js"): shutil.copyfile(SITE / f, OUT / f)
shutil.copyfile(ROOT / "dist/sine-grand.html", OUT / "play.html")
(OUT / "img/icon.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 52 52"><rect x="-6" y="-6" width="52" height="52" rx="9" fill="#0a0b0e"/><path fill="none" stroke="#d6b274" stroke-width="3" stroke-linecap="round" d="M3 38V3M8.7 38V3.6M14.4 38V6.5M20 38V13M25.7 38V21M31.4 38V27M37 38V30"/></svg>', encoding="utf-8")

kinds = {k: dict(re.findall(r'(\w+): "([^"]*)"', re.findall(r"kind: \{([^}]*)\}", text("ui/words.js"))[i])) for i, k in enumerate(("en", "zh"))}      # the piano's own names for the kinds of music
for lang, name in (("en", "index.html"), ("zh", "zh.html")):
    W = words[lang]; other = {"en": ("zh.html", "zh-Hant"), "zh": ("index.html", "en")}[lang]
    styles = "".join(f'<div class="rise"><h3>{kinds[lang][kind].replace("&", "&amp;")}</h3>' + "".join(f'<button value="{i}">{n.replace("&", "&amp;")}</button>' for i, (k, n) in enumerate(sounds) if k == kind) + "</div>" for kind in dict.fromkeys(k for k, _ in sounds))
    ways = [W["way1"], W["way2"], "Sine Grand"]
    bars = "".join(f'<li class="rise"><span>{what}</span><b>{x}%</b><i><s style="width:{x}%"></s></i></li>' for what, x in W["bars"])
    rows = "".join(f'<tr><th scope="row">{r[0]}</th>' + "".join(f'<td data-way="{w}"{" class=us" if i == 2 else ""}>{x}</td>' for i, (w, x) in enumerate(zip(ways, r[1:]))) + "</tr>" for r in W["rows"])
    head, body, ok = NOT_YET[lang]
    dialog = "" if shop else f'<dialog aria-labelledby="notyet"><h2 id="notyet">{head}</h2><p>{body}</p><form method="dialog"><button class="btn">{ok}</button></form></dialog>'
    fill = {**{k: v for k, v in W.items() if isinstance(v, str)}, **{k: str(v) for k, v in counted.items()}, "lang": lang, "wordbox": wordbox, "wordpath": wordpath, "otherFile": other[0], "otherCode": other[1], "styles": styles, "rows": rows, "bars": bars, "shop": shop or "#get", "preview": "", "dialog": dialog, "note": note, "jswords": json.dumps({k: W[k] for k in ("sine", "sines")}, ensure_ascii=False), "home": HOME, "address": HOME + (name if name != "index.html" else ""), "repo": REPO, "video": VIDEO, "version": version}
    html = text("site/template.html")
    for _ in range(2): html = re.sub(r"\{\{(\w+)\}\}", lambda m: fill[m[1]], html)                  # twice: the words themselves hold a version, an address and what was counted
    assert "{{" not in html, re.findall(r"\{\{\w+", html)[:3]
    (OUT / name).write_text(html, encoding="utf-8", newline="\n")
print(OUT, f"version {version},", "shop: " + shop if shop else "to look at, no shop yet", "|", sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file()) // 1024, "KB")
