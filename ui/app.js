{ // Keys, MIDI, sound and controls. The picture lives in harp.js.
const $ = id => document.getElementById(id), ask = new URLSearchParams(location.search), inside = !!Sound.inside, host = inside ? "plugin" : ask.get("host"); if (host) document.documentElement.dataset.host = host;
const mem = { get(k, d) { if (inside) return d; try { const v = localStorage.getItem("sinegrand." + k); return v === null ? d : isNaN(v) ? v : +v; } catch { return d; } }, set(k, v) { try { localStorage.setItem("sinegrand." + k, v); } catch { } } };

const small = matchMedia("(pointer:coarse)").matches;

// ── words: ui/words.js
let named = false, lang = ask.get("lang") || Sound.lang || mem.get("lang", "en"); if (!WORDS[lang]) lang = "en"; let T = WORDS[lang], note = null;
const say = t => { if ($("say").textContent !== t) $("say").textContent = t; }, plain = s => s.replace(/<[^>]*>|&shy;/g, "");
const naming = s => s.replace(/\{([01])\}/g, (_, i) => PIANOS[i][1]);                                                                 // {0} and {1} in ui/words.js
const LINKS = [[0, 0, 0, "archive.org/details/SalamanderGrandPianoV3"], [0, 3, 0, "rytmenpinne.wordpress.com/sounds-and-such/salamander-grandpiano"], [0, 4, 0, "creativecommons.org/licenses/by/3.0"], [1, 0, 1, "doi.org/10.34770/r75s-9j74"], [1, 0, 2, "doi.org/10.34770/csaa-6a71"], [1, 4, 0, "creativecommons.org/licenses/by/4.0"]];      // which piano, two words of T.from, the address
function words() {
  T = WORDS[lang]; document.documentElement.lang = T.code; flipped(); $("ped").ariaLabel = T.ped; $("ped").title = host || small ? T.ped : `${T.ped} (${T.space})`;
  for (const e of document.querySelectorAll("[data-t]")) { const [k, a] = e.dataset.t.split("@"), s = k.split(".").reduce((o, x) => o[x], T); a ? e.setAttribute(a, s) : e.textContent = s; }
  $("help").innerHTML = (host ? T.helpIn : T.help.replace(T.midi, x => x + $("midi").innerHTML)) + T.helpAll;
  const [head, one, two, change, apart, ...names] = T.from.map(naming); $("credits").innerHTML = `<h2>${head}</h2><p>${one}</p><p>${two}</p><p>${change}</p><ul>${LINKS.map(([p, i, j, u]) => `<li>${PIANOS[p][1]}, ${names[i]}${j ? ` (${names[j]})` : ""}: ${inside ? `<span class="url">${u}</span>` : `<a href="https://${u}" target="_blank" rel="noopener">${u}</a>`}</li>`).join("")}</ul><p class="apart">${apart}</p>${Sound.badge ? `<img class="badge" src="${Sound.badge}" width="116" height="108" alt="VST Compatible. VST is a registered trademark of Steinberg Media Technologies GmbH.">` : ""}`;                    // a window inside a DAW cannot open links, there the address is text to copy
  playing(); if (hook) hook(); for (const id in knobs) for (const k of knobs[id]) k.name(); for (const b of $("langs").children) b.ariaPressed = b.value === lang; hint(); curve.draw(); tail.draw(); squash.draw(); title(); idle(); if (named) { motion(pace); glow(shine); }
}

// ── sound: sound-web.js in a browser, sound-plugin.js inside a DAW. Both offer the same few functions.
let stat = null, bins = new Float32Array(352), own = new Float32Array(88);
const now = normal();                                                                                                                         // every setting as it is right now
const sound = Sound({
  small, state: () => idle(), tell: k => tell(k), fail: e => { say(T.noAudio(e)); document.documentElement.toggleAttribute("data-note", true); }, stat: m => { bins = m.b; own = m.o; stat = m; vu.to = Math.max(vu.to, ...m.top); },
  values: now, ready: () => idle(),
  param(id, v) { put(id, v); title(); }, felt: v => felt(v), hit: k => harp.strike(k), down: draw, foot(x) { wake(); feet = x; $("ped").ariaPressed = feet || pedals.size > 0; },          // only a plug-in host sends these
});
let hush; const tell = k => { note = k; document.documentElement.toggleAttribute("data-note", !!k); clearTimeout(hush); if (k && k !== "dead") hush = setTimeout(tell, T[k] ? 12000 : 5000, null); idle(); };           // a message stays 12 seconds, the name of a keyboard 5, then the count comes back
const idle = () => { document.documentElement.toggleAttribute("data-slow", !!sound.slow); say(note ? T[note] || note : sound.slow ? T.slow : T.count(0)); };                    // #say is for screen readers; it is only seen when there is something to tell
addEventListener("pointerdown", sound.wake, true); addEventListener("keydown", sound.wake, true);

// ── keys. "count" remembers how many sources hold a key, so mouse, computer keys and MIDI never release each other's notes
const LO = 21, HI = 108, black = k => [1, 3, 6, 8, 10].includes(k % 12), el = {}, cx = {}, count = {}, keys = $("keys"), white = []; let kw = 20;
for (let k = LO; k <= HI; k++) { const i = document.createElement("i"); i.className = black(k) ? "b" : "w"; i.innerHTML = "<b></b><s></s>"; if (k % 12 === 0) i.lastChild.textContent = "C" + (k / 12 - 1); keys.append(i); el[k] = i; if (!black(k)) white.push(k); }
const harp = Harp($("plate"), $("str"));
function on(k, v) {
  if (k < LO || k > HI) return; count[k] = (count[k] || 0) + 1; draw(k); harp.strike(k); felt(v); sound.on(k, v);
}
function off(k) { if (!count[k] || --count[k]) return; draw(k); sound.off(k); }
function draw(k) { wake(); el[k].classList.toggle("d", count[k] > 0 || sound.down(k)); }
const pedals = new Set(); let feet = false, sent = false; function pedal(who, x) { wake(); x ? pedals.add(who) : pedals.delete(who); const d = pedals.size > 0; $("ped").ariaPressed = d || feet; if (d !== sent) sound.pedal(sent = d); }
let foot64 = -1; const midiPedal = () => pedal("midi", foot64 >= 0 && (foot64 >= 64) !== (now.flip > .5));      // the pedal that is plugged in, as it was last heard. Some makers send it the other way round: see "flip"
const flipped = () => { $("flip").ariaPressed = now.flip > .5; $("flip").ariaLabel = T.flip(now.flip > .5 ? T.on : T.off); };
function layout() {
  const foot = document.querySelector("footer").offsetHeight, page = document.documentElement.style; page.setProperty("--foot", foot + "px"); page.setProperty("--low", foot + $("pan").offsetHeight + "px");
  const box = $("stage").clientWidth, min = small || box < 700 ? 42 : 15; kw = Math.max(box / 52, min); const W = kw * 52, over = W > box + 1, was = $("in").style.width; $("in").style.width = over ? W + "px" : "100%"; $("pan").style.display = over ? "block" : "none"; $("in").style.setProperty("--kw", kw + "px"); let n = 0;
  for (let k = LO; k <= HI; k++) { const s = el[k].style; if (black(k)) { const w = kw * .58, o = { 1: -.12, 3: .12, 6: -.14, 8: 0, 10: .14 }[k % 12] * w; s.left = n * kw - w / 2 + o + "px"; s.width = w + "px"; cx[k] = n * kw + o; } else { s.left = n * kw + "px"; s.width = kw + "px"; cx[k] = (n + .5) * kw; n++; } }
  if (over && was !== $("in").style.width) { $("stage").scrollLeft = cx[60] - box / 2 + 3 * kw; sync(); } letters(); harp.resize(over ? W : box, $("str").getBoundingClientRect().height, kw);
}
const sync = () => { const s = $("stage"); $("mv").value = 1000 * s.scrollLeft / Math.max(1, s.scrollWidth - s.clientWidth); }; $("mv").oninput = e => { const s = $("stage"); s.scrollLeft = e.target.value / 1000 * (s.scrollWidth - s.clientWidth); };
const hit = e => { const r = keys.getBoundingClientRect(), x = e.clientX - r.left, y = (e.clientY - r.top) / r.height; if (x < 0 || x >= kw * 52 || y < 0 || y > 1) return null; if (y < .63) for (let k = LO; k <= HI; k++) if (black(k) && Math.abs(x - cx[k]) < kw * .29) return [k, y / .63]; return [white[Math.floor(x / kw)], y]; };
const force = y => Math.round(18 + 106 * Math.min(1, Math.max(0, y)) ** 1.1), ptr = new Map();
keys.addEventListener("pointerdown", e => { if (e.button) return; const h = hit(e); if (!h) return; e.preventDefault(); keys.setPointerCapture(e.pointerId); ptr.set(e.pointerId, h[0]); sound.wake(); on(h[0], force(h[1])); });
keys.addEventListener("pointermove", e => { if (!ptr.has(e.pointerId)) return; const h = hit(e), was = ptr.get(e.pointerId); if ((h && h[0]) === was) return; if (was) off(was); ptr.set(e.pointerId, h ? h[0] : null); if (h) on(h[0], force(h[1])); });
for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) keys.addEventListener(t, e => { const k = ptr.get(e.pointerId); if (ptr.delete(e.pointerId) && k) off(k); }); keys.addEventListener("contextmenu", e => e.preventDefault());

