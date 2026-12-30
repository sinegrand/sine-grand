// Offline checks, no plug-in host needed.
//   render <folder> <seconds> "key,velocity" ...   one file per note: key_velocity.f32, 44.1 kHz, float32, left and right interleaved, no noise
//   render --noise <folder> ...                    the same with the hammer and room noise
//   render --script <file> "block:what:key:velocity" ...   a small performance, what = on, off, stop, pedal (key 1 down, 0 up) or set (number of the setting, value); 6 seconds
//   render --batch <list> <seconds>                many performances in one go: every line of the list is <file> and its "block:what:key:velocity" ...
//   render --speed                                 can it keep up? big chords with the pedal down
//   render --kernels                               do the 8-wide and the 4-wide inner loop agree?
#include "../engine.h"
#include "../kernel.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>

using namespace sinegrand;
using Clock = std::chrono::steady_clock;
// projects from older versions: 1.0.0 saved 36 settings and knew only the first piano. Whatever stands in the unused place is ignored
static_assert(restored(kPiano, 36, 0) == 0 && restored(kMics, 36, 0) == 0 && restored(kPiano, kSettings, 1) == 1 && restored(kPiano, kSettings, 0) == 0 && restored(kUnused, 36, 80) == 0 && restored(kExact, 36, 1) == 1 && restored(kReverb, 28, 40) == 40 && restored(kUnused, 34, 0) == 0 && kList[kPiano].normal == 1, "older projects have to open the way they were");
static double since(Clock::time_point t) { return std::chrono::duration<double, std::milli>(Clock::now() - t).count(); }

static int speed() {
  auto t = Clock::now(); auto bank = bankFor(44100); printf("getting ready: %.0f ms, inner loop: %s\n", since(t), pickKernels().name);
  Engine e(bank); e.pedal(true); std::vector<double> blocks, presses; float l[128], r[128]; int notes = 0, sines = 0; for (auto [id, value] : {std::pair {kReverb, 60.f}, {kResonance, 80.f}, {kComp, 50.f}, {kWarmth, 50.f}, {kLofi, 50.f}, {kChorus, 50.f}, {kTone, 20.f}, {kBass, 3.f}, {kWidth, 120.f}, {kSpace, 5.f}}) e.set[id] = value;   // everything on
  for (int i = 0; i < 12 * 44100 / 128; i++) {
    if (i % 40 == 0) for (int k : {28, 40, 52, 59, 64, 71}) { t = Clock::now(); e.noteOn(k + i / 40 * 5 % 17, 100); presses.push_back(since(t)); }
    t = Clock::now(); e.process(l, r, 128); blocks.push_back(since(t)); notes = std::max(notes, e.notes()); sines = std::max(sines, e.sines());
  }
  auto show = [](const char* name, std::vector<double>& x) { std::sort(x.begin(), x.end()); printf("%s: usual %.3f ms, slowest 1%% %.3f ms, worst %.3f ms\n", name, x[x.size() / 2], x[x.size() * 99 / 100], x.back()); };
  printf("%zu notes played, at most %d at once, %d sines\n", presses.size(), notes, sines); show("128 samples (2.90 ms of sound)", blocks); show("one key press", presses);
  float bins[kBins], keys[kKeys]; t = Clock::now(); e.shine(bins, keys); printf("one look for the picture: %.3f ms\n", since(t)); return 0;
}

static void bare(Engine& e, bool noise) { e.clean = !noise; e.set[kVolume] = 100; e.set[kRoom] = noise; e.set[kReverb] = e.set[kResonance] = e.set[kVariation] = 0; e.reset(); }   // the piano as it was measured, no effects

static int script(int argc, char** argv, double seconds = 6) {
  Engine e(bankFor(44100)); bare(e, false); const int blocks = (int) (seconds * 44100 / 128); std::vector<float> out(blocks * 256); float l[128], r[128];
  for (int i = 0; i < blocks; i++) {
    for (int a = 3; a < argc; a++) { int at, key; double vel = 0; char what[8]; if (sscanf(argv[a], "%d:%7[a-z]:%d:%lf", &at, what, &key, &vel) < 3 || at != i) continue; if (!strcmp(what, "on")) e.noteOn(key, vel); else if (!strcmp(what, "off")) e.noteOff(key); else if (!strcmp(what, "stop")) e.silence(); else if (!strcmp(what, "set")) { e.set[key] = (float) vel; if (!i) e.reset(); } else e.pedal(key > 0); }
    e.process(l, r, 128); for (int s = 0; s < 128; s++) { out[i * 256 + 2 * s] = l[s]; out[i * 256 + 2 * s + 1] = r[s]; }
  }
  FILE* f = fopen(argv[2], "wb"); if (!f) return puts("cannot write"), 1; fwrite(out.data(), 4, out.size(), f); fclose(f); return 0;
}

