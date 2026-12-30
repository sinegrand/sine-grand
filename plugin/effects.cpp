// Same steps as engine/effects.js
#include "effects.h"

#include <algorithm>
#include <cmath>

namespace sinegrand {
namespace {

constexpr double kTau = 6.283185307179586, kToLog = .1151292546;
// seconds until it is gone, how much of that is left at 6 kHz, shortest and longest path (ms), wait before it starts (ms), first echoes, brightest and lowest (Hz), an octave higher, fed back
struct Space { double seconds, hi, a, b, wait, early, top, cut, up; };
constexpr Space kSpaces[] = {
  {.5, .6, 5, 21, 1, .8, 11000, 160, 0},      // room
  {1.2, .6, 12, 41, 7, .5, 11000, 190, 0},    // chamber
  {2.5, .42, 29, 83, 18, .3, 9000, 220, 0},   // hall
  {2, .75, 9, 37, 0, 0, 15000, 240, 0},       // plate
  {6.5, .3, 41, 113, 34, .2, 7000, 300, 0},    // cathedral
  {5, .5, 37, 101, 20, 0, 9000, 300, .5},    // shimmer
};
constexpr double kEcho[2][6] = {{7, 11.3, 17.9, 23.1, 31.7, 41.3}, {5.3, 13.1, 19.7, 25.9, 29.3, 43.7}}, kEchoes[6] = {.8, -.7, .6, .5, -.45, .35};
constexpr double kSpread[2][4] = {{1.7, 3.1, 4.9, 7.3}, {1.9, 2.9, 5.3, 6.7}};
constexpr int kOut[2] = {0x6996, 0x3c5a};

template <class T> T clamp(T x, T lo, T hi) { return x < lo ? lo : x > hi ? hi : x; }
int power(double x) { int n = 2; while (n < x) n *= 2; return n; }
int prime(double x) { for (int n = std::max(3, (int) std::lround(x) | 1);; n += 2) { int i = 3; while (i * i <= n && n % i) i += 2; if (i * i > n) return n; } }
double bend(double t) { t = clamp(t, -3., 3.); return t * (27 + t * t) / (27 + 9 * t * t); }   // soft saturation
double between4(const float* b, int m, double p) {
  const double whole = std::floor(p), f = p - whole; const int64_t i = (int64_t) whole;
  const double y0 = b[(i - 1) & m], y1 = b[i & m], y2 = b[(i + 1) & m], y3 = b[(i + 2) & m], c1 = .5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - .5 * y3, c3 = .5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * f + c2) * f + c1) * f + y1;
}
double between2(const float* b, int m, double p) { const double whole = std::floor(p), f = p - whole; const int64_t i = (int64_t) whole; return b[i & m] * (1 - f) + b[(i + 1) & m] * f; }
void keep(std::atomic<float>& most, double x) { if (x > most.load(std::memory_order_relaxed)) most.store((float) x, std::memory_order_relaxed); }
float loudest(const float* l, const float* r, int n) { float top = 0; for (int i = 0; i < n; i++) top = std::max({top, std::abs(l[i]), std::abs(r[i])}); return top; }

}  // namespace

void Filter::set(Kind kind, double hertz, double gain, double rate) {
  const double w = kTau * std::min(hertz, .45 * rate) / rate, c = std::cos(w), s = std::sin(w), A = std::pow(10., gain / 40), al = s / (2 * (kind == kPeak ? .6 : .7071)), r = 2 * std::sqrt(A) * al; double a0;
  if (kind == kLowShelf) { a0 = A + 1 + (A - 1) * c + r; b0 = A * (A + 1 - (A - 1) * c + r); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - r); a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - r; }
  else if (kind == kHighShelf) { a0 = A + 1 - (A - 1) * c + r; b0 = A * (A + 1 + (A - 1) * c + r); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - r); a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - r; }
  else if (kind == kPeak) { a0 = 1 + al / A; b0 = 1 + al * A; b1 = a1 = -2 * c; b2 = 1 - al * A; a2 = 1 - al / A; }
  else { a0 = 1 + al; b0 = b2 = (1 - c) / 2; b1 = 1 - c; a1 = -2 * c; a2 = 1 - al; }                          // everything above goes
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
}
void Filter::run(float* x, int side, int n) {
  double p = z[2 * side], q = z[2 * side + 1];
  for (int i = 0; i < n; i++) { const double v = x[i], y = b0 * v + p; p = b1 * v - a1 * y + q; q = b2 * v - a2 * y; x[i] = (float) y; }
  z[2 * side] = p; z[2 * side + 1] = q;
}

