"""The tuning and the loudness of the pianos in data/.

Recordings drift: the highest C of Salamander is 99 cents sharp, almost a whole semitone, the A below it 38, the lowest notes 25 flat.
WANT is where each measured key belongs, in cents from equal temperament at A4 = 440 Hz, for its first partial. It is the stretch a tuner would give the first piano: the stiffness of its strings was
measured, then octaves were matched 6:3 in the bass, 4:2 in the middle and 2:1 on top. The second piano gets the same one, so that a piece does not change its pitch with the piano.
Its numbers came here already tuned, with a ruler that differs from this one at the two ends of the keyboard, where one partial hardly tells a pitch: up to 13 cents there are let pass.
Its far microphones heard the same strokes as the near ones, so that file is held against the near one, partial by partial, and is as loud as it to the ear (A-weighted). --apply never touches it.
LOUD is how loud the pianos are at a normal touch (MIDI velocity 76.5), in dB, over all keys. The eight measured touches lie at other velocities for each piano, the lists are in engine/settings.js. Every file is brought there as a whole, so the balance between its keys, touches and sides stays what was recorded.

usage: python tools/tuning.py            check every file: is every key where it belongs, and are they equally loud?
       python tools/tuning.py --apply    move them there. Files that are right already are left alone. Afterwards run tools/sharp.mjs, its numbers belong into the settings"""
import math
import re
import struct
import sys
from pathlib import Path

import bank

DATA = Path(__file__).resolve().parent.parent / "data"
FILES = ["salamander", "steinway-near", "steinway-far"]
WANT = [-12.2, -10, -8.3, -6.8, -5.7, -4.8, -4, -3.3, -2.7, -2.3, -1.8, -1.5, -1.2, -.9, -.6, -.3, 0, .4, .8, 1.3, 2, 3, 4.2, 5.7, 7.7, 10.3, 13.6, 17.9, 23.4, 30.5]
LOUD, NORMAL, NEAR = -12.4, 76.5, .8
AT = {n: [float(x) for x in at.split(",")] for names, at in re.findall(r'\["\w+", "[^"]+", \[([^\]]+)\], \[([^\]]+)\]\]', (Path(__file__).resolve().parent.parent / "engine/settings.js").read_text(encoding="utf-8")) for n in re.findall(r'"([\w-]+)"', names)}
fair = lambda name, key: 13 if name != "salamander" and (key <= 24 or key >= 90) else 3
NOTE = "C C# D D# E F F# G G# A A# B".split()
cents = lambda f, key, n: 1200 * math.log2(f / (n * 440 * 2 ** ((key - 69) / 12)))


