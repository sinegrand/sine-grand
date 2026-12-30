"""Try the built web site (dist/site) in a real browser, opened straight from the disk like a visitor who saved it.
usage: python tools/build_site.py && python tools/check_site.py <chrome, edge or brave .exe> [folder for screenshots]"""
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

SITE = Path(__file__).resolve().parent.parent / "dist" / "site"
FAKE = "globalThis.__in={name:'Test Keys',state:'connected',onmidimessage:null};globalThis.__acc={inputs:new Map([['a',__in]]),onstatechange:null};navigator.requestMIDIAccess=async()=>__acc;"
LINES = "()=>[...document.querySelectorAll('h1,h2,h3')].filter(e=>e.getClientRects().length).map(e=>{const g=document.createRange();g.selectNodeContents(e);return [e.textContent,new Set([...g.getClientRects()].map(r=>Math.round(r.top))).size]}).filter(x=>x[1]>2)"
WIDE = "()=>{const w=document.documentElement.clientWidth;return [document.documentElement.scrollWidth-w,...[...document.querySelectorAll('main *,footer *,header *')].filter(e=>!e.closest('figure')&&!e.closest('svg')&&!e.matches('.strings')&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&(e.getBoundingClientRect().right>w+1||e.getBoundingClientRect().left<-1)).map(e=>e.tagName+'.'+e.className)].slice(0,4)}"
bad = 0


