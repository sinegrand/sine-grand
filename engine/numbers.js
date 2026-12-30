// Sine Grand, part 1: turn a file of data/ (measured numbers, no audio) into the list of decaying sines for one key at one velocity.
const STEPS = [1, 2, 4, 7, 10, 12, 14, 16], MIDDLE = 4, NB = 10, NTM = 14, LEADS = 0.0015;
const NT = [0, .003, .006, .010, .018, .030, .050, .080, .130, .200, .300, .450, .700, 1.05, 1.5], MID = NT.slice(1).map((e, i) => (e + NT[i]) / 2);
const EDGE = [[500, 700], [700, 1000], [1000, 1400], [1400, 2000], [2000, 2800], [2800, 4000], [4000, 5600], [5600, 8000], [8000, 11000], [11000, 16000]];
const RA = [0, .0005, .001, .0015, .002, .003, .0045, .006, .009], RB = [.0005, .001, .002, .003, .0045, .006, .009, .013, .02, .03];
const EB = Array.from({ length: 15 }, (_, i) => 30 * (16000 / 30) ** (i / 14)), EM = EB.slice(1).map((b, i) => Math.log(Math.sqrt(b * EB[i])));
const db = x => 10 ** (x / 20), clamp = (x, a, b) => x < a ? a : x > b ? b : x;

// at: the MIDI velocity of each strength, see PIANOS. unpack: 30 measured keys x 8 velocities. P = string partials (each 1-4 modes that beat against each other), E = everything else that rings, noise = 10 bands over time
function decode(buf, at) {
  const v = new DataView(buf); let o = 0; const u8 = () => v.getUint8(o++), u16 = () => (o += 2, v.getUint16(o - 2, true)), f32 = () => (o += 4, v.getFloat32(o - 4, true));
  const n = u16(), nr = u8(), room = [0, 1, 2].map(() => Array.from({ length: nr }, f32)), T = {}; const TAU = 2 * Math.PI, A16 = q => db(-160 + q * 170 / 65535);
  for (let i = 0; i < n; i++) {
    const mk = u8(), vel = u8(), np = u8(), P = new Map();
    for (let p = 0; p < np; p++) { const id = u8(), k = u8(), a = RA[u8()], b = RB[u8()], m = []; for (let j = 0; j < k; j++) { const f = f32(), d = .05 * 8000 ** (u16() / 65535), l = A16(u16()), pl = u16() / 65536 * TAU, r = A16(u16()), pr = u16() / 65536 * TAU; m.push([f, d, l, pl, r, pr]); } P.set(id, { a, b, m, lv: [level(m, 2), level(m, 4)] }); }
    const ne = u16(), E = []; for (let j = 0; j < ne; j++) { const f = (u16() + u8() * 65536) / 16777215 * 20000, d = .1 * 50000 ** (u16() / 65535), l = A16(u16()), pl = u16() / 65536 * TAU, r = A16(u16()), pr = u16() / 65536 * TAU; E.push([f, d, l, pl, r, pr]); }
    const noise = Array.from({ length: NB }, () => [0, 1].map(() => Array.from({ length: NTM }, () => -u8() / 2))); (T[mk] ??= {})[vel] = { P, E, noise, w: [weigh(E, 2), weigh(E, 4)] };
  }
  return { T, room, at, keys: Object.keys(T).map(Number).sort((a, b) => a - b) };
}
const roomOf = buf => { const v = new DataView(buf), n = v.getUint8(2); return [0, 1, 2].map(i => Array.from({ length: n }, (_, j) => v.getFloat32(3 + 4 * (i * n + j), true))); };      // only the air in the room, from the first bytes of the file
function level(ms, c) { let s = 0; for (let i = 0; i < 21; i++) { const t = .02 + i * .005; let x = 0, y = 0; for (const m of ms) { const e = m[c] * Math.exp(-m[1] * t), p = 2 * Math.PI * (m[0] - ms[0][0]) * t + m[c + 1]; x += e * Math.cos(p); y += e * Math.sin(p); } s += x * x + y * y; } return 10 * Math.log10(s / 21 + 1e-14); }
function weigh(E, c) { const s = new Float64Array(14); for (const m of E) for (let k = 0; k < 14; k++) if (m[0] >= EB[k] && m[0] < EB[k + 1]) s[k] += m[c] ** 2 / (4 * m[1]); return Array.from(s, q => 10 * Math.log10(q + 1e-13)); }
function interp(x, xs, ys) { if (x <= xs[0]) return ys[0]; const n = xs.length; if (x >= xs[n - 1]) return ys[n - 1]; let i = 1; while (xs[i] < x) i++; return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); }