// ── computer keyboard, by key position, so an input method never gets in the way
const ROW = ["KeyZ KeyS KeyX KeyD KeyC KeyV KeyG KeyB KeyH KeyN KeyJ KeyM Comma KeyL Period Semicolon Slash", "KeyQ Digit2 KeyW Digit3 KeyE KeyR Digit5 KeyT Digit6 KeyY Digit7 KeyU KeyI Digit9 KeyO Digit0 KeyP"].map(s => s.split(" ")), MARK = { Comma: ",", Period: ".", Semicolon: ";", Slash: "/" }, held = {}; let base = 48, wired = false;                             // wired: a MIDI keyboard is plugged in, so nobody needs the letters
const keyOf = c => { const a = ROW[0].indexOf(c), b = ROW[1].indexOf(c); return a >= 0 ? base + a : b >= 0 ? base + 12 + b : null; };
function letters() { for (let k = LO; k <= HI; k++) el[k].firstChild.textContent = ""; if (small || host || wired || kw < 17) return; ROW.forEach((r, j) => r.forEach((c, i) => { const e = el[base + 12 * j + i]; if (e) e.firstChild.textContent = j === 0 && i > 11 ? e.firstChild.textContent : MARK[c] || c.slice(-1); })); }
const shift = d => { const n = base + d; if (n < 24 || n > 84) return; base = n; $("oct").textContent = `C${n / 12 - 1} \u2013 E${n / 12 + 1}`; letters(); }, press = v => { $("vel").value = v; $("velo").textContent = $("vel").value; mem.set("vel", $("vel").value); };
addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.code === "Escape") return $("help").hidden && $("credits").hidden && !open ? more(false) : (sheet(null), menu(null)); if (inside) return; const tab = e.target.matches("button:focus-visible"); if (e.code === "Space" && !tab) { e.preventDefault(); if (!e.repeat) pedal("space", true); return; }
  if (e.target.type !== "range" && e.code.startsWith("Arrow")) { e.preventDefault(); if (e.code === "ArrowLeft") shift(-12); else if (e.code === "ArrowRight") shift(12); else press(+$("vel").value + (e.code === "ArrowUp" ? 8 : -8)); return; }
  const k = keyOf(e.code); if (k === null || e.repeat || held[e.code]) return; e.preventDefault(); held[e.code] = k; on(k, +$("vel").value);
});
addEventListener("keyup", e => { if (e.code === "Space" && pedals.has("space")) { e.preventDefault(); pedal("space", false); } const k = held[e.code]; if (k) { delete held[e.code]; off(k); } });
addEventListener("blur", () => { for (const c in held) { off(held[c]); delete held[c]; } pedal("space", false); });

