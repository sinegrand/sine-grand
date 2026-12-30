// The voices: same steps as engine/player.js
#include "engine.h"
#include "kernel.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace sinegrand {
namespace {

constexpr int kMost = 1100, kMostStrings = 400;                        // sines in one note, and how many of those belong to the strings
constexpr int kSetsOf[kPianosCount][2] = {{0, 0}, {1, 2}};             // which sets a piano is made of: near microphones, far microphones
constexpr float kToLog = .115129255f;                                  // dB -> natural log
constexpr double kTau = 6.283185307179586;
const Kernels kernels = pickKernels();

struct Middles {                                                       // the noise levels were measured over 14 stretches of time, short ones first
  double at[kSegments];
  Middles() { const double edge[] = {0, .003, .006, .010, .018, .030, .050, .080, .130, .200, .300, .450, .700, 1.05, 1.5}; for (int i = 0; i < kSegments; i++) at[i] = (edge[i] + edge[i + 1]) / 2; }
} const middles;

struct Quiet {                                                         // numbers too small to matter make a processor crawl; round them to zero while we work
#if !(defined(__ARM_NEON) || defined(_M_ARM64))
  unsigned was = _mm_getcsr(); Quiet() { _mm_setcsr(was | 0x8040); } ~Quiet() { _mm_setcsr(was); }
#endif
};

float clamp(float x, float lo, float hi) { return x < lo ? lo : x > hi ? hi : x; }

}  // namespace

struct Voice {
  struct Info { float f, d, level, end; };                             // Hz, decay per second, level at time `from`, when it has died away
  struct Fade { float from, width; int first, count; };
  alignas(64) float sine[kMost * kStride];
  Info info[kMost];
  Fade fade[256]; int fades;
  int order[kMostStrings];                                             // strings, the longest-lasting first
  float noise[2 * kNoiseBands][kSegments], now[2 * kNoiseBands], next[2 * kNoiseBands]; int offset[kNoiseBands];
  int key, tone;                                                       // the key that was pressed, and the one that sounds (transposition)
  int strings, stringsLeft, extraLeft;                                 // strings come first in sine[], then the extra ones; the last ones die first
  int64_t age;                                                         // samples
  double from, dampedAt, damping;
  bool held, released, gone, tidied;
};

struct Scratch {                                                       // working space, so the audio thread never allocates
  float sine[kMostStrings * kStride]; Voice::Info info[kMostStrings];
};

Engine::Engine(std::shared_ptr<const Bank> bank) : bank_(std::move(bank)), rate_(bank_->rate), lead_((int) std::lround(kLead * rate_)), studio_(bank_->rate), pool_(new Voice[kVoices]()), scratch_(new Scratch()) {
  for (int i = 0; i < kSettings; i++) set[i] = (float) kList[i].normal;
  random_.seed = bank_->seed;
  for (int i = 0; i < 4098; i++) { const double x = std::sin(1.5707963267948966 * std::min(1., i / 4096.)); ease_[i] = (float) (x * x); }
  reset();
}
Engine::~Engine() = default;

void Engine::reset() {
  count_ = 0; sines_ = 0; pedal_ = false; roomGain_ = 0; restCount_ = 0; limiter_ = {};
  Values values; for (int i = 0; i < kSettings; i++) values[i] = set[i].load(std::memory_order_relaxed);
  studio_.reset(values); freeCount_ = 0; for (int i = kVoices - 1; i >= 0; i--) free_[freeCount_++] = &pool_[i];
}

