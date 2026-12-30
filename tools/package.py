"""Pack the built plug-in for people who only want to play: dist/SineGrand-<version>-windows-vst3.zip, with every licence text that has to go along.
On a Mac: dist/SineGrand-<version>-macos-test.zip, with the Audio Unit and the VST3.
usage: python tools/package.py <iPlug2 folder>     build the plug-in first, see plugin/README.md"""
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IPLUG, BUILD, MAC = Path(sys.argv[1]), ROOT / "build" / "plugin", sys.platform == "darwin"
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
] + ([] if MAC else [
    ("WebView2 SDK", read(BUILD / "_deps/webview2/LICENSE.txt") + "\n\n" + read(BUILD / "_deps/webview2/NOTICE.txt")), ("WIL", read(BUILD / "_deps/wil-src/LICENSE")),
])
licences = "\n\n\n".join(f"{'=' * 80}\n{name}\n{'=' * 80}\n\n{text}" for name, text in texts) + "\n"
credit = """There are two pianos in it, the switch is under the name at the top right.
Concert D was measured from the "bitKlavier Grand Sample Library" (Piano Bar and Stage Lid ORTF Mic Images)
by Matthew Wang, Andrés Villalta, Jeffrey Gordon, Katie Chou, Christien Ayers and Daniel Trueman, Princeton University, CC BY 4.0.
Salamander was measured from "Salamander Grand Piano V3" by Alexander Holm, CC BY 3.0.
Sources, licences and what was changed: THIRD_PARTY.md and THIRD_PARTY_LICENCES.txt.
"""
howto = f"""Sine Grand {version}, VST®3 for 64-bit Windows

1. Close your DAW.
2. Copy the folder SineGrand.vst3 to  C:\\Program Files\\Common Files\\VST3
   Not an administrator? Use  %LOCALAPPDATA%\\Programs\\Common\\VST3  instead.
3. Start the DAW and add an instrument track with "Sine Grand".

If the window stays empty, install Microsoft's WebView2 Runtime.

VST is a registered trademark of Steinberg Media Technologies GmbH.

{credit}"""
howto_mac = f"""Sine Grand {version}, TEST BUILD for macOS 13 or later (Apple Silicon and Intel)

This is a test build. It was built and checked by a machine; please expect rough edges
and do not use it for work you cannot afford to lose.
There are two plug-ins in this folder. Logic Pro and GarageBand need the first one, most other DAWs can use either:
  SineGrand.component   Audio Unit
  SineGrand.vst3        VST®3

1. Close your DAW.
2. In the Finder choose Go > Go to Folder and enter  ~/Library/Audio/Plug-Ins
   Copy SineGrand.component into the folder Components, and SineGrand.vst3 into the folder VST3.
   If one of these folders is not there, make it.
3. This build is not signed with an Apple developer certificate and Apple has not checked it, so macOS blocks it at first.
   Go on only if you got this zip from the Sine Grand project. There are two ways to allow it:
   a) Open the DAW once, so that macOS shows its warning, and close the warning without moving the plug-in to the Trash.
      Then open System Settings > Privacy & Security, scroll down, click "Open Anyway" and start the DAW again.
   b) If "Open Anyway" is not there, open Terminal and enter these two lines.
      They take the "downloaded from the internet" mark off these two plug-ins and nothing else:
        xattr -dr com.apple.quarantine ~/Library/Audio/Plug-Ins/Components/SineGrand.component
        xattr -dr com.apple.quarantine ~/Library/Audio/Plug-Ins/VST3/SineGrand.vst3
4. Start the DAW and add a software instrument track with "Sine Grand". In Logic Pro it is under AU Instruments > Sine Grand.
   Not in the list? In Logic Pro open Settings > Plug-in Manager, select Sine Grand and click "Reset & Rescan Selection".
   If it is not there either, restart the Mac.

To remove it, delete the two plug-ins again. The window remembers its language and a few other choices in
~/Library/Application Support/SineGrand  (you can delete that too).

VST is a registered trademark of Steinberg Media Technologies GmbH.
Audio Units, GarageBand, Logic Pro and macOS are trademarks of Apple Inc.

{credit}"""
files = (("LICENSE.txt", read(ROOT / "LICENSE") + "\n"), ("THIRD_PARTY.md", read(ROOT / "THIRD_PARTY.md") + "\n"), ("THIRD_PARTY_LICENCES.txt", licences))
if MAC:                                                     # ditto keeps the signature and the right to run, which Python's zip does not
    folder = ROOT / "dist" / f"SineGrand-{version}-macos-test"
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    for bundle in ("SineGrand.component", "SineGrand.vst3"):
        subprocess.run(["ditto", BUILD / "out" / bundle, folder / bundle], check=True)
        subprocess.run(["codesign", "--force", "--sign", "-", folder / bundle], check=True)      # "-": no certificate. Apple Silicon does not load a program without at least this
        subprocess.run(["codesign", "--verify", "--strict", folder / bundle], check=True)
    for name, text in (("INSTALL.txt", howto_mac),) + files:
        (folder / name).write_text(text, encoding="utf-8")
    out = folder.with_name(folder.name + ".zip")
    out.unlink(missing_ok=True)
    subprocess.run(["ditto", "-c", "-k", "--keepParent", folder, out], check=True)
    print(out, out.stat().st_size // 1024, "KB")
    sys.exit()
out = ROOT / "dist" / f"SineGrand-{version}-windows-vst3.zip"
out.parent.mkdir(exist_ok=True)
plug = BUILD / "out" / "SineGrand.vst3"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    z.write(plug / "Contents/x86_64-win/SineGrand.vst3", "SineGrand.vst3/Contents/x86_64-win/SineGrand.vst3")
    for name, text in (("INSTALL.txt", howto),) + files:
        z.writestr(name, text.replace("\n", "\r\n"))
print(out, out.stat().st_size // 1024, "KB")
