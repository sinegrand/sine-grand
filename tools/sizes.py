"""Write the real sizes into the README files, between marks like <!--page-->6.4 MB<!--/page-->, so that nobody has to remember them.
usage: python tools/sizes.py     after tools/build.py, and after building the plug-in if it changed. What is not built stays as it is"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = {"page": [ROOT / "dist/sine-grand.html"], "data": sorted((ROOT / "data").glob("*.bin")), "plugin": [ROOT / "build/plugin/out/SineGrand.vst3/Contents/x86_64-win/SineGrand.vst3"]}
for name in ("README.md", "README.zh-TW.md", "plugin/README.md"):
    text = (ROOT / name).read_text(encoding="utf-8")
    for what, files in FILES.items():
        if not all(f.is_file() for f in files): print(name, what, "not built, left alone") if f"<!--{what}-->" in text else None; continue
        size = f"{sum(f.stat().st_size for f in files) / 1e6:.1f} MB"; text, n = re.subn(f"(<!--{what}-->).*?(<!--/{what}-->)", rf"\g<1>{size}\g<2>", text)
        if n: print(name, what, size)
    (ROOT / name).write_text(text, encoding="utf-8", newline="\n")
