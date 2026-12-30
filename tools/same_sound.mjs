// Does the plug-in's engine sound the same as the browser's, also when it is tuned? usage: node tools/same_sound.mjs build/plugin/render.exe
import fs from "node:fs"; import os from "node:os"; import vm from "node:vm"; import path from "node:path"; import { execFile } from "node:child_process"; import { promisify } from "node:util"; import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), SR = 44100, BLOCKS = 200, read = f => fs.readFileSync(path.join(root, f)), run = promisify(execFile), db = x => 10 * Math.log10(x);
vm.runInThisContext(["settings", "effects", "numbers", "player"].map(f => read(`engine/${f}.js`).toString()).join("\n") + ";globalThis.go={decode,normal,PIANOS,SETTINGS}");
const G = go.PIANOS.map(p => p[2].map(f => { const b = read(`data/${f}.bin`); return go.decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), p[3]); })), E = PianoEngine;
const KEYS = [21, 28, 36, 48, 60, 72, 84, 96, 104, 108], STRENGTHS = [8, 40, 80, 100, 120], PIANOS = [["Salamander", 0], ["Concert D", 1]];
const CASES = [...PIANOS.flatMap(([n, piano]) => [[n, { piano }], [n + ", exact pitch", { piano, exact: 1 }], [n + ", A4 = 442", { piano, pitch: 442 }], [n + ", A4 = 415", { piano, pitch: 415 }]]), ...[20, 49, 50, 51, 80, 100].map(mics => ["Concert D, microphones at " + mics, { piano: 1, mics }]), ["Salamander, microphones at 80", { piano: 0, mics: 80 }]];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "same_sound_")), jobs = CASES.flatMap(([, set], c) => STRENGTHS.flatMap(v => KEYS.map(k => ({ c, k, v, set, f: path.join(tmp, `${c}_${k}_${v}.f32`) })))), P = new E.Piano(G.map(g => g[0].room), read("engine/kernel.wasm"), SR, 40, go.normal()); let failed = 0;
for (let at = 0; at < jobs.length; at += 60) {                             // sixty at a time, so that the folder stays small
  const some = jobs.slice(at, at + 60), hands = 4;
  await Promise.all(Array.from({ length: hands }, async (_, h) => {
    const list = path.join(tmp, h + ".txt"); fs.writeFileSync(list, some.filter((_, i) => i % hands === h).map(j => [j.f, ...Object.entries(j.set).map(([n, x]) => `0:set:${go.SETTINGS[n][0]}:${x}`), `0:on:${j.k}:${j.v}`].join(" ")).join("\n") + "\n"); await run(path.resolve(process.argv[2]), ["--batch", list, ".6"]);
  }));
  for (const j of some) {
    const c = fs.readFileSync(j.f), C = new Float32Array(c.buffer.slice(c.byteOffset, c.byteOffset + 8 * 128 * BLOCKS)), s = { ...go.normal(), vol: 100, room: 0, reverb: 0, resonance: 0, variation: 0, ...j.set }; fs.unlinkSync(j.f);
    const p = P, x = E.prep(G[s.piano], j.k, j.v, SR, s), l = new Float32Array(128), r = new Float32Array(128); p.set = s; p.studio = new E.Studio(SR, s); p.voices.slice().forEach(v => p.kill(v)); p.look = null; p.vol = 1; p.roomOn = 0; x.noise.fill(-200); p.start(x);
    let e = 0, all = 0, js = 0, cpp = 0; const start = Math.round(.003 * SR) + p.lead;
    for (let i = 0; i < BLOCKS; i++) { p.block(l, r); for (let n = 0; n < 128; n++) for (const [y, z] of [[l[n], C[256 * i + 2 * n]], [r[n], C[256 * i + 2 * n + 1]]]) { e += (y - z) ** 2; all += y * y; if (i * 128 + n < start) { js += y * y; cpp += z * z; } } }
    if (!(all > 0 && js > 0 && cpp > 0)) throw Error(`silence at key ${j.k}`); j.off = db(e / all); j.left = db(e / (256 * BLOCKS)); j.first = db(cpp / js);
  }
}
CASES.forEach(([name], c) => {                                             // the whole note, and only its first 3 ms: how much louder is the plug-in there. Both engines drop a sine when it falls below -100 dB, but not at the same moment. So a difference below -85 dB of full scale is let through, whatever it is a part of
  const all = jobs.filter(j => j.c === c), worst = all.reduce((a, b) => b.off > a.off ? b : a), fine = all.every(j => j.off < -40 || j.left < -85), first = all.reduce((a, b) => Math.abs(b.first) > Math.abs(a.first) ? b : a), ok = fine && Math.abs(first.first) < .1; failed += !ok;
  console.log(ok ? "pass" : "FAIL", name.padEnd(30), "difference at most", worst.off.toFixed(0), "dB, key", worst.k, "strength", worst.v, "| first moment", first.first.toFixed(2), "dB, key", first.k, "strength", first.v);
});
fs.rmSync(tmp, { recursive: true }); console.log("failed:", failed); process.exit(failed ? 1 : 0);
