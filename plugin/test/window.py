"""Click around in the real plug-in window (Windows) and check that sound, settings and language arrive on the other side.
usage: python plugin/test/window.py <host.exe> <SineGrand.vst3>     needs: pip install playwright
The window opens behind everything else and does not take the focus. Nothing reaches the speakers."""
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

HOST, PLUG = map(os.path.abspath, sys.argv[1:3])
PORT = 9377
FLAGS = f"--remote-debugging-port={PORT} --disable-backgrounding-occluded-windows --disable-features=CalculateNativeWinOcclusion"
bad = 0


def check(ok, what):
    global bad
    print("pass " if ok else "FAIL ", what, flush=True)
    bad += not ok


def opened(seconds, program=HOST, port=PORT):
    p = subprocess.Popen([program, PLUG, "window", str(seconds), "1"], stdout=subprocess.PIPE, text=True, env=dict(os.environ, QUIET_HOST="1", WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=FLAGS.replace(str(PORT), str(port))))
    running.append(p); lines = []
    threading.Thread(target=lambda: [lines.append(x.rstrip()) for x in p.stdout], daemon=True).start()
    return p, lines


def page(pw, port=PORT):
    for _ in range(60):
        try:
            br = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{port}")
            break
        except Exception:
            time.sleep(.2)
    else:
        sys.exit("the window does not open")
    for _ in range(50):
        pg = next((x for c in br.contexts for x in c.pages), None)
        if pg and pg.locator("#ped").count():
            return br, pg
        time.sleep(.1)
    sys.exit("the window stays empty")


def loud(lines):
    return [float(x.split()[1]) for x in lines if x.startswith("loudest")]


def value(pg, name):
    return float(pg.evaluate("i => document.getElementById(i).value", name))


def language(pg):
    return pg.evaluate("document.documentElement.lang")


# the window keeps the language, the glow, the picture and the pedal in a few small files that every Sine Grand on this computer shares. They go back to what they were, however this ends
OWN = Path(os.environ.get("APPDATA", "")), Path(os.environ.get("LOCALAPPDATA", ""))
OWN = [p / "SineGrand" for p in OWN if str(p) not in ("", ".")]
kept = {f: f.read_bytes() for d in OWN if d.is_dir() for f in d.iterdir() if f.is_file()}


def put_back():
    for d in OWN:
        for f in (d.iterdir() if d.is_dir() else ()):
            if f.is_file() and f not in kept: f.unlink()
    for f, was in kept.items():
        if not f.is_file() or f.read_bytes() != was: f.write_bytes(was)