// ── MIDI
const mheld = {}; let hook = null; async function midi() {
  if (!navigator.requestMIDIAccess) return tell("midiNo");
  try {
    const a = await navigator.requestMIDIAccess(); let last = null;
    hook = () => { const L = [...a.inputs.values()].filter(i => i.state === "connected"); for (const i of L) i.onmidimessage = ({ data: [s, k, v] }) => { const c = s & 240; if (c === 144 && v) { if (mheld[k]) off(k); mheld[k] = 1; on(k, v); } else if (c === 128 || c === 144) { if (mheld[k]) { delete mheld[k]; off(k); } } else if (c === 176 && k === 64) { foot64 = v; midiPedal(); } }; const names = L.map(i => i.name).join(", "); $("midi").ariaPressed = wired = L.length > 0; document.documentElement.toggleAttribute("data-wired", wired); if (wired && open && open[0] === $("pcs")) menu(null); letters(); return $("midi").ariaLabel = names ? "MIDI: " + names : T.midi; };
    (a.onstatechange = () => { const s = hook(); if (s !== last) tell((last = s) === T.midi ? "noMidi" : s); })();                              // say it once, when it changes
  } catch { tell("midiBlocked"); }
}

// ── demo
let timers = [], dheld = []; const playing = () => { const x = timers.length > 0; $("demo").ariaPressed = x; $("demo").ariaLabel = x ? T.demoStop : T.demo; }, endDemo = () => { timers.forEach(clearTimeout); timers = []; dheld.forEach(off); dheld = []; pedal("demo", false); playing(); };
function demo() {
  if (timers.length) return endDemo(); sound.wake(); const at = (s, f) => timers.push(setTimeout(f, s * 1000 + 80));
  for (const [t, k, v, d] of DEMO) { if (k === "ped") at(t, () => pedal("demo", !!v)); else { at(t, () => { dheld.push(k); on(k, v); }); at(t + d, () => { const i = dheld.indexOf(k); if (i >= 0) { dheld.splice(i, 1); off(k); } }); } } at(DEMO.at(-1)[0] + 1, endDemo); playing();
}

// ── knobs: a real slider underneath (keyboard and screen readers), drawn as a knob. now[id] holds the value, a setting may have a knob on both pages
const FRONT = ["vol", "tone", "reverb"], GROUPS = { velocity: ["low", "touch", "high", "range"], reverb: ["reverb", "predelay", "length", "air", "space"], compressor: ["thresh", "ratio", "attack", "recover", "makeup", "comp"], mics: [], piano: ["color", "knock", "release", "resonance", "variation", "room"], tone: ["tone", "bass", "mid", "treble", "width"], effects: ["warmth", "chorus", "lofi"], tuning: ["pitch", "exact", "transpose", "detune"] };
const SWITCH = ["room", "exact"];                        // on or off: a lamp instead of a pointer
const PICTURE = { velocity: ["curve", "played"], reverb: ["tail", "rings"], compressor: ["press", "pressing"], mics: ["stand", "where"] }, UNIT = { thresh: " dB", ratio: ":1", attack: " ms", recover: " ms", makeup: " dB", predelay: " ms", bass: " dB", mid: " dB", treble: " dB", pitch: " Hz", transpose: " st", detune: " ct" }, knobs = Object.fromEntries(Object.keys(SETTINGS).map(id => [id, []])), stepOf = id => /^(bass|mid|treble|thresh|makeup)$/.test(id) ? .5 : id === "ratio" ? .1 : 1;
const write = (id, v) => SWITCH.includes(id) ? v > .5 ? T.on : T.off : id === "space" ? ROOMS[Math.round(v)][0] : id === "length" ? (ROOMS[Math.round(now.space)][1] * 4 ** (v / 50)).toFixed(1) + " s" : (SETTINGS[id][1] < 0 && v > 0 ? "+" : "") + (id === "ratio" ? v.toFixed(1) : +v.toFixed(1)) + (UNIT[id] || "");
const put = (id, v) => { const [, lo, hi] = SETTINGS[id]; now[id] = Math.min(hi, Math.max(lo, +v)); for (const k of knobs[id]) k.show(); if (id === "space") for (const k of knobs.length) k.show(); if (/^(low|high|touch)$/.test(id)) curve.draw(); else if (/^(reverb|space|length|predelay|air)$/.test(id)) tail.draw(); else if (/^(comp|thresh|ratio)$/.test(id)) squash.draw(); else if (id === "flip") { flipped(); midiPedal(); } else if (id === "piano") which(); };
// ── which piano. The picture changes with it. A piano that was recorded with one pair of microphones has no far ones: they stay where they are
const grand = () => PIANOS[now.piano > .5 ? 1 : 0]; let shown = null;
PIANOS.forEach(([id, name], i) => { const b = document.createElement("button"); b.value = i; b.ariaLabel = b.title = name; b.innerHTML = `<svg viewBox="0 0 38 34" aria-hidden="true"><path class="rim" stroke="url(#plate${i})" d="M3 28V7.500C3 4 5.500 2 9 2S15 4.200 16.500 8.500C18.500 14.500 21 16.500 26 17.500S35 21 35 25V28Z"/><path class="wire" stroke="url(#plate${i})" d="M8 25V7M12 25V9M16 25V14M20 25V19M24.500 25V21M29 25V22.500"/><path class="keys" d="M3.500 29.500H34.500V33H3.500Z"/></svg>`; b.onclick = () => { if (+b.value !== now.piano) once("piano", b.value); }; $("pianos").append(b); }); $("pianos").append(document.createElement("output"));
function which() {
  const [id, name, files] = grand(); for (const b of $("pianos").querySelectorAll("button")) b.ariaPressed = +b.value === +(now.piano > .5); $("pianos").querySelector("output").textContent = name; document.documentElement.dataset.piano = id; stand.rest(files.length < 2);
  if (shown === id) return; const first = shown === null; shown = id; if (first) return harp.look(id); wake(); $("plate").classList.add("turn"); setTimeout(() => { harp.look(shown); $("plate").classList.remove("turn"); wake(); }, 200);
}
const set = (id, v) => { const s = stepOf(id), i = match(); if (i >= 0) mem.set("sound", picked = i); put(id, Math.round(v / s) * s); mem.set(id, now[id]); sound.set(id, now[id]); title(); }, once = (id, v) => { sound.grab(id); set(id, v); sound.drop(id); };
const arc = (a, b, r = 31) => { const p = t => { const w = (t * 270 - 225) * Math.PI / 180; return `${(36 + r * Math.cos(w)).toFixed(2)} ${(36 + r * Math.sin(w)).toFixed(2)}`; }; return Math.abs(b - a) < .002 ? "" : `M${p(Math.min(a, b))}A${r} ${r} 0 ${Math.abs(b - a) > 2 / 3 ? 1 : 0} 1 ${p(Math.max(a, b))}`; };
function knob(id, into, front) {
  const [, lo, hi, rest] = SETTINGS[id], sw = SWITCH.includes(id), at = v => (v - lo) / (hi - lo), z = lo < 0 && hi > 0 || id === "pitch" ? at(Math.max(rest, lo)) : 0, box = document.createElement(sw ? "button" : "label"), own = front || !FRONT.includes(id) ? id : "p-" + id; box.className = "dial"; if (sw) box.id = own;
  box.innerHTML = `${sw ? "" : `<input id="${own}" type="range" min="${lo}" max="${hi}" step="${stepOf(id)}">`}<svg viewBox="0 0 72 72" aria-hidden="true"><path class="way" d="${arc(0, 1)}"/><path class="val"/><circle class="cap" cx="36" cy="36" r="24"/><circle class="rim" cx="36" cy="36" r="23.4"/>${sw ? '<circle class="lamp" cx="36" cy="36" r="6"/>' : '<line class="tip" x1="36" y1="16" x2="36" y2="24"/>'}</svg><b></b><output></output>`; into.append(box);
  const e = box.querySelector("input"), svg = box.querySelector("svg"), out = box.querySelector("output"), tell = () => hint(id); let from = null;
  const show = () => { out.textContent = write(id, now[id]); if (sw) return void (box.ariaPressed = now[id] > .5); e.value = now[id]; e.setAttribute("aria-valuetext", out.textContent); const t = at(now[id]); svg.querySelector(".val").setAttribute("d", arc(z, t)); svg.querySelector(".tip").setAttribute("transform", `rotate(${t * 270 - 135} 36 36)`); };
  knobs[id].push({ show, name() { box.querySelector("b").innerHTML = T.set[id][0]; if (front) box.title = T.set[id][1]; show(); } }); if (!front) { box.addEventListener("pointerenter", tell); box.addEventListener("focusin", tell); box.addEventListener("pointerleave", () => from || hint()); }
  if (sw) return void (box.onclick = () => once(id, +(now[id] < .5)));
  e.oninput = () => once(id, e.value); svg.addEventListener("pointerdown", p => { if (p.button) return; p.preventDefault(); svg.setPointerCapture(p.pointerId); from = [p.clientY, p.clientX, now[id], 0]; sound.grab(id); });
  svg.addEventListener("pointermove", p => { if (!from) return; const d = from[0] - p.clientY + (p.clientX - from[1]) * .5; from[3] = Math.max(from[3], Math.abs(d)); set(id, from[2] + d * (hi - lo) / (p.shiftKey ? 600 : 160)); });
  svg.addEventListener("pointerup", () => { if (from && id === "space" && from[3] < 3) set(id, (now[id] + 1) % ROOMS.length); }); for (const t of ["pointerup", "pointercancel"]) svg.addEventListener(t, () => { if (from) sound.drop(id); from = null; });       // a click on the kind of room takes the next one
  if (id !== "space") svg.addEventListener("dblclick", () => once(id, rest)); box.addEventListener("click", c => c.preventDefault());
  svg.addEventListener("wheel", w => { if (!front && $("more").scrollHeight > $("more").clientHeight + 1) return; w.preventDefault(); once(id, now[id] - Math.sign(w.deltaY) * Math.max(stepOf(id), Math.round((hi - lo) / 50))); }, { passive: false });
}
for (const id of FRONT) knob(id, $("dials"), true);
for (const g in GROUPS) { const s = document.createElement("section"), row = document.createElement("div"), [pic, says] = PICTURE[g] || []; s.className = "set " + g; s.style.setProperty("--n", GROUPS[g].length || 4); row.className = "row"; s.innerHTML = `<h3><span data-t="group.${g}"></span>${says ? `<output id="${says}"></output>` : ""}</h3>`; if (pic) s.append($(pic)); if (GROUPS[g].length) s.append(row); $(pic ? "graphs" : "plain").append(s); for (const id of GROUPS[g]) knob(id, row); }

