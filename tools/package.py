"""Pack the built plug-in for people who only want to play: dist/SineGrand-<version>-windows-vst3.zip, with every licence text that has to go along.
usage: python tools/package.py <iPlug2 folder>     build the plug-in first, see plugin/README.md"""
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IPLUG, BUILD = Path(sys.argv[1]), ROOT / "build" / "plugin"
read = lambda p: Path(p).read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n").strip()

assert not (ROOT / "data/STAND-IN.txt").exists() or "--try" in sys.argv, "data/ holds stand-in numbers, not the measured ones. --try packs it anyway, to test, never to pass on"
version = re.search(r'PLUG_VERSION_STR "(.+?)"', read(ROOT / "plugin" / "config.h"))[1]
wdl = re.search(r"/\*(.*?)\*/", read(IPLUG / "WDL" / "wdlstring.h"), re.S)[1]
mit = read(IPLUG / "Dependencies" / "IPlug" / "VST3_SDK" / "LICENSE.txt")
assert "Cockos" in wdl and "misrepresented" in wdl and "Steinberg" in mit
json = "Copyright (c) 2013-2026 Niels Lohmann\n\n" + mit[mit.index("Permission is hereby granted"):]
texts = [
    ("Salamander Grand Piano V3 by Alexander Holm, the recordings Salamander was measured from (CC BY 3.0)", read(ROOT / "licences" / "CC-BY-3.0.txt")),
    ("bitKlavier Grand Sample Library, Piano Bar and Stage Lid ORTF Mic Images, by Matthew Wang, Andrés Villalta, Jeffrey Gordon, Katie Chou, Christien Ayers and Daniel Trueman, Princeton University, the recordings Concert D was measured from (CC BY 4.0)", read(ROOT / "licences" / "CC-BY-4.0.txt")), ("iPlug2", read(IPLUG / "LICENSE.txt")), ("WDL", wdl), ("VST3 SDK", mit), ("JSON for Modern C++ (MIT License)", json),
    ("WebView2 SDK", read(BUILD / "_deps/webview2/LICENSE.txt") + "\n\n" + read(BUILD / "_deps/webview2/NOTICE.txt")), ("WIL", read(BUILD / "_deps/wil-src/LICENSE")),
]
licences = "\n\n\n".join(f"{'=' * 80}\n{name}\n{'=' * 80}\n\n{text}" for name, text in texts) + "\n"
howto = f"""Sine Grand {version}, VST®3 for 64-bit Windows

1. Close your DAW.
2. Copy the folder SineGrand.vst3 to  C:\\Program Files\\Common Files\\VST3
   Not an administrator? Use  %LOCALAPPDATA%\\Programs\\Common\\VST3  instead.
3. Start the DAW and add an instrument track with "Sine Grand".

If the window stays empty, install Microsoft's WebView2 Runtime.

VST is a registered trademark of Steinberg Media Technologies GmbH.

There are two pianos in it, the switch is under the name at the top right.
Concert D was measured from the "bitKlavier Grand Sample Library" (Piano Bar and Stage Lid ORTF Mic Images)
by Matthew Wang, Andrés Villalta, Jeffrey Gordon, Katie Chou, Christien Ayers and Daniel Trueman, Princeton University, CC BY 4.0.
Salamander was measured from "Salamander Grand Piano V3" by Alexander Holm, CC BY 3.0.
Sources, licences and what was changed: THIRD_PARTY.md and THIRD_PARTY_LICENCES.txt.
"""
out = ROOT / "dist" / f"SineGrand-{version}-windows-vst3.zip"
out.parent.mkdir(exist_ok=True)
plug = BUILD / "out" / "SineGrand.vst3"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    z.write(plug / "Contents/x86_64-win/SineGrand.vst3", "SineGrand.vst3/Contents/x86_64-win/SineGrand.vst3")
    for name, text in (("INSTALL.txt", howto), ("LICENSE.txt", read(ROOT / "LICENSE") + "\n"), ("THIRD_PARTY.md", read(ROOT / "THIRD_PARTY.md") + "\n"), ("THIRD_PARTY_LICENCES.txt", licences)):
        z.writestr(name, text.replace("\n", "\r\n"))
print(out, out.stat().st_size // 1024, "KB")
