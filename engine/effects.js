// Sine Grand, part 2: what the strings go through before you hear them. plugin/effects.cpp does the same steps.
//   other strings that ring along while the pedal is down > tone > compressor > warmth > tape > chorus > width > reverb
const SPACES = [   // how long they ring is in ROOMS (settings.js). a b: shortest and longest path (ms), wait: ms before it starts, early: first echoes, top and cut: brightest and lowest (Hz), up: an octave higher, fed back
  { a: 5, b: 21, wait: 1, early: .8, top: 11000, cut: 160, up: 0 },      // room
  { a: 12, b: 41, wait: 7, early: .5, top: 11000, cut: 190, up: 0 },    // chamber
  { a: 29, b: 83, wait: 18, early: .3, top: 9000, cut: 220, up: 0 },   // hall
  { a: 9, b: 37, wait: 0, early: 0, top: 15000, cut: 240, up: 0 },       // plate
  { a: 41, b: 113, wait: 34, early: .2, top: 7000, cut: 300, up: 0 },    // cathedral
  { a: 37, b: 101, wait: 20, early: 0, top: 9000, cut: 300, up: .5 },    // shimmer
];
const LINES = 16, STRINGS = 24, TAU = 2 * Math.PI, OUT = [0x6996, 0x3c5a], SIDE = OUT.map(m => Float64Array.from({ length: LINES }, (_, i) => m >> i & 1 ? 1 : -1));
const ECHO = [[7, 11.3, 17.9, 23.1, 31.7, 41.3], [5.3, 13.1, 19.7, 25.9, 29.3, 43.7]], ECHOES = [.8, -.7, .6, .5, -.45, .35], SPREAD = [[1.7, 3.1, 4.9, 7.3], [1.9, 2.9, 5.3, 6.7]];
const power = x => { let n = 2; while (n < x) n *= 2; return n; }, prime = n => { for (n = Math.max(3, Math.round(n) | 1); ; n += 2) { let i = 3; while (i * i <= n && n % i) i += 2; if (i * i > n) return n; } };
const bend = t => { t = t < -3 ? -3 : t > 3 ? 3 : t; return t * (27 + t * t) / (27 + 9 * t * t); };                                  // soft saturation
const between4 = (b, m, p) => { const i = Math.floor(p), f = p - i, y0 = b[(i - 1) & m], y1 = b[i & m], y2 = b[(i + 1) & m], y3 = b[(i + 2) & m], c1 = .5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - .5 * y3, c3 = .5 * (y3 - y0) + 1.5 * (y1 - y2); return ((c3 * f + c2) * f + c1) * f + y1; };

class Filter {                                                                // one second-order filter for left and right
  constructor() { this.b0 = 1; this.b1 = this.b2 = this.a1 = this.a2 = 0; this.z = new Float64Array(4); }
  set(kind, f, gain, sr) {
    const w = TAU * Math.min(f, .45 * sr) / sr, c = Math.cos(w), s = Math.sin(w), A = 10 ** (gain / 40), q = kind === "peak" ? .6 : .7071, al = s / (2 * q), r = 2 * Math.sqrt(A) * al; let a0;
    if (kind === "low") { a0 = A + 1 + (A - 1) * c + r; this.b0 = A * (A + 1 - (A - 1) * c + r); this.b1 = 2 * A * (A - 1 - (A + 1) * c); this.b2 = A * (A + 1 - (A - 1) * c - r); this.a1 = -2 * (A - 1 + (A + 1) * c); this.a2 = A + 1 + (A - 1) * c - r; }
    else if (kind === "high") { a0 = A + 1 - (A - 1) * c + r; this.b0 = A * (A + 1 + (A - 1) * c + r); this.b1 = -2 * A * (A - 1 + (A + 1) * c); this.b2 = A * (A + 1 + (A - 1) * c - r); this.a1 = 2 * (A - 1 - (A + 1) * c); this.a2 = A + 1 - (A - 1) * c - r; }
    else if (kind === "peak") { a0 = 1 + al / A; this.b0 = 1 + al * A; this.b1 = this.a1 = -2 * c; this.b2 = 1 - al * A; this.a2 = 1 - al / A; }
    else { a0 = 1 + al; this.b0 = this.b2 = (1 - c) / 2; this.b1 = 1 - c; this.a1 = -2 * c; this.a2 = 1 - al; }                            // everything above f goes
    this.b0 /= a0; this.b1 /= a0; this.b2 /= a0; this.a1 /= a0; this.a2 /= a0;
  }
  run(x, c, n) { const { b0, b1, b2, a1, a2, z } = this; let p = z[2 * c], q = z[2 * c + 1]; for (let i = 0; i < n; i++) { const v = x[i], y = b0 * v + p; p = b1 * v - a1 * y + q; q = b2 * v - a2 * y; x[i] = y; } z[2 * c] = p; z[2 * c + 1] = q; }
}