// Keys that were not measured sit between two that were: 2/3 of the near one, 1/3 of the far one. The near key gives the way the strings beat;
// loudness, decay and stereo of every partial lean towards the far key. Shifting only the nearest key leaves a step of almost 5 dB every third key.
function meanLevel(ms, c, u, t0, dt) { let s = 0; for (let i = 0; i < 21; i++) { const t = t0 + i * dt; let x = 0, y = 0; for (const m of ms) { const e = m[c] * Math.exp(-m[1] * u * t), p = 2 * Math.PI * (m[0] - ms[0][0]) * u * t + m[c + 1]; x += e * Math.cos(p); y += e * Math.sin(p); } s += x * x + y * y; } return 10 * Math.log10(s / 21 + 1e-14); }
function between(D, key) {
  const lo = D.keys.filter(k => k < key).pop(), hi = lo + 3, a = key - lo === 1 ? lo : hi, b = a === lo ? hi : lo, ua = 2 ** ((key - a) / 12), ub = 2 ** ((key - b) / 12), W = 1 / 3, late = clamp(.9 * 2 ** ((60 - key) / 24), .2, 1.2), at = [.3, .6, 1, 1.6, 2.3].map(x => x * late), t1 = .07, out = {};
  for (const v of STEPS) {
    const A = D.T[a][v], B = D.T[b][v], P = new Map(); let last = [0, 0, 0];
    for (const [n, p] of A.P) {
      const o = B.P.get(n); if (o) {
        const e = [2, 4].map(c => clamp(W * (meanLevel(o.m, c, ub, .02, .005) - meanLevel(p.m, c, ua, .02, .005)), -9, 9)), pw = (m, u, t) => 10 * Math.log10(10 ** (meanLevel(m, 2, u, t * .8, t * .02) / 10) + 10 ** (meanLevel(m, 4, u, t * .8, t * .02) / 10)), mid = (e[0] + e[1]) / 2; let up = 0, dn = 0; for (const t of at) { up += (mid - clamp(W * (pw(o.m, ub, t) - pw(p.m, ua, t)), -12, 12)) * (t - t1) / t; dn += (t - t1) ** 2 / t; }
        last = [...e, clamp(up / dn / 8.685889638, -9, 9)];
      }
      const slow = Math.min(...p.m.map(m => m[1])) * ua, dd = Math.max(last[2], -.7 * slow), g = [db(last[0]) * Math.exp(dd * t1), db(last[1]) * Math.exp(dd * t1)], m = p.m.map(m => [m[0] * ua, m[1] * ua + dd, m[2] * g[0], m[3], m[4] * g[1], m[5]]);
      P.set(n, { a: p.a / ua, b: p.b / ua, m, lv: [level(m, 2), level(m, 4)] });
    }
    const G = [0, 1].map(c => A.w[c].map((x, k) => clamp(W * (B.w[c][k] - x), -9, 9))), E = A.E.map(m => { const lf = Math.log(m[0]); return [m[0] * ua, m[1] * ua, m[2] * db(interp(lf, EM, G[0])), m[3], m[4] * db(interp(lf, EM, G[1])), m[5]]; });
    out[v] = { P, E, noise: A.noise.map((ch, k) => ch.map((r, c) => r.map((x, j) => x + clamp(W * (B.noise[k][c][j] - x), -9, 9)))), w: [weigh(E, 2), weigh(E, 4)] };
  }
  return out;
}

// one key at its eight strengths, softest first; loud: how many dB each of them is
function toneOf(D, key) {
  const S = D.T[key] ??= between(D, key); S.at = D.at; S.list ||= STEPS.map(v => S[v]);
  S.loud ||= S.list.map(t => { let e = 0; for (const p of t.P.values()) e += 10 ** (p.lv[0] / 10) + 10 ** (p.lv[1] / 10); return 10 * Math.log10(e); }); return S;
}
const beyond = ({ at }, vel) => vel < at[0] ? (vel - at[0]) * .25 : vel > at[7] ? (vel - at[7]) * .12 : 0;      // dB, outside of what was measured
const loudness = (S, vel) => interp(vel, S.at, S.loud) + beyond(S, vel);

// A piano is one or two of these sets: G[0] as the near microphones heard it, G[1] the far ones, at the same strengths. far: 0 near, 1 far. In between it is one pair of microphones on its way, not two
// at once: the nearer set gives the sines, and how loud each of them is lies in between. So it takes no more sines than one set does
const setsAt = (G, key, far) => { const q = G[1] && far > 0 ? Math.min(1, far) : 0, near = toneOf(G[0], key), S = q ? toneOf(G[1], key) : near; return q < .5 ? [near, S, q] : [S, near, 1 - q]; };      // the set the sines come from, the other one, how far on the way to it
const loudAt = ([S, O, q], vel) => (1 - q) * loudness(S, vel) + q * loudness(O, vel);

