// A small Audio Unit host for the Mac, to test the plug-in without a DAW. Build the target "au", see ../README.md. The plug-in has to be in ~/Library/Audio/Plug-Ins/Components.
//   au                 checks the sound, both pianos, the pedal and a saved project
//   au <picture.png>   also opens the window, again and again and in the wrong order, checks that it and the plug-in hear each other, and saves a picture of it
#import <AudioToolbox/AudioToolbox.h>
#import <AudioUnit/AudioUnit.h>
#import <AudioUnit/AUCocoaUIView.h>

#include "mac.h"
#include "../settings.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <string>
#include <thread>
#include <vector>

namespace sg = sinegrand;
static int failed = 0;
static void check(bool ok, const std::string& what) { printf("%s  %s\n", ok ? "pass" : "FAIL", what.c_str()); fflush(stdout); failed += !ok; }
static double db(double x) { return 20 * std::log10(std::max(1e-12, x)); }
static std::string text(const char* form, double a = 0, double b = 0, double c = 0) { char t[300]; snprintf(t, sizeof t, form, a, b, c); return t; }

struct Plug {
  static constexpr int kBlock = 512; double kRate;
  AudioUnit unit = nullptr; double at = 0; std::vector<float> left, right;      // left, right: everything it has played so far

  explicit Plug(double rate = 48000, bool sizeFirst = false) : kRate(rate) {   // sizeFirst: a DAW may tell the size of a block before it tells the rate
    AudioComponentDescription want {'aumu', 'SnGd', 'SiGr', 0, 0}; AudioComponent found = AudioComponentFindNext(nullptr, &want);
    if (!found) { puts("the Audio Unit is not installed, or macOS has not noticed it yet"); exit(1); }
    if (OSStatus e = AudioComponentInstanceNew(found, &unit)) { printf("the Audio Unit does not start (%d)\n", (int) e); exit(1); }
    UInt32 most = kBlock; const auto size = [&] { AudioUnitSetProperty(unit, kAudioUnitProperty_MaximumFramesPerSlice, kAudioUnitScope_Global, 0, &most, sizeof most); };
    if (sizeFirst) size(); setRate(rate); if (!sizeFirst) size();
    if (OSStatus e = AudioUnitInitialize(unit)) { printf("the Audio Unit does not get ready (%d)\n", (int) e); exit(1); }
    set(sg::kFlip, 0);                                       // a new plug-in starts with the pedal this computer remembers
  }
  ~Plug() { gone(); }
  void gone() { if (unit) { AudioUnitUninitialize(unit); AudioComponentInstanceDispose(unit); unit = nullptr; } }
  void setRate(double rate) {
    kRate = rate; AudioStreamBasicDescription f {}; f.mSampleRate = rate; f.mFormatID = kAudioFormatLinearPCM; f.mFormatFlags = kAudioFormatFlagsNativeFloatPacked | kAudioFormatFlagIsNonInterleaved; f.mBytesPerPacket = f.mBytesPerFrame = 4; f.mFramesPerPacket = 1; f.mChannelsPerFrame = 2; f.mBitsPerChannel = 32;
    if (OSStatus e = AudioUnitSetProperty(unit, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, 0, &f, sizeof f)) printf("the Audio Unit does not take %.0f Hz (%d)\n", rate, (int) e);
  }
  void set(int i, double v) { AudioUnitSetParameter(unit, i, kAudioUnitScope_Global, 0, (float) v, 0); }
  double get(int i) const { float v = -1; AudioUnitGetParameter(unit, i, kAudioUnitScope_Global, 0, &v); return v; }
  void note(int key, int velocity) { MusicDeviceMIDIEvent(unit, velocity ? 0x90 : 0x80, key, velocity, 0); }
  void pedal(bool down) { MusicDeviceMIDIEvent(unit, 0xB0, 64, down ? 127 : 0, 0); }
  void bare() { for (int i : {(int) sg::kRoom, (int) sg::kReverb, (int) sg::kResonance, (int) sg::kVariation}) set(i, 0); }
  void run() {
    float l[kBlock], r[kBlock]; struct { AudioBufferList list; AudioBuffer second; } out; out.list.mNumberBuffers = 2; out.list.mBuffers[0] = {1, sizeof l, l}; out.list.mBuffers[1] = {1, sizeof r, r};
    AudioTimeStamp t {}; t.mSampleTime = at; t.mFlags = kAudioTimeStampSampleTimeValid; AudioUnitRenderActionFlags flags = 0; if (OSStatus e = AudioUnitRender(unit, &flags, &t, 0, kBlock, &out.list)) { printf("the Audio Unit does not play (%d)\n", (int) e); exit(1); }
    const float *a = (const float*) out.list.mBuffers[0].mData, *b = (const float*) out.list.mBuffers[1].mData; left.insert(left.end(), a, a + kBlock); right.insert(right.end(), b, b + kBlock); at += kBlock;
  }
  void seconds(double s) { for (int n = (int) std::ceil(s * kRate / kBlock); n > 0; n--) run(); }
  double loud(double back) const { double m = 0; for (size_t i = left.size() - std::min(left.size(), (size_t) (back * kRate)); i < left.size(); i++) m = std::isfinite(left[i]) && std::isfinite(right[i]) ? std::max({m, (double) std::abs(left[i]), (double) std::abs(right[i])}) : 1e9; return m; }   // in the last seconds
  CFPropertyListRef saved() const { CFPropertyListRef p = nullptr; UInt32 n = sizeof p; AudioUnitGetProperty(unit, kAudioUnitProperty_ClassInfo, kAudioUnitScope_Global, 0, &p, &n); return p; }
  bool open(CFPropertyListRef p) { return AudioUnitSetProperty(unit, kAudioUnitProperty_ClassInfo, kAudioUnitScope_Global, 0, &p, sizeof p) == noErr; }
};

