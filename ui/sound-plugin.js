// Sound inside a DAW: the notes go to the plug-in (plugin/SineGrand.cpp), which plays them and sends back what is sounding.
// IPlugSendMsg and the names SPVFD, SAMFD ... are how iPlug2 talks to a web page.
Sound.badge = "data:image/svg+xml;base64,VST_LOGO";                       // tools/build.py puts it in
function Sound(app) {
  const BY = []; for (const id in SETTINGS) BY[SETTINGS[id][0]] = id;                                                               // by the number in the plug-in. One of them is not used
  const send = m => IPlugSendMsg(m), midi = (s, a, b) => send({ msg: "SMMFUI", statusByte: s, dataByte1: a, dataByte2: b });
  const hits = new Uint8Array(88), down = new Uint8Array(88), mine = new Uint8Array(88); const held = new Set(); let first = true;
  globalThis.SPVFD = (i, x) => { const id = BY[i]; if (id && !held.has(id)) app.param(id, SETTINGS[id][1] + x * (SETTINGS[id][2] - SETTINGS[id][1])); };        // a setting changed: automation, a preset, a project that was opened
  globalThis.SCVFD = globalThis.SCMFD = globalThis.SMMFD = () => {};
  globalThis.SAMFD = (tag, size, data) => {
    if (tag !== 1) return; const b = Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer, [loud, rings, ...top] = new Float32Array(b, 1760, 4), n = new Int32Array(b, 1776, 4), h = new Uint8Array(b, 1792, 88), d = new Uint8Array(b, 1880, 88); let struck = false;
    app.stat({ b: new Float32Array(b, 0, 352), o: new Float32Array(b, 1408, 88), m: n[0], v: n[1], loud, rings, top }); app.foot(n[2] > 0);
    for (let i = 0; i < 88; i++) {
      if (h[i] !== hits[i]) { hits[i] = h[i]; if (mine[i]) mine[i]--; else if (!first) { struck = true; app.hit(i + 21); } }                              // a note clicked here has already moved its string
      if (d[i] !== down[i]) { down[i] = d[i]; app.down(i + 21); }
    }
    if (struck) app.felt(n[3]); first = false;
  };
  return {
    boot() {}, up: true, slow: false, running: true, wake() {},
    on(k, v) { mine[k - 21]++; midi(144, k, v); }, off(k) { midi(128, k, 0); }, pedal(x) { send({ msg: "SAMFUI", msgTag: 4, ctrlTag: x ? 1 : 0 }); }, flip(x) { send({ msg: "SAMFUI", msgTag: 5, ctrlTag: x }); },
    stop() { midi(176, 120, 0); }, motion(i) { send({ msg: "SAMFUI", msgTag: 6, ctrlTag: i }); }, glow(x) { send({ msg: "SAMFUI", msgTag: 7, ctrlTag: x }); },                                              // the pedal on the screen is never reversed
    set(id, v) { const [i, lo, hi] = SETTINGS[id]; send({ msg: "SPVFUI", paramIdx: i, value: (v - lo) / (hi - lo) }); },
    grab(id) { held.add(id); send({ msg: "BPCFUI", paramIdx: SETTINGS[id][0] }); }, drop(id) { held.delete(id); send({ msg: "EPCFUI", paramIdx: SETTINGS[id][0] }); },
    down: k => down[k - 21] > 0, lang(i) { send({ msg: "SAMFUI", msgTag: 2, ctrlTag: i }); },
  };
}
for (const t of ["pointerup", "pointercancel"]) addEventListener(t, () => setTimeout(IPlugSendMsg, 0, { msg: "SAMFUI", msgTag: 3, ctrlTag: 0 }));                    // give the keyboard back to the DAW after every click
Sound.inside = true;
Sound.motion = globalThis.MOTION; Sound.glow = globalThis.GLOW; Sound.lang = globalThis.LANGUAGE;                                                                                                            // the plug-in fills in what was picked last time