Studio::Studio(double rate) : rate_(rate) {
  stringSize_ = power(rate / 27 + 8); pool_.resize(kStrings * stringSize_); stringDull_ = std::exp(-kTau * 5200 / rate);
  tapeSize_ = power(rate * .05); for (int c = 0; c < 2; c++) { tape_[c].resize(tapeSize_); mix_[c].resize(tapeSize_); }
  lineSize_ = power(rate * .115 + 40); line_.resize(kLines * lineSize_); preSize_ = power(rate * .32); diffuseSize_ = power(rate * .008); upSize_ = power(rate * .2); up_.resize(upSize_);
  for (int c = 0; c < 2; c++) { pre_[c].resize(preSize_); for (int j = 0; j < 4; j++) { diffuse_[c][j].n = prime(kSpread[c][j] * rate / 1000); diffuse_[c][j].b.resize(diffuseSize_); } }
  for (int i = 0; i < kSettings; i++) now_[i] = want_[i] = kList[i].normal;
  reset(now_);
}

void Studio::reset(const Values& values) {
  now_ = want_ = values; time_ = 0; rest_ = 1e9; at_ = 0; pedal_ = 0; envelope_ = 0; far_ = -1; dullAt_ = -1; turn_ = 0; open_ = 0; wait_ = -1; wet_ = 0; dry_ = 1; seconds_ = -1; space_ = -1; gone_ = 0; empty_ = false;
  auto clear = [](std::vector<float>& v) { std::fill(v.begin(), v.end(), 0.f); };
  clear(pool_); clear(line_); clear(up_); for (int c = 0; c < 2; c++) { clear(tape_[c]); clear(mix_[c]); clear(pre_[c]); cut_[c] = 0; for (auto& d : diffuse_[c]) clear(d.b); }
  for (int i = 0; i < kStrings; i++) { const double f = 27.5 * std::pow(2., i / 12.), d = rate_ / f - stringDull_ / (1 - stringDull_), n = std::floor(d - .5), x = d - n; string_[i] = {f, (1 - x) / (1 + x), 0, 0, 0, (int) n}; }
  for (Filter& f : eq_) f = {}; dull_ = {}; for (double& x : eqAt_) x = 0; for (double& x : dc_) x = 0; for (double& x : s_) x = 0; for (double& x : state_) x = 0;
}

void Studio::run(float* l, float* r, int n, bool pedal, const Values& want) {
  want_ = want; const double k = 1 - std::exp(-n / (.03 * rate_));
  for (int i = 0; i < kSettings; i++) { const double d = want_[i] - now_[i]; now_[i] = std::abs(d) < 1e-3 ? want_[i] : now_[i] + d * k; }
  time_ += n / rate_; fresh_ = rest_ > .4 * rate_; if (loudest(l, r, n) > 1e-7f) rest_ = 0; else if (rest_ > .4 * rate_) { pedal_ = pedal; envelope_ = 0; return; }   // all quiet: nothing to do
  resonance(l, r, n, pedal); tones(l, r, n); squeeze(l, r, n); warm(l, r, n); wobble(l, r, n); doubled(l, r, n); wide(l, r, n); reverb(l, r, n); at_ += n;
  if (loudest(l, r, n) > 1e-6f) rest_ = 0; else rest_ += n;
}

void Studio::resonance(float* l, float* r, int n, bool pedal) {
  const double amount = now_[kResonance] / 100, from = pedal_, k = 1 - std::exp(-n / (.02 * rate_)), sb = stringDull_; if (amount == 0 && want_[kResonance] == 0) return;
  pedal_ += ((pedal ? 1 : 0) - from) * k; const double step = (pedal_ - from) / n, t = pedal ? 7 : .15; double x[kMost], y[2][kMost] = {}; const int m = stringSize_ - 1;
  for (int i = 0; i < n; i++) x[i] = ((double) l[i] + r[i]) * .5 * (from + step * i);
  for (int q = 0; q < kStrings; q++) {
    String& s = string_[q]; const double g = std::pow(10., -3 / (s.f * t)), feed = 1 - std::pow(10., -3 / (s.f * 7)), a = s.a; float* pool = pool_.data() + q * stringSize_; double *A = y[q & 1], *B = y[1 - (q & 1)], lp = s.lp, u = s.u, v = s.v;
    for (int i = 0; i < n; i++) { const int64_t w = at_ + i; lp = pool[(w - s.n) & m] * (1 - sb) + lp * sb; const double z = a * (lp - v) + u; u = lp; v = z; pool[w & m] = (float) (z * g + x[i] * feed); A[i] += z; B[i] += z * .35; }
    s.lp = lp; s.u = u; s.v = v;
  }
  const double out = 2.5 * amount * amount + .7 * amount; for (int i = 0; i < n; i++) { l[i] += (float) (y[0][i] * out); r[i] += (float) (y[1][i] * out); }
}

