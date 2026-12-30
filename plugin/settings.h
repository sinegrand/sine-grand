// Every setting. engine/settings.js holds the same list for the browser and the window; tools/build.py stops when the two differ.
// The order is saved in projects: only add at the end.
#pragma once

namespace sinegrand {

enum Set {
  kVolume = 0, kTouch, kRoom, kTone, kReverb, kSpace, kLength, kPredelay, kAir, kLow, kHigh, kRange, kColor, kKnock, kRelease, kResonance, kVariation,
  kBass, kMid, kTreble, kWidth, kComp, kWarmth, kChorus, kLofi, kPitch, kTranspose, kDetune,
  kThreshold, kRatio, kAttack, kRecover, kMakeup, kFlip, kUnused, kExact, kPiano, kMics, kSettings
};

struct Setting { const char *id, *name, *unit; double low, high, normal; };   // name: what a DAW shows
constexpr Setting kList[kSettings] = {
  {"vol", "Volume", "%", 0, 100, 70},
  {"touch", "Velocity curve", "", -50, 50, 0},
  {"room", "Room noise", "", 0, 1, 1},
  {"tone", "Tone", "", -50, 50, 0},
  {"reverb", "Reverb", "%", 0, 100, 18},
  {"space", "Reverb type", "", 0, 5, 2},
  {"length", "Reverb length", "", -50, 50, 0},
  {"predelay", "Reverb pre-delay", "ms", 0, 200, 0},
  {"air", "Reverb brightness", "", -50, 50, 0},
  {"low", "Softest velocity", "", 0, 127, 0},
  {"high", "Loudest velocity", "", 0, 127, 127},
  {"range", "Dynamic range", "%", 0, 200, 100},
  {"color", "Color", "", -50, 50, 0},
  {"knock", "Hammer noise", "%", 0, 200, 100},
  {"release", "Release", "", -50, 50, 0},
  {"resonance", "Pedal resonance", "%", 0, 100, 30},
  {"variation", "Variation", "%", 0, 100, 30},
  {"bass", "Bass", "dB", -12, 12, 0},
  {"mid", "Mid", "dB", -12, 12, 0},
  {"treble", "Treble", "dB", -12, 12, 0},
  {"width", "Stereo width", "%", 0, 200, 100},
  {"comp", "Compressor mix", "%", 0, 100, 0},
  {"warmth", "Warmth", "%", 0, 100, 0},
  {"chorus", "Chorus", "%", 0, 100, 0},
  {"lofi", "Lo-fi", "%", 0, 100, 0},
  {"pitch", "Tuning", "Hz", 415, 466, 440},
  {"transpose", "Transpose", "st", -12, 12, 0},
  {"detune", "Unison detune", "ct", 0, 50, 0},
  {"thresh", "Compressor threshold", "dB", -60, 0, -20},
  {"ratio", "Compressor ratio", ":1", 1, 10, 2},
  {"attack", "Compressor attack", "ms", 1, 100, 15},
  {"recover", "Compressor release", "ms", 30, 1000, 200},
  {"makeup", "Compressor make-up", "dB", 0, 18, 3},
  {"flip", "Pedal reversed", "", 0, 1, 0},
  {"", "Not used", "", 0, 1, 0},                          // an empty place: the numbers after it have to stay what they are in saved projects
  {"exact", "Exact pitch", "", 0, 1, 0},
  {"piano", "Piano", "", 0, 1, 1},
  {"mics", "Microphone distance", "%", 0, 100, 0},
};
constexpr const char* kPianos[2] = {"Salamander", "Concert D"};   // the values of "piano". engine/settings.js holds the same names, and the same strengths
constexpr float kStrengths[2][8] = {{13.5f, 30, 40, 53.5f, 76.5f, 92.5f, 108.5f, 124}, {10, 18, 30, 46, 67, 90, 108, 124}};   // which MIDI velocity each of the eight measured strengths belongs to

// What a setting is worth in a project that was saved with this many of them. Older versions knew fewer: the newer ones start at their normal value, so that the project sounds as it did.
// The piano is the exception: before version 1.1 there was only the first one, a new track starts with the second. Whatever an older version left in the unused place is ignored
constexpr double restored(int i, int saved, double value) {
  if (i == kUnused) return kList[i].normal;
  if (i >= saved) return i == kPiano ? 0 : kList[i].normal;
  return value;
}

// How far every key (A0 to C8) is from its standard pitch, in cents, as a real piano is tuned. "exact" takes it away again. One list for each piano
constexpr float kSharp[2][88] = {{
  -7.4, -7.7, -5.6, -5.1, -5.4, -5.6, -5.9, -6.3, -5.3, -5.5, -5.4, -5.5, -5.2, -5.1, -4.1, -4.2, -4.5, -4.7, -6.2, -6.4, -2.3, -2.1,
  -2.3, -3.6, -3.7, -2.9, 0.0, -0.2, -1.1, -1.0, -0.9, -0.8, -2.0, -1.1, -1.5, 0.4, 0.2, 0.1, 0.5, -0.5, 1.4, 1.6, 1.3, 1.3,
  -1.3, -1.4, -1.6, -1.8, -1.4, -1.7, 2.8, 0.6, 0.1, 1.2, 1.1, 1.1, 1.4, 1.4, 1.3, 2.9, 2.9, 3.2, 3.5, 3.7, 3.2, 2.3,
  3.4, 2.5, 4.5, 4.8, 5.2, 5.6, 6.2, 6.0, 11.2, 9.9, 11.3, 15.7, 13.7, 11.5, 21.8, 29.4, 27.4, 24.9, 25.4, 23.8, 28.0, 25.8}, {
  -3.0, -2.6, -4.1, -4.1, -4.1, -3.6, -3.7, -3.9, -3.8, -4.1, -4.2, -4.4, -4.4, -4.5, -2.5, -2.2, -1.4, -2.4, -2.7, -2.7, -3.3, -3.1,
  -3.6, -1.9, -2.0, -1.9, -2.1, -1.7, -2.0, 0.9, 1.0, 1.6, -0.4, -1.1, -1.3, 1.6, 1.5, 1.3, -1.0, -1.2, -1.2, 1.7, 1.5, 1.3,
  -4.6, -4.6, -0.1, -0.5, -0.5, -0.5, 1.3, 0.9, 0.9, 0.9, 0.9, 0.9, 3.9, 3.9, 3.7, 4.0, 3.9, 3.8, 2.3, 2.3, 2.3, 5.1,
  5.5, 5.8, 7.1, 8.2, 8.9, 9.7, 9.8, 10.5, 12.6, 11.2, 13.3, 22.0, 17.5, 17.4, 25.9, 24.1, 22.8, 35.9, 34.2, 32.1, 39.0, 40.3}};

}  // namespace sinegrand
