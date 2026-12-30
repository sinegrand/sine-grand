// The sine waves of one middle C of the piano that is there at first, for the web site: site/note.json. usage: node tools/one_note.mjs
// Order: every partial of the string once, then the slightly different sines that make the partials beat, then what the hammer sets off.
import fs from "node:fs"; import vm from "node:vm"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), read = f => fs.readFileSync(path.join(root, f)), KEY = 60, VEL = 90, box = vm.createContext({});
vm.runInContext(["settings", "effects", "numbers", "player"].map(f => read(`engine/${f}.js`).toString()).join("\n") + ";globalThis.go=(b,k,v)=>({d:voiceData([decode(b,PIANOS[normal().piano][3])],k,v),endOf});globalThis.first=PIANOS[normal().piano][2][0]", box);
const b = read(`data/${box.first}.bin`), { d, endOf } = box.go(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), KEY, VEL), size = m => m[2] ** 2 + m[4] ** 2, heard = m => endOf(m) > 0;
const first = [], beats = []; for (const p of d.str) { const m = p.m.filter(heard).sort((x, y) => size(y) - size(x)); m.forEach((x, i) => (i ? beats : first).push([...x, p.a, p.b])); }
first.sort((x, y) => x[0] - y[0]); beats.sort((x, y) => size(y) - size(x)); const rest = d.ext.filter(heard).sort((x, y) => size(y) / y[1] - size(x) / x[1]).map(m => [...m, -1, 0]);
const all = [...first, ...beats, ...rest], ends = rest.map(endOf).sort((x, y) => x - y);
fs.writeFileSync(path.join(root, "site/note.json"), JSON.stringify({ marks: [first.length, first.length + beats.length, all.length], half: +ends[ends.length >> 1].toFixed(1), sines: Buffer.from(Float32Array.from(all.flat()).buffer).toString("base64") }));
console.log(first.length, beats.length, rest.length, "all", all.length, "| lowest", first[0][0].toFixed(1), "Hz | hammer part: half of it is over after", ends[ends.length >> 1].toFixed(2), "s, 90 % after", ends[Math.floor(ends.length * .9)].toFixed(2), "s | bytes", fs.statSync(path.join(root, "site/note.json")).size);
