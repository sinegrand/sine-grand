"""Pack the built plug-in for people who only want to play: dist/SineGrand-<version>-windows-vst3.zip, with every licence text that has to go along.
On a Mac: dist/SineGrand-<version>-macos-test.zip, with the Audio Unit and the VST3.
On Linux: dist/SineGrand-<version>-linux-x86_64-test.tar.gz, with the VST3.
usage: python tools/package.py <iPlug2 folder>     build the plug-in first, see plugin/README.md"""
import re
import shutil
import subprocess
import sys
import tarfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IPLUG, BUILD, MAC = Path(sys.argv[1]), ROOT / "build" / "plugin", sys.platform == "darwin"
LINUX = sys.platform.startswith("linux")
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
] + ([] if MAC or LINUX else [
    ("WebView2 SDK", read(BUILD / "_deps/webview2/LICENSE.txt") + "\n\n" + read(BUILD / "_deps/webview2/NOTICE.txt")), ("WIL", read(BUILD / "_deps/wil-src/LICENSE")),
]) + ([("GNU libstdc++ and libgcc", """Parts of the C++ library of GCC are built into SineGrand.so. They are under the GNU General Public License, version 3,
with the GCC Runtime Library Exception, version 3.1, which allows this without passing the GPL on to the plug-in:
https://www.gnu.org/licenses/gcc-exception-3.1.html
WebKitGTK and GTK are not in this package. The plug-in uses the ones of your system.""")] if LINUX else []) + ([
    ("Destroy FX AU Utilities, a changed part of it is in the Audio Unit", re.search(r"/\*(.*?)\*/", read(IPLUG / "IPlug/AUv2/dfx-au-utilities.c"), re.S)[1].replace("\n\t", "\n").strip())] if MAC else [])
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

PLEASE READ THIS FIRST
This is a test build. Expect rough edges. Do not use it for work you cannot afford to lose.
Apple has not checked it, and it is not signed with an Apple developer certificate.
That is why macOS blocks it at first.
Go on only if this zip came from the Sine Grand project. If you are not sure, stop here and delete it.
On a work or school Mac, ask the person who looks after it first.

There are two plug-ins in this folder:
  SineGrand.component   Audio Unit, for Logic Pro and GarageBand
  SineGrand.vst3        VST®3, for Cubase and other DAWs that use VST3

1. QUIT YOUR DAW
   Close it completely, not just the window.

2. COPY THE PLUG-INS
   In the Finder, choose Go > Go to Folder. Type this and press Return:
     ~/Library/Audio/Plug-Ins
   Copy SineGrand.component into the folder "Components".
   Copy SineGrand.vst3 into the folder "VST3".
   If one of these folders is missing, make it.
   You can also copy only the plug-in your DAW needs.

3. ALLOW THESE TWO PLUG-INS
   Do this before you open your DAW.
   Open Terminal (it is in Applications > Utilities).
   Copy in one line, press Return, then do the same with the other line:

xattr -dr com.apple.quarantine ~/Library/Audio/Plug-Ins/Components/SineGrand.component
xattr -dr com.apple.quarantine ~/Library/Audio/Plug-Ins/VST3/SineGrand.vst3

   Each line takes the "downloaded from the internet" mark off one plug-in.
   It changes nothing else. The protection for the rest of your Mac stays on.
   You do not need a password. If you see no message, it worked.
   "No such file or directory" means that plug-in is not in the folder from step 2.

   macOS 26.4 or later may say "Possible malware, Paste blocked".
   This is a general warning about pasting into Terminal.
   Check that you copied only the line above. Then you can click "Paste Anyway".

4. OPEN YOUR DAW AND LOAD SINE GRAND
   Logic Pro:  Make a software instrument track.
               Click the Instrument slot, then choose AU Instruments > Sine Grand > Sine Grand.
   GarageBand: Choose GarageBand > Settings > Audio/MIDI and turn on "Enable Audio Units".
               Make a software instrument track and open Smart Controls.
               In the Plug-ins area, click the right side of the Instrument slot.
               Choose AU Instruments > Sine Grand > Sine Grand.
   Other DAWs: Add an instrument track with "Sine Grand". You may have to scan for new plug-ins first.

IF MACOS STILL SHOWS A WARNING
   The words can differ. It may say that Apple could not verify the plug-in is free of malware.
   Click "Done". Do not click "Move to Trash".
   Quit your DAW, do step 3 again, and open the DAW again.
   If the plug-in went to the Trash, start again from step 2.

   You may read about a button called "Open Anyway" in System Settings > Privacy & Security.
   Apple describes it for apps. With plug-ins it may not appear, or may not help. Step 3 is the surer way.
   Never switch off Gatekeeper, the protection for your whole Mac, for this plug-in. It is not needed.