// ── the microphones: a grand in the round (mics.js). They are taken hold of and carried, or the piano is turned. It is only painted when something about it changes
const stand = (() => {
  const box = $("stand"), c = box.querySelector("canvas"), pen = c.getContext("2d"), e = $("mics"), VIEW = [.74, .4], view = [...VIEW]; let W = 0, H = 0, due = 0, seen = null, from = null, rests = false, lit;
  const paint = () => { due = 0; if (!W) return; const q = Math.min(2.5, devicePixelRatio || 1); if (c.width !== Math.round(W * q) || c.height !== Math.round(H * q)) { c.width = Math.round(W * q); c.height = Math.round(H * q); } pen.setTransform(q, 0, 0, q, 0, 0); seen = Mics.draw(pen, W, H, { far: rests ? 0 : now.mics / 100, turn: view[0], tilt: view[1], look: grand()[0], rest: rests, held: from?.mic }); if (seen.more) draw(); };
  const draw = () => { due ||= requestAnimationFrame(paint); }, spot = p => { const r = c.getBoundingClientRect(); return [p.clientX - r.left, p.clientY - r.top]; };
  const show = () => { const v = rests ? 0 : Math.round(now.mics), [near, far] = T.ends, s = v === 0 ? near : v === 100 ? `${far}${/^zh/.test(lang) ? "\uff0c" : lang === "ja" ? "\u3001" : ", "}1.5 m` : `${near} ${100 - v} \u00b7 ${far} ${v}`; e.value = now.mics; e.setAttribute("aria-valuetext", s); read("where", rests ? "" : s); draw(); };
  const stays = () => { $("fixed").toggleAttribute("data-lit", true); clearTimeout(lit); lit = setTimeout(() => $("fixed").toggleAttribute("data-lit", false), 1200); };      // somebody tries to move what cannot be moved: the line that says so lights up
  new ResizeObserver(() => { W = c.clientWidth; H = c.clientHeight; if (W) paint(); }).observe(c);
  c.addEventListener("pointerdown", p => {                                // on the microphones or on their way: carry them. Anywhere else: turn the piano
    if (p.button || !seen) return; p.preventDefault(); c.setPointerCapture(p.pointerId); const [x, y] = spot(p), [a, b] = seen.at, off = Math.hypot(x - a, y - b), t = Mics.nearest(seen.path, x, y), q = seen.path[Math.round(t * (seen.path.length - 1))], mic = !rests && (off < 34 || Math.hypot(x - q[0], y - q[1]) < 14);
    if (rests && off < 34) return stays(); from = { mic, x, y, view: [...view], dx: off < 34 ? a - x : 0, dy: off < 34 ? b - y : 0 }; if (mic && off >= 34) use("mics", 100 * t); draw();
  });
  c.addEventListener("pointermove", p => {
    const [x, y] = spot(p); if (!from) { const near = seen && Math.hypot(x - seen.at[0], y - seen.at[1]) < 34; return void (c.style.cursor = !near ? "move" : rests ? "not-allowed" : "grab"); }
    if (from.mic) return use("mics", 100 * Mics.nearest(seen.path, x + from.dx, y + from.dy)); view[0] = Math.min(1.3, Math.max(.08, from.view[0] - (x - from.x) * .008)); view[1] = Math.min(.8, Math.max(.12, from.view[1] + (y - from.y) * .006)); draw();
  });
  for (const t of ["pointerup", "pointercancel"]) c.addEventListener(t, () => { from = null; for (const s of inUse) sound.drop(s); inUse.clear(); draw(); });
  c.addEventListener("dblclick", () => { view.splice(0, 2, ...VIEW); if (!rests) once("mics", 0); draw(); }); c.addEventListener("wheel", w => { if (rests || $("more").scrollHeight > $("more").clientHeight + 1) return; w.preventDefault(); once("mics", now.mics - Math.sign(w.deltaY) * 4); }, { passive: false });
  e.oninput = () => once("mics", e.value); for (const t of ["pointerenter", "focusin"]) box.addEventListener(t, () => hint("mics")); box.addEventListener("pointerleave", () => from || hint());
  knobs.mics.push({ show, name() { e.ariaLabel = T.set.mics[0]; $("fixed").textContent = naming(T.oneMicShort); show(); } }); return { rest(x) { rests = e.disabled = x; box.toggleAttribute("data-rest", x); show(); } };
})();
const hint = id => { const is = /^(zh|ja)/.test(lang) ? "\uff1a" : ": ", s = id === "mics" && grand()[2].length < 2 ? naming(T.oneMic) : id === "glow" ? T.glow.join(is) : /^(curve|tail|press)$/.test(id) ? T[id] : id ? plain(T.set[id][0]) + is + T.set[id][1] : plain(T.helpAll.split("</p>")[0]); if ($("hint").textContent !== s) $("hint").textContent = s; };