void Studio::tones(float* l, float* r, int n) {
  const double t = now_[kTone] / 50; const struct { Filter::Kind kind; double f, gain; } set[5] = {{Filter::kLowShelf, 300, t > 0 ? -4 * t : -2.5 * t}, {Filter::kHighShelf, 2200, t > 0 ? 9 * t : 15 * t}, {Filter::kLowShelf, 130, now_[kBass]}, {Filter::kPeak, 700, now_[kMid]}, {Filter::kHighShelf, 4500, now_[kTreble]}};
  for (int i = 0; i < 5; i++) {
    Filter& f = eq_[i]; const double g = set[i].gain; if (std::abs(g) < .005 && std::abs(eqAt_[i]) < .005) { for (double& z : f.z) z = 0; eqAt_[i] = 0; continue; }
    if (g != eqAt_[i]) { f.set(set[i].kind, set[i].f, g, rate_); eqAt_[i] = g; }
    f.run(l, 0, n); f.run(r, 1, n);
  }
}

void Studio::squeeze(float* l, float* r, int n) {
  const double mix = now_[kComp] / 100, th = now_[kThreshold], slope = 1 - 1 / now_[kRatio], ka = 1 - std::exp(-1000 / (now_[kAttack] * rate_)), kr = 1 - std::exp(-1000 / (now_[kRecover] * rate_)); double top = 0;
  auto pressed = [=](double loud) { const double o = loud - th; return o <= -4 ? 0 : o >= 4 ? slope * o : slope * (o + 4) * (o + 4) / 16; };                    // the same in engine/settings.js
  for (int i = 0; i < n; i++) {
    const double x = std::max(std::abs(l[i]), std::abs(r[i])) * .5; envelope_ += (x - envelope_) * (x > envelope_ ? ka : kr); top = std::max(top, envelope_);
    if (mix > 1e-4) { const float g = (float) (1 + mix * (std::exp((now_[kMakeup] - pressed(20 * std::log10(envelope_ + 1e-6))) * kToLog) - 1)); l[i] *= g; r[i] *= g; }
  }
  keep(heard_, top);
}

void Studio::warm(float* l, float* r, int n) {
  const double a = now_[kWarmth] / 100; if (a < 1e-4) { for (double& z : dc_) z = 0; return; }
  const double d = 1.4 * a, b = .35 * a, b0 = bend(b), q = 27 + 9 * b * b, up = ((27 + 3 * b * b) * q - (27 * b + b * b * b) * 18 * b) / (q * q), out = (1 + .35 * a) / (d * up), k = std::exp(-kTau * 8 / rate_);
  for (int c = 0; c < 2; c++) { float* X = c ? r : l; double p = dc_[2 * c], y = dc_[2 * c + 1]; for (int i = 0; i < n; i++) { const double x = (bend(X[i] * d + b) - b0) * out; y = x - p + k * y; p = x; X[i] = (float) y; } dc_[2 * c] = p; dc_[2 * c + 1] = y; }
}

void Studio::wobble(float* l, float* r, int n) {
  const double a = now_[kLofi] / 100, t = time_; const int m = tapeSize_ - 1;
  for (int i = 0; i < n; i++) { tape_[0][(at_ + i) & m] = l[i]; tape_[1][(at_ + i) & m] = r[i]; }
  if (a < 1e-4) { far_ = -1; dullAt_ = -1; return; }
  const double to = rate_ * a * (.0014 + .0007 * std::sin(kTau * .53 * t) + .0004 * std::sin(kTau * .91 * t + 1) + .00003 * std::sin(kTau * 6.7 * t) + .00002 * std::sin(kTau * 11.3 * t + 2)) + 2, from = far_ < 0 ? to : far_, step = (to - from) / n; far_ = to;
  const double f = 17000 * std::pow(2000 / 17000., a), k = 1 - std::exp(-kTau * (15 + 105 * a) / rate_); if (f != dullAt_) { if (dullAt_ < 0) for (double& z : dull_.z) z = 0; dull_.set(Filter::kCut, f, 0, rate_); dullAt_ = f; }
  for (int c = 0; c < 2; c++) { float* X = c ? r : l; double lo = cut_[c]; for (int i = 0; i < n; i++) { const double x = between4(tape_[c].data(), m, (double) (at_ + i) - (from + step * (i + 1))); lo += (x - lo) * k; X[i] = (float) (x - lo); } cut_[c] = lo; dull_.run(X, c, n); }
}

