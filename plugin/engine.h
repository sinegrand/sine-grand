// Sine Grand, C++ engine: the same piano as engine/*.js, written for a plug-in host.
//
// Nothing here is a recording. The numbers in data/ say which decaying sines (and how much noise) each key of each piano has at eight strengths.
//   numbers.cpp  unpacks them, fills in the keys that were not measured, and prepares everything for one sample rate
//   engine.cpp   adds the sines up
//   effects.cpp  pedal resonance, tone, compressor ... reverb
//   settings.h   the list of settings
//   kernel.h     the innermost loop, eight samples at a time
#pragma once
#include "effects.h"

#include <array>
#include <atomic>
#include <cstdint>
#include <memory>
#include <vector>

namespace sinegrand {

constexpr int kLowKey = 21, kKeys = 88, kLayers = 8, kMiddle = 4;   // A0 to C8, measured at eight strengths. kMiddle: the one for a normal touch
constexpr int kPianosCount = 2, kSets = 3;             // two pianos, three sets of numbers: the second piano was measured from two pairs of microphones, near and far
constexpr int kBlock = 128;                            // most samples worked out in one go
constexpr int kBins = kKeys * 4;                       // the picture: four slots per semitone
constexpr int kLatency = 64;                           // the limiter looks this many samples ahead
constexpr int kSegments = 14, kNoiseBands = 10, kNoiseLoop = 32768, kAirLoop = 131072;
constexpr float kQuiet = 1e-5f;                        // -100 dB: a sine that has fallen this low is dropped
constexpr double kLead = .0015;                        // the strings start this long before the hammer noise

// One decaying sine, ready to be copied into a voice. x, y: where it starts at level 1. (a, b): one sample further. (a8, b8): eight samples further.
struct Sine {
  float x, y, a, b, a8, b8;
  float c, s;          // the right side's phase against the left
  float left, right;   // levels, natural log
  float f, d;          // Hz, decay per second
  float band;          // where it sits on the 14-band strength curve
};

// One partial of the string: up to four sines that beat against each other and fade in together
struct Partial {
  float from, width;   // fade-in, seconds
  float level[2];      // dB, left and right
  int id, first, count;    // its number, and which sines
};

// One key at one of the eight strengths
struct Tone {
  std::vector<Partial> partials;
  std::vector<Sine> strings, extra;
  std::array<int16_t, 256> find;                    // partial number -> index in partials, or -1
  float noise[2 * kNoiseBands][kSegments];          // dB, band 0 left, band 0 right, band 1 left ...
  float weight[2][kSegments];                       // dB, how strong the extra sines are in each band
  float loud;                                       // dB, all partials together
};

// Everything that depends on the sample rate but not on what is being played. Shared by all instances of the plug-in.
struct Bank {
  double rate;
  using Set = std::array<std::array<Tone, kLayers>, kKeys>;
  std::array<Set, kSets> set;                             // see kSetsOf in engine.cpp
  std::array<std::vector<float>, 2 * kNoiseBands> band;   // looped noise, one pair for each frequency band
  std::array<std::array<std::vector<float>, 2>, kPianosCount> air;   // looped room noise, of the near microphones
  uint32_t seed;                                          // the random generator, where the loops left it
};
std::shared_ptr<const Bank> bankFor(double sampleRate);   // takes a moment the first time

// Plain random numbers, the same sequence as the JavaScript engine
struct Random {
  uint32_t seed = 12345;
  double next() { seed = seed * 1664525u + 1013904223u; return seed / 4294967296.; }
};

struct Voice;
struct Scratch;

// Everything except shine() belongs to the audio thread. No locks and no memory allocation after the constructor.
class Engine {
public:
  explicit Engine(std::shared_ptr<const Bank> bank);
  ~Engine();

  void noteOn(int key, double velocity);              // velocity 1 to 127, what the keyboard sends; the velocity curve is applied here
  void noteOff(int key);
  void pedal(bool down);
  void silence();                                     // everything fades out within a few hundredths of a second
  void reset();                                       // everything stops at once
  void process(float* left, float* right, int n);

  std::array<std::atomic<float>, kSettings> set;      // see settings.h; may be changed from any thread
  bool clean = false;                                 // tests only: no noise
  int limit = 64;                                     // most notes at once

  // For the picture, from any thread: how loud every pitch and every struck key is right now. It only looks, a slightly stale number does no harm.
  void shine(float bins[kBins], float keys[kKeys]) const;
  int sines() const { return sines_.load(std::memory_order_relaxed); }
  int notes() const { return count_.load(std::memory_order_relaxed); }
  double rate() const { return rate_; }
  float heard() { return studio_.heard(); }           // see effects.h
  float rings() { return studio_.rings(); }
  float peak(int side) { return peak_[side].exchange(0, std::memory_order_relaxed); }   // for the level meters: the highest since the last look

private:
  static constexpr int kVoices = 96;                  // more than the limit, because a note that is cut off still needs a moment to fade

  void block(float* left, float* right, int n);
  double tuned(int tone) const;
  int piano() const { return set[kPiano].load(std::memory_order_relaxed) > .5f; }
  void prepare(Voice& v, int key, double velocity);
  void add(Voice& v, int i, const Sine& s, float gainLeft, float gainRight, double ratio = 1, int lead = 0) const;
  void release(Voice& v);
  void damp(Voice& v, double amount);
  void hush(Voice& v);
  void tidy(Voice& v);
  double damper(int tone) const;
  void noiseLevels(const Voice& v, double t, float out[2 * kNoiseBands]) const;
  int oldest(bool any) const;
  void remove(int i);
  Voice& at(int i) const { return *active_[i].load(std::memory_order_relaxed); }

  std::shared_ptr<const Bank> bank_;
  double rate_;
  int lead_;
  Random random_;
  Studio studio_;
  std::unique_ptr<Voice[]> pool_;
  std::unique_ptr<Scratch> scratch_;
  std::array<Voice*, kVoices> free_;
  int freeCount_ = 0;
  std::array<std::atomic<Voice*>, kVoices> active_ {};
  std::atomic<int> count_ {0}, sines_ {0};
  std::atomic<float> peak_[2] {};
  bool pedal_ = false;

  float ease_[4098];                                  // the first quarter of a sine, squared
  float roomGain_ = 0;
  int airAt_ = 0;

  struct Limiter {
    float gain[kLatency], left[kLatency], right[kLatency];
    float low; double sum; int at, hold; bool ready = false;
  } limiter_;
  float rest_[2][kBlock];                             // samples worked out ahead, when the host asks for a number that is not a multiple of eight
  int restAt_ = 0, restCount_ = 0;
};

extern const unsigned char *const kNumbers0, *const kNumbers1, *const kNumbers2;   // the files in data/, built into the program, in the order of CMakeLists.txt

}  // namespace sinegrand
