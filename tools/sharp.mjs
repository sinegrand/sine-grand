// How far every key is from its standard pitch, for the setting "exact": the lists SHARP (engine/settings.js) and kSharp (plugin/settings.h). usage: node tools/sharp.mjs [number of the piano]
// Worked out from the sines of a normal touch, the way a strobe tuner listens: 0.7 seconds, from 0.1 seconds on. Up to C3 the first five partials together, from C#3 the first one alone, from C7 where its energy lies,
// because up there the strings of one key are so far apart that no single pitch wins. Prints the list, and how far it is from the one that is in use
import fs from "node:fs"; import vm from "node:vm"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), read = f => fs.readFileSync(path.join(root, f)), FROM = .1, LONG = .7;
vm.runInThisContext(["settings", "effects", "numbers", "player"].map(f => read(`engine/${f}.js`).toString()).join("\n") + ";globalThis.go={decode,voiceData,SHARP,PIANOS}");
function heard(ms, f) {                                                    // energy at one frequency of a sum of decaying sines, through a soft window
  let p = 0; for (const c of [2, 4]) { let X = 0, Y = 0; for (const m of ms) { const a = m[c] * Math.exp(-m[1] * FROM), ph = m[c + 1] + 2 * Math.PI * m[0] * FROM; for (const [g, o] of [[.5, 0], [-.25, 1 / LONG], [-.25, -1 / LONG]]) { const w = 2 * Math.PI * (m[0] - f + o), d = m[1], e = Math.exp(-d * LONG), er = e * Math.cos(w * LONG) - 1, ei = e * Math.sin(w * LONG), n = d * d + w * w, r = (w * ei - d * er) / n, i = -(d * ei + w * er) / n; X += a * g * (r * Math.cos(ph) - i * Math.sin(ph)); Y += a * g * (r * Math.sin(ph) + i * Math.cos(ph)); } } p += X * X + Y * Y; } return p;
}
function sharp(G, key) {
  const d = go.voiceData(G, key, 90), f0 = 440 * 2 ** ((key - 69) / 12), ms = [...d.str.flatMap(p => p.m), ...d.ext], near = Array.from({ length: key < 49 ? 5 : 1 }, (_, i) => ms.filter(m => Math.abs(m[0] - (i + 1) * f0) < f0 * .4)), at = c => near.reduce((s, m, i) => s + Math.sqrt(heard(m, (i + 1) * f0 * 2 ** (c / 1200))), 0);
  if (key >= 96) { let mid = 20; for (let t = 0; t < 3; t++) { let s = 0, w = 0; for (let c = mid - 60; c <= mid + 60; c += 1) { const e = at(c) ** 2; s += e * c; w += e; } mid = s / w; } return mid; }
  let best = [-1, 0]; for (let c = -40; c <= 40; c += .1) { const e = at(c); if (e > best[0]) best = [e, c]; } return best[1];
}
go.PIANOS.forEach(([id, , files, at], i) => {
  if (process.argv[2] !== undefined && +process.argv[2] !== i) return; const b = read(`data/${files[0]}.bin`), G = [go.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), at)], x = Array.from({ length: 88 }, (_, k) => sharp(G, k + 21)), off = x.map((v, k) => Math.abs(v - go.SHARP[i][k]));
  console.log(id); for (let k = 0; k < 88; k += 22) console.log("  " + x.slice(k, k + 22).map(v => (Math.round(v * 10) / 10 || 0).toFixed(1)).join(", ") + ","); console.log("  against the list in use: on average", (off.slice(0, 75).reduce((a, b) => a + b) / 75).toFixed(1), "cents up to B6,", (off.slice(75).reduce((a, b) => a + b) / 13).toFixed(1), "above");
});