// -- a key goes down: pick the two nearest strengths, set the level of every sine, sort them by how long they last
// ratio: this much higher than measured. lead: a string is counted from this many samples before the hammer, the sines of the hammer are not
void Engine::add(Voice& v, int i, const Sine& from, float gainLeft, float gainRight, double ratio, int lead) const {
  Sine s = from;
  if (ratio != 1) {
    const double w = kTau * s.f * (ratio - 1) / rate_; auto turn = [](float& x, float& y, double a) { const double c = std::cos(a), d = std::sin(a), t = x * c - y * d; y = (float) (x * d + y * c); x = (float) t; };
    turn(s.a, s.b, w); turn(s.a8, s.b8, 8 * w); turn(s.x, s.y, -w * lead); s.f = (float) (s.f * ratio);
  }
  const float left = std::exp(s.left + gainLeft), right = std::exp(s.right + gainRight), l = std::max(left, right * 1e-4f), g = right / l;
  float x = l * s.x, y = l * s.y, *p = v.sine + kStride * i;
  for (int j = 0; j < 8; j++) { p[j] = x; p[8 + j] = y; const float t = x * s.a - y * s.b; y = x * s.b + y * s.a; x = t; }
  p[16] = s.a8; p[17] = s.b8; p[18] = g * s.c; p[19] = g * s.s;
  v.info[i] = {s.f, s.d, std::max(left, right), (std::max(s.left + gainLeft, s.right + gainRight) - std::log(kQuiet)) / s.d};
}

double Engine::tuned(int tone) const {                                 // what every frequency of this key is multiplied by
  return set[kPitch].load(std::memory_order_relaxed) / 440. * (set[kExact].load(std::memory_order_relaxed) > .5 ? std::pow(2., -kSharp[piano()][tone - kLowKey] / 1200.) : 1.);
}