// ── three pictures that can be dragged. They are drawn in real pixels, so each may have any shape
const inUse = new Set(), use = (id, v) => { if (!inUse.has(id)) { inUse.add(id); sound.grab(id); } set(id, v); };
function graph(id, moves, draw, to) {                                         // moves: the settings behind each point
  const box = $(id), svg = box.querySelector("svg"), grips = svg.querySelectorAll(".grip"), g = { W: 0, H: 0, at: [], q: s => box.querySelector(s), path(s, d) { g.q(s).setAttribute("d", d); } }; let from = null;
  g.draw = () => { if (g.W) { draw(g); grips.forEach((c, i) => { c.setAttribute("cx", g.at[i][0].toFixed(1)); c.setAttribute("cy", g.at[i][1].toFixed(1)); }); } }; new ResizeObserver(() => { const r = svg.getBoundingClientRect(); g.W = r.width; g.H = r.height; g.draw(); }).observe(svg);
  const near = e => { const r = svg.getBoundingClientRect(), d = g.at.map(([x, y]) => Math.hypot(e.clientX - r.left - x, e.clientY - r.top - y)); return d.indexOf(Math.min(...d)); };
  svg.addEventListener("pointerdown", e => { if (e.button) return; e.preventDefault(); svg.setPointerCapture(e.pointerId); const i = near(e); from = { i, x: e.clientX, y: e.clientY, at: g.at[i], way: "" }; grips[i].classList.add("held"); });
  svg.addEventListener("pointermove", e => { if (!from) return; const x = e.clientX - from.x, y = e.clientY - from.y, k = e.shiftKey ? .25 : 1; if (Math.hypot(x, y) > 3) from.way ||= Math.abs(x) > Math.abs(y) ? "x" : "y"; if (from.way) to(g, from.i, from.at[0] + x * k, from.at[1] + y * k, from.way); });      // way: sideways or up and down, whichever came first
  for (const t of ["pointerup", "pointercancel"]) svg.addEventListener(t, () => { if (from) grips[from.i].classList.remove("held"); from = null; for (const s of inUse) sound.drop(s); inUse.clear(); });
  svg.addEventListener("dblclick", e => { for (const s of moves[near(e)]) once(s, SETTINGS[s][3]); }); svg.addEventListener("pointerenter", () => hint(id)); svg.addEventListener("pointerleave", () => from || hint()); return g;
}
const read = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; }, trace = (f, n = 48) => Array.from({ length: n + 1 }, (_, i) => f(i / n).map(x => x.toFixed(1)).join(" ")).join("L");

