// A small Audio Unit host for the Mac, to test the plug-in without a DAW. Build the target "au", see ../README.md. The plug-in has to be in ~/Library/Audio/Plug-Ins/Components.
//   au                 checks the sound, both pianos, the pedal and a saved project
//   au <picture.png>   also opens the window twice, checks that it and the plug-in hear each other, and saves a picture of it
#import <AudioToolbox/AudioToolbox.h>
#import <Cocoa/Cocoa.h>
#import <AudioUnit/AudioUnit.h>
#import <AudioUnit/AUCocoaUIView.h>
#import <WebKit/WebKit.h>

#include "../settings.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

namespace sg = sinegrand;
static int failed = 0;
static void check(bool ok, const std::string& what) { printf("%s  %s\n", ok ? "pass" : "FAIL", what.c_str()); fflush(stdout); failed += !ok; }
static double db(double x) { return 20 * std::log10(std::max(1e-12, x)); }
static std::string text(const char* form, double a = 0, double b = 0, double c = 0) { char t[300]; snprintf(t, sizeof t, form, a, b, c); return t; }

struct Plug {
  static constexpr int kBlock = 512; static constexpr double kRate = 48000;
  AudioUnit unit = nullptr; double at = 0; std::vector<float> left, right;      // left, right: everything it has played so far