class Studio {
  constructor(sr, want) {
    this.sr = sr; this.want = want; this.now = { ...want }; this.time = 0; this.rest = 1e9; this.at = 0;
    this.eq = Array.from({ length: 5 }, () => new Filter()); this.eqAt = [0, 0, 0, 0, 0]; this.dull = new Filter(); this.dullAt = -1;
    // strings: tuned loops, one per semitone from A0; their overtones reach every key above
    this.ps = power(sr / 27 + 8); this.pool = new Float32Array(STRINGS * this.ps); this.pedal = 0; this.sb = Math.exp(-TAU * 5200 / sr);
    this.str = Array.from({ length: STRINGS }, (_, i) => { const f = 27.5 * 2 ** (i / 12), d = sr / f - this.sb / (1 - this.sb), n = Math.floor(d - .5), x = d - n; return { f, n, a: (1 - x) / (1 + x), lp: 0, u: 0, v: 0, g: 0 }; });
    this.env = this.heard = this.rings = 0; this.dc = new Float64Array(4);
    this.pt = power(sr * .05); this.tape = [new Float32Array(this.pt), new Float32Array(this.pt)]; this.cut = new Float64Array(2); this.mix = [new Float32Array(this.pt), new Float32Array(this.pt)];
    // reverb: sixteen paths that keep feeding each other
    this.pl = power(sr * .115 + 40); this.line = new Float32Array(LINES * this.pl); this.pw = power(sr * .32); this.pre = [new Float32Array(this.pw), new Float32Array(this.pw)];
    this.pd = power(sr * .008); this.dif = SPREAD.map(r => r.map(ms => ({ n: prime(ms * sr / 1000), b: new Float32Array(this.pd) })));
    this.pg = power(sr * .2); this.up = new Float32Array(this.pg); this.turn = 0; this.len = new Float64Array(LINES); this.g = new Float64Array(LINES); this.p = new Float64Array(LINES); this.s = new Float64Array(LINES); this.o = new Float64Array(LINES); this.d0 = new Float64Array(LINES); this.d1 = new Float64Array(LINES);
    this.f = new Float64Array(6); this.space = -1; this.open = 0; this.wait = -1; this.wet = 0; this.dry = 1; this.shaped = ""; this.gone = 0; this.empty = false;
  }
  slide(n) { const k = 1 - Math.exp(-n / (.03 * this.sr)); for (const id in this.now) { const d = this.want[id] - this.now[id]; this.now[id] = Math.abs(d) < 1e-3 ? this.want[id] : this.now[id] + d * k; } }

  // L, R: what the strings play, changed in place. n: 128 at most
  run(L, R, n, pedal) {
    let top = 0; for (let i = 0; i < n; i++) { const a = Math.abs(L[i]), b = Math.abs(R[i]); if (a > top) top = a; if (b > top) top = b; }
    this.slide(n); this.time += n / this.sr; this.fresh = this.rest > .4 * this.sr; if (top > 1e-7) this.rest = 0; else if (this.rest > .4 * this.sr) { this.pedal = +pedal; this.env = 0; return; }
    this.resonance(L, R, n, pedal); this.tones(L, R, n); this.squeeze(L, R, n); this.warm(L, R, n); this.wobble(L, R, n); this.double(L, R, n); this.wide(L, R, n); this.reverb(L, R, n); this.at = (this.at + n) >>> 0;
    top = 0; for (let i = 0; i < n; i++) { const a = Math.abs(L[i]), b = Math.abs(R[i]); if (a > top) top = a; if (b > top) top = b; } if (top > 1e-6) this.rest = 0; else this.rest += n;
  }