// velocity: what the keyboard sends goes in at the bottom, how hard it counts comes out at the side
let last = 0; const felt = v => { if (v) last = v; curve.draw(); }, curve = graph("curve", [["low"], ["touch"], ["high"]], g => {
  const { W, H } = g, X = v => 8 + v * (W - 16) / 127, Y = v => H - 8 - v * (H - 16) / 127, d = "M" + trace(t => [X(127 * t), Y(strength(127 * t, now))]), s = strength(last, now); g.at = [0, 63.5, 127].map(v => [X(v), Y(strength(v, now))]);
  g.path(".grid", `M8 8H${W - 8}V${H - 8}H8ZM8 ${H / 2}H${W - 8}M${W / 2} 8V${H - 8}`); g.path(".line", d); g.path(".fill", `${d}L${X(127)} ${Y(0)}L${X(0)} ${Y(0)}Z`); g.path(".hit", last ? `M${X(last)} ${Y(0)}V${Y(s)}H${X(0)}` : ""); read("played", last ? T.played(last, Math.round(s)) : "");
}, (g, i, x, y) => {
  const v = (g.H - 8 - y) * 127 / (g.H - 16); if (i !== 1) return use(i ? "high" : "low", v);
  const part = (v - now.low) / (now.high - now.low); if (Number.isFinite(part)) use("touch", -50 * Math.log2(Math.log2(1 / Math.min(.99, Math.max(.01, part)))));                                                    // the bend that puts the middle of the curve under the pointer
});

// reverb: the note at the left, a pause, then the room that dies away. Dashed: its highs. The height halves with every 10 dB, about as loud as it sounds; the first second gets the most room, the far end is 26 seconds away
const FAR = Math.log(66), tailAt = g => { const base = g.H - 21, x0 = 16 + now.predelay / 200 * g.W * .16, w = g.W * .84 - 26; return { base, tall: base - 9, x0, X: t => x0 + Math.log(1 + 2.5 * t) / FAR * w, time: x => (Math.exp(Math.max(0, x - x0) / w * FAR) - 1) / 2.5 }; };
const tail = graph("tail", [["reverb", "predelay"], ["length"], ["air"]], g => {
  const { base, tall, x0, X } = tailAt(g), h = tall * Math.sqrt(now.reverb / 100), [all, highs] = ringing(now), fade = T => trace(q => [X(T * q), base - h * 2 ** (-6 * q)]), MARKS = [.5, 1, 2, 5, 10, 20], d = fade(all);
  g.at = [[x0, base - h], [X(all), base], [X(highs / 3), base - h / 4]]; g.path(".grid", `M8 ${base}H${g.W - 6}` + MARKS.map(t => `M${X(t).toFixed(1)} 9V${base}`).join("")); g.path(".note", `M8 ${base}V9`); g.path(".line", `M${x0} ${base}L${d}`); g.path(".fill", `M${x0} ${base}L${d}V${base}Z`); g.path(".glow", `M${x0} ${base}L${d}V${base}Z`); g.path(".inner", `M${fade(highs)}`);
  g.q(".ticks").innerHTML = MARKS.map(t => `<text x="${X(t).toFixed(1)}" y="${g.H - 4}">${t} s</text>`).join(""); read("rings", now.reverb ? `${ROOMS[Math.round(now.space)][0]} ${all.toFixed(1)} s${T.highs(highs.toFixed(1))}` : T.off); $("tail").classList.toggle("off", !now.reverb);
}, (g, i, x, y, way) => {
  const { base, tall, time } = tailAt(g), [, seconds, part] = ROOMS[Math.round(now.space)];
  if (i === 1) use("length", 25 * Math.log2(Math.max(.01, time(x)) / seconds)); else if (i === 2) use("air", 25 * Math.log2(Math.max(.001, 3 * time(x)) / ringing(now)[0] / part)); else if (way === "x") use("predelay", (x - 16) / (g.W * .16) * 200); else use("reverb", 100 * Math.max(0, (base - y) / tall) ** 2);
});

// compressor: how loud it goes in from left to right, how loud it comes out from bottom to top. The dot is the sound right now, the bar at the right is what is being taken away, 12 dB from top to bottom
const pressAt = ({ W, H }) => ({ X: d => 8 + (d + 60) * (W - 36) / 60, Y: d => H - 8 - (d + 60) * (H - 16) / 60, inX: x => (x - 8) * 60 / (W - 36) - 60, inY: y => (H - 8 - y) * 60 / (H - 16) - 60 });
const squash = graph("press", [["thresh"], ["ratio"]], g => {
  const { X, Y } = pressAt(g), { W, H } = g, out = d => d - pressed(d, now), d = "M" + trace(t => [X(60 * t - 60), Y(out(60 * t - 60))], 60); g.at = [now.thresh, 0].map(v => [X(v), Y(out(v))]);
  g.path(".grid", `M8 8H${X(0)}V${H - 8}H8Z` + [-40, -20].map(v => `M${X(v)} 8V${H - 8}M8 ${Y(v)}H${X(0)}`).join("")); g.path(".even", `M${X(-60)} ${Y(-60)}L${X(0)} ${Y(0)}`); g.path(".line", d); g.path(".fill", `${d}L${X(0)} ${Y(0)}Z`); g.path(".frame", `M${W - 19} 8H${W - 8}V${H - 8}H${W - 19}Z`);
  g.q(".ticks").innerHTML = [-40, -20].map(v => `<text x="${X(v) + 3}" y="${H - 12}">${v} dB</text>`).join(""); $("press").classList.toggle("off", !now.comp); if (!now.comp) read("pressing", T.compOff); heldAt = 0;
}, (g, i, x, y, way) => {
  const { inX, inY } = pressAt(g); if (!now.comp) use("comp", 100);           // dragging switches it on
  if (i === 0) use("thresh", way === "x" ? inX(x) : inY(y) + 1 - 1 / now.ratio); else if (now.thresh < -4) use("ratio", 1 / (1 - Math.min(.9, Math.max(0, inY(y) / now.thresh))));
});
let level = 0, ring = 0, most = 0, heldAt = 0; function meters(time) {
  const near = (x, to) => x + (to - x) * (to > x ? 1 : .2); level = near(level, stat.v ? stat.loud : 0); ring = near(ring, stat.rings); tail.q(".glow").style.opacity = Math.min(.4, Math.sqrt(ring) * .7).toFixed(2); if (!squash.W) return;
  const { X, Y } = pressAt(squash), d = Math.max(-60, 20 * Math.log10(level + 1e-6)), less = pressed(d, now), gone = -20 * Math.log10(1 + now.comp / 100 * (10 ** (-less / 20) - 1)), dot = squash.q(".now"); dot.setAttribute("cx", X(d).toFixed(1)); dot.setAttribute("cy", Y(d - less).toFixed(1)); dot.style.opacity = d > -59 ? 1 : 0;
  squash.path(".bar", `M${squash.W - 13.5} 8V${(8 + Math.min(1, gone / 12) * (squash.H - 16)).toFixed(1)}`); if (now.comp && (gone > most || time - heldAt > 600)) { most = gone; heldAt = time; read("pressing", T.squash(gone.toFixed(1))); }
}

