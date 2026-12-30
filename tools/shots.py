"""Open the built page in a real browser (muted, throw-away profile), play it and take pictures.
usage: python tools/shots.py <browser.exe> <folder> [names...]"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

exe, folder = sys.argv[1], Path(sys.argv[2]); want = set(sys.argv[3:]); folder.mkdir(parents=True, exist_ok=True)
URL = (Path(__file__).resolve().parent.parent / "dist" / "sine-grand.html").as_uri()
CHORD = [(38, 92), (45, 70), (50, 74), (57, 80), (62, 84), (66, 90), (74, 104)]
VIEWS = {  # name: (width, height, scale, query, what to do)
    "idle": (1440, 820, 1, "?lang=en", "none"), "chord": (1440, 820, 1, "?lang=en", "chord"), "chord-zh": (1440, 820, 1, "?lang=zh", "chord"), "low": (1440, 820, 1, "?lang=zh", "low"), "pedal": (1440, 820, 1, "?lang=en", "pedal"), "big": (1920, 1000, 1, "?lang=en", "chord"),
    "small": (1100, 640, 1, "?lang=zh", "chord"), "tiny": (1000, 560, 1, "?lang=de", "chord"), "plugin": (1200, 680, 1, "?lang=en&host=plugin", "chord"), "phone": (390, 844, 2, "?lang=en", "chord"), "phone-wide": (844, 390, 2, "?lang=en", "chord"), "help": (1440, 820, 1, "?lang=en", "help"),
    "set": (1440, 820, 1, "?lang=en", "set"), "set-zh": (1440, 820, 1, "?lang=zh", "set"), "set-plugin": (1200, 680, 1, "?lang=en&host=plugin", "set"), "set-plugin-de": (1200, 680, 1, "?lang=de&host=plugin", "set"), "set-tiny": (1000, 560, 1, "?lang=es", "set"), "set-big": (1920, 1000, 1, "?lang=zh", "set"), "set-phone": (390, 844, 2, "?lang=ja", "set"),
    "sounds": (1200, 620, 1, "?lang=en&host=plugin", "sounds"), "sounds-phone": (390, 844, 2, "?lang=en", "sounds"), "langs": (1200, 620, 1, "?lang=en&host=plugin", "langs"),
}
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=exe, headless=True, args=["--mute-audio"])
    for name, (w, h, s, q, act) in VIEWS.items():
        if want and name not in want: continue
        cx = b.new_context(viewport=dict(width=w, height=h), device_scale_factor=s, has_touch="phone" in name, is_mobile="phone" in name); p = cx.new_page(); errs = []
        p.on("pageerror", lambda e: errs.append(str(e))); p.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        p.goto(URL + q); p.wait_for_function("globalThis.piano && piano.node"); p.mouse.click(w * .3, 4); p.wait_for_timeout(300)
        if act in ("set", "sounds", "langs", "help"): p.click("#" + {"set": "set", "sounds": "sound", "langs": "lang", "help": "how"}[act]); p.wait_for_timeout(100)
        if act in ("chord", "set", "sounds"): p.evaluate("a=>a.forEach(([k,v])=>piano.on(k,v))", CHORD); p.wait_for_function("piano.stat && piano.stat.v == 7"); p.wait_for_timeout(300)
        if act == "low": p.evaluate("[[26,110],[33,96],[38,96]].forEach(([k,v])=>piano.on(k,v))"); p.wait_for_timeout(350)
        if act == "pedal": p.evaluate("(()=>{piano.pedal('t',true);[[41,84],[53,80],[60,88],[69,96],[76,104],[84,96]].forEach(([k,v],i)=>setTimeout(()=>{piano.on(k,v);setTimeout(()=>piano.off(k),120)},i*70))})()"); p.wait_for_timeout(900)
        info = p.evaluate("({wide:document.documentElement.scrollWidth>innerWidth,tall:document.documentElement.scrollHeight-innerHeight,more:document.getElementById('more').scrollHeight-document.getElementById('more').clientHeight,v:piano.stat?.v,m:piano.stat?.m})")
        p.screenshot(path=str(folder / f"{name}.png")); print(name, info, errs or ""); cx.close()
    b.close()
