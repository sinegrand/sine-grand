// Sound in a browser: the page prepares each note, an audio worklet (engine/player.js) adds the sines up.
function Sound(app) {
  const text = id => document.getElementById(id).textContent, raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), files = text("data").trim().split("\n");       // one line for each file of data/, in the order of PIANOS
  const file = (i, j) => files[PIANOS.slice(0, i).reduce((n, p) => n + p[2].length, j)], made = [], grand = i => made[i] ||= PIANOS[i][2].map((_, j) => PianoEngine.decode(raw(file(i, j)).buffer, PIANOS[i][3])), chosen = () => +(app.values.piano > .5); let ctx, node, up = false, slow = false; const post = (m, t) => node && node.port.postMessage(m, t || []);
  // keys that were not measured are worked out from their neighbours, which takes a hundredth of a second. Do that before somebody waits for it: from the middle outwards, one key at a time, whenever the page has nothing else to do. Then the other piano, so that changing over does not stop the picture
  const idle = globalThis.requestIdleCallback || (f => setTimeout(f, 60)); let run = 0;
  const ahead = (i, n, mine = ++run) => idle(() => { if (mine !== run) return; if (n < 176) { const k = 60 + (n & 1 ? -1 : 1) * (n + 1 >> 1); if (k >= 21 && k <= 108) PianoEngine.ready(grand(i), k); ahead(i, n + 1, mine); } else if (made.filter(Boolean).length < PIANOS.length) ahead(1 - i, 0, mine); });
  return {
    async boot() {
      try {
        ctx = new AudioContext({ latencyHint: "interactive" }); const src = text("engine");
        try { await ctx.audioWorklet.addModule("data:text/javascript;charset=utf-8," + encodeURIComponent(src)); }                 // a page opened straight from disk only accepts this form
        catch { await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([src], { type: "text/javascript" }))); }            // some web hosts only accept this one
        node = new AudioWorkletNode(ctx, "sine-grand", { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { rooms: PIANOS.map((_, i) => PianoEngine.roomOf(raw(file(i, 0).slice(0, 4096)).buffer)), wasm: raw(text("core").trim()), max: app.small ? 24 : 40, set: { ...app.values } } });
        node.port.onmessage = ({ data: m }) => { if (m.ready) { slow = !m.simd; app.state(); } else app.stat(m); }; node.onprocessorerror = () => app.tell("dead"); node.connect(ctx.destination); ctx.onstatechange = app.state; up = true; app.ready(); ahead(chosen(), 0);
      } catch (e) { app.fail(e.message); }
    },
    get up() { return up; }, get slow() { return slow; }, get running() { return !!ctx && ctx.state === "running"; }, get ctx() { return ctx; }, get node() { return node; },
    wake() { if (ctx && ctx.state !== "running") ctx.resume(); },                                                                  // browsers keep a page silent until the first click or key
    on(k, v) { if (!up) return; const x = PianoEngine.prep(grand(chosen()), k, v, ctx.sampleRate, app.values); post(["on", x], [x.F.buffer, x.info.buffer, x.S.buffer, x.ix.buffer, x.noise.buffer]); },
    off(k) { post(["off", k]); }, pedal(x) { post(["ped", x]); }, flip() {}, motion() {}, glow() {}, stop() { post(["stop"]); }, set(id, v) { post(["set", [id, v]]); if (id === "piano") ahead(+(v > .5), 0); },
    down: () => false, grab() {}, drop() {}, lang() {},
  };
}