// ── level meter: the highest peak of what leaves the instrument, the louder of left and right, in dB below full scale like the meters of a DAW. The needle has some weight, and falls slower than it rises. Face and glass are painted once, only the needle turns
const swing = amp => Math.sqrt(Math.min(1, amp)) * 66 - 33, vu = (() => {
  const at = (db, r) => { const a = swing(10 ** (-db / 20)) * Math.PI / 180; return [66 + r * Math.sin(a), 114 - r * Math.cos(a)].map(x => x.toFixed(1)).join(" "); }, line = (db, a, b) => `M${at(db, a)}L${at(db, b)}`, s = document.createElement("span");
  s.innerHTML = `<svg viewBox="0 0 132 62" aria-hidden="true"><rect x=".5" y=".5" width="131" height="61" rx="7" fill="url(#bezel)" stroke="#1c1206"/><rect x="4" y="4" width="124" height="54" rx="4" fill="url(#lit)" stroke="#2a1a08" stroke-width="1.500"/><path class="arc" d="M${at(60, 94)}A94 94 0 0 1 ${at(3, 94)}"/><path class="hot" d="M${at(3, 96)}A96 96 0 0 1 ${at(0, 96)}"/><path class="fine" d="${[30, 15, 7, 3, 2, 1].map(d => line(d, 94, 98)).join("")}"/><path class="mark" d="${[40, 20, 10, 5, 0].map(d => line(d, 94, 101)).join("")}"/>${[40, 20, 10, 5, 0].map(d => { const [x, y] = at(d, 83.5).split(" "); return `<text x="${x}" y="${+y + 3.5}">${d}</text>`; }).join("")}</svg><i><b class="shadow"></b><b class="needle"></b></i><svg viewBox="0 0 132 62" aria-hidden="true"><path class="hub" d="M40 57.500C45 50 55 47.500 66 47.500S87 50 92 57.500Z"/><rect x="4" y="4" width="124" height="54" rx="4" fill="url(#shade)"/><rect x="4" y="4" width="124" height="54" rx="4" fill="url(#glass)"/></svg>`;
  $("vu").append(s); return { x: 0, v: 0, to: 0, shown: -1, set(x) { if (Math.abs(x - this.shown) < .002) return; this.shown = x; const a = (x * 66 - 33).toFixed(2); for (const b of s.querySelectorAll("b")) b.style.transform = `rotate(${a}deg)`; } };
})();
let before = 0; function needle(time) {
  const all = Math.min(.12, (time - before) / 1000); before = time;
  vu.to *= Math.exp(-all / .5); for (let t = 0; t < all; t += .004) { vu.v += ((Math.sqrt(vu.to) - vu.x) * 2200 - vu.v * 72) * .004; vu.x += vu.v * .004; } vu.set(Math.max(0, Math.min(1.02, vu.x)));
}

// ── ready-made sounds. A project remembers the values, not the name, so the name is found by comparing
let picked = mem.get("sound", -1); const match = () => SOUNDS.findIndex((_, i) => Object.entries(soundOf(i)).every(([k, v]) => Math.abs(now[k] - v) < .05));
function title() {
  const m = match(), i = m >= 0 ? m : picked, s = SOUNDS[i], [kind, name] = $("sound").children; kind.textContent = s ? (m < 0 ? T.edited + " · " : "") + T.kind[s[0]] : T.sounds; name.textContent = s ? s[1] : T.custom; $("sound").title = s ? `${T.sounds}: ${kind.textContent}` : T.sounds; $("sound").toggleAttribute("data-edited", !!s && m < 0); for (const b of $("sounds").querySelectorAll("button")) b.ariaPressed = +b.value === m;
}
const apply = o => { for (const id in o) if (now[id] !== o[id]) { sound.grab(id); put(id, o[id]); mem.set(id, now[id]); sound.set(id, now[id]); sound.drop(id); } title(); }, choose = i => { mem.set("sound", picked = (i + SOUNDS.length) % SOUNDS.length); apply(soundOf(picked)); };
for (const kind of new Set(SOUNDS.map(s => s[0]))) { const s = document.createElement("section"); s.innerHTML = `<h3 data-t="kind.${kind}"></h3>`; SOUNDS.forEach(([k, name], i) => { if (k !== kind) return; const b = document.createElement("button"); b.value = i; b.textContent = name; s.append(b); }); $("sounds").append(s); }
for (const [code, name] of LANGS) { const b = document.createElement("button"); b.value = code; b.lang = WORDS[code].code; b.textContent = name; $("langs").append(b); }
$("prev").onclick = () => choose((match() >= 0 ? match() : picked < 0 ? 0 : picked) - 1); $("next").onclick = () => choose((match() >= 0 ? match() : picked) + 1); $("sounds").onclick = e => { const b = e.target.closest("button"); if (b) { choose(+b.value); menu(null); } }; $("reset").onclick = () => { const o = { ...normal(), ...soundOf(Math.max(0, match() >= 0 ? match() : picked)) }; delete o.vol; delete o.flip; delete o.piano; apply(o); };

// ── lists that open next to their button
let open = null; function menu(box, by) {
  if (open) { open[0].hidden = true; open[1].ariaExpanded = false; } if (!box || (open && open[0] === box)) return void (open = null); open = [box, by]; box.hidden = false; by.ariaExpanded = true; box.style.maxHeight = ""; const r = by.getBoundingClientRect(), under = innerHeight - r.bottom - 14, over = r.top - 14, down = box.offsetHeight <= under || under > over; box.style.maxHeight = (down ? under : over) + "px"; const w = box.offsetWidth, h = box.offsetHeight;       // never on top of its own button
  box.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + "px"; box.style.top = (down ? r.bottom + 6 : r.top - 6 - h) + "px"; if (by.matches(":focus-visible")) (box.querySelector("[aria-pressed=true]") || box.querySelector("button")).focus();
}
$("sound").onclick = () => menu($("sounds"), $("sound")); $("lang").onclick = () => menu($("langs"), $("lang")); $("pc").onclick = () => menu($("pcs"), $("pc")); addEventListener("pointerdown", e => { if (open && !e.target.closest(".menu") && !open[1].contains(e.target)) menu(null); }); addEventListener("resize", () => menu(null));