void Studio::doubled(float* l, float* r, int n) {
  const double a = now_[kChorus] / 100, t0 = time_ - n / rate_; const int m = tapeSize_ - 1;
  for (int i = 0; i < n; i++) { mix_[0][(at_ + i) & m] = l[i]; mix_[1][(at_ + i) & m] = r[i]; }
  if (a < 1e-4) return;
  const double wet = .75 * a * .7, dry = 1 - .25 * a; auto far = [&](double t, double ph, double speed) { return rate_ * (.0085 + .0021 * a * std::sin(kTau * (speed * t + ph))); };
  for (int c = 0; c < 2; c++) {
    float* X = c ? r : l; const double a0 = far(t0, c * .25, .43), a1 = far(time_, c * .25, .43), b0 = far(t0, .5 + c * .25, .61), b1 = far(time_, .5 + c * .25, .61);
    for (int i = 0; i < n; i++) { const double q = (i + 1.) / n, w = (double) (at_ + i); X[i] = (float) (X[i] * dry + wet * (between4(mix_[c].data(), m, w - a0 - (a1 - a0) * q) - between4(mix_[1 - c].data(), m, w - b0 - (b1 - b0) * q))); }
  }
}

void Studio::wide(float* l, float* r, int n) { const float w = (float) (now_[kWidth] / 100); if (w == 1) return; for (int i = 0; i < n; i++) { const float m = (l[i] + r[i]) / 2, s = (l[i] - r[i]) / 2 * w; l[i] = m + s; r[i] = m - s; } }

void Studio::shape(double hi, double seconds) {                        // how fast each path dies away, at the bottom and at 6 kHz
  const double c = std::cos(kTau * 6000 / rate_); double sum = 0;
  for (int i = 0; i < kLines; i++) { const double t = length_[i] / rate_; sum += t; g_[i] = std::pow(10., -3 * t / seconds); const double G = std::pow(10., -6 * t * (1 / (seconds * hi) - 1 / seconds)), b = (1 - G * c) / (1 - G); p_[i] = b - std::sqrt(b * b - 1); }
  even_ = std::sqrt(13.8 * sum / kLines / seconds);
}