static double apart(const std::vector<float>& a, const std::vector<float>& b) { double d = 0, top = 1e-9; for (size_t i = 0; i < std::min(a.size(), b.size()); i++) { d = std::max(d, (double) std::abs(a[i] - b[i])); top = std::max(top, (double) std::abs(a[i])); } return db(d / top); }

static double cents(const Plug& p, double hertz) {         // how far the note that sounds is from this pitch
  double best = 0, at = 0; const int n = (int) (p.kRate / 2), a = (int) p.left.size() - n;
  for (double c = -300; c <= 300; c += 1) { const double w = 6.283185307179586 * hertz * std::pow(2., c / 1200) / p.kRate; double re = 0, im = 0; for (int i = 0; i < n; i += 2) { const double h = .5 - .5 * std::cos(6.283185307179586 * i / n); re += h * p.left[a + i] * std::cos(w * i); im += h * p.left[a + i] * std::sin(w * i); } if (re * re + im * im > best) { best = re * re + im * im; at = c; } }
  return at;
}

static void sound() {
  for (bool sizeFirst : {false, true}) for (double rate : {44100., 48000., 96000.}) { Plug p(rate, sizeFirst); p.bare(); p.set(sg::kExact, 1); p.note(69, 90); p.seconds(.7); const double c = cents(p, 440); check(p.loud(.5) > .01 && std::abs(c) < 8, text("%.0f Hz, ", rate) + (sizeFirst ? "told after" : "told before") + text(" the size of a block: A4 is in tune (%+.0f cents)", c)); }
  { Plug p(48000); AudioUnitUninitialize(p.unit); p.left.clear(); p.right.clear(); p.setRate(44100); AudioUnitInitialize(p.unit); p.bare(); p.set(sg::kExact, 1); p.note(69, 90); p.seconds(.7); const double c = cents(p, 440); check(p.loud(.5) > .01 && std::abs(c) < 8, text("the project changes from 48000 to 44100 Hz: A4 is in tune (%+.0f cents)", c)); }
  {                                                        // a DAW may ask for silence from one thread while another one is playing
    Plug p; p.set(sg::kRoom, 0); std::atomic<bool> done {false}; std::thread other([&] { while (!done) { AudioUnitReset(p.unit, kAudioUnitScope_Global, 0); std::this_thread::sleep_for(std::chrono::microseconds(300)); } });
    for (int b = 0; b < 3000; b++) { if (b % 3 == 0) for (int k = 0; k < 4; k++) p.note(30 + (b * 7 + k * 11) % 70, 100); p.run(); } done = true; other.join(); const bool fine = p.loud(100) <= 1; p.seconds(.1); AudioUnitReset(p.unit, kAudioUnitScope_Global, 0); p.seconds(.2); check(fine && p.loud(.1) < 1e-3, text("asked for silence again and again while it plays (%.0f dB afterwards)", db(p.loud(.1))));
  }
  { Plug p; Float64 late = 0; UInt32 n = sizeof late; AudioUnitGetProperty(p.unit, kAudioUnitProperty_Latency, kAudioUnitScope_Global, 0, &late, &n); check(std::lround(late * p.kRate) == 64, text("reports %.0f samples of delay", late * p.kRate)); }
  std::vector<float> take[2]; for (int piano : {0, 1}) { Plug p; p.bare(); p.set(sg::kPiano, piano); for (int k : {48, 55, 64, 71}) p.note(k, 90); p.seconds(1); const double l = p.loud(1); take[piano] = p.left; check(l > .02 && l <= 1, std::string(sg::kPianos[piano]) + text(" plays a chord (loudest %.0f dB)", db(l))); }
  check(apart(take[0], take[1]) > -30, text("the two pianos differ (%.0f dB)", apart(take[0], take[1])));
  { Plug p; p.bare(); p.note(60, 90); p.pedal(true); p.seconds(.3); p.note(60, 0); p.seconds(.7); const double held = p.loud(.1); p.pedal(false); p.seconds(1); const double gone = p.loud(.1); check(db(held) > -40 && db(gone) < -70, text("the pedal holds the note (%.0f dB), letting go stops it (%.0f dB)", db(held), db(gone))); }
  { Plug p; p.bare(); bool fine = true; for (int b = 0; b < 400; b++) { if (b % 10 == 0) { p.set(sg::kPiano, b / 10 % 2); p.note(36 + b / 10 * 5 % 48, 100); } p.run(); } fine = p.loud(100) <= 1; check(fine, "forty changes of piano while notes sound"); }
  {                                                        // as in a DAW: a chord is held, the project is saved, closed and opened again
    CFPropertyListRef project; std::vector<double> was; double l1;
    { Plug p; for (int i = 0; i < sg::kSettings; i++) { const auto& s = sg::kList[i]; if (i != sg::kUnused) p.set(i, i == sg::kPiano || i == sg::kRoom ? 0 : i == sg::kExact || i == sg::kFlip ? 1 : i == sg::kSpace ? 4 : s.low + (s.high - s.low) * (.2 + .02 * i)); } p.set(sg::kFlip, 0); p.pedal(true); for (int k : {48, 60, 67}) p.note(k, 100); p.seconds(.5); l1 = p.loud(.4); for (int i = 0; i < sg::kSettings; i++) was.push_back(p.get(i)); project = p.saved(); }
    Plug q; const bool read = project && q.open(project); if (project) CFRelease(project); int back = 0; for (int i = 0; i < sg::kSettings; i++) { const bool same = std::abs(q.get(i) - was[i]) < 1e-4 * std::max(1., std::abs(was[i])); back += same; if (!same) printf("      %s was %g and is %g\n", sg::kList[i].name, was[i], q.get(i)); }
    check(read && back == sg::kSettings && q.get(sg::kPiano) == 0, text("a project saved while a chord is held opens with all %.0f settings", back)); q.pedal(true); for (int k : {48, 60, 67}) q.note(k, 100); q.seconds(.5); check(std::abs(db(q.loud(.4) / l1)) < 1.5, text("and it sounds the same (%.1f dB apart)", db(q.loud(.4) / l1)));
    CFPropertyListRef named = q.saved(); CFMutableDictionaryRef longer = CFDictionaryCreateMutableCopy(nullptr, 0, (CFDictionaryRef) named); CFDictionarySetValue(longer, CFSTR(kAUPresetNameKey), CFSTR("安靜的夜晚安靜的夜晚安靜的夜晚安靜的夜晚安靜的夜晚安靜的夜晚安靜的夜晚安靜的夜晚安靜的夜晚安靜的夜晚安靜的夜晚安靜的夜晚")); q.set(sg::kVolume, 11); check(q.open(longer) && std::abs(q.get(sg::kVolume) - was[sg::kVolume]) < 1e-3, "a preset with a very long name opens"); CFRelease(named); CFRelease(longer);
  }
}

