// What the strings go through before you hear them. Same steps as engine/effects.js:
//   other strings that ring along while the pedal is down > tone > compressor > warmth > tape > chorus > width > reverb
#pragma once
#include "settings.h"

#include <array>
#include <atomic>
#include <cstdint>
#include <vector>

namespace sinegrand {

using Values = std::array<double, kSettings>;

struct Filter {                                        // one second-order filter for left and right
  enum Kind { kLowShelf, kHighShelf, kPeak, kCut };
  double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0, z[4] = {};
  void set(Kind kind, double hertz, double gain, double rate);
  void run(float* x, int side, int n);
};

// Belongs to the audio thread. No memory allocation after the constructor.
class Studio {
public:
  explicit Studio(double rate);
  void reset(const Values& values);
  void hush() { gone_ = .15 * rate_; }                 // "stop all": the room goes quiet as well
  void run(float* left, float* right, int n, bool pedal, const Values& want);   // changes left and right in place; n: 128 at most
  float heard() { return heard_.exchange(0, std::memory_order_relaxed); }       // for the picture, from any thread: the loudest the compressor and the reverb have been since the last look
  float rings() { return rings_.exchange(0, std::memory_order_relaxed); }

private:
  static constexpr int kLines = 16, kStrings = 24, kMost = 128;
  void resonance(float* l, float* r, int n, bool pedal);
  void tones(float* l, float* r, int n);
  void squeeze(float* l, float* r, int n);
  void warm(float* l, float* r, int n);
  void wobble(float* l, float* r, int n);
  void doubled(float* l, float* r, int n);
  void wide(float* l, float* r, int n);
  void reverb(float* l, float* r, int n);
  void shape(double hi, double seconds);

  double rate_, time_ = 0, rest_ = 1e9; bool fresh_ = true;
  int64_t at_ = 0;                                     // samples; every loop of memory is a power of two long, so this only needs a mask
  Values want_ {}, now_ {};
  std::atomic<float> heard_ {0}, rings_ {0};

  struct String { double f, a, lp, u, v; int n; } string_[kStrings];
  int stringSize_; std::vector<float> pool_; double pedal_ = 0, stringDull_;
  Filter eq_[5], dull_; double eqAt_[5] = {}, dullAt_ = -1;
  double envelope_ = 0, dc_[4] = {};
  int tapeSize_; std::vector<float> tape_[2], mix_[2]; double far_ = -1, cut_[2] = {};

  int lineSize_, preSize_, diffuseSize_, upSize_; std::vector<float> line_, pre_[2], up_; struct Diffuser { int n; std::vector<float> b; } diffuse_[2][4];
  int length_[kLines] = {}; double g_[kLines] = {}, p_[kLines] = {}, s_[kLines] = {}, state_[5] = {}, turn_ = 0, even_ = 0, open_ = 0, wait_ = -1, wet_ = 0, dry_ = 1, seconds_ = -1, air_ = 0, gone_ = 0; int space_ = -1; bool empty_ = false;
};

}  // namespace sinegrand