running = []
try:
    with sync_playwright() as pw:
        p, L = opened(60)
        br, pg = page(pw)
        time.sleep(1.8)
        check(max(loud(L)[-2:]) == 0, "silent before anything is touched")
        w, h = pg.evaluate("[innerWidth, innerHeight]")
        x, y = w * .455, h * .85                                # a white key near the middle
        number = pg.evaluate("Object.fromEntries(Object.entries(SETTINGS).map(([k, v]) => [k, v[0]]))")
        high = pg.evaluate("k=>new Promise(r=>{const m=new Float32Array(352),t=performance.now();piano.on(k,96);const f=()=>{const b=piano.stat?.b;if(b)for(let i=0;i<352;i++)m[i]=Math.max(m[i],b[i]);if(performance.now()-t<450)return setTimeout(f,15);piano.off(k);r(Array.from({length:88},(_,i)=>Math.max(...m.slice(4*i,4*i+4))))};f()})", 96); low = [i + 21 for i in range(88) if high[i] > 5e-4 and i + 21 < 95]; check(high[75] > .02 and not low, f"a high note lights no low strings ({high[75]:.3f}, {low})"); time.sleep(1)
        n = len(L); pg.locator("#set").click(); time.sleep(.3); check(pg.locator("#p-reverb").is_visible(), "the second page opens")
        for name in ("p-reverb", "resonance"):                  # Home: all the way down, so that only the key itself is heard
            pg.locator("#" + name).focus(); pg.keyboard.press("Home"); time.sleep(.1)
        time.sleep(.3); told = [s for s in L[n:] if "let go" in s]; check(len(told) == 2 and all("at 0.00" in s for s in told), f"reverb and resonance off reach the DAW ({told})")
        pg.locator("#back").click(); time.sleep(.2)
        n = len(L); pg.mouse.move(x, y); pg.mouse.down(); time.sleep(1.3); held = max(loud(L[n:])); pg.mouse.up(); time.sleep(2.2); after = loud(L)[-1]
        check(held > .01, f"a click on a key sounds ({held})")
        check(after < held / 100, f"letting go stops it ({after})")
        check(any("host has the keyboard" in s for s in L), "after the click the DAW has the keyboard back")
        n = len(L); pg.keyboard.press("a"); pg.keyboard.press("z"); time.sleep(.8)
        check(max(loud(L[n:])) < held / 100, "letters on the computer keyboard play nothing inside a DAW")

        for name in ("vol", "tone"):
            i = number[name]
            b = pg.locator(f".dial:has(#{name}) svg").bounding_box(); cx, cy = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2; n = len(L); seen = []
            pg.mouse.move(cx, cy); pg.mouse.down()
            for k in range(12):
                pg.mouse.move(cx, cy + 4 * k); time.sleep(.03); seen.append(value(pg, name))
            pg.mouse.up(); t0 = time.time()
            while time.time() - t0 < 3 and not any("let go" in s for s in L[n:]): time.sleep(.02)
            late = time.time() - t0; told = [s for s in L[n:] if "DAW" in s]
            check(len(told) == 2 and f"setting {i} let go" in told[1], f"{name}: the DAW hears it, {late:.2f} s after letting go ({told[-1:]})")
            check(seen == sorted(seen, reverse=True) and seen[0] > seen[-1] == value(pg, name), f"{name}: the knob follows the hand and stays ({seen[0]:.0f} to {seen[-1]:.0f})")
        n = len(L); pg.locator("#set").click(); pg.locator("#room").click(); time.sleep(.4); told = [s for s in L[n:] if "DAW" in s]
        check(len(told) == 2 and "setting 2 let go after 1 changes at 0.00" in told[1], "room noise off reaches the DAW")
        n = len(L); b = pg.locator("#press .grip").first.bounding_box(); cx, cy = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2; pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx - 60, cy, steps=6); pg.mouse.up(); time.sleep(.5); told = {int(re.search(r"setting (\d+)", s)[1]) for s in L[n:] if "let go" in s}
        check(told == {21, 28} and value(pg, "comp") == 100 and value(pg, "thresh") < -24, f"dragging in the compressor picture reaches the DAW (settings {told}, threshold {value(pg, 'thresh')})")
        pg.mouse.move(x, y); pg.mouse.down(); time.sleep(.4); s = pg.locator("#pressing").inner_text(); lit = pg.evaluate("+document.querySelector('#press .now').style.opacity"); pg.mouse.up(); lean = pg.evaluate("[...document.querySelectorAll('#vu .needle')].map(n => +n.style.transform.match(/-?[\\d.]+/)[0])"); check(len(lean) == 1 and lean[0] > -28, f"the level needle moves ({lean})"); check(lit == 1 and re.search(r"[1-9]", s), f"and the window shows what the plug-in's compressor does ({s})")
        pg.locator("#back").click(); n = len(L); pg.locator("#sound").click(); pg.locator("#sounds button").nth(3).click(); time.sleep(.5); told = {int(re.search(r"setting (\d+)", s)[1]) for s in L[n:] if "let go" in s}
        check(len(told) >= 3, f"choosing a sound tells the DAW every setting it changes ({len(told)})"); check(pg.locator("#ped svg").is_visible(), "the pedals are drawn")
        n = len(L); pg.locator("#from").click(); check(pg.locator("#credits").is_visible() and pg.locator("#credits a").count() == 0 and all(x in pg.locator("#credits").inner_text() for x in ("CC BY 3.0", "CC BY 4.0", "Alexander Holm", "bitKlavier", "Matthew Wang")), "credits: both sources and licences, no links inside a DAW"); pg.keyboard.press("Escape")
        for i, name in ((0, "Salamander"), (1, "Concert D")):
            n = len(L); pg.locator("#pianos button").nth(i).click(); time.sleep(.4); told = [s for s in L[n:] if "DAW" in s]; b4 = len(L); pg.mouse.move(x, y); pg.mouse.down(); time.sleep(1.1); heard = max(loud(L[b4:])); pg.mouse.up(); time.sleep(.8)
            check(len(told) == 2 and f"setting {number['piano']} let go after 1 changes at {i}.00" in told[1] and pg.locator("#pianos output").inner_text() == name and heard > .003, f"switching to {name} reaches the DAW and it sounds ({told[-1:]}, {heard})")
        flip = lambda: pg.evaluate("document.getElementById('flip').ariaPressed") == "true"; ped = lambda: pg.evaluate("document.getElementById('ped').ariaPressed") == "true"; had = flip()
        if had: pg.locator("#flip").click(); time.sleep(.3)
        n = len(L); pg.locator("#flip").click(); time.sleep(.4); told = [s for s in L[n:] if "DAW" in s]; check(flip() and len(told) == 2 and f"setting {number['flip']} let go after 1 changes at 1.00" in told[1], f"reversing the pedal reaches the DAW ({told[-1:]})")
        pg.locator("#ped").click(); time.sleep(.3); a = ped(); n = len(L); pg.mouse.move(x, y); pg.mouse.down(); time.sleep(.4); pg.mouse.up(); time.sleep(1.8); ring = loud(L)[-1]; pg.locator("#ped").click(); time.sleep(2); quiet = loud(L)[-1]
        check(a and not ped() and ring > .003 and quiet < ring / 20, f"the pedal on the screen is not reversed: it holds the note, a second click lets go ({ring}, {quiet})")
        pg.locator("#ped").click(); pg.mouse.move(x, y); pg.mouse.down(); time.sleep(.4); pg.mouse.up(); time.sleep(.5); ring = loud(L)[-1]; pg.locator("#set").click(); pg.locator("#stop").click(); time.sleep(1.7); quiet = loud(L)[-1]            # the host tells the loudest of every half second, so the last word must be about a half second well after the click
        check(ring > .003 and quiet < ring / 100 and not ped(), f"Stop all silences a held pedal ({ring}, {quiet})")
        step = lambda: pg.evaluate("+document.getElementById('motion').dataset.v"); first = step(); goto = lambda x: pg.evaluate("x=>{const b=document.getElementById('motion');for(let i=0;i<3&&+b.dataset.v!==x;i++)b.click()}", x)
        more = pg.is_visible("#more"); goto(2); pg.evaluate("more(false)"); time.sleep(3); q = pg.locator("#str").bounding_box(); damper = lambda: hash(pg.screenshot(clip=dict(x=q["x"] + q["width"] * 27.5 / 88 - 12, y=q["y"] + q["height"] - 80, width=34, height=60)))
        rest = damper(); pg.evaluate("piano.on(48,90)"); time.sleep(.6); up = damper(); pg.evaluate("piano.off(48)"); time.sleep(1); check(up != rest and damper() == rest, "with the strings standing still the damper of a key still goes up and comes down"); goto(first); pg.evaluate("x=>more(x)", more); time.sleep(.3)
        pg.locator("#motion").click(); time.sleep(.2); then = step(); check(then == (first + 1) % 3, f"the picture has three steps ({first} to {then})"); glow = lambda: pg.evaluate("document.getElementById('shine').value"); shone = glow(); pg.evaluate("v=>{const e=document.getElementById('shine');e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t))}", 35); time.sleep(.2); pg.locator("#back").click()
        vol = value(pg, "vol"); n = len(L); pg.mouse.move(x, y); pg.mouse.down(); time.sleep(1.3); low = max(loud(L[n:])); pg.mouse.up()
        check(0 < low < held * (vol / 70) ** 2 * 1.6, f"and the key is softer now ({low}, volume {vol:.0f})")

        def choose(code):
            pg.locator("#lang").click(); pg.locator(f'#langs button[value="{code}"]').click(); time.sleep(.5)
        old = pg.evaluate("document.querySelector('#langs button[aria-pressed=true]').value"); was = language(pg); choose("ja" if old != "ja" else "de"); now = language(pg)
        check(now != was and pg.locator("#langs button").count() == 10, f"ten languages, {was} to {now}")
        br.close(); p.wait(75)
        p, L = opened(20)
        br, pg = page(pw); time.sleep(.5)
        check(language(pg) == now, "the language is remembered next time")
        check(step() == then, "the step of the picture is remembered next time"); check(glow() == "35", f"the glow of the overtones is remembered next time ({glow()})"); pg.evaluate("v=>{const e=document.getElementById('shine');e.value=v;for(const t of ['input','change'])e.dispatchEvent(new Event(t))}", shone); pg.locator("#set").click(); [pg.locator("#motion").click() for _ in range(2)]; time.sleep(.2); check(step() == first, "and back again"); pg.locator("#back").click()
        check(flip(), "a reversed pedal is remembered next time"); pg.locator("#ped").click(button="right"); time.sleep(.3); check(not flip(), "a right click on the pedals turns it back")
        if had: pg.locator("#flip").click()
        choose(old)                                             # back to what it was
        with tempfile.TemporaryDirectory() as folder:           # another program, with other start options, while the first window is still open
            other = shutil.copy(HOST, os.path.join(folder, "other-daw.exe")); p2, _ = opened(4, other, PORT + 1)
            try: page(pw, PORT + 1)[0].close(); both = True
            except SystemExit: both = False
            check(both, "two programs can have the window open at the same time"); p2.wait(30)
        br.close(); p.wait(30)
        check(p.returncode == 0, "closed cleanly")
finally:
    for p in running:                                       # a window that is still open would write its own settings again
        if p.poll() is None: p.kill(); p.wait(10)
    put_back()
print("\nfailed:", bad)
sys.exit(bad > 0)