// ---- window
static NSView* viewOf(AudioUnit unit) {                     // the way every DAW does it
  UInt32 n = 0; if (AudioUnitGetPropertyInfo(unit, kAudioUnitProperty_CocoaUI, kAudioUnitScope_Global, 0, &n, nullptr) || n < sizeof(AudioUnitCocoaViewInfo)) return nil;
  AudioUnitCocoaViewInfo info {}; n = sizeof info; if (AudioUnitGetProperty(unit, kAudioUnitProperty_CocoaUI, kAudioUnitScope_Global, 0, &info, &n)) return nil;
  NSBundle* bundle = [NSBundle bundleWithURL:(__bridge_transfer NSURL*) info.mCocoaAUViewBundleLocation]; Class maker = [bundle classNamed:(__bridge_transfer NSString*) info.mCocoaAUViewClass[0]];
  return [(id<AUCocoaUIBase>) [[maker alloc] init] uiViewForAudioUnit:unit withSize:NSMakeSize(1200, 680)];
}

static void window(const char* file) {
  beginProgram(); Plug p; const auto sound = [&] { if (p.unit) p.run(); if (p.left.size() > 480000) { p.left.clear(); p.right.clear(); } };
  for (int time = 0; time < 2; time++) {
    NSView* view = viewOf(p.unit); check(view != nil, time ? "the window opens a second time" : "the window opens"); if (!view) return;
    printf("      %.0f x %.0f\n", view.frame.size.width, view.frame.size.height);
    NSWindow* w = frameFor(view.frame.size.width, view.frame.size.height); [w.contentView addSubview:view];
    WKWebView* page = pageIn(view); check(page != nil, "the page is in it"); if (!page) return;
    const bool up = ready(page, sound); check(up, "the page is ready"); if (!up) return;
    ask(page, @"(globalThis.wrong=[], addEventListener('error',e=>wrong.push(e.message)), addEventListener('unhandledrejection',e=>wrong.push(e.reason)))", sound);
    p.set(sg::kVolume, 35); wait(.6, sound); const std::string shown = ask(page, @"document.getElementById('vol').value", sound); check(std::abs(atof(shown.c_str()) - 35) < 1, "a setting changed in the DAW moves the knob in the window (" + shown + ")");
    ask(page, @"(()=>{const e=document.getElementById('vol');e.value=80;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}))})()", sound); wait(.6, sound); check(std::abs(p.get(sg::kVolume) - 80) < 1, text("a knob turned in the window reaches the DAW (%.0f)", p.get(sg::kVolume)));
    for (int k : {48, 55, 64, 71}) p.note(k, 95); wait(.5, sound); const std::string lit = ask(page, @"document.querySelectorAll('#keys .d').length+' keys, '+(piano.stat?piano.stat.v:0)+' notes'", sound); check(lit == "4 keys, 4 notes", "the window shows what is played (" + lit + ")");
    if (!time) picture(page, file, sound);
    for (int k : {48, 55, 64, 71}) p.note(k, 0); wait(1.5, sound); const double before = p.loud(.1); ask(page, @"(piano.on(60,100),0)", sound); wait(.4, sound); const double click = p.loud(.3); ask(page, @"(piano.off(60),0)", sound); wait(.3, sound); check(click > .01 && click > 3 * before, text("a key played in the window sounds (%.0f dB, %.0f dB before)", db(click), db(before)));
    [w makeFirstResponder:page]; const bool had = [w.firstResponder isKindOfClass:NSView.class]; ask(page, @"(dispatchEvent(new Event('pointerup')),0)", sound); wait(.4, sound); check(had && ![w.firstResponder isKindOfClass:NSView.class], "after a click the DAW has the keyboard back");
    check(![w.contentView performKeyEquivalent:command(@"k", w)] && ![w.contentView performKeyEquivalent:command(@"r", w)], "Command-K and Command-R go to the DAW");
    const std::string wrong = ask(page, @"wrong.join(' | ')", sound); check(wrong.empty(), "no errors in the page " + wrong);
    page = nil; [view removeFromSuperview]; view = nil; [w close]; w = nil; wait(.5, sound);
  }
  p.note(60, 90); p.seconds(.3); check(p.loud(.2) > .01, "it still plays after the window has been closed");
  {                                                        // DAWs are not always tidy: a new view comes before the old one goes, and the plug-in goes before its view
    NSView* first = viewOf(p.unit); NSWindow* a = frameFor(1200, 680); [a.contentView addSubview:first]; wait(1, sound); NSView* second = viewOf(p.unit); NSWindow* b = frameFor(1200, 680); [b.contentView addSubview:second]; wait(.3, sound); [first removeFromSuperview]; first = nil; [a close]; wait(.3, sound);
    WKWebView* page = pageIn(second); check(page && ready(page, sound), "a new window that came before the old one went still works"); page = nil;
    p.gone(); wait(.5, sound); [second removeFromSuperview]; second = nil; [b close]; wait(.5, sound); check(true, "the plug-in deleted while its window is open");
  }
}

int main(int argc, char** argv) {
  @autoreleasepool { sound(); if (argc > 1) window(argv[1]); printf("\nfailed: %d\n", failed); }
  return failed ? 1 : 0;
}