// ── second page: the settings take the place of the strings, the keys stay
function more(x) { wake(); menu(null); $("more").hidden = !x; $("set").ariaExpanded = $("set").ariaPressed = x; document.documentElement.toggleAttribute("data-more", x); x ? $("more").querySelector("header").prepend($("pick")) : $("dials").before($("pick")); layout(); }

// ── buttons
const SHEETS = { help: "how", credits: "from" }, sheet = id => { for (const s in SHEETS) { const x = s === id && $(s).hidden; $(s).hidden = !x; $(SHEETS[s]).ariaExpanded = x; } }; $("how").onclick = () => sheet("help"); $("from").onclick = () => sheet("credits");
addEventListener("pointerdown", e => { if (!e.target.closest(".sheet,#how,#from")) sheet(null); });
$("langs").onclick = e => { const b = e.target.closest("button"); if (!b) return; mem.set("lang", lang = b.value); sound.lang(LANGS.findIndex(l => l[0] === lang)); menu(null); words(); }; $("set").onclick = () => more($("more").hidden); $("back").onclick = () => more(false); $("ped").onclick = () => pedal("btn", !pedals.has("btn")); $("flip").onclick = () => { const x = +(now.flip < .5); once("flip", x); sound.flip(x); }; $("ped").oncontextmenu = e => { e.preventDefault(); $("flip").click(); }; $("stop").onclick = () => { endDemo(); foot64 = -1; pedals.clear(); pedal("btn", false); sound.stop(); };
$("midi").onclick = midi; $("demo").onclick = demo; $("odn").onclick = () => shift(-12); $("oup").onclick = () => shift(12); $("vel").oninput = () => press($("vel").value);
addEventListener("pointerup", e => { const b = e.target.closest && e.target.closest("button,input"); if (b) setTimeout(() => b.blur()); });          // give the keyboard back to the piano, so the space bar stays the pedal

// ── picture
// 48 to 60 pictures a second on a fast screen (every third one at 144 Hz), every one on a 60 or 75 Hz screen, and only ten looks a second while nothing moves. In between the page really sleeps: just being woken 144 times a second costs more than drawing. The first pictures after a rest time the screen
let pace = +(Sound.motion ?? mem.get("motion", 0)), told = 0, seen = true, tick = 0, gap = 16, probe = 12, calm = 0, nap = 0, stir = false; const wake = () => { if (calm > 40) probe = 12; calm = 0; if (nap) { clearTimeout(nap); nap = 0; requestAnimationFrame(frame); } };
function motion(x) { pace = [0, 1, 2].includes(x) ? x : 0; $("motion").dataset.v = pace; $("motion").ariaLabel = T.motion[pace]; $("shine").disabled = pace > 1; wake(); }                       // 0 smooth, 1 about 25 pictures a second, 2 the strings stand still, the dampers still move and the needle looks ten times a second
$("motion").onclick = () => { motion((pace + 1) % 3); mem.set("motion", pace); sound.motion(pace); };
let shine = 100;                                         // how brightly the overtones of a note light up on the other strings, in percent. Only the picture: the sound stays the same
function glow(x) { shine = Number.isFinite(+x) ? Math.min(200, Math.max(0, +x)) : 100; const e = $("shine"), s = shine ? String(shine) : T.off; e.value = shine; e.setAttribute("aria-valuetext", s); $("glow").querySelector("output").textContent = s; $("glow").style.setProperty("--shine", shine / 200); wake(); }
$("shine").oninput = e => glow(e.target.value); $("shine").onchange = () => { mem.set("glow", shine); sound.glow(shine); }; $("shine").ondblclick = () => { glow(100); $("shine").onchange(); };
for (const t of ["pointerenter", "focusin"]) $("glow").addEventListener(t, () => hint("glow")); $("glow").addEventListener("pointerleave", () => hint());
function frame(now) {
  const rest = calm > 40 ? 100 : [gap < 10 && !probe ? 13 : 0, 34, stir ? 34 : 90][pace]; if (rest) nap = setTimeout(() => { nap = 0; requestAnimationFrame(frame); }, rest); else requestAnimationFrame(frame); if (probe) { const g = now - tick; if (g > 2 && g < 25) gap += (g - gap) * .4; probe--; } tick = now; calm++; if (document.hidden || !seen) return; needle(now); if (vu.x > .003 || vu.to > 1e-5) calm = 0;
  if ($("more").hidden) { const was = stir; stir = harp.draw(now, { bins, own, pedal: feet || pedals.size > 0, down: k => count[k] > 0 || sound.down(k), still: pace > 1, glow: shine / 100 }); if (stir) { calm = 0; if (!was && pace > 1 && nap) { clearTimeout(nap); nap = setTimeout(() => { nap = 0; requestAnimationFrame(frame); }, 34); } } } else if (stat) { meters(now); if (level + ring > .001) calm = 0; }
  if (stat && now - told > 240) { told = now; const m = stat.v ? stat.m : 0, t = String(m); if ($("count").textContent !== t) $("count").textContent = t; if (sound.running && !note) stat.v ? say(T.count(stat.v)) : idle(); }
}
if (!host && window !== top) {                          // part of the web site: rest while scrolled out of sight, and let the page pick a sound
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }).observe($("stage")); addEventListener("message", e => { const i = e.data?.sound; if (e.source === parent && SOUNDS[i]) choose(i); });
}
for (const id in SETTINGS) put(id, mem.get(id, SETTINGS[id][3]));
  press(mem.get("vel", 76)); shift(0); words(); named = true; motion(pace); glow(Sound.glow ?? mem.get("glow", 100)); new ResizeObserver(layout).observe($("stage")); layout(); requestAnimationFrame(frame); sound.boot(); setTimeout(() => Mics.warm(), 1500);                    // the picture of the microphones gets ready before anybody asks for it
globalThis.piano = { on, off, pedal, get stat() { return stat; }, get ctx() { return sound.ctx; }, get node() { return sound.node; } };
}