  resonance(L, R, n, pedal) {
    const amount = this.now.resonance / 100, { sr, pool, ps, sb, at } = this, m = ps - 1, from = this.pedal, k = 1 - Math.exp(-n / (.02 * sr)); if (!amount && !this.want.resonance) return;
    this.pedal += ((pedal ? 1 : 0) - from) * k; const step = (this.pedal - from) / n, x = this.buf ||= new Float64Array(128), y = this.sum ||= [new Float64Array(128), new Float64Array(128)]; y[0].fill(0); y[1].fill(0);
    for (let i = 0; i < n; i++) x[i] = (L[i] + R[i]) * .5 * (from + step * i);
    const t = pedal ? 7 : .15;
    for (let q = 0; q < STRINGS; q++) {
      const s = this.str[q], g = 10 ** (-3 / (s.f * t)), feed = 1 - 10 ** (-3 / (s.f * 7)), o = q * ps, A = y[q & 1], B = y[1 - (q & 1)]; let { lp, u, v } = s; const a = s.a, N = s.n;
      for (let i = 0; i < n; i++) { const w = at + i, d = pool[o + ((w - N) & m)]; lp = d * (1 - sb) + lp * sb; const z = a * (lp - v) + u; u = lp; v = z; pool[o + (w & m)] = z * g + x[i] * feed; A[i] += z; B[i] += z * .35; }
      s.lp = lp; s.u = u; s.v = v;
    }
    const out = 2.5 * amount * amount + .7 * amount; for (let i = 0; i < n; i++) { L[i] += y[0][i] * out; R[i] += y[1][i] * out; }
  }

  tones(L, R, n) {
    const { now, eq, eqAt } = this, t = now.tone / 50, set = [["low", 300, t > 0 ? -4 * t : -2.5 * t], ["high", 2200, t > 0 ? 9 * t : 15 * t], ["low", 130, now.bass], ["peak", 700, now.mid], ["high", 4500, now.treble]];
    set.forEach(([kind, f, g], i) => { if (Math.abs(g) < .005 && Math.abs(eqAt[i]) < .005) { eq[i].z.fill(0); eqAt[i] = 0; return; } if (g !== eqAt[i]) { eq[i].set(kind, f, g, this.sr); eqAt[i] = g; } eq[i].run(L, 0, n); eq[i].run(R, 1, n); });
  }

  squeeze(L, R, n) {                                                          // heard: the loudest it has been, for the picture
    const { now, sr } = this, mix = now.comp / 100, ka = 1 - Math.exp(-1000 / (now.attack * sr)), kr = 1 - Math.exp(-1000 / (now.recover * sr)); let e = this.env, top = this.heard;
    for (let i = 0; i < n; i++) {
      const x = Math.max(Math.abs(L[i]), Math.abs(R[i])) * .5; e += (x - e) * (x > e ? ka : kr); if (e > top) top = e;
      if (mix > 1e-4) { const g = 1 + mix * (Math.exp((now.makeup - pressed(20 * Math.log10(e + 1e-6), now)) * .1151292546) - 1); L[i] *= g; R[i] *= g; }
    }
    this.env = e; this.heard = top;
  }

  warm(L, R, n) {
    const a = this.now.warmth / 100, z = this.dc; if (a < 1e-4) { z.fill(0); return; } const d = 1.4 * a, b = .35 * a, b0 = bend(b), q = 27 + 9 * b * b, up = ((27 + 3 * b * b) * q - (27 * b + b * b * b) * 18 * b) / (q * q), out = (1 + .35 * a) / (d * up), k = Math.exp(-TAU * 8 / this.sr);
    for (const [c, X] of [[0, L], [2, R]]) { let p = z[c], y = z[c + 1]; for (let i = 0; i < n; i++) { const x = (bend(X[i] * d + b) - b0) * out; y = x - p + k * y; p = x; X[i] = y; } z[c] = p; z[c + 1] = y; }
  }

  wobble(L, R, n) {
    const a = this.now.lofi / 100, { sr, tape, pt, at, time } = this, m = pt - 1, far = t => (sr * a * (.0014 + .0007 * Math.sin(TAU * .53 * t) + .0004 * Math.sin(TAU * .91 * t + 1) + .00003 * Math.sin(TAU * 6.7 * t) + .00002 * Math.sin(TAU * 11.3 * t + 2))) + 2;
    for (let i = 0; i < n; i++) { tape[0][(at + i) & m] = L[i]; tape[1][(at + i) & m] = R[i]; } if (a < 1e-4) { this.far = undefined; this.dullAt = -1; return; }
    const to = far(time), from = this.far ?? to, step = (to - from) / n; this.far = to; const f = 17000 * (2000 / 17000) ** a; if (f !== this.dullAt) { if (this.dullAt < 0) this.dull.z.fill(0); this.dull.set("cut", f, 0, sr); this.dullAt = f; }
    const k = 1 - Math.exp(-TAU * (15 + 105 * a) / sr); for (const [c, X] of [[0, L], [1, R]]) { let lo = this.cut[c]; for (let i = 0; i < n; i++) { const x = between4(tape[c], m, at + i - (from + step * (i + 1))); lo += (x - lo) * k; X[i] = x - lo; } this.cut[c] = lo; this.dull.run(X, c, n); }
  }

