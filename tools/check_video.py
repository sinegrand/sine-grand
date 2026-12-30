"""Does the video on the built web site (dist/site) play, and does only one thing sound at a time? Served from this computer, as on the web, with the browser's own rules about sound. Needs the internet.
usage: python tools/check_video.py <chrome, edge or brave .exe> [folder for screenshots] [--one: only English, wide]"""
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

SITE = Path(__file__).resolve().parent.parent / "dist" / "site"; bad = 0


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


def ok(name, good, more=""):
    global bad; bad += not good; print("ok  " if good else "FAIL", name, "" if good else more, flush=True)


web = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(SITE))); threading.Thread(target=web.serve_forever, daemon=True).start()
NOW = "()=>{const v=document.querySelector('video');return v?{at:v.currentTime,paused:v.paused}:null}"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=sys.argv[1], args=["--mute-audio"]); shots = next((Path(a) for a in sys.argv[2:] if a[:2] != "--"), None)
    for lang, file, w, h in (("en", "index.html", 1440, 820), ("zh", "zh.html", 1440, 820), ("en", "index.html", 390, 844), ("zh", "zh.html", 390, 844))[:1 if "--one" in sys.argv else 4]:
        me = f"{lang} {w}"; errs, tube = [], []; pg = b.new_page(viewport=dict(width=w, height=h)); wait = pg.wait_for_timeout; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("request", lambda r: tube.append(r.url) if not r.url.startswith(("http://127.0.0.1", "data:", "blob:")) else None)
        pg.goto(f"http://127.0.0.1:{web.server_port}/{file}"); fr = next(f for f in pg.frames if "play.html" in f.url); fr.wait_for_function("globalThis.piano && piano.node"); demo = lambda: fr.evaluate("document.getElementById('demo').ariaPressed") == "true"
        fr.click("#demo"); wait(500); on = demo(); pg.evaluate("document.getElementById('video').scrollIntoView({block:'center',behavior:'instant'})"); wait(1500)
        ok(f"{me}: the still is there, nothing from YouTube yet", pg.evaluate("document.querySelector('#video img').naturalWidth") == 1280 and not tube, tube[:3])
        if shots: pg.screenshot(path=shots / f"video_{lang}_{w}_before.png")
        box = pg.locator(".screen").bounding_box(); pg.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2); wait(300); ok(f"{me}: the video silences the piano's own demonstration", on and not demo(), [on, demo()])
        film = None
        for _ in range(60):
            wait(250); film = next((f for f in pg.frames if "youtube-nocookie.com/embed" in f.url), None); now = film and film.evaluate(NOW)
            if now and now["at"] > 1: break
        ok(f"{me}: one press and the video plays, in the page", bool(now) and now["at"] > 1 and not now["paused"], now or [f.url for f in pg.frames]); after = pg.locator(".screen").bounding_box(); ok(f"{me}: it fills the place of the still", abs(after["height"] - box["height"]) < 1 and abs(pg.locator(".screen iframe").bounding_box()["height"] - box["height"]) < 1, [box, after])
        if shots: pg.screenshot(path=shots / f"video_{lang}_{w}_after.png")
        play = lambda: (film.evaluate("document.querySelector('video').play()"), wait(700), not film.evaluate(NOW)["paused"])[2]; still = lambda: (wait(700), film.evaluate(NOW)["paused"])[1]
        press = lambda s, x, y: (pg.evaluate("s=>document.querySelector(s).scrollIntoView({block:'center',behavior:'instant'})", s), wait(400), pg.mouse.click(pg.locator(s).bounding_box()["x"] + x, pg.locator(s).bounding_box()["y"] + y))     # in the very moment of a jump a press would still land on what was there before
        press(".styles button[value='3']", 20, 20); ok(f"{me}: picking a sound for the piano stops the video", still())
        pg.wait_for_function("scrollY<2", timeout=8000); wait(300); again = play(); r = pg.locator("#piano").bounding_box(); pg.mouse.click(r["x"] + r["width"] * .5, r["y"] + r["height"] * .6); ok(f"{me}: touching the piano stops it too", again and still(), again)
        again = play(); press("#hear", 28, 28); ok(f"{me}: so does the single note", again and still(), again)
        ok(f"{me}: no errors", not errs, errs[:3]); pg.close()
    b.close()
print("failed:" if bad else "all good", bad or ""); sys.exit(bool(bad))