IF SINE GRAND IS NOT IN THE LIST
   First restart your Mac and look again.
   Still missing in Logic Pro? Choose Logic Pro > Settings > Plug-in Manager.
   Select Sine Grand and click "Reset & Rescan Selection".
   If it still says "failed validation", please tell us. Send your macOS version and your Logic Pro version.

TO REMOVE IT
   Quit your DAW and delete the two plug-ins from the folders in step 2.
   Sine Grand keeps its language and a few other choices in this folder. You can delete it too:
     ~/Library/Application Support/SineGrand

VST is a registered trademark of Steinberg Media Technologies GmbH.
Audio Units, GarageBand, Logic Pro and macOS are trademarks of Apple Inc.

{credit}"""
howto_mac_zh = f"""Sine Grand {version}，macOS 測試版（macOS 13 以上，Apple 晶片和 Intel 都可以用）

請先看這段
這是測試版，可能會有問題。不能出錯的工作先不要用它。
Apple 沒有檢查過它，它也沒有 Apple 開發者憑證簽章，所以 macOS 一開始會擋下來。
確定 zip 是從 Sine Grand 專案拿到的，才往下做。不確定就停在這裡，把它刪掉。
如果是公司或學校的 Mac，先問管理電腦的人。

資料夾裡有兩個外掛：
  SineGrand.component   Audio Unit，給 Logic Pro 和 GarageBand 用
  SineGrand.vst3        VST®3，給 Cubase 和其他支援 VST3 的 DAW 用

1. 結束 DAW
   要整個結束，不是只關視窗。

2. 複製外掛
   在 Finder 選 Go > Go to Folder（前往 > 前往檔案夾），輸入下面這行，按 Return：
     ~/Library/Audio/Plug-Ins
   SineGrand.component 複製到「Components」資料夾。
   SineGrand.vst3 複製到「VST3」資料夾。
   沒有這個資料夾就自己新增。
   只複製你的 DAW 要用的那個也可以。

3. 允許這兩個外掛
   先做這步，再開 DAW。
   打開 Terminal（終端機），在 Applications > Utilities（應用程式 > 工具程式）裡。
   先貼上一行，按 Return，再貼另一行：

xattr -dr com.apple.quarantine ~/Library/Audio/Plug-Ins/Components/SineGrand.component
xattr -dr com.apple.quarantine ~/Library/Audio/Plug-Ins/VST3/SineGrand.vst3

   一行處理一個外掛，拿掉「從網路下載」的標記。
   其他東西都不會動到，整台 Mac 的保護還是開著。
   不用輸入密碼。沒有跳出任何訊息，就是成功了。
   出現「No such file or directory」（找不到檔案），表示外掛不在步驟 2 的資料夾裡。

   macOS 26.4 以上可能會跳出「Possible malware, Paste blocked」（可能是惡意軟體，已擋下貼上）。
   這是在終端機貼上文字時的一般提醒。
   先確認貼的只有上面那一行，再按「Paste Anyway」（仍要貼上）。

4. 打開 DAW，載入 Sine Grand
   Logic Pro：  新增 Software Instrument（軟體樂器）音軌。
                按 Instrument（樂器）插槽，選 AU Instruments > Sine Grand > Sine Grand（AU 樂器）。
   GarageBand： 到 GarageBand > Settings > Audio/MIDI（設定 > 音訊/MIDI），
                勾選「Enable Audio Units」（啟用音訊單元）。
                新增軟體樂器音軌，打開 Smart Controls（智慧型控制項目）。
                在 Plug-ins（外掛模組）區域，按 Instrument（樂器）插槽的右側，
                選 AU Instruments > Sine Grand > Sine Grand（AU 樂器）。
   其他 DAW：   新增樂器音軌，選「Sine Grand」。可能要先重新掃描外掛。

macOS 還是跳出警告
   每台 Mac 的字句可能不一樣，大意是 Apple 無法確認這個外掛有沒有惡意軟體。
   按「Done」（完成），不要按「Move to Trash」（丟到垃圾桶）。
   結束 DAW，重做步驟 3，再打開 DAW。
   如果外掛已經被丟到垃圾桶，從步驟 2 重來。

   網路上常提到「Open Anyway」（強制打開）按鈕，
   在 System Settings > Privacy & Security（系統設定 > 隱私權與安全性）裡。
   Apple 的說明是針對 App。換成外掛，按鈕可能不會出現，按了也不一定有用。用步驟 3 比較穩。
   不要為了這個外掛關掉 Gatekeeper（整台 Mac 的保護機制），沒有必要。