  double(L, R, n) {
    const a = this.now.chorus / 100, { sr, mix, pt, at, time } = this, m = pt - 1; for (let i = 0; i < n; i++) { mix[0][(at + i) & m] = L[i]; mix[1][(at + i) & m] = R[i]; } if (a < 1e-4) return;
    const wet = .75 * a, dry = 1 - .25 * a, t0 = time - n / sr, far = (t, ph, r) => sr * (.0085 + .0021 * a * Math.sin(TAU * (r * t + ph)));
    for (const [c, X] of [[0, L], [1, R]]) { const a0 = far(t0, c * .25, .43), a1 = far(time, c * .25, .43), b0 = far(t0, .5 + c * .25, .61), b1 = far(time, .5 + c * .25, .61); for (let i = 0; i < n; i++) { const q = (i + 1) / n, w = at + i; X[i] = X[i] * dry + wet * .7 * (between4(mix[c], m, w - a0 - (a1 - a0) * q) - between4(mix[1 - c], m, w - b0 - (b1 - b0) * q)); } }
  }

  wide(L, R, n) { const w = this.now.width / 100; if (w === 1) return; for (let i = 0; i < n; i++) { const m = (L[i] + R[i]) / 2, s = (L[i] - R[i]) / 2 * w; L[i] = m + s; R[i] = m - s; } }