def first_partial(b):
    """where the first partial of every key is, in cents. Low keys hardly have one, there it follows from the partials above it"""
    found, out = {}, {}
    for t in b["tones"]:
        for n, _, _, sines in t["partials"]:
            for f, d, left, _, right, _ in sines: found.setdefault(t["key"], []).append((n, f, (10 ** ((-160 + left / bank.LEVEL) / 10) + 10 ** ((-160 + right / bank.LEVEL) / 10)) / (.05 * 8000 ** (d / 65535))))
    for key, sines in found.items():
        top = {}
        for n, f, e in sines:
            if n <= 12: s = top.setdefault(n, [0, 0]); s[0] += e; s[1] += e * cents(f, key, n)
        if key >= 60: out[key] = top[1][1] / top[1][0]; continue
        rows, best = [(n, c / e, e ** .25) for n, (e, c) in top.items() if n > 1 or key > 32], None                # f = n F sqrt(1 + B n^2)
        for i in range(120):
            B = 1e-5 * 100 ** (i / 119); bent = [(c - 600 * math.log2(1 + B * n * n), w) for n, c, w in rows]; F = sorted(bent)[len(bent) // 2][0]
            for _ in range(6): u = [w / max(1, abs(c - F) / 2) for c, w in bent]; F = sum(c * x for (c, _), x in zip(bent, u)) / sum(u)
            miss = sum(w * min(15, abs(c - F)) for c, w in bent)
            if best is None or miss < best[0]: best = (miss, F + 600 * math.log2(1 + B))
        out[key] = best[1]
    return out


def loudness(b, at):
    """dB, the middle one of all keys at a normal touch: the strings, a tenth of a second after the hammer"""
    level = {s: [] for s in bank.STRENGTHS}
    for t in b["tones"]:
        level[t["strength"]].append(10 * math.log10(sum(10 ** ((-160 + s[c] / bank.LEVEL) / 10) * math.exp(-.2 * .05 * 8000 ** (s[1] / 65535)) for p in t["partials"] for s in p[3] for c in (2, 4))))
    i = max(j for j in range(7) if at[j] <= NORMAL); lo, hi = (sorted(level[bank.STRENGTHS[j]])[len(bank.KEYS) // 2] for j in (i, i + 1)); return lo + (hi - lo) * (NORMAL - at[i]) / (at[i + 1] - at[i])


def ear(near, far):
    """how much louder the second file is to the ear (A-weighted), in dB: the middle one of all strokes, each against the same stroke in the first file"""
    def weight(f): f2 = f * f; return 20 * math.log10(12194 ** 2 * f2 * f2 / ((f2 + 20.6 ** 2) * (f2 + 12194 ** 2) * math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)))) + 2
    power = lambda t: 10 * math.log10(sum(10 ** ((-160 + s[c] / bank.LEVEL + weight(s[0])) / 10) * math.exp(-.2 * .05 * 8000 ** (s[1] / 65535)) for p in t["partials"] for s in p[3] for c in (2, 4)))
    apart = sorted(power(b) - power(a) for a, b in zip(near["tones"], far["tones"])); return apart[len(apart) // 2]


def apart(near, far):
    """how much higher every key is in the second file, in cents: the middle one of its partials, the loud ones counting more. One partial that caught a line beside it changes nothing"""
    def lines(b):
        out = {}
        for t in b["tones"]:
            for n, _, _, sines in t["partials"]:
                for f, d, left, _, right, _ in sines: e = (10 ** ((-160 + left / bank.LEVEL) / 10) + 10 ** ((-160 + right / bank.LEVEL) / 10)) / (.05 * 8000 ** (d / 65535)); s = out.setdefault(t["key"], {}).setdefault(n, [0, 0]); s[0] += e; s[1] += e * cents(f, t["key"], n)
        return out
    a, b, out = lines(near), lines(far), {}
    for key in a:
        rows = sorted((b[key][n][1] / b[key][n][0] - c / e, math.sqrt(e * b[key][n][0])) for n, (e, c) in a[key].items() if n in b[key] and e and b[key][n][0]); half, at = sum(w for _, w in rows) / 2, 0
        for x, w in rows:
            at += w
            if at >= half: out[key] = x; break
    return out


def off(b): now = first_partial(b); return {key: now[key] - want for key, want in zip(bank.KEYS, WANT)}


def tune(b, wrong):
    up = {key: 2 ** (-c / 1200) for key, c in wrong.items()}
    for t in b["tones"]:
        for p in t["partials"]:
            for s in p[3]: s[0] = struct.unpack("<f", struct.pack("<f", s[0] * up[t["key"]]))[0]
        for s in t["extra"]: s[0] = min(16777215, round(s[0] * up[t["key"]]))


failed = 0
for name in FILES:
    file = DATA / (name + ".bin"); b = bank.read(file.read_bytes()); have = {}
    for t in b["tones"]: have.setdefault(t["key"], []).append(t["strength"])
    assert list(have) == list(bank.KEYS) and all(x == bank.STRENGTHS for x in have.values()), (name, "a key or a strength is missing, or they are out of order")
    if name.endswith("-far"):
        near = bank.read((DATA / (name[:-3] + "near.bin")).read_bytes()); wrong = apart(near, b); bad = {k: v for k, v in wrong.items() if abs(v) > (8 if k == 108 else 4)}; more = ear(near, b); failed += len(bad) + (abs(more) > NEAR)
        print(name.ljust(14), "tuning:", f"{len(bad)} keys away from the near microphones" if bad else "every key where the near microphones have it", f"(at most {max(map(abs, wrong.values())):.1f} cents) | loudness {more:+.1f} dB against them", "|", *[f"{NOTE[k % 12]}{k // 12 - 1} {v:+.0f}" for k, v in bad.items()]); continue
    if "--apply" in sys.argv:
        for _ in range(3):
            bad = {k: v for k, v in off(b).items() if abs(v) > fair(name, k)}
            if bad: tune(b, off(b))
        more = LOUD - loudness(b, AT[name])
        if abs(more) > NEAR:
            for t in b["tones"]: bank.louder(t, more)
            b["room"][:2] = [[x + more for x in r] for r in b["room"][:2]]
        file.write_bytes(bank.write(b)); b = bank.read(file.read_bytes())
    wrong, loud = off(b), loudness(b, AT[name]); bad = {k: v for k, v in wrong.items() if abs(v) > fair(name, k)}; failed += len(bad) + (abs(loud - LOUD) > NEAR)
    print(name.ljust(14), "tuning:", f"{len(bad)} keys out of place" if bad else "every key in its place", "| loudness", f"{loud:+.1f} dB, wanted {LOUD:+.1f}", "|", *[f"{NOTE[k % 12]}{k // 12 - 1} {v:+.0f}" for k, v in bad.items()])
print("failed:", failed); sys.exit(bool(failed))