清單裡找不到 Sine Grand
   先把 Mac 重新開機，再找一次。
   Logic Pro 還是沒有的話，選 Logic Pro > Settings > Plug-in Manager（設定 > 外掛管理程式）。
   選取 Sine Grand，按「Reset & Rescan Selection」（重設並重新掃描選取的外掛）。
   如果還是顯示「failed validation」（驗證失敗），請告訴我們，並附上 macOS 和 Logic Pro 的版本。

移除
   結束 DAW，到步驟 2 的資料夾刪掉那兩個外掛。
   語言和其他幾項選擇存在下面這個資料夾，也可以一起刪掉：
     ~/Library/Application Support/SineGrand

VST 是 Steinberg Media Technologies GmbH 的註冊商標。
Audio Units、GarageBand、Logic Pro 和 macOS 是 Apple Inc. 的商標。

{credit}"""
howto_linux = f"""Sine Grand {version}, TEST BUILD for 64-bit Linux (x86-64), VST®3

This is a test build. It was built and checked by a machine in a small test program, not yet in a real DAW;
please expect rough edges and do not use it for work you cannot afford to lose.

1. Install WebKitGTK, which shows the window. Without it the DAW cannot load the plug-in at all. On many desktops it is already there.
   Ubuntu, Debian:  sudo apt install libwebkit2gtk-4.1-0
   Fedora:          sudo dnf install webkit2gtk4.1
   Other systems: look for the package that has libwebkit2gtk-4.1.so.0 in it. (4.0 and 6.0 are different libraries.)
2. Close your DAW.
3. Copy the folder SineGrand.vst3 to  ~/.vst3   (a hidden folder in your home folder). In a terminal, in this folder:
     mkdir -p ~/.vst3 && rm -rf ~/.vst3/SineGrand.vst3 && cp -r SineGrand.vst3 ~/.vst3/
4. Start the DAW, let it look for new plug-ins and add an instrument track with "Sine Grand".

Not in the list? This shows what is missing on your system (nothing, if all is well):
     ldd ~/.vst3/SineGrand.vst3/Contents/x86_64-linux/SineGrand.so | grep "not found"
A line with GLIBC_ in it means that the system is too old: it needs glibc GLIBC_NEEDED or later (Ubuntu 22.04, Debian 12 and newer have it, and every current Fedora).
A DAW installed as a Flatpak or Snap runs in a box of its own and may not see your system's WebKitGTK or the folder ~/.vst3.

The window stays empty? With some NVIDIA drivers WebKitGTK shows nothing. Start the DAW from a terminal like this:
     WEBKIT_DISABLE_DMABUF_RENDERER=1 name-of-your-daw
The window needs X11, or XWayland on a Wayland desktop.

To remove it, delete ~/.vst3/SineGrand.vst3. The window remembers its language and a few other choices in
~/.config/SineGrand  (you can delete that too).

VST is a registered trademark of Steinberg Media Technologies GmbH.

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
    for name, text in (("INSTALL.txt", howto_mac), ("INSTALL.zh-TW.txt", howto_mac_zh)) + files:
        (folder / name).write_text(text, encoding="utf-8")
    out = folder.with_name(folder.name + ".zip")
    out.unlink(missing_ok=True)
    subprocess.run(["ditto", "-c", "-k", "--keepParent", folder, out], check=True)
    print(out, out.stat().st_size // 1024, "KB")
    sys.exit()
if LINUX:
    folder = ROOT / "dist" / f"SineGrand-{version}-linux-x86_64-test"
    shutil.rmtree(folder, ignore_errors=True)
    shutil.copytree(BUILD / "out" / "SineGrand.vst3", folder / "SineGrand.vst3")
    needs = subprocess.run(["objdump", "-T", folder / "SineGrand.vst3/Contents/x86_64-linux/SineGrand.so"], check=True, capture_output=True, text=True).stdout
    glibc = max((tuple(map(int, v.split("."))) for v in re.findall(r"GLIBC_([\d.]+)", needs)))         # the newest C library that anything in it asks for
    print("needs glibc", ".".join(map(str, glibc)))
    assert glibc <= (2, 35) or "--try" in sys.argv, "built on a system that is too new: INSTALL.txt promises Ubuntu 22.04. --try packs it anyway, to test, never to pass on"
    for name, text in (("INSTALL.txt", howto_linux.replace("GLIBC_NEEDED", ".".join(map(str, glibc)))),) + files:
        (folder / name).write_text(text, encoding="utf-8")
    out = folder.with_name(folder.name + ".tar.gz")
    def nobody(f):                                          # not the name of whoever built it
        f.uid = f.gid = 0
        f.uname = f.gname = "root"
        return f
    with tarfile.open(out, "w:gz") as z:
        z.add(folder, folder.name, filter=nobody)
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
