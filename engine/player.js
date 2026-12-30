// Sine Grand, part 3: the voice engine. prep() runs on the page, Piano runs on the audio thread and only keeps adding sines up.
const QUIET = 1e-5, CAP = 1100, endOf = m => Math.log(Math.max(m[2], m[4]) / QUIET + 1e-9) / m[1];

// G: the sets of numbers the piano is made of, near microphones first. s: the settings (settings.js). Without them: the bare measured piano
function prep(G, key, vel, sr, s) {
  let tone = key, d; if (!s) d = voiceData(G, key, vel = clamp(vel, 1, 127));
  else {
    tone += s.transpose; while (tone > 108) tone -= 12; while (tone < 21) tone += 12;
    const v = clamp(strength(vel, s), 1, 127), far = s.mics / 100, S = setsAt(G, tone, far), own = loudAt(S, v), kind = clamp(v + s.color * .8, 1, 127);      // color: the tone of a harder or softer touch, as loud as this one
    d = voiceData(G, tone, kind, own - loudAt(S, kind) + (s.range / 100 - 1) * (own - loudAt(S, 100)), s.knock > .5 ? 40 * Math.log10(s.knock / 100) : -90, tuned(s, tone), s.detune, far); vel = v;
  }
  const lead = Math.round(LEADS * sr), S = [], st = [];
  for (const p of d.str) { const ms = p.m.filter(m => endOf(m) > 0); if (ms.length && st.length + ms.length < 400) { S.push(p.a, p.b, st.length, ms.length); st.push(...ms); } }
  const ex = d.ext.map(m => [m, endOf(m)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, CAP - st.length).map(x => x[0]), all = [...st, ...ex], F = new Float32Array(16 * all.length), info = new Float32Array(4 * all.length);
  all.forEach((m, i) => {
    const o = 16 * i, w = 2 * Math.PI * m[0] / sr, dk = m[1] / sr, s0 = i < st.length ? -lead : 0, l = Math.max(m[2], m[4] * 1e-4), g = m[4] / l, e4 = Math.exp(-4 * dk);
    for (let j = 0; j < 4; j++) { const s = s0 + j, e = l * Math.exp(-dk * s); F[o + j] = e * Math.cos(w * s + m[3]); F[o + 4 + j] = e * Math.sin(w * s + m[3]); }
    F[o + 8] = e4 * Math.cos(4 * w); F[o + 9] = e4 * Math.sin(4 * w); F[o + 10] = g * Math.cos(m[5] - m[3]); F[o + 11] = g * Math.sin(m[5] - m[3]); info.set([m[0], m[1], Math.max(m[2], m[4]), endOf(m)], 4 * i);
  });
  return { key, tone, vel, F, info, x0: st.length, S: Float32Array.from(S), ix: Int16Array.from(st.map((_, i) => i).sort((a, b) => info[4 * b + 3] - info[4 * a + 3])), noise: Float32Array.from(d.noise.flat(2)) };
}

class Piano {
  constructor(rooms, wasm, sr, maxVoices = 40, set = null) {
    this.set = set; this.studio = set && new Studio(sr, set); this.sr = sr; this.soft = maxVoices; this.max = maxVoices + 8; this.lead = Math.round(LEADS * sr); this.voices = []; this.free = []; this.pedal = false; this.roomOn = 1; this.roomG = 0; this.vol = .5; this.simd = false; this.modes = 0; const bytes = 4 * (1024 + this.max * CAP * 16);
    if (wasm) try { const x = new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports; x.m.grow(Math.max(0, Math.ceil((bytes - x.m.buffer.byteLength) / 65536))); this.F = new Float32Array(x.m.buffer); this.ka = x.a; this.kb = x.b; this.simd = true; } catch (e) { this.err = String(e); }
    if (!this.simd) { this.F = new Float32Array(bytes / 4); this.ka = (p, n, l, r) => this.js(p, n, l, r, 0); this.kb = (p, n, l, r, g) => this.js(p, n, l, r, g); }
    this.L = this.F.subarray(0, 128); this.R = this.F.subarray(128, 256); this.G = this.F.subarray(256, 384); for (let i = 0; i < this.max; i++) this.free.push(i);
    this.nn = 32768; this.nz = EDGE.map(([a, b]) => { const h = f => { const x = (f * f - a * b) / (f * (b - a)), y = 1 / (1 + x ** 6); return y < 1e-4 ? 0 : y; }, p = pair(this.nn, sr, h, h); for (const c of p) { let s = 0; for (const x of c) s += x * x; s = Math.sqrt(s / c.length); for (let i = 0; i < c.length; i++) c[i] /= s; } return p; });
    const n = this.rn = 131072, k = Math.sqrt(sr / n) / 2; this.airs = rooms.map(([rl, rr, rc]) => { const nr = rl.length, ed = Array.from({ length: nr + 1 }, (_, i) => 25 * (16000 / 25) ** (i / nr)), rm = ed.slice(1).map((b, i) => Math.log(Math.sqrt(b * ed[i]))), cut = (f, r) => f > 20 && f < 17000 ? db(interp(Math.log(f), rm, r)) * k * Math.SQRT2 : 0; return pair(n, sr, f => cut(f, rl), f => cut(f, rr), f => interp(Math.log(f), rm, rc)); }); this.ap = 0;
  }
  js(p, n, l, r, g) {
    const F = this.F, a = l >> 2, b = r >> 2, c = g >> 2;
    for (let m = 0, o = p >> 2; m < n; m++, o += 16) { const wr = F[o + 8], wi = F[o + 9], rr = F[o + 10], ri = F[o + 11]; for (let j = 0; j < 4; j++) { let x = F[o + j], y = F[o + 4 + j]; for (let i = j; i < 128; i += 4) { const e = g ? F[c + i] : 1; F[a + i] += x * e; F[b + i] += (x * rr - y * ri) * e; const t = x * wr - y * wi; y = x * wi + y * wr; x = t; } F[o + j] = x; F[o + 4 + j] = y; } }
  }
  start(x) {
    for (const v of this.voices) if (v.key === x.key && !v.gone) { this.damp(v, 60); v.gone = v.rel = true; v.on = false; }
    const older = (a, b) => (b.rel - a.rel) || (b.s - a.s), live = this.voices.filter(v => !v.gone); if (live.length >= this.soft) { const v = live.sort(older)[0]; this.damp(v, 60); v.gone = true; }
    if (!this.free.length) this.kill([...this.voices].sort((a, b) => b.s - a.s)[0]);
    const id = this.free.pop(), base = 1024 + id * CAP * 16, n = x.info.length / 4; this.F.set(x.F, base);
    const off = Array.from({ length: NB }, () => Math.floor(rnd() * this.nn)); if (this.set) this.vary(x, base, n);
    const v = { ...x, id, base, sn: x.x0, en: n - x.x0, no: off, g0: new Float32Array(20), g1: new Float32Array(20), s: 0, on: true, rel: false, gone: false, k: 0, rt: 0 }; this.gains(v, 0, v.g0); this.voices.push(v); return v;
  }
  vary(x, base, n) {                                                       // no two strokes are the same: a gentle, random tilt of the partials
    const r = [rnd(), rnd(), rnd(), rnd()], a = this.set.variation / 100; if (!a) return; const all = (r[2] - .5) * 1.2 * a, F = this.F, I = x.info; for (let i = 0; i < x.noise.length; i++) x.noise[i] += all;
    for (let i = 0; i < n; i++) { const l = Math.log2(I[4 * i]), g = Math.exp((all + 1.6 * a * (Math.sin(1.9 * l + 2 * Math.PI * r[0]) + .8 * Math.sin(4.3 * l + 2 * Math.PI * r[1]) + (r[3] - .5) * (l - 9))) * .1151292546); for (let j = base + 16 * i, e = j + 8; j < e; j++) F[j] *= g; I[4 * i + 2] *= g; I[4 * i + 3] = Math.max(1e-3, I[4 * i + 3] + Math.log(g) / I[4 * i + 1]); }
  }
  damper(tone) { return (9 + 16 * clamp((tone - 21) / 60, 0, 1)) * (this.set ? 2 ** (-this.set.release / 20) : 1); }
  off(key) { for (const v of this.voices) if (v.key === key && v.on) { v.on = false; if (!this.pedal) this.release(v); } }
  sustain(x) { this.pedal = x; if (!x) for (const v of this.voices) if (!v.on && !v.rel) this.release(v); }
  release(v) { v.rel = true; const k = v.tone ?? v.key; if (k < 90) this.damp(v, this.damper(k)); }
  damp(v, k) {
    const t = v.s / this.sr, F = this.F, I = v.info, n = I.length / 4;
    for (let i = 0; i < n; i++) { if (i >= v.sn && i < v.x0) continue; if (i >= v.x0 + v.en) break; const kk = k * (1 + Math.min(I[4 * i], 6000) / 2500), o = v.base + 16 * i, e = Math.exp(-4 * kk / this.sr); F[o + 8] *= e; F[o + 9] *= e; for (let j = 1, s = Math.exp(-kk / this.sr), g = s; j < 4; j++, g *= s) { F[o + j] *= g; F[o + 4 + j] *= g; } I[4 * i + 3] = Math.min(I[4 * i + 3], t + Math.max(0, Math.log(I[4 * i + 2] / QUIET) - I[4 * i + 1] * t) / (I[4 * i + 1] + kk)); }
    if (!v.k) v.rt = t; v.k += k;
  }
  kill(v) { this.free.push(v.id); this.voices.splice(this.voices.indexOf(v), 1); }
  gains(v, t, out) { const x = Math.max(0, t - MID[NTM - 1]) * 60 + (v.k ? v.k * 8.686 * (t - v.rt) : 0); let i = 1; while (i < NTM - 1 && MID[i] < t) i++; const w = clamp((t - MID[i - 1]) / (MID[i] - MID[i - 1]), 0, 1), N = v.noise; for (let b = 0; b < 20; b++) { const g = N[b * 14 + i - 1] * (1 - w) + N[b * 14 + i] * w - x; out[b] = g < -106 ? 0 : Math.exp(g * .1151293); } }
  tidy(v) { v.ok = true; const F = this.F, st = F.slice(v.base, v.base + 16 * v.x0), inf = v.info.slice(0, 4 * v.x0); v.ix.forEach((i, j) => { F.set(st.subarray(16 * i, 16 * i + 16), v.base + 16 * j); v.info.set(inf.subarray(4 * i, 4 * i + 4), 4 * j); }); }
  block(outL, outR) {
    const { L, R, G, sr } = this; L.fill(0); R.fill(0); let modes = 0;
    for (let q = this.voices.length - 1; q >= 0; q--) {
      const v = this.voices[q], t = v.s / sr, I = v.info, b4 = v.base * 4;
      if (t < .042) for (let p = 0; p < v.S.length; p += 4) { const a = v.S[p], w = v.S[p + 1]; for (let i = 0; i < 128; i++) { const x = ((v.s + i - this.lead) / sr - a) / w; G[i] = x <= 0 ? 0 : x >= 1 ? 1 : Math.sin(Math.PI / 2 * x) ** 2; } this.kb(b4 + 64 * v.S[p + 2], v.S[p + 3], 0, 512, 1024); }
      else { if (!v.ok) this.tidy(v); while (v.sn && I[4 * v.sn - 1] < t) v.sn--; if (v.sn) this.ka(b4, v.sn, 0, 512, 0); }
      while (v.en && I[4 * (v.x0 + v.en) - 1] < t) v.en--; const f0 = .0005 * sr, f1 = .0021 * sr, young = v.s < f1; if (young) for (let i = 0; i < 128; i++) { const x = (v.s + i - f0) / (f1 - f0); G[i] = x <= 0 ? 0 : x >= 1 ? 1 : Math.sin(Math.PI / 2 * x) ** 2; }
      if (v.en) { if (young) this.kb(b4 + 64 * v.x0, v.en, 0, 512, 1024); else this.ka(b4 + 64 * v.x0, v.en, 0, 512, 0); } modes += v.sn + v.en;
      let nz = false; if (t < 2.4) { const { g0, g1 } = v, mask = this.nn - 1; this.gains(v, (v.s + 128) / sr, g1); for (let b = 0; b < 20; b++) { let a = g0[b]; const e = g1[b]; if (!a && !e) continue; nz = true; const st = (e - a) / 128, N = this.nz[b >> 1][b & 1], O = b & 1 ? R : L, p = v.no[b >> 1] + v.s; if (!young) for (let i = 0; i < 128; i++, a += st) O[i] += N[(p + i) & mask] * a; else for (let i = 0; i < 128; i++, a += st) O[i] += N[(p + i) & mask] * a * G[i]; } v.g0 = g1; v.g1 = g0; }
      v.s += 128; if (!v.sn && !v.en && !nz) this.kill(v);
    }
    if (this.studio) this.studio.run(L, R, 128, this.pedal);
    const want = this.roomOn && this.voices.length ? 1 : 0; if (want || this.roomG > 1e-4) { const k = want ? .004 : .0003, [a, b] = this.airs[this.set ? Math.round(this.set.piano) : 0], m = this.rn - 1; for (let i = 0; i < 128; i++) { this.roomG += (want - this.roomG) * k; L[i] += a[(this.ap + i) & m] * this.roomG; R[i] += b[(this.ap + i) & m] * this.roomG; } this.ap = (this.ap + 128) & m; }
    const V = this.vol, up = 1 / (.4 * sr), q = this.look ||= { g: new Float64Array(64).fill(V), l: new Float64Array(64), r: new Float64Array(64), i: 0, hold: 0, low: V, sum: 64 * V };
    for (let i = 0; i < 128; i++) { const w = Math.min(V, .93 / Math.max(1e-9, Math.abs(L[i]), Math.abs(R[i]))); if (w < q.low * 1.02) { q.low = Math.min(q.low, w); q.hold = 64; } else if (q.hold > 0) q.hold--; else q.low += (V - q.low) * up; const j = q.i; q.i = (j + 1) & 63; q.sum += q.low - q.g[j]; q.g[j] = q.low; const g = q.sum / 64, l = q.l[j], r = q.r[j]; q.l[j] = L[i]; q.r[j] = R[i]; outL[i] = clamp(l * g, -1, 1); outR[i] = clamp(r * g, -1, 1); }
    const top = this.top ||= [0, 0]; for (let i = 0; i < 128; i++) { const a = Math.abs(outL[i]), b = Math.abs(outR[i]); if (a > top[0]) top[0] = a; if (b > top[1]) top[1] = b; }      // for the level meters: the highest since the last look
    this.modes = modes;
  }
  shine(bins, own) {                                                     // for the picture: how loud every pitch is (4 slots per semitone from A0) and how loud every struck key is. Strings only: the knock of the hammer has low pitches in it, and low strings flashing under a high note look wrong
    bins.fill(0); own.fill(0); for (const v of this.voices) { const t = v.s / this.sr, dk = v.k ? Math.exp(-v.k * (t - v.rt)) : 1, I = v.info, go = (a, n) => { let e = 0; for (let i = 4 * a; i < 4 * (a + n); i += 4) { const b = Math.round((12 * Math.log2(I[i] / 440) + 48) * 4 + 2); const x = I[i + 2] * Math.exp(-I[i + 1] * t) * dk; e += x * x; if (b >= 0 && b < bins.length) bins[b] += x; } return e; }; own[v.key - 21] = Math.max(own[v.key - 21], Math.sqrt(go(0, v.sn))); }
    return bins;
  }
}

if (typeof registerProcessor === "function") registerProcessor("sine-grand", class extends AudioWorkletProcessor {
  constructor(o) {
    super(); const { rooms, wasm, max, set } = o.processorOptions, p = this.p = new Piano(rooms, wasm, sampleRate, max, set); this.n = 0; this.port.postMessage({ ready: 1, simd: p.simd, err: p.err });
    p.vol = (set.vol / 100) ** 2; p.roomOn = set.room; this.port.onmessage = ({ data: [k, a] }) => { if (k === "on") p.start(a); else if (k === "off") p.off(a); else if (k === "ped") p.sustain(a); else if (k === "set") { p.set[a[0]] = a[1]; p.vol = (p.set.vol / 100) ** 2; p.roomOn = p.set.room; } else if (k === "stop") { p.studio.hush(); for (const v of p.voices) { p.damp(v, 60); v.gone = v.rel = true; v.on = false; } } };
  }
  process(_, [o]) { const l = o[0], r = o[1] || this.dump || (this.dump = new Float32Array(128)); this.p.block(l, r); if (++this.n % 12 === 0) { const b = new Float32Array(352), o = new Float32Array(88); this.p.shine(b, o); const s = this.p.studio; this.port.postMessage({ b, o, m: this.p.modes, v: this.p.voices.length, loud: s.heard, rings: s.rings, top: this.p.top }, [b.buffer, o.buffer]); s.heard = s.rings = 0; this.p.top = [0, 0]; } return true; }
});
else globalThis.PianoEngine = { Piano, Studio, prep, decode, roomOf, ready: (G, key) => G.forEach(D => toneOf(D, key)) };