  shape(long, highs) {                                                       // how fast each path dies away, at the bottom and at 6 kHz
    const w = TAU * 6000 / this.sr, c = Math.cos(w); let sum = 0;
    for (let i = 0; i < LINES; i++) { const t = this.len[i] / this.sr; sum += t; this.g[i] = 10 ** (-3 * t / long); const G = 10 ** (-6 * t * (1 / highs - 1 / long)), b = (1 - G * c) / (1 - G); this.p[i] = b - Math.sqrt(b * b - 1); } this.even = Math.sqrt(13.8 * sum / LINES / long);
  }
  hush() { this.gone = .15 * this.sr; }                              // "stop all": the room goes quiet as well
  reverb(L, R, n) {
    const a = this.now.reverb / 100, { sr, at, now, want, line, pl, pre, pw, dif, pd, len, g, p, s, o, d0, d1, f, up, pg } = this, m = pl - 1, mw = pw - 1, md = pd - 1, mg = pg - 1; let w0 = this.wet, y0 = this.dry;
    for (let i = 0; i < n; i++) { pre[0][(at + i) & mw] = L[i]; pre[1][(at + i) & mw] = R[i]; } if (!a && !want.reverb && !w0) { this.space = -1; this.open = this.gone = 0; return; }
    // another kind of room: fade out, rebuild, fade in. After silence it is there at once, so that the first note sounds like the ones that follow
    const kind = Math.round(want.space), fresh = this.space < 0 && this.fresh; if (this.gone > 0) { this.gone -= n; this.empty = true; } if (this.space < 0 || ((this.space !== kind || this.empty) && !(this.gone > 0) && this.open < .001)) { this.space = kind; this.empty = false; if (fresh) this.open = 1; else { pre[0].fill(0); pre[1].fill(0); } line.fill(0); s.fill(0); f.fill(0); up.fill(0); for (const c of dif) for (const x of c) x.b.fill(0); const S = SPACES[kind]; for (let i = 0; i < LINES; i++) len[i] = prime(S.a * (S.b / S.a) ** (i / (LINES - 1)) * sr / 1000); this.shaped = ""; this.wait = -1; }
    const S = SPACES[this.space], same = this.space === kind && !this.empty; this.open = same ? Math.min(1, this.open + n / (.02 * sr)) : Math.max(0, this.open - n / (.02 * sr)); const [long, highs] = ringing({ space: this.space, length: now.length, air: now.air }), key = long + "/" + highs; if (key !== this.shaped) { this.shape(long, highs); this.shaped = key; }
    this.wet = 1.9 * a ** 1.8 * this.open; this.dry = 1 - .7 * Math.max(0, 2 * a - 1) ** 2; if (fresh) { w0 = this.wet; y0 = this.dry; } const ws = (this.wet - w0) / n, ys = (this.dry - y0) / n;
    const goal = Math.round((S.wait + want.predelay) * sr / 1000) + 1, d = this.wait < 0 ? goal : this.wait, e = Math.abs(goal - d) < .5 ? goal : d + (goal - d) * (1 - Math.exp(-n / (.05 * sr))), ds = (e - d) / n; this.wait = e;
    const kt = 1 - Math.exp(-TAU * Math.min(clamp(S.top * 2 ** (now.air / 20), 700, 20000), .45 * sr) / sr), kc = 1 - Math.exp(-TAU * S.cut / sr), size = S.b / 83 * sr / 1000, even = this.even, first = S.early, grain = .09 * sr;
    for (let i = 0; i < LINES; i++) { const r = .29 + .043 * i, dep = i & 1 ? 0 : .00022 * sr; d0[i] = len[i] + dep * (1 + Math.sin(TAU * r * (this.time - n / sr) + i)); d1[i] = (len[i] + dep * (1 + Math.sin(TAU * r * this.time + i)) - d0[i]) / n; }
    let { turn, rings } = this, [t0, t1, c0, c1, h0] = f;
    const tap = (b, x) => { const j = Math.floor(x), q = x - j; return b[j & mw] * (1 - q) + b[(j + 1) & mw] * q; };
    for (let i = 0; i < n; i++) {
      const w = at + i, back = w - d - ds * i; let x = tap(pre[0], back), y = tap(pre[1], back), ex = 0, ey = 0;
      if (first) for (let j = 0; j < 6; j++) { ex += ECHOES[j] * tap(pre[0], back - ECHO[0][j] * size); ey += ECHOES[j] * tap(pre[1], back - ECHO[1][j] * size); }
      if (S.up) {                                                             // two overlapping readers that run twice as fast: one octave up
        turn += 1 / grain; if (turn >= 1) turn -= 1; const u = turn < .5 ? turn + .5 : turn - .5, v = 1 - Math.abs(2 * turn - 1), z = v * v * (3 - 2 * v), r0 = w - (1 - turn) * grain - 2, r1 = w - (1 - u) * grain - 2, i0 = Math.floor(r0), i1 = Math.floor(r1);
        const h = (up[i0 & mg] * (1 - r0 + i0) + up[(i0 + 1) & mg] * (r0 - i0)) * z + (up[i1 & mg] * (1 - r1 + i1) + up[(i1 + 1) & mg] * (r1 - i1)) * (1 - z); x += h * S.up; y += h * S.up;
      }
      t0 += (x - t0) * kt; t1 += (y - t1) * kt; c0 += (t0 - c0) * kc; c1 += (t1 - c1) * kc; x = t0 - c0; y = t1 - c1;
      for (let j = 0; j < 4; j++) { let q = dif[0][j], v = q.b[(w - q.n) & md], z = x + .62 * v; q.b[w & md] = z; x = v - .62 * z; q = dif[1][j]; v = q.b[(w - q.n) & md]; z = y + .62 * v; q.b[w & md] = z; y = v - .62 * z; }
      let l = 0, r = 0;
      for (let j = 0; j < LINES; j++) { let v; const b = j * pl; if (j & 1) v = line[b + ((w - len[j]) & m)]; else { const q = w - d0[j] - d1[j] * i, k = Math.floor(q), z = q - k; v = line[b + (k & m)] * (1 - z) + line[b + ((k + 1) & m)] * z; } v = v * g[j] * (1 - p[j]) + s[j] * p[j]; s[j] = v; o[j] = v; l += v * SIDE[0][j]; r += v * SIDE[1][j]; }
      for (let h = 1; h < LINES; h *= 2) for (let j = 0; j < LINES; j += 2 * h) for (let k = j; k < j + h; k++) { const u = o[k], v = o[k + h]; o[k] = u + v; o[k + h] = u - v; }
      for (let j = 0; j < LINES; j++) line[j * pl + (w & m)] = o[j] * .25 + (j & 1 ? y : x) * (j & 2 ? -.35355339 : .35355339);
      if (S.up) { h0 += ((l + r) * .177 * even - h0) * .35; up[w & mg] = h0; }
      const wet = w0 + ws * (i + 1), dry = y0 + ys * (i + 1); x = wet * (l * even + ex * first); y = wet * (r * even + ey * first); if (x > rings) rings = x; L[i] = L[i] * dry + x; R[i] = R[i] * dry + y;
    }
    f[0] = t0; f[1] = t1; f[2] = c0; f[3] = c1; f[4] = h0; this.turn = turn; this.rings = rings;
  }
}