// blend the two nearest velocities. gain and knock: dB, for the whole note and on top of that for the hammer. tune: 1 is A4 = 440 Hz. cents: how far the strings of one key are apart
function voiceData(G, key, vel, gain = 0, knock = 0, tune = 1, cents = 0, far = 0) {
  const [S, O, q] = setsAt(G, key, far), K = S.list, X = S.at; let i = 0; while (i < K.length - 1 && X[i] < vel) i++;
  let j = i, w = 0; if (i > 0 && vel < X[i]) { i--; w = (vel - X[i]) / (X[j] - X[i]); } const A = K[i], B = K[j], C = O.list[i], D = O.list[j];
  const N = w < .5 ? A : B, mix = (a, b) => (1 - w) * a + w * b, way = (a, b) => (1 - q) * a + q * b, all = db(beyond(S, vel) + gain), hammer = all * db(knock), str = [], ext = []; let last = [0, 0];
  for (const [n, p] of N.P) {
    const a = A.P.get(n), b = B.P.get(n), c = q ? C.P.get(n) : 0, d = q ? D.P.get(n) : 0, here = [0, 1].map(c => a && b && A !== B ? mix(a.lv[c], b.lv[c]) : p.lv[c]);
    if (c || d) last = [0, 1].map(k => clamp(q * (mix((c || d).lv[k], (d || c).lv[k]) - here[k]), -24, 24));                              // a partial that the other set does not have goes the way of the one below it
    const g = [0, 1].map(k => here[k] === p.lv[k] && !last[k] ? all : db(here[k] + last[k] - p.lv[k]) * all); str.push({ a: p.a, b: p.b, m: spread(p.m.map(m => [m[0] * tune, m[1], m[2] * g[0], m[3], m[4] * g[1], m[5]]), cents).filter(m => m[0] < 20000) });
  }
  const G2 = A === B && !q ? null : [0, 1].map(c => N.w[c].map((x, k) => { const here = mix(A.w[c][k], B.w[c][k]); return clamp(here - x, -12, 12) + (q ? clamp(q * (mix(C.w[c][k], D.w[c][k]) - here), -24, 24) : 0); }));
  for (const m of N.E) if (m[0] * tune < 20000) { const lf = G2 && Math.log(m[0]); ext.push([m[0] * tune, m[1], m[2] * hammer * (G2 ? db(interp(lf, EM, G2[0])) : 1), m[3], m[4] * hammer * (G2 ? db(interp(lf, EM, G2[1])) : 1), m[5]]); }
  const noise = N.noise.map((ch, k) => ch.map((r, c) => r.map((_, t) => { const here = mix(A.noise[k][c][t], B.noise[k][c][t]); return (q ? way(here, mix(C.noise[k][c][t], D.noise[k][c][t])) : here) + 20 * Math.log10(hammer); }))); return { str, ext, noise };
}
// an old piano: the strings of one key are no longer in tune with each other. The strongest sine of a partial becomes three
function spread(ms, cents) {
  if (!cents || ms[0][0] > 7000) return ms; let k = 0; ms.forEach((m, i) => { if (m[2] + m[4] > ms[k][2] + ms[k][4]) k = i; }); const M = ms[k], at = (c, g) => [M[0] * 2 ** (c / 1200), M[1], M[2] * g, M[3], M[4] * g, M[5]];
  return [...ms.slice(0, k), at(-cents, .4), at(cents * .15, .25), at(cents, .35), ...ms.slice(k + 1)];
}

function fft(re, im) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]];[im[i], im[j]] = [im[j], im[i]]; } }
  for (let s = 2; s <= n; s <<= 1) { const h = s >> 1, c = new Float64Array(h), d = new Float64Array(h); for (let k = 0; k < h; k++) { c[k] = Math.cos(2 * Math.PI * k / s); d[k] = Math.sin(2 * Math.PI * k / s); } for (let i = 0; i < n; i += s) for (let k = 0; k < h; k++) { const a = i + k, b = a + h, x = re[b] * c[k] - im[b] * d[k], y = re[b] * d[k] + im[b] * c[k]; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
}
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, gau = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.283185 * rnd());
// two noise loops (left, right) that join up without a seam
function pair(n, sr, magL, magR, coh) {
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let k = 1; k < n / 2; k++) { const f = k * sr / n, l = magL(f), r = magR(f); if (!l && !r) continue; const c = coh ? clamp(coh(f), -1, 1) : 0, s = Math.sqrt(Math.abs(c)), t = Math.sqrt(1 - Math.abs(c)), g = [gau(), gau()], a = [(s * g[0] + t * gau()) * l, (s * g[1] + t * gau()) * l], b = [(Math.sign(c) * s * g[0] + t * gau()) * r, (Math.sign(c) * s * g[1] + t * gau()) * r]; re[k] = a[0] - b[1]; im[k] = a[1] + b[0]; re[n - k] = a[0] + b[1]; im[n - k] = -a[1] + b[0]; }
  fft(re, im); return [Float32Array.from(re), Float32Array.from(im)];
}
