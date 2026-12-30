// The files in data/ -> a Bank. Same steps as engine/numbers.js: unpack, fill in the keys between the measured ones, then turn every sine into a starting point.
#include "engine.h"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <map>
#include <mutex>
#include <thread>

namespace sinegrand {
namespace {

constexpr double kTau = 6.283185307179586;
constexpr int kMeasured = 30;                                          // A0, C1, D#1 ... C8: every third key
double decibels(double x) { return std::pow(10., x / 20); }
template <class T> T clamp(T x, T lo, T hi) { return x < lo ? lo : x > hi ? hi : x; }

struct Mode { double f, d, level[2], phase[2]; };                      // one decaying sine: Hz, decay per second, level and phase on the left and right
struct RawPartial { int id; double from, width; std::vector<Mode> modes; double level[2]; };
struct RawTone { std::vector<RawPartial> partials; std::vector<Mode> extra; double noise[2 * kNoiseBands][kSegments], weight[2][kSegments]; };
using RawKey = std::array<RawTone, kLayers>;

struct Bands {                                                         // 14 bands from 30 Hz to 16 kHz
  double edge[15], middle[14];                                         // middle: natural log of Hz
  Bands() {
    for (int i = 0; i < 15; i++) edge[i] = 30 * std::pow(16000 / 30., i / 14.);
    for (int i = 0; i < 14; i++) middle[i] = std::log(std::sqrt(edge[i] * edge[i + 1]));
  }
} const bands;

double interpolate(double x, const double* xs, const double* ys, int n) {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  int i = 1; while (xs[i] < x) i++;
  return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
}

// Average loudness (dB) of a group of beating sines at 21 moments: from, from + step ... speed: the group played this much faster and higher
double loudness(const std::vector<Mode>& modes, int side, double speed = 1, double from = .02, double step = .005) {
  double x[21] = {}, y[21] = {}, sum = 0;
  for (const Mode& m : modes) {
    const double turn = kTau * (m.f - modes[0].f) * speed, fall = m.d * speed;
    const double r = m.level[side] * std::exp(-fall * from), a = turn * from + m.phase[side], q = std::exp(-fall * step);
    double px = r * std::cos(a), py = r * std::sin(a); const double sx = q * std::cos(turn * step), sy = q * std::sin(turn * step);
    for (int i = 0; i < 21; i++) { x[i] += px; y[i] += py; const double t = px * sx - py * sy; py = px * sy + py * sx; px = t; }
  }
  for (int i = 0; i < 21; i++) sum += x[i] * x[i] + y[i] * y[i];
  return 10 * std::log10(sum / 21 + 1e-14);
}

double bothSides(const std::vector<Mode>& modes, double speed, double t) {
  return 10 * std::log10(std::pow(10., loudness(modes, 0, speed, t * .8, t * .02) / 10) + std::pow(10., loudness(modes, 1, speed, t * .8, t * .02) / 10));
}

void weigh(RawTone& t) {
  for (int side = 0; side < 2; side++) {
    double sum[kSegments] = {};
    for (const Mode& m : t.extra) for (int k = 0; k < kSegments; k++) if (m.f >= bands.edge[k] && m.f < bands.edge[k + 1]) sum[k] += m.level[side] * m.level[side] / (4 * m.d);
    for (int k = 0; k < kSegments; k++) t.weight[side][k] = 10 * std::log10(sum[k] + 1e-13);
  }
}

struct Raw { std::array<RawKey, kKeys> key; std::vector<double> room[3]; };

void unpack(Raw& raw, const unsigned char* p) {
  static const double from[] = {0, .0005, .001, .0015, .002, .003, .0045, .006, .009}, width[] = {.0005, .001, .002, .003, .0045, .006, .009, .013, .02, .03};
  auto u8 = [&] { return (int) *p++; };
  auto u16 = [&] { const int v = p[0] | p[1] << 8; p += 2; return v; };
  auto f32 = [&] { float v; std::memcpy(&v, p, 4); p += 4; return (double) v; };
  auto sides = [&](Mode& m) { for (int c = 0; c < 2; c++) { m.level[c] = decibels(-160 + u16() * 170 / 65535.); m.phase[c] = u16() / 65536. * kTau; } };
  const int tones = u16(), nr = u8(); int seen[kKeys] = {};
  for (auto& r : raw.room) { r.resize(nr); for (double& x : r) x = f32(); }
  for (int i = 0; i < tones; i++) {
    const int key = u8() - kLowKey; u8();                              // the eight strengths come softest first
    RawTone& t = raw.key[key][seen[key]++]; t.partials.resize(u8());
    for (RawPartial& q : t.partials) {
      q.id = u8(); q.modes.resize(u8()); q.from = from[u8()]; q.width = width[u8()];
      for (Mode& m : q.modes) { m.f = f32(); m.d = .05 * std::pow(8000., u16() / 65535.); sides(m); }
      for (int c = 0; c < 2; c++) q.level[c] = loudness(q.modes, c);
    }
    t.extra.resize(u16());
    for (Mode& m : t.extra) { const int lo = u16(); m.f = (lo + u8() * 65536) / 16777215. * 20000; m.d = .1 * std::pow(50000., u16() / 65535.); sides(m); }
    for (auto& band : t.noise) for (double& x : band) x = -u8() / 2.;
    weigh(t);
  }
}

// Keys that were not measured sit between two that were: 2/3 of the near one, 1/3 of the far one. The near key gives the way the strings beat;
// loudness, decay and stereo of every partial lean towards the far key.
void between(Raw& raw, int key) {
  const int lo = key / 3 * 3, a = key - lo == 1 ? lo : lo + 3, b = a == lo ? lo + 3 : lo;
  const double ua = std::pow(2., (key - a) / 12.), ub = std::pow(2., (key - b) / 12.), third = 1 / 3., t1 = .07;
  const double late = clamp(.9 * std::pow(2., (60 - (key + kLowKey)) / 24.), .2, 1.2);
  for (int v = 0; v < kLayers; v++) {
    const RawTone &A = raw.key[a][v], &B = raw.key[b][v]; RawTone& out = raw.key[key][v]; out = A;
    double louder[2] = {}, faster = 0;
    for (RawPartial& p : out.partials) {
      const auto o = std::find_if(B.partials.begin(), B.partials.end(), [&](const RawPartial& q) { return q.id == p.id; });
      if (o != B.partials.end()) {
        for (int c = 0; c < 2; c++) louder[c] = clamp(third * (loudness(o->modes, c, ub) - loudness(p.modes, c, ua)), -9., 9.);
        double up = 0, down = 0;
        for (double t : {.3, .6, 1., 1.6, 2.3}) {
          t *= late; up += ((louder[0] + louder[1]) / 2 - clamp(third * (bothSides(o->modes, ub, t) - bothSides(p.modes, ua, t)), -12., 12.)) * (t - t1) / t; down += (t - t1) * (t - t1) / t;
        }
        faster = clamp(up / down / 8.685889638, -9., 9.);
      }
      double slowest = 1e9; for (const Mode& m : p.modes) slowest = std::min(slowest, m.d * ua);
      const double decay = std::max(faster, -.7 * slowest);
      for (Mode& m : p.modes) { m.f *= ua; m.d = m.d * ua + decay; for (int c = 0; c < 2; c++) m.level[c] *= decibels(louder[c]) * std::exp(decay * t1); }
      p.from /= ua; p.width /= ua; for (int c = 0; c < 2; c++) p.level[c] = loudness(p.modes, c);
    }
    double tilt[2][kSegments]; for (int c = 0; c < 2; c++) for (int k = 0; k < kSegments; k++) tilt[c][k] = clamp(third * (B.weight[c][k] - A.weight[c][k]), -9., 9.);
    for (Mode& m : out.extra) { const double lf = std::log(m.f); for (int c = 0; c < 2; c++) m.level[c] *= decibels(interpolate(lf, bands.middle, tilt[c], kSegments)); m.f *= ua; m.d *= ua; }
    for (int k = 0; k < 2 * kNoiseBands; k++) for (int j = 0; j < kSegments; j++) out.noise[k][j] += clamp(third * (B.noise[k][j] - A.noise[k][j]), -9., 9.);
    weigh(out);
  }
}

Sine start(const Mode& m, double rate, double s0) {
  const double w = kTau * m.f / rate, k = m.d / rate; Sine s;
  s.x = (float) (std::exp(-k * s0) * std::cos(w * s0 + m.phase[0])); s.y = (float) (std::exp(-k * s0) * std::sin(w * s0 + m.phase[0]));
  s.a = (float) (std::exp(-k) * std::cos(w)); s.b = (float) (std::exp(-k) * std::sin(w)); s.a8 = (float) (std::exp(-8 * k) * std::cos(8 * w)); s.b8 = (float) (std::exp(-8 * k) * std::sin(8 * w));
  s.c = (float) std::cos(m.phase[1] - m.phase[0]); s.s = (float) std::sin(m.phase[1] - m.phase[0]);
  s.left = (float) std::log(m.level[0] + 1e-30); s.right = (float) std::log(m.level[1] + 1e-30); s.f = (float) m.f; s.d = (float) m.d;
  double at = 0; const double lf = std::log(m.f), *mid = bands.middle;
  if (lf >= mid[kSegments - 1]) at = kSegments - 1; else if (lf > mid[0]) { int i = 1; while (mid[i] < lf) i++; at = i - 1 + (lf - mid[i - 1]) / (mid[i] - mid[i - 1]); }
  s.band = (float) at; return s;
}

void convert(const RawTone& raw, Tone& t, double rate) {
  const double top = std::min(20000., .49 * rate), lead = std::round(kLead * rate); t.find.fill(-1);
  for (const RawPartial& p : raw.partials) {
    Partial q {(float) p.from, (float) p.width, {(float) p.level[0], (float) p.level[1]}, p.id, (int) t.strings.size(), 0};
    for (const Mode& m : p.modes) if (m.f < top) { t.strings.push_back(start(m, rate, -lead)); q.count++; }
    if (q.count) { t.find[p.id] = (int16_t) t.partials.size(); t.partials.push_back(q); }
  }
  for (const Mode& m : raw.extra) if (m.f < top) t.extra.push_back(start(m, rate, 0));
  double sum = 0; for (const RawPartial& p : raw.partials) for (double x : p.level) sum += std::pow(10., x / 10);
  t.loud = (float) (10 * std::log10(sum));
  auto lasts = [](const Sine& s) { return (std::max(s.left, s.right) - std::log(kQuiet)) / s.d; };   // the voices drop sines from the end of the list as they die away
  std::sort(t.extra.begin(), t.extra.end(), [&](const Sine& a, const Sine& b) { return lasts(a) > lasts(b); });
  for (int k = 0; k < 2 * kNoiseBands; k++) for (int j = 0; j < kSegments; j++) t.noise[k][j] = (float) raw.noise[k][j];
  for (int c = 0; c < 2; c++) for (int k = 0; k < kSegments; k++) t.weight[c][k] = (float) raw.weight[c][k];
}

void fft(std::vector<double>& re, std::vector<double>& im) {
  const int n = (int) re.size();
  for (int i = 1, j = 0; i < n; i++) { int b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { std::swap(re[i], re[j]); std::swap(im[i], im[j]); } }
  std::vector<double> c(n / 2), d(n / 2);
  for (int s = 2; s <= n; s <<= 1) {
    const int h = s >> 1; for (int k = 0; k < h; k++) { c[k] = std::cos(kTau * k / s); d[k] = std::sin(kTau * k / s); }
    for (int i = 0; i < n; i += s) for (int k = 0; k < h; k++) {
      const int a = i + k, b = a + h; const double x = re[b] * c[k] - im[b] * d[k], y = re[b] * d[k] + im[b] * c[k];
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}

double bell(Random& r) { const double a = r.next(), b = r.next(); return std::sqrt(-2 * std::log(a + 1e-12)) * std::cos(6.283185 * b); }

// Two noise loops (left, right) that join up without a seam. Left and right go through one transform, as its real and imaginary part.
template <class L, class R, class C>
void noisePair(std::vector<float>& left, std::vector<float>& right, int n, double rate, Random& rnd, L levelLeft, R levelRight, C together) {
  std::vector<double> re(n), im(n);
  for (int k = 1; k < n / 2; k++) {
    const double f = k * rate / n, l = levelLeft(f), r = levelRight(f); if (l == 0 && r == 0) continue;
    const double c = clamp(together(f), -1., 1.), s = std::sqrt(std::abs(c)), t = std::sqrt(1 - std::abs(c)), sign = c > 0 ? 1 : c < 0 ? -1 : 0;
    double g[6]; for (double& x : g) x = bell(rnd);
    const double ax = (s * g[0] + t * g[2]) * l, ay = (s * g[1] + t * g[3]) * l, bx = (sign * s * g[0] + t * g[4]) * r, by = (sign * s * g[1] + t * g[5]) * r;
    re[k] = ax - by; im[k] = ay + bx; re[n - k] = ax + by; im[n - k] = -ay + bx;
  }
  fft(re, im); left.resize(n); right.resize(n); for (int i = 0; i < n; i++) { left[i] = (float) re[i]; right[i] = (float) im[i]; }
}

void makeAir(const Bank& bank, std::array<std::vector<float>, 2>& air, const std::vector<double>* room, Random& rnd) {
  const double rate = bank.rate; const int nr = (int) room[0].size(); std::vector<double> side(nr + 1), middle(nr);
  for (int i = 0; i <= nr; i++) side[i] = 25 * std::pow(16000 / 25., (double) i / nr);
  for (int i = 0; i < nr; i++) middle[i] = std::log(std::sqrt(side[i] * side[i + 1]));
  const double k = std::sqrt(rate / kAirLoop) / 2;
  auto level = [&](const std::vector<double>& r) { return [&, k](double f) { return f > 20 && f < 17000 ? decibels(interpolate(std::log(f), middle.data(), r.data(), nr)) * k * std::sqrt(2.) : 0.; }; };
  noisePair(air[0], air[1], kAirLoop, rate, rnd, level(room[0]), level(room[1]), [&](double f) { return interpolate(std::log(f), middle.data(), room[2].data(), nr); });
}

void makeNoise(Bank& bank, const std::vector<double>* const (&rooms)[kPianosCount]) {
  static const double edge[] = {500, 700, 1000, 1400, 2000, 2800, 4000, 5600, 8000, 11000, 16000};
  Random rnd; const double rate = bank.rate;
  for (int b = 0; b < kNoiseBands; b++) {
    const double lo = edge[b], hi = edge[b + 1];
    auto pass = [=](double f) { const double x = (f * f - lo * hi) / (f * (hi - lo)), y = 1 / (1 + std::pow(x, 6.)); return y < 1e-4 ? 0. : y; };
    noisePair(bank.band[2 * b], bank.band[2 * b + 1], kNoiseLoop, rate, rnd, pass, pass, [](double) { return 0.; });
    for (int c = 0; c < 2; c++) { auto& loop = bank.band[2 * b + c]; double sum = 0; for (float x : loop) sum += (double) x * x; const double g = std::sqrt(sum / loop.size()); if (g > 0) for (float& x : loop) x = (float) (x / g); }
  }
  for (int i = 0; i < kPianosCount; i++) makeAir(bank, bank.air[i], rooms[i], rnd);
  bank.seed = rnd.seed;
}

std::shared_ptr<const Bank> build(double rate) {
  auto bank = std::make_shared<Bank>(); bank->rate = rate; std::array<std::unique_ptr<Raw>, kSets> raw; const unsigned char* const files[kSets] = {kNumbers0, kNumbers1, kNumbers2};
  for (auto& r : raw) r = std::make_unique<Raw>();
  // every key is a job of its own. First the measured keys of all sets, then the ones in between, which need both of their neighbours
  const int hands = std::min(8, std::max(1, (int) std::thread::hardware_concurrency()));
  auto share = [&](int jobs, auto work) { std::atomic<int> next {0}; auto run = [&] { for (int i; (i = next++) < jobs;) work(i); }; std::vector<std::thread> more; for (int i = 1; i < hands; i++) more.emplace_back(run); run(); for (auto& t : more) t.join(); };
  share(kSets, [&](int i) { unpack(*raw[i], files[i]); });
  share(kSets * kKeys, [&](int i) { if (i % kKeys % 3) between(*raw[i / kKeys], i % kKeys); });
  share(kSets * kKeys, [&](int i) { for (int v = 0; v < kLayers; v++) convert(raw[i / kKeys]->key[i % kKeys][v], bank->set[i / kKeys][i % kKeys][v], rate); });
  const std::vector<double>* const rooms[kPianosCount] = {raw[0]->room, raw[1]->room};
  makeNoise(*bank, rooms); return bank;
}

}  // namespace

std::shared_ptr<const Bank> bankFor(double rate) {
  static std::mutex mutex; static std::map<double, std::weak_ptr<const Bank>> made;
  std::lock_guard<std::mutex> lock(mutex); auto& slot = made[rate]; auto bank = slot.lock();
  if (!bank) slot = bank = build(rate);
  return bank;
}

}  // namespace sinegrand