static int batch(const char* list, double seconds) {
  const auto keep = bankFor(44100);
  FILE* f = fopen(list, "r"); if (!f) return puts("cannot read the list"), 1; static char line[8192]; int bad = 0;
  while (fgets(line, sizeof line, f)) { std::vector<char*> words {line, line}; for (char* w = strtok(line, " \r\n"); w; w = strtok(nullptr, " \r\n")) words.push_back(w); if (words.size() > 3) bad += script((int) words.size(), words.data(), seconds); }
  fclose(f); return bad;
}

static int kernelsAgree() {
  const Kernels a = pickKernels(), b = pickKernels(true); double worst = 0; Random rnd; if (!strcmp(a.name, b.name)) return puts("only one inner loop on this machine"), 0;
  for (int count = 0; count < 6; count++) for (int n = 8; n <= 128; n += 24) for (int shaped = 0; shaped < 2; shaped++) {
    alignas(32) float p[2][6 * kStride], l[2][128] = {}, r[2][128] = {}, g[128];
    for (int i = 0; i < 6 * kStride; i++) p[0][i] = p[1][i] = (float) (i % kStride == 16 ? .7 : i % kStride == 17 ? .7 : rnd.next() - .5);
    for (float& x : g) x = (float) rnd.next();
    for (int t = 0; t < 3; t++) { (shaped ? a.shaped : a.plain)(p[0], count, l[0], r[0], g, n); (shaped ? b.shaped : b.plain)(p[1], count, l[1], r[1], g, n); }
    for (int i = 0; i < 128; i++) worst = std::max({worst, (double) std::abs(l[0][i] - l[1][i]), (double) std::abs(r[0][i] - r[1][i]), i >= n ? (double) std::abs(l[0][i]) + std::abs(l[1][i]) : 0.});
    for (int i = 0; i < 6 * kStride; i++) worst = std::max(worst, (double) std::abs(p[0][i] - p[1][i]));
  }
  printf("%s against %s: largest difference %.1e\n", a.name, b.name, worst); return worst < 1e-5 ? 0 : 1;
}

int main(int argc, char** argv) {
  if (argc > 1 && !strcmp(argv[1], "--kernels")) return kernelsAgree();
  if (argc > 1 && !strcmp(argv[1], "--speed")) return speed();
  if (argc > 3 && !strcmp(argv[1], "--script")) return script(argc, argv);
  if (argc > 3 && !strcmp(argv[1], "--batch")) return batch(argv[2], atof(argv[3]));
  const bool noise = argc > 1 && !strcmp(argv[1], "--noise"); argv += noise; argc -= noise; if (argc < 4) return puts("usage: render [--noise] <folder> <seconds> \"key,velocity\" ... | --speed | --kernels"), 1;
  Engine e(bankFor(44100)); bare(e, noise); const int blocks = (int) std::ceil(atof(argv[2]) * 44100 / 128); std::vector<float> out(blocks * 256); float l[128], r[128];
  for (int a = 3; a < argc; a++) {
    int key, vel; if (sscanf(argv[a], "%d,%d", &key, &vel) != 2) return printf("cannot read %s\n", argv[a]), 1;
    e.reset(); e.noteOn(key, vel); for (int i = 0; i < blocks; i++) { e.process(l, r, 128); for (int s = 0; s < 128; s++) { out[i * 256 + 2 * s] = l[s]; out[i * 256 + 2 * s + 1] = r[s]; } }
    const std::string name = std::string(argv[1]) + "/" + std::to_string(key) + "_" + std::to_string(vel) + ".f32"; FILE* f = fopen(name.c_str(), "wb"); if (!f) return printf("cannot write %s\n", name.c_str()), 1;
    fwrite(out.data(), 4, out.size(), f); fclose(f);
  }
  return 0;
}