void Engine::prepare(Voice& v, int key, double velocity) {
  auto get = [this](Set id) { return (double) set[id].load(std::memory_order_relaxed); };
  v.tone = key + (int) std::lround(get(kTranspose)); while (v.tone >= kLowKey + kKeys) v.tone -= 12; while (v.tone < kLowKey) v.tone += 12;
  // one set of numbers, or a place between the two pairs of microphones: the nearer set gives the sines, and how loud each of them is lies in between. See engine/numbers.js
  const int* sets = kSetsOf[piano()]; const double far = sets[0] == sets[1] ? 0 : get(kMics) / 100; const bool outside = far >= .5; const float q = (float) (outside ? 1 - far : far);
  const auto &tones = bank_->set[sets[outside]][v.tone - kLowKey], &others = bank_->set[sets[!outside]][v.tone - kLowKey]; const float quiet = std::log(kQuiet);
  const float* at = kStrengths[piano()];                                // the eight measured strengths of this piano as MIDI velocities
  auto beyond = [at](double x) { return x < at[0] ? (x - at[0]) * .25 : x > at[kLayers - 1] ? (x - at[kLayers - 1]) * .12 : 0; };   // dB, outside of what was measured
  auto loudIn = [&](const std::array<Tone, kLayers>& tones, double x) { int j = 0; while (j < kLayers - 1 && at[j] < x) j++; const double y = beyond(x); if (j == 0 || x >= at[kLayers - 1]) return tones[j].loud + y; const double q = (x - at[j - 1]) / (at[j] - at[j - 1]); return tones[j - 1].loud + (tones[j].loud - tones[j - 1].loud) * q + y; };
  auto loud = [&](double x) { return q > 0 ? (1 - q) * loudIn(tones, x) + q * loudIn(others, x) : loudIn(tones, x); };
  // the velocity curve; then color: the tone of a harder or softer touch, as loud as this one
  const double struck = std::min(127., std::max(1., get(kLow) + (get(kHigh) - get(kLow)) * std::pow(velocity / 127, std::pow(2., -get(kTouch) / 50)))), kind = std::min(127., std::max(1., struck + get(kColor) * .8)), own = loud(struck);
  const float vel = (float) kind, all = (float) (beyond(kind) + own - loud(kind) + (get(kRange) / 100 - 1) * (own - loud(100))), hammer = all + (float) (get(kKnock) > .5 ? 40 * std::log10(get(kKnock) / 100) : -90);
  // no two strokes are the same: a gentle, random tilt of the partials
  for (int& o : v.offset) o = (int) (random_.next() * kNoiseLoop);
  const double r0 = kTau * random_.next(), r1 = kTau * random_.next(), r2 = random_.next(), r3 = random_.next(), vary = get(kVariation) / 100, more = (r2 - .5) * 1.2 * vary;
  auto tilt1 = [=](double f) { if (vary == 0) return 0.f; const double l = std::log2(f); return (float) ((more + 1.6 * vary * (std::sin(1.9 * l + r0) + .8 * std::sin(4.3 * l + r1) + (r3 - .5) * (l - 9))) * kToLog); };
  const double tune = tuned(v.tone), cents = get(kDetune); const float top = (float) std::min(20000., .49 * rate_);
  int i = 0; while (i < kLayers - 1 && at[i] < vel) i++;
  int j = i; float w = 0; if (i > 0 && vel < at[i]) { i--; w = (vel - at[i]) / (at[j] - at[i]); }
  const Tone *a = &tones[i], *b = &tones[j], *c = &others[i], *d = &others[j];
  const Tone& near = w < .5f ? *a : *b; const bool two = a != b;
  auto mix = [w](float x, float y) { return (1 - w) * x + w * y; };

  int n = 0; v.fades = 0; float last[2] = {0, 0};
  for (const Partial& p : near.partials) {
    float gain[2] = {all * kToLog, all * kToLog}; const int ia = a->find[p.id], ib = b->find[p.id]; int ic = c->find[p.id], id = d->find[p.id]; const Tone *t0 = ic < 0 ? d : c, *t1 = id < 0 ? c : d; if (ic < 0) ic = id; if (id < 0) id = ic;
    for (int s = 0; s < 2; s++) {
      const float here = two && ia >= 0 && ib >= 0 ? mix(a->partials[ia].level[s], b->partials[ib].level[s]) : p.level[s];
      if (q > 0 && ic >= 0) last[s] = clamp(q * (mix(t0->partials[ic].level[s], t1->partials[id].level[s]) - here), -24, 24);      // a partial that the other set does not have goes the way of the one below it
      gain[s] += (here + last[s] - p.level[s]) * kToLog;
    }
    struct Copy { const Sine* s; float gain; double ratio; } copy[12]; int count = 0; const Sine* s = &near.strings[p.first];
    auto keep = [&](const Sine& q, float g, double ratio) { if (std::max(q.left + gain[0], q.right + gain[1]) + g > quiet && q.f * ratio < top) copy[count++] = {&q, g, ratio}; };
    const bool split = cents > 0 && s[0].f * tune <= 7000; int strong = 0; auto level = [&](int j) { return std::exp(s[j].left + gain[0]) + std::exp(s[j].right + gain[1]); };
    if (split) for (int j = 1; j < p.count; j++) if (level(j) > level(strong)) strong = j;
    for (int j = 0; j < p.count; j++) if (!split || j != strong) keep(s[j], 0, tune); else for (auto [c, g] : {std::pair {-1., .4f}, {.15, .25f}, {1., .35f}}) keep(s[j], std::log(g), tune * std::pow(2., c * cents / 1200));   // an old piano: the strings of one key are no longer in tune with each other
    if (!count || n + count >= kMostStrings) continue;
    v.fade[v.fades++] = {p.from, p.width, n, count};
    for (int j = 0; j < count; j++) { const float t = tilt1(copy[j].s->f * copy[j].ratio); v.order[n] = n; add(v, n++, *copy[j].s, gain[0] + copy[j].gain + t, gain[1] + copy[j].gain + t, copy[j].ratio, lead_); }
  }
  std::sort(v.order, v.order + n, [&](int x, int y) { return v.info[x].end > v.info[y].end; });

  float tilt[2][kSegments]; int extra = 0;
  for (int s = 0; s < 2; s++) for (int k = 0; k < kSegments; k++) { const float here = mix(a->weight[s][k], b->weight[s][k]); tilt[s][k] = clamp(here - near.weight[s][k], -12, 12) + (q > 0 ? clamp(q * (mix(c->weight[s][k], d->weight[s][k]) - here), -24, 24) : 0); }
  for (const Sine& s : near.extra) {                                   // already sorted, the longest-lasting first
    const int k = std::min((int) s.band, kSegments - 2); const float part = s.band - k; float gain[2];
    for (int c = 0; c < 2; c++) gain[c] = (hammer + tilt[c][k] + (tilt[c][k + 1] - tilt[c][k]) * part) * kToLog;
    if (std::max(s.left + gain[0], s.right + gain[1]) > quiet && n + extra < kMost) { const float t = tilt1(s.f * tune); add(v, n + extra++, s, gain[0] + t, gain[1] + t, tune); }
  }

  for (int k = 0; k < 2 * kNoiseBands; k++) for (int j = 0; j < kSegments; j++) { const float here = mix(a->noise[k][j], b->noise[k][j]); v.noise[k][j] = clean ? -200 : (q > 0 ? (1 - q) * here + q * mix(c->noise[k][j], d->noise[k][j]) : here) + hammer + (float) more; }
  v.key = key; v.strings = v.stringsLeft = n; v.extraLeft = extra; v.age = 0; v.from = v.dampedAt = v.damping = 0; v.held = true; v.released = v.gone = v.tidied = false;
  noiseLevels(v, 0, v.now);
}