  Plug() {
    AudioComponentDescription want {'aumu', 'SnGd', 'SiGr', 0, 0}; AudioComponent found = AudioComponentFindNext(nullptr, &want);
    if (!found) { puts("the Audio Unit is not installed, or macOS has not noticed it yet"); exit(1); }
    if (OSStatus e = AudioComponentInstanceNew(found, &unit)) { printf("the Audio Unit does not start (%d)\n", (int) e); exit(1); }
    AudioStreamBasicDescription f {}; f.mSampleRate = kRate; f.mFormatID = kAudioFormatLinearPCM; f.mFormatFlags = kAudioFormatFlagsNativeFloatPacked | kAudioFormatFlagIsNonInterleaved; f.mBytesPerPacket = f.mBytesPerFrame = 4; f.mFramesPerPacket = 1; f.mChannelsPerFrame = 2; f.mBitsPerChannel = 32;
    UInt32 most = kBlock; AudioUnitSetProperty(unit, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, 0, &f, sizeof f); AudioUnitSetProperty(unit, kAudioUnitProperty_MaximumFramesPerSlice, kAudioUnitScope_Global, 0, &most, sizeof most);
    if (OSStatus e = AudioUnitInitialize(unit)) { printf("the Audio Unit does not get ready (%d)\n", (int) e); exit(1); }
    set(sg::kFlip, 0);                                       // a new plug-in starts with the pedal this computer remembers
  }
  ~Plug() { AudioUnitUninitialize(unit); AudioComponentInstanceDispose(unit); }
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

static void sound() {
  { Plug p; Float64 late = 0; UInt32 n = sizeof late; AudioUnitGetProperty(p.unit, kAudioUnitProperty_Latency, kAudioUnitScope_Global, 0, &late, &n); check(std::lround(late * Plug::kRate) == 64, text("reports %.0f samples of delay", late * Plug::kRate)); }
  std::vector<float> take[2]; for (int piano : {0, 1}) { Plug p; p.bare(); p.set(sg::kPiano, piano); for (int k : {48, 55, 64, 71}) p.note(k, 90); p.seconds(1); const double l = p.loud(1); take[piano] = p.left; check(l > .02 && l <= 1, std::string(sg::kPianos[piano]) + text(" plays a chord (loudest %.0f dB)", db(l))); }
  check(apart(take[0], take[1]) > -30, text("the two pianos differ (%.0f dB)", apart(take[0], take[1])));
  { Plug p; p.bare(); p.note(60, 90); p.pedal(true); p.seconds(.3); p.note(60, 0); p.seconds(.7); const double held = p.loud(.1); p.pedal(false); p.seconds(1); const double gone = p.loud(.1); check(db(held) > -40 && db(gone) < -70, text("the pedal holds the note (%.0f dB), letting go stops it (%.0f dB)", db(held), db(gone))); }
  { Plug p; p.bare(); bool fine = true; for (int b = 0; b < 400; b++) { if (b % 10 == 0) { p.set(sg::kPiano, b / 10 % 2); p.note(36 + b / 10 * 5 % 48, 100); } p.run(); } fine = p.loud(100) <= 1; check(fine, "forty changes of piano while notes sound"); }
  {                                                        // as in a DAW: a chord is held, the project is saved, closed and opened again
    CFPropertyListRef project; std::vector<double> was; double l1;
    { Plug p; for (int i = 0; i < sg::kSettings; i++) { const auto& s = sg::kList[i]; if (i != sg::kUnused) p.set(i, i == sg::kPiano || i == sg::kRoom ? 0 : i == sg::kExact || i == sg::kFlip ? 1 : i == sg::kSpace ? 4 : s.low + (s.high - s.low) * (.2 + .02 * i)); } p.set(sg::kFlip, 0); p.pedal(true); for (int k : {48, 60, 67}) p.note(k, 100); p.seconds(.5); l1 = p.loud(.4); for (int i = 0; i < sg::kSettings; i++) was.push_back(p.get(i)); project = p.saved(); }
    Plug q; const bool read = project && q.open(project); if (project) CFRelease(project); int back = 0; for (int i = 0; i < sg::kSettings; i++) { const bool same = std::abs(q.get(i) - was[i]) < 1e-4 * std::max(1., std::abs(was[i])); back += same; if (!same) printf("      %s was %g and is %g\n", sg::kList[i].name, was[i], q.get(i)); }
    check(read && back == sg::kSettings && q.get(sg::kPiano) == 0, text("a project saved while a chord is held opens with all %.0f settings", back)); q.pedal(true); for (int k : {48, 60, 67}) q.note(k, 100); q.seconds(.5); check(std::abs(db(q.loud(.4) / l1)) < 1.5, text("and it sounds the same (%.1f dB apart)", db(q.loud(.4) / l1)));
  }
}

// ---- window
static void wait(double s, Plug* p = nullptr) {             // the window needs the main thread; the sound goes on meanwhile
  NSDate* end = [NSDate dateWithTimeIntervalSinceNow:s];
  while (end.timeIntervalSinceNow > 0) { if (p) { p->run(); if (p->left.size() > 10 * 48000) { p->left.clear(); p->right.clear(); } } [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:.01]]; NSEvent* e; while ((e = [NSApp nextEventMatchingMask:NSEventMaskAny untilDate:nil inMode:NSDefaultRunLoopMode dequeue:YES])) [NSApp sendEvent:e]; }
}
static WKWebView* pageIn(NSView* v) { if ([v isKindOfClass:WKWebView.class]) return (WKWebView*) v; for (NSView* s in v.subviews) if (WKWebView* w = pageIn(s)) return w; return nil; }
static std::string ask(WKWebView* w, NSString* what, Plug& p) {
  __block bool done = false; __block NSString* got = nil; [w evaluateJavaScript:[NSString stringWithFormat:@"String(%@)", what] completionHandler:^(id r, NSError* e) { got = e ? [@"error: " stringByAppendingString:e.userInfo[@"WKJavaScriptExceptionMessage"] ?: e.localizedDescription] : [r description]; done = true; }];
  for (int i = 0; i < 500 && !done; i++) wait(.01, &p); return done ? (got ?: @"").UTF8String : "no answer";
}
static NSView* viewOf(AudioUnit unit) {                     // the way every DAW does it
  UInt32 n = 0; if (AudioUnitGetPropertyInfo(unit, kAudioUnitProperty_CocoaUI, kAudioUnitScope_Global, 0, &n, nullptr) || n < sizeof(AudioUnitCocoaViewInfo)) return nil;
  AudioUnitCocoaViewInfo info {}; n = sizeof info; if (AudioUnitGetProperty(unit, kAudioUnitProperty_CocoaUI, kAudioUnitScope_Global, 0, &info, &n)) return nil;
  NSBundle* bundle = [NSBundle bundleWithURL:(__bridge_transfer NSURL*) info.mCocoaAUViewBundleLocation]; Class maker = [bundle classNamed:(__bridge_transfer NSString*) info.mCocoaAUViewClass[0]];
  return [(id<AUCocoaUIBase>) [[maker alloc] init] uiViewForAudioUnit:unit withSize:NSMakeSize(1200, 680)];
}