def ok(name, good, more=""):
    global bad; bad += not good; print("ok  " if good else "FAIL", name, "" if good else more, flush=True)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=sys.argv[1], args=["--autoplay-policy=no-user-gesture-required", "--mute-audio"]); shots = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    for lang, file, other in (("en", "index.html", "zh.html"), ("zh", "zh.html", "index.html")):
        errs = []; pg = b.new_page(viewport=dict(width=1440, height=820)); pg.add_init_script(FAKE); pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None); pg.on("requestfailed", lambda r: errs.append("not loaded: " + r.url))
        away = []; pg.on("request", lambda r: away.append(r.url) if r.url.startswith("http") else None)
        pg.goto((SITE / file).as_uri()); fr = next(f for f in pg.frames if "play.html" in f.url); fr.wait_for_function("globalThis.piano && piano.node"); wait = pg.wait_for_timeout
        ok(f"{lang}: the piano is up, in the same language", fr.evaluate("document.documentElement.lang").startswith(lang), fr.evaluate("document.documentElement.lang"))
        ok(f"{lang}: the piano may ask for MIDI", fr.evaluate("document.featurePolicy.allowsFeature('midi')"))
        ok(f"{lang}: the piano and the start of the page fit the first screen", pg.evaluate("(()=>{const r=document.getElementById('piano').getBoundingClientRect();return r.top===56&&r.bottom<innerHeight&&r.bottom>innerHeight-90})()"), pg.evaluate("document.getElementById('piano').getBoundingClientRect().bottom"))

        # playing: computer keys straight away, without a click first
        wait(400); pg.keyboard.down("KeyQ"); n = fr.evaluate("()=>new Promise(r=>{const t=performance.now(),f=()=>{const v=piano.stat?.v||0;v||performance.now()-t>5000?r(v):setTimeout(f,50)};f()})"); pg.keyboard.up("KeyQ"); ok(f"{lang}: a computer key plays without clicking first", n >= 1, n)
        fr.click("#midi"); wait(300); ok(f"{lang}: MIDI inside the page, the letters go away", fr.evaluate("document.documentElement.hasAttribute('data-wired')")); fr.evaluate("__in.onmidimessage({data:new Uint8Array([0x90,60,90]),timeStamp:performance.now()})"); wait(300); n = fr.evaluate("piano.stat?.v||0"); fr.evaluate("__in.onmidimessage({data:new Uint8Array([0x80,60,0]),timeStamp:performance.now()})"); ok(f"{lang}: a MIDI key plays", n >= 1, n)

        # scrolling over the piano moves the page; out of sight it rests and lets go of the keys
        pg.mouse.move(700, 300); pg.mouse.wheel(0, 900); wait(900); y = pg.evaluate("scrollY"); ok(f"{lang}: the wheel over the piano scrolls the page", y > 300, y)
        pg.evaluate("document.getElementById('sounds').scrollIntoView({behavior:'instant'})"); wait(500); c = "()=>new Promise(r=>{const p=WebGL2RenderingContext.prototype,o=p.clear;let n=0;p.clear=function(x){n++;return o.call(this,x)};piano.on(48,100);setTimeout(()=>{p.clear=o;piano.off(48);r(n)},700)})"
        n = fr.evaluate(c); ok(f"{lang}: out of sight the piano draws nothing, not even while a note sounds", n == 0, n); ok(f"{lang}: out of sight it lets go of the keyboard", pg.evaluate("document.activeElement.tagName") != "IFRAME")
        ok(f"{lang}: the name shows up in the bar", pg.evaluate("getComputedStyle(document.querySelector('.name')).visibility") == "visible")

        # a sound picked further down
        names = pg.eval_on_selector_all(".styles button", "L=>L.map(b=>b.textContent)"); ok(f"{lang}: 18 sounds in 8 groups", len(names) == 18 and pg.locator(".styles h3").count() == 8, names)
        pg.click(".styles button[value='9']"); pg.wait_for_function("scrollY<5", timeout=5000); wait(500); got = fr.evaluate("document.querySelector('#sound b').textContent"); ok(f"{lang}: picking a sound changes the piano and goes back up to it", got == names[9] or got in names[9] or names[pg.evaluate("9")] in got, got); n = fr.evaluate(c); ok(f"{lang}: back in sight a note moves its string", n > 5, n)

        # the video, opened from the disk: the link leads to YouTube in a new tab, the page itself stays free of it. The rest is in check_video.py
        pg.context.route("https://www.youtube.com/**", lambda r: r.fulfill(body="YouTube")); pg.evaluate("document.getElementById('video').scrollIntoView({block:'center',behavior:'instant'})"); wait(900)
        with pg.expect_popup() as tab: pg.click("#video")
        tab.value.wait_for_url("https://www.youtube.com/**", timeout=8000)
        ok(f"{lang}: from the disk the video opens on YouTube", tab.value.url.startswith("https://www.youtube.com/watch?v=") and pg.locator(".screen iframe").count() == 0, tab.value.url); tab.value.close()

        # one note
        pg.evaluate("document.getElementById('note').scrollIntoView({behavior:'instant'})"); wait(300); seen = []; marks = pg.evaluate("JSON.parse(document.getElementById('data').textContent).marks")
        for at in (0, 100, 200, 300): pg.evaluate("v=>{const s=document.getElementById('amount');s.value=v;s.dispatchEvent(new Event('input'))}", at); seen.append(int(pg.inner_text("#n")))
        ok(f"{lang}: the slider goes from 1 over the string and what beats with it to all of the sine waves", seen == [1, *marks], seen)
        pg.focus("#amount"); pg.keyboard.press("Home"); wait(200); one = pg.evaluate("globalThis.lastNote"); pg.keyboard.press("End"); wait(200); full = pg.evaluate("globalThis.lastNote"); ok(f"{lang}: letting go of the slider plays it", one["n"] == 1 and full["n"] == marks[2] and .02 < one["peak"] < full["peak"] < .98, [one, full])
        r = pg.locator("#amount").bounding_box(); pg.mouse.move(r["x"] + r["width"] - 12, r["y"] + 28); pg.mouse.down(); pg.mouse.move(r["x"] + r["width"] * .5, r["y"] + 28, steps=6); n = int(pg.inner_text("#n")); pg.mouse.up(); wait(250); ok(f"{lang}: dragging it with the mouse", marks[0] < n < marks[1] and pg.evaluate("lastNote.n") == int(pg.inner_text("#n")), n)

        # the way to the download
        pg.click(".bar .btn"); wait(900); ok(f"{lang}: the button in the bar goes to the download", pg.evaluate("Math.abs(document.getElementById('get').getBoundingClientRect().top-56)<4||document.getElementById('get').getBoundingClientRect().top<innerHeight/2"))
        shop = pg.get_attribute("#buy", "href"); pg.click("#buy") if shop == "#get" else None; wait(200)
        if shop == "#get": ok(f"{lang}: no shop yet, and the button says so", pg.locator("dialog[open]").count() == 1); pg.keyboard.press("Escape"); ok(f"{lang}: Escape closes that", pg.locator("dialog[open]").count() == 0)
        else: ok(f"{lang}: the button leads to the shop, no trace of the preview", shop.startswith("https://") and pg.locator("dialog").count() == 0, shop)
        ok(f"{lang}: the other language is one click away", pg.get_attribute(".lang", "href") == other); links = pg.eval_on_selector_all("a[href^='#']", "L=>L.map(a=>a.getAttribute('href')).filter(h=>!document.querySelector(h))"); ok(f"{lang}: every link inside the page leads somewhere", not links, links)

        # how it looks, at five sizes
        for w, h in ((1920, 1000), (1440, 820), (1366, 650), (768, 1024), (390, 844)):
            pg.set_viewport_size(dict(width=w, height=h)); wait(150); lines, wide = pg.evaluate(LINES), pg.evaluate(WIDE); ok(f"{lang} {w}: headings in two lines at most", not lines, lines); inner = fr.evaluate("document.documentElement.scrollHeight-innerHeight"); ok(f"{lang} {w}: the piano fits its frame", inner <= 0, inner); cut = pg.evaluate("(()=>{scrollTo({top:innerHeight*1.6,behavior:'instant'});const n=document.querySelector('.name');return new Promise(r=>setTimeout(()=>r(n.scrollWidth-n.clientWidth),250))})()"); ok(f"{lang} {w}: the name in the bar is not cut off", cut <= 0, cut); ok(f"{lang} {w}: nothing sticks out sideways", wide[0] <= 0 and len(wide) == 1, wide)
        total = pg.evaluate("document.documentElement.scrollHeight")
        for y in range(0, total, 500): pg.evaluate("y=>scrollTo({top:y,behavior:'instant'})", y); wait(60)
        wait(900); ok(f"{lang}: every picture is there", pg.evaluate("[...document.images].every(i=>i.complete&&i.naturalWidth>100)")); hid = pg.evaluate("[...document.querySelectorAll('.rise')].filter(e=>getComputedStyle(e).opacity<1).map(e=>e.textContent.slice(0,30))"); ok(f"{lang}: nothing stays hidden after scrolling", not hid, hid)
        ok(f"{lang}: no errors", not errs, errs[:4]); ok(f"{lang}: nothing is loaded from elsewhere", not away, away[:3])
        said = pg.evaluate("Object.fromEntries([...document.querySelectorAll('meta[property]')].map(m=>[m.getAttribute('property'),m.content]))"); picture = SITE / said["og:image"].split(".github.io/")[-1]; pg.context.route("https://share.test/**", lambda r: r.fulfill(path=picture)) if picture.is_file() else None
        size = pg.evaluate("()=>new Promise(r=>{const i=new Image();i.onload=()=>r([i.naturalWidth,i.naturalHeight]);i.onerror=()=>r(0);i.src='https://share.test/x.jpg'})") if picture.is_file() else 0; ok(f"{lang}: a link to it that is passed on shows a picture, the right page and a title", said["og:image"].startswith("https://") and size == [int(said["og:image:width"]), int(said["og:image:height"])] and said["og:url"].endswith("/zh.html" if lang == "zh" else ".io/") and said["og:title"] and said["og:description"], [size, said])
        html = (SITE / file).read_text(encoding="utf-8"); badge = pg.evaluate("(()=>{const i=document.querySelector('.vst img'),r=i.getBoundingClientRect();return [i.naturalWidth>0,r.width]})()"); ok(f"{lang}: the VST Compatible logo is next to the plug-in, at least 20 mm wide", badge[0] and badge[1] >= 76 and "VST®" in html, badge); ok(f"{lang}: no brand names that are not ours to use", not re.search("yamaha|steinway|pianoteq|bösendorfer", html, re.I)); pg.close()
        if shots:
            views = []                                      # both widths at the same time, screen by screen
            for w, h in ((1440, 820), (390, 844)): q = b.new_page(viewport=dict(width=w, height=h)); q.goto((SITE / file).as_uri()); views.append([q, w, h, 0])
            for v in views: next(f for f in v[0].frames if "play.html" in f.url).wait_for_function("globalThis.piano && piano.node")
            views[0][0].wait_for_timeout(700); i = 0
            while views:
                for v in views: q, w, h, y = v; v.append(q.evaluate("y=>{scrollTo({top:y,behavior:'instant'});return y>=document.documentElement.scrollHeight-innerHeight}", y))
                views[0][0].wait_for_timeout(1300)
                for v in views: v[0].screenshot(path=shots / f"{lang}_{v[1]}_{i:02d}.png"); v[3] += v[2] - 60
                for v in [v for v in views if v[4]]: v[0].close()
                views = [v[:4] for v in views if not v[4]]; i += 1
    b.close()
print("failed:" if bad else "all good", bad or ""); sys.exit(bool(bad))