void Engine::noteOn(int key, double velocity) {
  if (key < kLowKey || key >= kLowKey + kKeys) return;
  int sounding = 0;
  for (int i = 0; i < count_; i++) { Voice& v = at(i); if (v.key == key) hush(v); sounding += !v.gone; }
  if (sounding >= limit) { const int i = oldest(false); if (i >= 0) hush(at(i)); }
  if (!freeCount_) remove(oldest(true));
  Voice* v = free_[--freeCount_]; prepare(*v, key, velocity); active_[count_].store(v, std::memory_order_release); count_++;
}
double Engine::damper(int tone) const { return (9 + 16 * clamp((tone - 21) / 60.f, 0, 1)) * std::pow(2., -set[kRelease].load(std::memory_order_relaxed) / 20); }
void Engine::noteOff(int key) { if (key < kLowKey || key >= kLowKey + kKeys) return; for (int i = 0; i < count_; i++) { Voice& v = at(i); if (v.key == key && v.held) { v.held = false; if (!pedal_) release(v); } } }
void Engine::pedal(bool down) { pedal_ = down; if (!down) for (int i = 0; i < count_; i++) if (!at(i).held && !at(i).released) release(at(i)); }
void Engine::silence() { studio_.hush(); for (int i = 0; i < count_; i++) hush(at(i)); }

int Engine::oldest(bool any) const {                                   // notes that are already fading go first, then the ones that were let go, then by age
  int best = -1; auto rank = [](const Voice& v) { return 2 * v.gone + v.released; };
  for (int i = 0; i < count_; i++) { const Voice& v = at(i); if (v.gone && !any) continue; if (best < 0) { best = i; continue; } const int d = rank(v) - rank(at(best)); if (d > 0 || (d == 0 && v.age > at(best).age)) best = i; }
  return best;
}
void Engine::remove(int i) { const int last = count_ - 1; free_[freeCount_++] = &at(i); active_[i].store(&at(last), std::memory_order_release); count_ = last; }
void Engine::hush(Voice& v) { if (v.gone) return; damp(v, 60); v.gone = v.released = true; v.held = false; }
void Engine::release(Voice& v) { v.released = true; if (v.tone < 90) damp(v, damper(v.tone)); }   // the top 19 keys of a real piano have no dampers

void Engine::damp(Voice& v, double amount) {
  const float t = (float) (v.age / rate_), since = (float) (v.age / rate_ - v.from);
  for (int i = 0; i < v.strings + v.extraLeft; i++) {
    if (i >= v.stringsLeft && i < v.strings) { i = v.strings - 1; continue; }
    Voice::Info& o = v.info[i]; float* p = v.sine + kStride * i; const float more = (float) amount * (1 + std::min(o.f, 6000.f) / 2500), e = std::exp(-more / (float) rate_); float g = e;
    for (int j = 1; j < 8; j++, g *= e) { p[j] *= g; p[8 + j] *= g; }
    p[16] *= g; p[17] *= g; o.level *= std::exp(-o.d * since); o.end = t + std::max(0.f, o.end - t) * o.d / (o.d + more); o.d += more;
  }
  v.from = v.age / rate_; if (v.damping == 0) v.dampedAt = v.from; v.damping += amount;
}

