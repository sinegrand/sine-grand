"""Put page, engine and numbers into one file that opens with a double click: dist/sine-grand.html
usage: python tools/build.py
       python tools/build.py --plugin <file>     the same page as the window of the plug-in, without the engine"""
import base64
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
text = lambda f: (ROOT / f).read_text(encoding="utf-8")
b64 = lambda f: base64.b64encode((ROOT / f).read_bytes()).decode()

def banks():
    """the files in data/, in the order the engines expect them"""
    return re.findall(r'"([\w-]+)"', " ".join(re.findall(r'", (\["[^]]*\]), \[', text("engine/settings.js").split("const PIANOS")[1].split(";")[0])))


def same():
    """the browser and the plug-in must agree on every setting"""
    js = [(k, *map(float, v.split(","))) for k, v in re.findall(r"(\w+): \[([-\d., ]+)\]", text("engine/settings.js").split("const SETTINGS")[1].split("};")[0])]
    cpp = [(k, float(i), *map(float, v.split(","))) for i, (k, v) in enumerate(re.findall(r'\{"(\w*)", "[^"]*", "[^"]*", ([-\d., ]+)\}', text("plugin/settings.h"))) if k]      # a place without a name is not used
    assert js and js == cpp, ("engine/settings.js and plugin/settings.h differ", [x for x in zip(js, cpp) if x[0] != x[1]][:3])
    sharp = lambda f, mark, end: [float(x) for x in re.findall(r"-?\d+\.\d+", text(f).split(mark)[1].split(end)[0])]
    assert len(sharp("engine/settings.js", "const SHARP = [[", "]];")) == 88 * 2 and sharp("engine/settings.js", "const SHARP = [[", "]];") == sharp("plugin/settings.h", "kSharp[2][88] = {{", "}};"), "the two lists of how sharp every key is differ"
    assert banks() == re.findall(r"/data/([\w-]+)\.bin", text("plugin/CMakeLists.txt").split("set(banks")[1].split(")")[0]) and all((ROOT / "data" / (f + ".bin")).exists() for f in banks()), "the files in data/ differ"
    assert re.findall(r'\["\w+", "([^"]+)", \[', text("engine/settings.js").split("const PIANOS")[1].split(";")[0]) == re.findall(r'"([^"]+)"', text("plugin/settings.h").split("kPianos[2] = {")[1].split("}")[0]), "the names of the pianos differ"
    steps = lambda x: [float(n) for n in re.findall(r"\d+(?:\.\d+)?", x)]
    assert [steps(x) for x in re.findall(r"\], \[([\d., ]+)\]", text("engine/settings.js").split("const PIANOS")[1].split(";")[0])] == [steps(x.replace("f", "")) for x in re.findall(r"\{([\d.f, ]+)\}", text("plugin/settings.h").split("kStrengths[2][8] = ")[1].split(";")[0])], "the strengths of the pianos differ"
    rooms = lambda f, mark, form: re.findall(form, text(f).split(mark)[1].split("];" if f.endswith("js") else "};")[0])
    assert [tuple(map(float, x)) for x in rooms("engine/settings.js", "const ROOMS", r'", ([\d.]+), ([\d.]+)\]')] == [tuple(map(float, x)) for x in rooms("plugin/effects.cpp", "kSpaces[] =", r"\{([\d.]+), ([\d.]+),")], "the rooms differ"


def tight(name):
    """without indents, empty lines and lines that are only a comment. In this file nothing depends on them, the shaders in it included"""
    return "".join(x.strip() + "\n" for x in text(name).split("\n") if x.strip() and not x.strip().startswith("//"))


def page(plugin):
    same()
    box, path = text("ui/wordmark.txt").strip().split("\n")
    engine = "\n".join(text(f"engine/{f}.js") for f in (["settings"] if plugin else ["settings", "effects", "numbers", "player"]))          # a plug-in brings its own engine (plugin/)
    parts = {
        "/*STYLE*/": text("ui/style.css"), "/*WORDBOX*/": box, "/*WORDPATH*/": path, "/*ENGINE*/": engine,
        "/*DATA*/": "" if plugin else "\n".join(b64(f"data/{f}.bin") for f in banks()), "/*WASM*/": "" if plugin else b64("engine/kernel.wasm"), "/*WORDS*/": text("ui/words.js"), "/*DEMO*/": text("engine/demo.js"),
        "/*SOUND*/": text("ui/sound-plugin.js").replace("VST_LOGO", b64("site/img/vst-compatible-negative.svg")) if plugin else text("ui/sound-web.js"), "/*HARP*/": text("ui/harp.js") + tight("ui/mics.js"), "/*APP*/": text("ui/app.js"),
    }
    html = text("ui/index.html")
    for mark, body in parts.items():
        assert html.count(mark) == 1 and "</script" not in body, mark
        html = html.replace(mark, body)
    return html


plugin = sys.argv[1:2] == ["--plugin"]
out = Path(sys.argv[2]) if plugin else ROOT / "dist" / "sine-grand.html"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(page(plugin), encoding="utf-8", newline="\n")
print(out, out.stat().st_size // 1024, "KB")