static void window(const char* picture) {
  [NSApplication sharedApplication]; [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory]; [NSApp finishLaunching];
  Plug p;
  for (int time = 0; time < 2; time++) {
    NSView* view = viewOf(p.unit); check(view != nil, time ? "the window opens a second time" : "the window opens"); if (!view) return;
    printf("      %.0f x %.0f\n", view.frame.size.width, view.frame.size.height);
    NSWindow* w = [[NSWindow alloc] initWithContentRect:NSMakeRect(40, 40, view.frame.size.width, view.frame.size.height) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO]; w.releasedWhenClosed = NO; [w.contentView addSubview:view]; [w orderFrontRegardless];
    WKWebView* page = pageIn(view); check(page != nil, "the page is in it"); if (!page) return;
    std::string ready; for (int i = 0; i < 40 && ready != "true"; i++) { wait(.25, &p); ready = ask(page, @"document.readyState==='complete' && typeof piano==='object' && !!document.querySelector('#dials .dial')", p); } check(ready == "true", "the page is ready (" + ready + ")"); if (ready != "true") return;
    printf("      %s\n      WebGL2: %s, screen enlarged %s times\n", ask(page, @"navigator.userAgent", p).c_str(), ask(page, @"!!document.createElement('canvas').getContext('webgl2')", p).c_str(), ask(page, @"devicePixelRatio", p).c_str());
    ask(page, @"(globalThis.wrong=[], addEventListener('error',e=>wrong.push(e.message)), addEventListener('unhandledrejection',e=>wrong.push(e.reason)))", p);
    p.set(sg::kVolume, 35); wait(.6, &p); const std::string shown = ask(page, @"document.getElementById('vol').value", p); check(std::abs(atof(shown.c_str()) - 35) < 1, "a setting changed in the DAW moves the knob in the window (" + shown + ")");
    ask(page, @"(()=>{const e=document.getElementById('vol');e.value=80;for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}))})()", p); wait(.6, &p); check(std::abs(p.get(sg::kVolume) - 80) < 1, text("a knob turned in the window reaches the DAW (%.0f)", p.get(sg::kVolume)));
    for (int k : {48, 55, 64, 71}) p.note(k, 95); wait(.5, &p); const std::string lit = ask(page, @"document.querySelectorAll('#keys .d').length+' keys, '+(piano.stat?piano.stat.m:0)+' notes'", p); check(lit == "4 keys, 4 notes", "the window shows what is played (" + lit + ")");
    if (picture && !time) {
      __block bool done = false; [page takeSnapshotWithConfiguration:nil completionHandler:^(NSImage* image, NSError* e) { if (image) { NSBitmapImageRep* bits = [[NSBitmapImageRep alloc] initWithData:image.TIFFRepresentation]; [[bits representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:@(picture) atomically:YES]; } else printf("      no picture: %s\n", e.localizedDescription.UTF8String); done = true; }]; for (int i = 0; i < 500 && !done; i++) wait(.01, &p);
    }
    for (int k : {48, 55, 64, 71}) p.note(k, 0); wait(1.5, &p); const double before = p.loud(.1); ask(page, @"(piano.on(60,100),0)", p); wait(.4, &p); const double click = p.loud(.3); ask(page, @"(piano.off(60),0)", p); wait(.3, &p); check(click > .01 && click > 3 * before, text("a key played in the window sounds (%.0f dB, %.0f dB before)", db(click), db(before)));
    [w makeFirstResponder:page]; const bool had = [w.firstResponder isKindOfClass:NSView.class]; ask(page, @"(dispatchEvent(new Event('pointerup')),0)", p); wait(.4, &p); check(had && ![w.firstResponder isKindOfClass:NSView.class], "after a click the DAW has the keyboard back");
    const std::string wrong = ask(page, @"wrong.join(' | ')", p); check(wrong.empty(), "no errors in the page " + wrong);
    page = nil; [view removeFromSuperview]; view = nil; [w close]; w = nil; wait(.5, &p);
  }
  p.note(60, 90); p.seconds(.3); check(p.loud(.2) > .01, "it still plays after the window has been closed");
}

int main(int argc, char** argv) {
  @autoreleasepool { sound(); if (argc > 1) window(argv[1]); printf("\nfailed: %d\n", failed); }
  return failed ? 1 : 0;
}