void Engine::noiseLevels(const Voice& v, double t, float* out) const {
  const double* mid = middles.at; const float fall = (float) (std::max(0., t - mid[kSegments - 1]) * 60 + v.damping * 8.686 * (t - v.dampedAt));
  int i = 1; while (i < kSegments - 1 && mid[i] < t) i++;
  const float w = clamp((float) ((t - mid[i - 1]) / (mid[i] - mid[i - 1])), 0, 1);
  for (int b = 0; b < 2 * kNoiseBands; b++) { const float g = v.noise[b][i - 1] * (1 - w) + v.noise[b][i] * w - fall; out[b] = g < -106 ? 0 : std::exp(g * kToLog); }
}

void Engine::tidy(Voice& v) {                                          // the fade-in is over: put the strings in the order in which they will die
  auto& sine = scratch_->sine; auto& info = scratch_->info; v.tidied = true;
  std::memcpy(sine, v.sine, sizeof(float) * kStride * v.strings); std::memcpy(info, v.info, sizeof(Voice::Info) * v.strings);
  for (int j = 0; j < v.strings; j++) { std::memcpy(v.sine + kStride * j, sine + kStride * v.order[j], sizeof(float) * kStride); v.info[j] = info[v.order[j]]; }
}

// -- n: a multiple of eight, 128 at most
void Engine::block(float* outLeft, float* outRight, int n) {
  alignas(64) float left[kBlock] = {}, right[kBlock] = {}, gain[kBlock]; int sines = 0; const float step = (float) (1 / rate_);
  auto ramp = [&](float at, float slope) { for (int i = 0; i < n; i++) { const float x = (at + i * slope) * 4096; if (x <= 0) gain[i] = 0; else if (x >= 4096) gain[i] = 1; else { const int j = (int) x; gain[i] = ease_[j] + (ease_[j + 1] - ease_[j]) * (x - j); } } };
  for (int q = count_ - 1; q >= 0; q--) {
    Voice& v = at(q); const double t = v.age / rate_;
    if (t < .042) for (int k = 0; k < v.fades; k++) {
      const Voice::Fade& f = v.fade[k]; const float at = ((v.age - lead_) * step - f.from) / f.width; float* p = v.sine + kStride * f.first;
      if (at >= 1) { kernels.plain(p, f.count, left, right, nullptr, n); continue; }
      ramp(at, step / f.width); kernels.shaped(p, f.count, left, right, gain, n);
    } else {
      if (!v.tidied) tidy(v);
      while (v.stringsLeft && v.info[v.stringsLeft - 1].end < t) v.stringsLeft--;
      kernels.plain(v.sine, v.stringsLeft, left, right, nullptr, n);
    }
    while (v.extraLeft && v.info[v.strings + v.extraLeft - 1].end < t) v.extraLeft--;
    const float f0 = (float) (.0005 * rate_), f1 = (float) (.0021 * rate_); const bool young = v.age < f1;   // a real hammer is silent for its first two milliseconds
    if (young) ramp((v.age - f0) / (f1 - f0), 1 / (f1 - f0));
    (young ? kernels.shaped : kernels.plain)(v.sine + kStride * v.strings, v.extraLeft, left, right, gain, n);
    sines += v.stringsLeft + v.extraLeft; bool noisy = false;
    if (t < 2.4) {
      noiseLevels(v, (v.age + n) / rate_, v.next);
      for (int b = 0; b < 2 * kNoiseBands; b++) {
        float a = v.now[b]; const float d = (v.next[b] - a) / n; if (a == 0 && v.next[b] == 0) continue;
        noisy = true; const float* loop = bank_->band[b].data(); float* out = b & 1 ? right : left; const int from = (int) ((v.offset[b >> 1] + v.age) & (kNoiseLoop - 1));
        for (int i = 0; i < n; i++, a += d) out[i] += loop[(from + i) & (kNoiseLoop - 1)] * a * (young ? gain[i] : 1);
      }
      std::copy(v.next, v.next + 2 * kNoiseBands, v.now);
    }
    v.age += n; if (!v.stringsLeft && !v.extraLeft && !noisy) remove(q);
  }
  sines_.store(sines, std::memory_order_relaxed);

  Values values; for (int i = 0; i < kSettings; i++) values[i] = set[i].load(std::memory_order_relaxed);
  studio_.run(left, right, n, pedal_, values);

  const float want = values[kRoom] > .5 && !clean && count_ > 0 ? 1.f : 0.f;
  if (want > 0 || roomGain_ > 1e-4f) {
    const float k = want > 0 ? .004f : .0003f; const float *a = bank_->air[piano()][0].data(), *b = bank_->air[piano()][1].data();
    for (int i = 0; i < n; i++) { roomGain_ += (want - roomGain_) * k; const int j = (airAt_ + i) & (kAirLoop - 1); left[i] += a[j] * roomGain_; right[i] += b[j] * roomGain_; }
    airAt_ = (airAt_ + n) & (kAirLoop - 1);
  }

  // Too loud? The limiter sees it 64 samples early, turns down gently and comes back up over 0.4 seconds.
  Limiter& m = limiter_; const float top = (float) (values[kVolume] * values[kVolume] / 10000), up = (float) (1 / (.4 * rate_));
  if (!m.ready) { m = {}; std::fill(m.gain, m.gain + kLatency, top); m.low = top; m.sum = (double) top * kLatency; m.ready = true; }
  for (int i = 0; i < n; i++) {
    const float w = std::min(top, .93f / std::max(1e-9f, std::max(std::abs(left[i]), std::abs(right[i]))));
    if (w < m.low * 1.02f) { m.low = std::min(m.low, w); m.hold = kLatency; } else if (m.hold > 0) m.hold--; else m.low += (top - m.low) * up;
    const int j = m.at; m.at = (j + 1) & (kLatency - 1); m.sum += m.low - m.gain[j]; m.gain[j] = m.low; const float g = (float) (m.sum / kLatency);
    outLeft[i] = clamp(m.left[j] * g, -1, 1); outRight[i] = clamp(m.right[j] * g, -1, 1); m.left[j] = left[i]; m.right[j] = right[i];
  }
  for (const auto& [side, out] : {std::pair {0, outLeft}, {1, outRight}}) { float most = peak_[side].load(std::memory_order_relaxed); for (int i = 0; i < n; i++) most = std::max(most, std::abs(out[i])); peak_[side].store(most, std::memory_order_relaxed); }
}