void Studio::reverb(float* l, float* r, int n) {
  const double a = now_[kReverb] / 100; double w0 = wet_, y0 = dry_; const int m = lineSize_ - 1, mw = preSize_ - 1, md = diffuseSize_ - 1, mg = upSize_ - 1;
  for (int i = 0; i < n; i++) { pre_[0][(at_ + i) & mw] = l[i]; pre_[1][(at_ + i) & mw] = r[i]; }
  if (a == 0 && want_[kReverb] == 0 && w0 == 0) { space_ = -1; open_ = gone_ = 0; return; }
  const int kind = clamp((int) std::lround(want_[kSpace]), 0, (int) std::size(kSpaces) - 1); const bool fresh = space_ < 0 && fresh_;
  if (gone_ > 0) { gone_ -= n; empty_ = true; }
  if (space_ < 0 || ((space_ != kind || empty_) && gone_ <= 0 && open_ < .001)) {                                // another kind of room: fade out, rebuild, fade in. After silence it is there at once, so that the first note sounds like the ones that follow
    space_ = kind; empty_ = false; if (fresh) open_ = 1; else for (auto& c : pre_) std::fill(c.begin(), c.end(), 0.f); std::fill(line_.begin(), line_.end(), 0.f); std::fill(up_.begin(), up_.end(), 0.f); for (double& x : s_) x = 0; for (double& x : state_) x = 0; for (auto& c : diffuse_) for (auto& d : c) std::fill(d.b.begin(), d.b.end(), 0.f);
    for (int i = 0; i < kLines; i++) length_[i] = prime(kSpaces[kind].a * std::pow(kSpaces[kind].b / kSpaces[kind].a, i / (kLines - 1.)) * rate_ / 1000);
    seconds_ = wait_ = -1;
  }
  const Space& S = kSpaces[space_]; open_ = space_ == kind && !empty_ ? std::min(1., open_ + n / (.02 * rate_)) : std::max(0., open_ - n / (.02 * rate_));
  const double seconds = S.seconds * std::pow(4., now_[kLength] / 50), air = now_[kAir]; if (seconds != seconds_ || air != air_) { shape(clamp(S.hi * std::pow(2., air / 25), .05, .95), seconds); seconds_ = seconds; air_ = air; }
  wet_ = 1.9 * std::pow(a, 1.8) * open_; const double over = std::max(0., 2 * a - 1); dry_ = 1 - .7 * over * over; if (fresh) { w0 = wet_; y0 = dry_; } const double ws = (wet_ - w0) / n, ys = (dry_ - y0) / n;
  const double goal = std::round((S.wait + want_[kPredelay]) * rate_ / 1000) + 1, d = wait_ < 0 ? goal : wait_, e = std::abs(goal - d) < .5 ? goal : d + (goal - d) * (1 - std::exp(-n / (.05 * rate_))), ds = (e - d) / n; wait_ = e;
  const double kt = 1 - std::exp(-kTau * std::min(clamp(S.top * std::pow(2., air / 20), 700., 20000.), .45 * rate_) / rate_), kc = 1 - std::exp(-kTau * S.cut / rate_), size = S.b / 83 * rate_ / 1000, grain = .09 * rate_;
  double d0[kLines], d1[kLines]; for (int i = 0; i < kLines; i++) { const double speed = .29 + .043 * i, deep = i & 1 ? 0 : .00022 * rate_; d0[i] = length_[i] + deep * (1 + std::sin(kTau * speed * (time_ - n / rate_) + i)); d1[i] = (length_[i] + deep * (1 + std::sin(kTau * speed * time_ + i)) - d0[i]) / n; }
  double t0 = state_[0], t1 = state_[1], c0 = state_[2], c1 = state_[3], h0 = state_[4], o[kLines], top = 0; const float *preL = pre_[0].data(), *preR = pre_[1].data();
  for (int i = 0; i < n; i++) {
    const int64_t w = at_ + i; const double back = (double) w - d - ds * i; double x = between2(preL, mw, back), y = between2(preR, mw, back), ex = 0, ey = 0;
    if (S.early > 0) for (int j = 0; j < 6; j++) { ex += kEchoes[j] * between2(preL, mw, back - kEcho[0][j] * size); ey += kEchoes[j] * between2(preR, mw, back - kEcho[1][j] * size); }
    if (S.up > 0) {                                                    // two overlapping readers that run twice as fast: one octave up
      turn_ += 1 / grain; if (turn_ >= 1) turn_ -= 1; const double u = turn_ < .5 ? turn_ + .5 : turn_ - .5, v = 1 - std::abs(2 * turn_ - 1), z = v * v * (3 - 2 * v);
      const double h = between2(up_.data(), mg, (double) w - (1 - turn_) * grain - 2) * z + between2(up_.data(), mg, (double) w - (1 - u) * grain - 2) * (1 - z); x += h * S.up; y += h * S.up;
    }
    t0 += (x - t0) * kt; t1 += (y - t1) * kt; c0 += (t0 - c0) * kc; c1 += (t1 - c1) * kc; x = t0 - c0; y = t1 - c1;
    for (int j = 0; j < 4; j++) for (int c = 0; c < 2; c++) { Diffuser& q = diffuse_[c][j]; double& in = c ? y : x; const double v = q.b[(w - q.n) & md], z = in + .62 * v; q.b[w & md] = (float) z; in = v - .62 * z; }
    double left = 0, right = 0;
    for (int j = 0; j < kLines; j++) {
      const float* b = line_.data() + j * lineSize_; double v = j & 1 ? b[(w - length_[j]) & m] : between2(b, m, (double) w - d0[j] - d1[j] * i);
      v = v * g_[j] * (1 - p_[j]) + s_[j] * p_[j]; s_[j] = v; o[j] = v; left += kOut[0] >> j & 1 ? v : -v; right += kOut[1] >> j & 1 ? v : -v;
    }
    for (int h = 1; h < kLines; h *= 2) for (int j = 0; j < kLines; j += 2 * h) for (int k = j; k < j + h; k++) { const double u = o[k], v = o[k + h]; o[k] = u + v; o[k + h] = u - v; }
    for (int j = 0; j < kLines; j++) line_[j * lineSize_ + (w & m)] = (float) (o[j] * .25 + (j & 1 ? y : x) * (j & 2 ? -.35355339 : .35355339));
    if (S.up > 0) { h0 += ((left + right) * .177 * even_ - h0) * .35; up_[w & mg] = (float) h0; }
    const double wet = w0 + ws * (i + 1), dry = y0 + ys * (i + 1); x = wet * (left * even_ + ex * S.early); y = wet * (right * even_ + ey * S.early); top = std::max(top, x); l[i] = (float) (l[i] * dry + x); r[i] = (float) (r[i] * dry + y);
  }
  state_[0] = t0; state_[1] = t1; state_[2] = c0; state_[3] = c1; state_[4] = h0; keep(rings_, top);
}

}  // namespace sinegrand
