"""Read and write a file of data/: the measured numbers of one piano, as one pair of microphones heard it. engine/numbers.js reads the same format.

A bank is {"room": three lists, "tones": [...]}, a tone {"key", "strength", "partials", "extra", "noise"}. Everything stays in the units of the file, so reading and writing changes nothing.
  partials   [number, fade-in from, fade-in width, sines], a sine [Hz, decay, level left, phase left, level right, phase right]
  extra      [Hz, decay, level left, phase left, level right, phase right]
  noise      2 x 10 x 14 numbers, half a dB each, counted downwards"""
import struct

LEVEL = 65535 / 170                                                       # steps per dB
HZ = 16777215 / 20000                                                     # steps per Hz of the extra sines
STRENGTHS = [1, 2, 4, 7, 10, 12, 14, 16]                                  # which of the 16 recorded strengths are measured
KEYS = range(21, 109, 3)


def read(b):
    at = 0

    def take(form):
        nonlocal at; v = struct.unpack_from("<" + form, b, at); at += struct.calcsize("<" + form); return v
    (count, bands), tones = take("HB"), []; room = [list(take(f"{bands}f")) for _ in range(3)]
    for _ in range(count):
        key, strength, n = take("BBB"); partials = []
        for _ in range(n): number, sines, a, w = take("BBBB"); partials.append([number, a, w, [list(take("f5H")) for _ in range(sines)]])
        extra = []
        for _ in range(*take("H")): lo, hi, *rest = take("HB5H"); extra.append([lo + hi * 65536, *rest])
        tones.append(dict(key=key, strength=strength, partials=partials, extra=extra, noise=list(take("280B"))))
    assert at == len(b), (at, len(b)); return dict(room=room, tones=tones)


def write(bank):
    out = [struct.pack("<HB", len(bank["tones"]), len(bank["room"][0])), *(struct.pack(f"<{len(r)}f", *r) for r in bank["room"])]
    for t in bank["tones"]:
        out.append(struct.pack("<BBB", t["key"], t["strength"], len(t["partials"])))
        for number, a, w, sines in t["partials"]: out.append(struct.pack("<BBBB", number, len(sines), a, w)); out += [struct.pack("<f5H", *s) for s in sines]
        out.append(struct.pack("<H", len(t["extra"]))); out += [struct.pack("<HB5H", s[0] & 65535, s[0] >> 16, *s[1:]) for s in t["extra"]]; out.append(bytes(t["noise"]))
    return b"".join(out)


def louder(tone, left, right=None):
    """the whole tone, strings, knock and noise, this many dB louder"""
    both = [left, left if right is None else right]; q = lambda x, d: max(0, min(65535, round(x + d * LEVEL)))
    for s in [s for p in tone["partials"] for s in p[3]] + tone["extra"]: s[2], s[4] = q(s[2], both[0]), q(s[4], both[1])
    tone["noise"] = [max(0, min(255, round(x - 2 * both[i // 14 % 2]))) for i, x in enumerate(tone["noise"])]