void Engine::process(float* left, float* right, int n) {
  const Quiet quiet;
  while (n > 0) {
    int take;
    if (restCount_ > 0) { take = std::min(restCount_, n); std::copy_n(rest_[0] + restAt_, take, left); std::copy_n(rest_[1] + restAt_, take, right); restAt_ += take; restCount_ -= take; }
    else { take = std::min(kBlock, (n + 7) & ~7); if (take <= n) block(left, right, take); else { block(rest_[0], rest_[1], take); restAt_ = 0; restCount_ = take; take = 0; } }
    left += take; right += take; n -= take;
  }
}

void Engine::shine(float* bins, float* keys) const {                          // strings only: the knock of the hammer has low pitches in it, and low strings flashing under a high note look wrong
  std::fill(bins, bins + kBins, 0.f); std::fill(keys, keys + kKeys, 0.f);
  for (int i = 0, n = notes(); i < n; i++) {
    const Voice* v = active_[i].load(std::memory_order_acquire); if (!v) continue;
    const float t = (float) (v->age / rate_ - v->from);
    auto sum = [&](int from, int count) {
      float power = 0;
      for (int k = std::max(0, from); k < std::min(from + count, kMost); k++) {
        const Voice::Info& o = v->info[k]; const float x = o.level * std::exp(-o.d * t); if (!(x > kQuiet && x < 4 && o.f > 0)) continue;
        power += x * x; const int b = (int) std::floor((12 * std::log2(o.f / 440) + 48) * 4 + 2.5f); if (b >= 0 && b < kBins) bins[b] += x;
      }
      return power;
    };
    const int key = v->key - kLowKey; const float loud = std::sqrt(sum(0, v->stringsLeft)); if (key >= 0 && key < kKeys) keys[key] = std::max(keys[key], loud);
  }
}

}  // namespace sinegrand
