"""How long does one picture take while many notes ring? usage: python tools/smooth.py <browser.exe>"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = (Path(__file__).resolve().parent.parent / "dist" / "sine-grand.html").as_uri()
JS = """()=>new Promise(done=>{const T=[];let raf=window.requestAnimationFrame,last=performance.now(),gaps=[];const o=CanvasRenderingContext2D.prototype,t0=last;
piano.pedal('t',true);let i=0;const h=setInterval(()=>{for(const k of [0,7,16,24]){const q=26+(i*5)%30+k;piano.on(q,100);setTimeout(()=>piano.off(q),60)}i++},120);
(function f(n){gaps.push(n-last);last=n;n-t0<5000?raf(f):(clearInterval(h),piano.pedal('t',false),gaps=gaps.slice(5).sort((a,b)=>a-b),done({pictures:gaps.length,typical:gaps[gaps.length>>1].toFixed(1),slowest1in100:gaps[Math.floor(gaps.length*.99)].toFixed(1),worst:gaps.at(-1).toFixed(1),voices:piano.stat.v}))})(last)})"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=sys.argv[1], headless=True, args=["--mute-audio"])
    for w, h, s in ((1440, 820, 1.25), (2560, 1300, 1)):
        p = b.new_context(viewport=dict(width=w, height=h), device_scale_factor=s).new_page(); p.goto(URL); p.wait_for_function("globalThis.piano && piano.node"); p.mouse.click(9, 3); p.wait_for_timeout(300); print(w, h, s, p.evaluate(JS))
    b.close()
