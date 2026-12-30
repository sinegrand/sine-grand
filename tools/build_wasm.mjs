// Writes engine/kernel.wasm, the innermost loop of the browser version, put together by hand so that no compiler is needed.
//   node tools/build_wasm.mjs
// It works out 128 samples, four at a time. One sine takes 64 bytes: re[4] im[4] (already at the level of the left side), the turn of four samples wr wi, right against left rr ri, 4 floats unused.
// run(start, how many, left, right, gain curve): "a" ignores the gain curve, "b" multiplies by it (the first 40 ms of a note)
import fs from "node:fs";
const leb = n => { const o = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return o; };
const sleb = n => { const o = []; for (;;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && b & 64)) { o.push(b); return o; } o.push(b | 128); } };
const vec = a => [...leb(a.length), ...a.flat()], sec = (id, b) => [id, ...leb(b.length), ...b], str = s => [s.length, ...Buffer.from(s)];
const I32 = 0x7f, V = 0x7b, get = i => [0x20, i], set = i => [0x21, i], c = n => [0x41, ...sleb(n)], add = [0x6a], sub = [0x6b];
const fd = (n, ...r) => [0xfd, ...leb(n), ...r], load = o => fd(0, 4, ...leb(o)), splat = o => fd(9, 2, ...leb(o)), store = o => fd(11, 4, ...leb(o)), FA = fd(0xe4), FS = fd(0xe5), FM = fd(0xe6);
const [P, N, L, R, G, i, re, im, wr, wi, rr, ri, t] = Array.from({ length: 13 }, (_, k) => k);
const gainOp = [...get(G), ...get(i), ...add, ...load(0), ...FM];
const body = gain => {
  const g = gain ? gainOp : [];
  const code = [0x02, 0x40, 0x03, 0x40, ...get(N), 0x45, 0x0d, 1, ...get(P), ...load(0), ...set(re), ...get(P), ...load(16), ...set(im),
    ...[[wr, 32], [wi, 36], [rr, 40], [ri, 44]].flatMap(([v, o]) => [...get(P), ...splat(o), ...set(v)]), ...c(0), ...set(i),
    0x03, 0x40,
    ...get(L), ...get(i), ...add, ...get(L), ...get(i), ...add, ...load(0), ...get(re), ...g, ...FA, ...store(0),
    ...get(R), ...get(i), ...add, ...get(R), ...get(i), ...add, ...load(0), ...get(re), ...get(rr), ...FM, ...get(im), ...get(ri), ...FM, ...FS, ...g, ...FA, ...store(0),
    ...get(re), ...get(wr), ...FM, ...get(im), ...get(wi), ...FM, ...FS, ...set(t), ...get(re), ...get(wi), ...FM, ...get(im), ...get(wr), ...FM, ...FA, ...set(im), ...get(t), ...set(re),
    ...get(i), ...c(16), ...add, 0x22, i, ...c(512), 0x49, 0x0d, 0, 0x0b,
    ...get(P), ...get(re), ...store(0), ...get(P), ...get(im), ...store(16), ...get(P), ...c(64), ...add, ...set(P), ...get(N), ...c(1), ...sub, ...set(N), 0x0c, 0, 0x0b, 0x0b, 0x0b];
  const b = [2, 1, I32, 7, V, ...code]; return [...leb(b.length), ...b];
};
const mod = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...sec(1, vec([[0x60, 5, I32, I32, I32, I32, I32, 0]])), ...sec(3, vec([[0], [0]])), ...sec(5, vec([[0, ...leb(16)]])),
  ...sec(7, vec([[...str("m"), 2, 0], [...str("a"), 0, 0], [...str("b"), 0, 1]])), ...sec(10, vec([body(false), body(true)]))];
const bytes = Uint8Array.from(mod);
if (!WebAssembly.validate(bytes)) throw new Error("not a valid WebAssembly file");
fs.writeFileSync(new URL("../engine/kernel.wasm", import.meta.url), bytes); console.log("engine/kernel.wasm", bytes.length, "bytes");
