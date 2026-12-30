// A small VST3 host, to test the plug-in without a DAW. Build the target "host", see ../README.md.
//   host <SineGrand.vst3>                     checks the sound, the timing, the pedal and saved settings
//   host <SineGrand.vst3> window <seconds>    opens the plug-in's window and plays a few chords into it (silent: nothing reaches the speakers). Only on Windows; on a Mac see au.mm
//   host <SineGrand.vst3> window <picture.png>    on Linux: opens the window as a DAW does, checks that it and the plug-in hear each other, clicks in it with the mouse, and saves a picture of it. It wants a screen to itself: xvfb-run -s "-screen 0 1400x900x24"
#include "../engine.h"
#include "../settings.h"

#include "pluginterfaces/gui/iplugview.h"
#include "pluginterfaces/gui/iplugviewcontentscalesupport.h"
#include "pluginterfaces/vst/ivstaudioprocessor.h"
#include "pluginterfaces/vst/ivsteditcontroller.h"
#include "pluginterfaces/vst/ivstevents.h"
#include "pluginterfaces/vst/ivstmidicontrollers.h"
#include "public.sdk/source/common/memorystream.h"
#include "public.sdk/source/vst/hosting/eventlist.h"
#include "public.sdk/source/vst/hosting/hostclasses.h"
#include "public.sdk/source/vst/hosting/module.h"
#include "public.sdk/source/vst/hosting/parameterchanges.h"
#include "public.sdk/source/vst/hosting/plugprovider.h"
#include "public.sdk/source/vst/hosting/processdata.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <functional>
#include <map>
#include <mutex>
#include <string>
#include <thread>
#ifdef _WIN32
#include <windows.h>
#elif defined __linux__
#include <webkit2/webkit2.h>                               // only for the types: nothing of GTK is linked, see Page
#include <gtk/gtkx.h>
#include <X11/Xutil.h>
#include <X11/extensions/XTest.h>
#include <clocale>
#include <dlfcn.h>
#include <poll.h>
#include <set>
#endif

using namespace Steinberg;
using namespace Steinberg::Vst;
namespace sg = sinegrand;

static int failed = 0;
static void check(bool ok, const std::string& what) { printf("%s  %s\n", ok ? "pass" : "FAIL", what.c_str()); fflush(stdout); failed += !ok; }
static double db(double x) { return 20 * std::log10(std::max(1e-12, x)); }

struct Plug {
  std::unique_ptr<PlugProvider> provider; IPtr<IComponent> component; IPtr<IEditController> controller; FUnknownPtr<IAudioProcessor> audio;
  HostProcessData data; EventList events {512}; ParameterChanges changes {256}; ProcessContext context {}; int block = 0;
  std::vector<float> left, right;                          // everything it has played so far

  explicit Plug(VST3::Hosting::Module& module) : audio(nullptr) {
    for (auto& info : module.getFactory().classInfos()) if (info.category() == kVstAudioEffectClass) { provider = std::make_unique<PlugProvider>(module.getFactory(), info, true); break; }
    if (!provider || !provider->initialize()) { puts("the plug-in does not start"); exit(1); }
    component = provider->getComponentPtr(); controller = provider->getControllerPtr(); audio = FUnknownPtr<IAudioProcessor>(component);
  }
  ~Plug() { stop(); }
  void start(double rate, int samples, bool asFound = false) {
    block = samples; ProcessSetup setup {kRealtime, kSample32, samples, rate}; if (audio->setupProcessing(setup) != kResultOk) puts("setupProcessing refused");
    component->activateBus(kAudio, kOutput, 0, true); component->activateBus(kEvent, kInput, 0, true); component->setActive(true); audio->setProcessing(true);
    data.prepare(*component, samples, kSample32); data.inputEvents = &events; data.inputParameterChanges = &changes; context.sampleRate = rate; data.processContext = &context;
    if (!asFound) set(sg::kFlip, 0);                        // a new plug-in starts with the pedal this computer remembers
  }
  void stop() { if (block) { audio->setProcessing(false); component->setActive(false); block = 0; } }
  void note(int key, int velocity, int offset = 0, int channel = 0) {
    Event e {}; e.sampleOffset = offset;
    if (velocity) { e.type = Event::kNoteOnEvent; e.noteOn = {(int16) channel, (int16) key, 0, velocity / 127.f, 0, -1}; } else { e.type = Event::kNoteOffEvent; e.noteOff = {(int16) channel, (int16) key, 0, -1, 0}; }
    events.addEvent(e);
  }
  void set(ParamID id, double value, int offset = 0) { int32 i; if (auto* q = changes.addParameterData(id, i)) q->addPoint(offset, value, i); controller->setParamNormalized(id, value); }
  void pedal(bool down, int channel = 0) { FUnknownPtr<IMidiMapping> map(controller); ParamID id; if (map && map->getMidiControllerAssignment(0, (int16) channel, kCtrlSustainOnOff, id) == kResultTrue) set(id, down ? 1 : 0); else puts("no pedal on this channel"); }
  double run(int samples) {                                // returns the time it took, ms
    data.numSamples = samples; const auto t = std::chrono::steady_clock::now(); audio->process(data); const double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t).count();
    left.insert(left.end(), data.outputs[0].channelBuffers32[0], data.outputs[0].channelBuffers32[0] + samples); right.insert(right.end(), data.outputs[0].channelBuffers32[1], data.outputs[0].channelBuffers32[1] + samples);
    events.clear(); changes.clearQueue(); return ms;
  }
  void seconds(double s) { for (int n = (int) (s * context.sampleRate); n > 0; n -= block) run(std::min(block, n)); }
  double loud(double from, double to) const { double m = 0; for (size_t i = (size_t) (from * context.sampleRate); i < std::min(left.size(), (size_t) (to * context.sampleRate)); i++) m = std::max({m, (double) std::abs(left[i]), (double) std::abs(right[i])}); return m; }
};

static double apart(const std::vector<float>& a, const std::vector<float>& b) { double d = a.size() == b.size() ? 0 : 1, top = 1e-9; for (size_t i = 0; i < std::min(a.size(), b.size()); i++) { d = std::max(d, (double) std::abs(a[i] - b[i])); top = std::max(top, (double) std::abs(a[i])); } return db(d / top); }

static void sound(VST3::Hosting::Module& module) {
  {
    Plug p(module); check(p.audio->getLatencySamples() == sg::kLatency, "reports the 64 samples of delay"); p.start(48000, 512);
    std::map<std::string, ParamID> found; int hidden = 0;
    for (int32 i = 0; i < p.controller->getParameterCount(); i++) { ParameterInfo info; p.controller->getParameterInfo(i, info); std::string name; for (int c = 0; info.title[c]; c++) name += (char) info.title[c]; if (info.flags & ParameterInfo::kCanAutomate) found[name] = info.id; else hidden++; }
    std::string names; for (auto& [n, id] : found) names += n + ", "; bool all = true; for (int i = 0; i < sg::kSettings; i++) all = all && (i == sg::kUnused ? !found.count(sg::kList[i].name) : found.count(sg::kList[i].name) && found[sg::kList[i].name] == (ParamID) i); check(all && found.size() <= sg::kSettings, "settings a DAW can automate: " + names + std::to_string(hidden) + " more are MIDI controllers");
  }
  for (double rate : {44100., 48000., 96000.}) {           // the same notes straight into the engine must give the same samples, also when a note starts in the middle of a block
    Plug p(module); p.start(rate, 512); sg::Engine e(sg::bankFor(rate)); std::vector<float> l(512 * 200), r(l.size()); int at = 0; auto go = [&](int n) { e.process(l.data() + at, r.data() + at, n); at += n; };
    p.note(60, 76, 0); p.note(64, 90, 300); p.run(512); e.noteOn(60, 76); go(128); go(128); go(44); e.noteOn(64, 90); go(128); go(84);
    p.note(60, 0, 100); p.run(512); go(100); e.noteOff(60); go(128); go(128); go(128); go(28);
    for (int b = 2; b < 200; b++) { p.run(512); for (int i = 0; i < 4; i++) go(128); }
    const double d = std::max(apart(l, p.left), apart(r, p.right)); char text[120]; snprintf(text, sizeof text, "%.0f Hz: the plug-in plays what the engine plays (difference %.0f dB, loudest %.2f)", rate, d, p.loud(0, 9)); check(d < -120 && p.loud(0, 9) > .05, text);
  }
  {
    std::vector<float> first; bool same = true; double worst = -999;
    for (int size : {512, 1, 37, 2048}) { Plug p(module); p.start(44100, size); p.set(2, 0); p.note(48, 100); p.seconds(.8); if (first.empty()) first = p.left; else { const double d = apart(first, p.left); worst = std::max(worst, d); same = same && d < -60; } }
    char text[100]; snprintf(text, sizeof text, "buffer of 1, 37, 512 or 2048 samples: same sound (difference %.0f dB)", worst); check(same, text);
  }
  for (int channel : {0, 4}) {
    Plug p(module); p.start(44100, 256); p.set(sg::kRoom, 0); p.set(sg::kReverb, 0); p.set(sg::kResonance, 0); p.note(60, 90, 0, channel); p.pedal(true, channel); p.seconds(.3); p.note(60, 0, 0, channel); p.seconds(.7); const double held = p.loud(.9, 1); p.pedal(false, channel); p.seconds(1); const double gone = p.loud(1.8, 2);
    char text[120]; snprintf(text, sizeof text, "channel %d: the pedal holds the note (%.0f dB), letting go stops it (%.0f dB)", channel + 1, db(held), db(gone)); check(db(held) > -40 && db(gone) < -70, text);
  }
  {                                                        // a key is held without a sound, the one an octave above struck and let go: nothing of it may stay behind, whatever stands in the unused place
    double left[2]; for (int full : {0, 1}) { Plug p(module); p.start(44100, 256); p.set(sg::kRoom, 0); p.set(sg::kReverb, 0); p.set(sg::kResonance, 0); p.set(sg::kVariation, 0); p.set(sg::kUnused, full); p.note(60, 1); p.seconds(1); p.note(72, 110); p.seconds(.3); p.note(72, 0); p.seconds(1); left[full] = p.loud(1.9, 2.1); }
    char text[160]; snprintf(text, sizeof text, "a held key keeps nothing of a short note an octave above (%.0f dB, %.0f dB with a value in the unused place)", db(left[0]), db(left[1])); check(db(left[0]) < -53 && std::abs(db(left[0]) - db(left[1])) < .1, text);
  }
  {                                                        // "exact" moves a key by just as much as the list says, with everything that belongs to its pitch
    const auto pitch = [](const std::vector<float>& x, int key, double from) { double best = 0, at = 0; const int a = (int) (from * 44100), n = (int) (key < 60 ? 44100 * 1.5 : 44100 * .5); const double f0 = 440 * std::pow(2., (key - 69) / 12.); for (double c = -60; c <= 60; c += .25) { const double w = 6.283185307179586 * f0 * std::pow(2., c / 1200) / 44100; double re = 0, im = 0; for (int i = 0; i < n; i += 2) { const double h = .5 - .5 * std::cos(6.283185307179586 * i / n); re += h * x[a + i] * std::cos(w * i); im += h * x[a + i] * std::sin(w * i); } if (re * re + im * im > best) { best = re * re + im * im; at = c; } } return at; };
    const auto bare = [](Plug& p, int on) { p.start(44100, 256); for (int i : {(int) sg::kRoom, (int) sg::kReverb, (int) sg::kResonance, (int) sg::kVariation}) p.set(i, 0); p.set(sg::kExact, on); };
    double wrong = 0, most = 0; std::string says; for (int key : {45, 57, 69, 81, 90, 96, 107}) { double c[2]; for (int on : {0, 1}) { Plug p(module); bare(p, on); p.note(key, 90); p.seconds(2); c[on] = pitch(p.left, key, .05); } wrong = std::max(wrong, std::abs(c[0] - c[1] - sg::kSharp[1][key - 21])); most = std::max(most, std::abs(c[1])); char t[40]; snprintf(t, sizeof t, " %+.1f>%+.1f", c[0], c[1]); says += t; }
    check(wrong < .6 && most < 12, "exact pitch: A2 A3 A4 A5 F#6 C7 B7 in cents, off and on:" + says);
  }
  {                                                        // two pianos, and microphones that only Concert D was recorded with. Changing them while a note sounds is heard from the next note on, without a click
    const auto take = [&](double piano, double mics) { Plug p(module); p.start(44100, 256); for (int i : {(int) sg::kRoom, (int) sg::kReverb, (int) sg::kResonance, (int) sg::kVariation}) p.set(i, 0); p.set(sg::kPiano, piano); p.set(sg::kMics, mics); p.note(48, 90); p.note(64, 90); p.seconds(1); return p.left; };
    const auto one = take(0, 0), two = take(1, 0), away = take(1, 1), same = take(0, 1); char text[200]; snprintf(text, sizeof text, "the two pianos differ (%.0f dB), so do near and far microphones (%.0f dB); Salamander does not listen to that knob (%.0f dB)", apart(one, two), apart(two, away), apart(one, same)); check(apart(one, two) > -30 && apart(two, away) > -30 && apart(one, same) < -120, text);
    Plug p(module); p.start(44100, 64); bool fine = true; for (int b = 0; b < 2000; b++) { if (b % 40 == 0) { p.set(sg::kPiano, b / 40 % 2); p.set(sg::kMics, (b / 40 * 7 % 11) / 10.); p.note(36 + b / 40 * 5 % 48, 100); } p.run(64); } for (float x : p.left) fine = fine && std::isfinite(x) && std::abs(x) <= 1; check(fine, "fifty changes of piano and microphones while notes sound");
  }
  {                                                        // a pedal that works the wrong way round: 0 is down, 127 is up
    Plug p(module); p.start(44100, 256); p.set(sg::kFlip, 1); p.set(sg::kRoom, 0); p.set(sg::kReverb, 0); p.set(sg::kResonance, 0); double level[3];
    const auto press = [&](int n) { const double t = 2 * n; p.note(60, 90); p.seconds(.3); p.note(60, 0); p.seconds(.7); level[n] = p.loud(t + .9, t + 1); }; const auto rest = [&] { p.note(60, 0); p.seconds(1); };
    press(0); rest(); p.pedal(false); press(1); p.pedal(true); p.seconds(1); const double up = p.loud(3.8, 4); press(2);
    char text[240]; snprintf(text, sizeof text, "reversed pedal: before it has said anything %.0f dB, at 0 it holds (%.0f dB), at 127 it lets go (%.0f and %.0f dB)", db(level[0]), db(level[1]), db(up), db(level[2])); check(db(level[0]) < -70 && db(level[1]) > -40 && db(up) < -70 && db(level[2]) < -70, text);
  }
  {
    Plug p(module); p.start(44100, 256); p.set(sg::kRoom, 0); p.set(sg::kReverb, 0); p.set(sg::kResonance, 0); p.pedal(false); p.set(sg::kFlip, 1); p.note(60, 90); p.seconds(.3); p.note(60, 0); p.seconds(.7); const double held = p.loud(.9, 1); p.set(sg::kFlip, 0); p.seconds(1); const double gone = p.loud(1.8, 2);
    char text[140]; snprintf(text, sizeof text, "turning the pedal round works at once, without moving it (%.0f and %.0f dB)", db(held), db(gone)); check(db(held) > -40 && db(gone) < -70, text);
  }
  {
    Plug p(module); p.start(44100, 256); p.set(0, 0); p.note(60, 100); p.seconds(.5); check(p.loud(.1, .5) < 1e-4, "volume 0 is silent");
    Plug soft(module), hard(module); soft.start(44100, 256); hard.start(44100, 256); soft.set(1, 0); hard.set(1, 1); for (Plug* q : {&soft, &hard}) { q->set(2, 0); q->note(60, 50); q->seconds(.5); }
    char text[100]; snprintf(text, sizeof text, "touch changes how loud a light key press is (%.0f and %.0f dB)", db(soft.loud(0, .5)), db(hard.loud(0, .5))); check(hard.loud(0, .5) > 2 * soft.loud(0, .5), text);
  }
  {
    Plug a(module), b(module); a.start(44100, 256); b.start(44100, 256); for (int i = 0; i < sg::kSettings; i++) a.set(i, i == sg::kRoom || i == sg::kPiano ? 0 : i == sg::kFlip || i == sg::kExact ? 1 : i == sg::kSpace ? .8 : .2 + .02 * i); a.set(0, .35); a.run(256); MemoryStream state; a.component->getState(&state); state.seek(0, IBStream::kIBSeekSet, nullptr);
    const bool read = b.component->setState(&state) == kResultOk; state.seek(0, IBStream::kIBSeekSet, nullptr); b.controller->setComponentState(&state); b.run(256);
    int back = 0; for (int i = 0; i < sg::kSettings; i++) if (i != sg::kUnused) back += std::abs(b.controller->getParamNormalized(i) - a.controller->getParamNormalized(i)) < 1e-6; check(read && back == sg::kSettings - 1 && b.controller->getParamNormalized(sg::kUnused) == 0 && std::abs(b.controller->getParamNormalized(0) - .35) < 1e-6, "a saved project brings all " + std::to_string(back) + " settings back");
    // projects from 0.2.0, 0.3.0 and 1.0.0: the newest settings are missing, the last four bytes are the bypass switch. They knew only Salamander, so that is what they open with
    for (const auto& [version, had] : {std::pair {"0.2.0", 28}, {"0.3.0", 33}, {"1.0.0", 36}}) {
    Plug c(module); c.start(44100, 256); for (int i = had; i < sg::kSettings; i++) c.set(i, i == sg::kFlip ? 1 : .9); c.run(256); int64 size = 0; state.seek(0, IBStream::kIBSeekEnd, &size); MemoryStream old; int32 wrote; std::vector<char> bytes((size_t) size); state.seek(0, IBStream::kIBSeekSet, nullptr); state.read(bytes.data(), (int32) size, &wrote); old.write(bytes.data(), had * 8, &wrote); old.write(bytes.data() + size - 4, 4, &wrote); old.seek(0, IBStream::kIBSeekSet, nullptr);
    const bool opened = c.component->setState(&old) == kResultOk; old.seek(0, IBStream::kIBSeekSet, nullptr); c.controller->setComponentState(&old); c.run(256); int right = 0; for (int i = 0; i < sg::kSettings; i++) { const auto& s = sg::kList[i]; right += std::abs(c.controller->getParamNormalized(i) - (i == sg::kUnused ? 0 : i < had ? a.controller->getParamNormalized(i) : i == sg::kPiano ? 0 : (s.normal - s.low) / (s.high - s.low))) < 1e-6; }
    check(opened && right == sg::kSettings, std::string("a project from ") + version + " opens: what it knows comes back, the newer settings are at their normal value, the piano is Salamander");
    }
    Plug d(module); d.start(44100, 256); d.set(sg::kExact, 1); d.set(sg::kPiano, 0); d.run(256); MemoryStream was; d.component->getState(&was); const double loud = 100; was.seek(sg::kUnused * 8, IBStream::kIBSeekSet, nullptr); int32 put; was.write((void*) &loud, 8, &put); was.seek(0, IBStream::kIBSeekSet, nullptr); Plug e(module); e.start(44100, 256);
    e.component->setState(&was); was.seek(0, IBStream::kIBSeekSet, nullptr); e.controller->setComponentState(&was); e.run(256); check(e.controller->getParamNormalized(sg::kUnused) == 0 && e.controller->getParamNormalized(sg::kExact) == 1 && e.controller->getParamNormalized(sg::kPiano) == 0, "a project that has a value in the unused place opens, and the settings after it stay where they belong");
    a.note(60, 100); b.note(60, 100); a.seconds(.5); b.seconds(.5); check(std::abs(db(a.loud(.1, .6) / b.loud(.1, .6))) < 1, "and it sounds the same");
  }
  {
    Plug p(module); p.start(48000, 64); std::vector<double> ms, chords; p.pedal(true); bool fine = true; double top = 0;
    for (int b = 0; b < 48000 * 8 / 64; b++) { if (b % 190 == 0) for (int k = 0; k < 10; k++) p.note(30 + (b / 190 * 7 + k * 5) % 60, 110); ms.push_back(p.run(64)); if (b % 190 == 0) chords.push_back(ms.back()); }
    for (float x : p.left) { fine = fine && std::isfinite(x); top = std::max(top, (double) std::abs(x)); }
    const bool shared = getenv("SHARED_COMPUTER") != nullptr;   // on a rented machine other programs take their share, so the time says nothing
    std::sort(ms.begin(), ms.end()); std::sort(chords.begin(), chords.end()); char text[230]; snprintf(text, sizeof text, "ten notes at the very same moment, pedal down, 64 samples: usually %.2f ms, in the block of the chord %.2f ms (worst %.2f), of %.2f allowed; loudest %.3f%s", ms[ms.size() / 2], chords[chords.size() / 2], chords.back(), 64 / 48., top, shared ? ". Only told, not judged" : ""); check(fine && top <= 1 && (shared || (ms[ms.size() * 98 / 100] < 64 / 48. && chords[chords.size() / 2] < 64 / 48.)), text);
    Plug hall(module); hall.start(48000, 256); hall.set(sg::kRoom, 0); hall.set(sg::kReverb, 1); hall.set(sg::kSpace, .8); hall.note(60, 110); hall.seconds(.4); hall.note(60, 0); hall.seconds(2.4);
    char t2[120]; snprintf(t2, sizeof t2, "the reverb rings on after the key is up (%.0f dB two seconds later)", db(hall.loud(2.4, 2.7))); check(db(hall.loud(2.4, 2.7)) > -60, t2);
    p.stop(); p.left.clear(); p.right.clear(); p.start(48000, 64); p.seconds(.2); check(p.loud(0, .2) == 0, "stop and start again: silence, no leftovers");
  }
}

#if defined _WIN32 || defined __linux__
// ---- window
struct Handler : IComponentHandler {                       // a knob turned in the window: a DAW writes it down as automation and sends it back with the next block
  std::mutex lock; std::vector<std::pair<ParamID, double>> todo; int turns = 0; double last = 0;
  tresult PLUGIN_API beginEdit(ParamID id) override { turns = 0; printf("DAW: setting %d taken hold of\n", (int) id); fflush(stdout); return kResultOk; }
  tresult PLUGIN_API performEdit(ParamID id, ParamValue v) override { std::lock_guard<std::mutex> l(lock); todo.push_back({id, v}); turns++; last = v; return kResultOk; }
  tresult PLUGIN_API endEdit(ParamID id) override { printf("DAW: setting %d let go after %d changes at %.2f\n", (int) id, turns, last); fflush(stdout); return kResultOk; }
  tresult PLUGIN_API restartComponent(int32) override { return kResultOk; }
  tresult PLUGIN_API queryInterface(const TUID iid, void** obj) override { if (FUnknownPrivate::iidEqual(iid, IComponentHandler::iid) || FUnknownPrivate::iidEqual(iid, FUnknown::iid)) { *obj = this; return kResultOk; } *obj = nullptr; return kNoInterface; }
  uint32 PLUGIN_API addRef() override { return 1; }
  uint32 PLUGIN_API release() override { return 1; }
};
#endif
#ifdef _WIN32
struct Frame : IPlugFrame {
  HWND window; explicit Frame(HWND w) : window(w) {}
  tresult PLUGIN_API resizeView(IPlugView* view, ViewRect* r) override { printf("plug-in asks for %d x %d\n", r->getWidth(), r->getHeight()); fflush(stdout); RECT w {0, 0, r->getWidth(), r->getHeight()}; AdjustWindowRect(&w, WS_OVERLAPPEDWINDOW, FALSE); SetWindowPos(window, nullptr, 0, 0, w.right - w.left, w.bottom - w.top, SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOZORDER); view->onSize(r); return kResultTrue; }
  tresult PLUGIN_API queryInterface(const TUID iid, void** obj) override { if (FUnknownPrivate::iidEqual(iid, IPlugFrame::iid) || FUnknownPrivate::iidEqual(iid, FUnknown::iid)) { *obj = this; return kResultOk; } *obj = nullptr; return kNoInterface; }
  uint32 PLUGIN_API addRef() override { return 1; }
  uint32 PLUGIN_API release() override { return 1; }
};
static IPlugView* shown = nullptr; static int keysSeen = 0;
static LRESULT CALLBACK windowProc(HWND w, UINT m, WPARAM a, LPARAM b) {
  if (m == WM_KEYDOWN) { printf("host got key %d\n", (int) a); fflush(stdout); keysSeen++; }
  if (m == WM_SETFOCUS) { puts("host has the keyboard"); fflush(stdout); }
  if (m == WM_SIZE && shown) { ViewRect r(0, 0, LOWORD(b), HIWORD(b)); ViewRect want = r; shown->checkSizeConstraint(&want); shown->onSize(&r); }
  if (m == WM_DESTROY) PostQuitMessage(0);
  return DefWindowProcW(w, m, a, b);
}
static void window(VST3::Hosting::Module& module, double seconds, int times) {
  WNDCLASSW c {}; c.lpfnWndProc = windowProc; c.hInstance = GetModuleHandleW(nullptr); c.lpszClassName = L"SineGrandTest"; c.hbrBackground = (HBRUSH) GetStockObject(GRAY_BRUSH); RegisterClassW(&c);
  Handler handler; Plug p(module); p.controller->setComponentHandler(&handler); p.start(48000, 480, true); const bool quiet = getenv("QUIET_HOST") != nullptr;   // QUIET_HOST: play nothing, only what is clicked in the window
  std::atomic<bool> done {false}; std::thread audio([&] {      // a pretend sound card: one block every 10 ms
    auto next = std::chrono::steady_clock::now(); for (int b = 0; !done; b++) {
      { std::lock_guard<std::mutex> l(handler.lock); for (auto& [id, v] : handler.todo) { int32 i; if (auto* q = p.changes.addParameterData(id, i)) q->addPoint(0, v, i); } handler.todo.clear(); }
      if (!quiet) { if (b % 300 == 20) for (int k : {48, 55, 64, 71}) p.note(k, 90);
      if (b % 300 == 170) for (int k : {48, 55, 64, 71}) p.note(k, 0);
      if (b % 300 == 60) p.pedal(true); if (b % 300 == 260) p.pedal(false); }
      p.run(480); if (b % 50 == 49) { printf("loudest %.4f\n", p.loud(0, 9)); fflush(stdout); p.left.clear(); p.right.clear(); } next += std::chrono::milliseconds(10); std::this_thread::sleep_until(next);
    }
  });
  for (int t = 0; t < times; t++) {
    IPtr<IPlugView> view = owned(p.controller->createView(ViewType::kEditor)); HWND w = CreateWindowExW(WS_EX_NOACTIVATE, L"SineGrandTest", L"Sine Grand test", WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN, 40, 40, 400, 300, nullptr, nullptr, c.hInstance, nullptr);
    const float scale = GetDpiForWindow(w) / 96.f; FUnknownPtr<IPlugViewContentScaleSupport> zoom(view); if (zoom) zoom->setContentScaleFactor(scale);
    Frame frame(w); view->setFrame(&frame); ViewRect r; view->getSize(&r); printf("screen enlarged %.2f times, window %d x %d, can be resized: %s\n", scale, r.getWidth(), r.getHeight(), view->canResize() == kResultTrue ? "yes" : "no"); fflush(stdout);
    RECT outer {0, 0, r.getWidth(), r.getHeight()}; AdjustWindowRect(&outer, WS_OVERLAPPEDWINDOW, FALSE); SetWindowPos(w, HWND_BOTTOM, 0, 0, outer.right - outer.left, outer.bottom - outer.top, SWP_NOMOVE | SWP_NOACTIVATE); ShowWindow(w, SW_SHOWNOACTIVATE);
    if (view->attached(w, kPlatformTypeHWND) != kResultTrue) puts("the window does not open"); shown = view; view->onSize(&r); printf("open, window handle %llu\n", (unsigned long long) w); fflush(stdout);
    const auto end = std::chrono::steady_clock::now() + std::chrono::duration<double>(seconds); MSG m; bool quit = false;
    while (!quit && std::chrono::steady_clock::now() < end) { while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) { if (m.message == WM_QUIT) quit = true; TranslateMessage(&m); DispatchMessageW(&m); } MsgWaitForMultipleObjects(0, nullptr, FALSE, 10, QS_ALLINPUT); }
    shown = nullptr; view->setFrame(nullptr); view->removed(); view = nullptr; if (!quit) DestroyWindow(w); while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) DispatchMessageW(&m); puts("closed"); fflush(stdout);
  }
  done = true; audio.join(); p.controller->setComponentHandler(nullptr);
}
#elif defined __linux__
struct Loop : Linux::IRunLoop {                            // on Linux the plug-in has no clock of its own: the DAW calls it. It finds this loop at the frame of its window or at the application, that depends on the DAW
  struct Clock { Linux::ITimerHandler* who; double every, next; }; std::vector<Clock> clocks; std::map<Linux::IEventHandler*, int> files;
  static double now() { return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count(); }
  tresult PLUGIN_API registerTimer(Linux::ITimerHandler* h, Linux::TimerInterval ms) override { clocks.push_back({h, (double) ms, now() + ms}); return kResultOk; }
  tresult PLUGIN_API unregisterTimer(Linux::ITimerHandler* h) override { const size_t n = clocks.size(); clocks.erase(std::remove_if(clocks.begin(), clocks.end(), [&](const Clock& c) { return c.who == h; }), clocks.end()); return clocks.size() < n ? kResultOk : kInvalidArgument; }
  tresult PLUGIN_API registerEventHandler(Linux::IEventHandler* h, Linux::FileDescriptor f) override { files[h] = f; return kResultOk; }
  tresult PLUGIN_API unregisterEventHandler(Linux::IEventHandler* h) override { return files.erase(h) ? kResultOk : kInvalidArgument; }
  void turn() {
    for (auto [h, f] : std::map(files)) { pollfd p {f, POLLIN, 0}; if (files.count(h) && poll(&p, 1, 0) > 0) h->onFDIsSet(f); }
    for (size_t i = 0; i < clocks.size(); i++) if (clocks[i].next <= now()) { clocks[i].next = now() + clocks[i].every; clocks[i].who->onTimer(); }
  }
  tresult PLUGIN_API queryInterface(const TUID iid, void** obj) override { if (FUnknownPrivate::iidEqual(iid, Linux::IRunLoop::iid) || FUnknownPrivate::iidEqual(iid, FUnknown::iid)) { *obj = this; return kResultOk; } *obj = nullptr; return kNoInterface; }
  uint32 PLUGIN_API addRef() override { return 1; }
  uint32 PLUGIN_API release() override { return 1; }
};
struct App : HostApplication { Loop* loop = nullptr; tresult PLUGIN_API queryInterface(const TUID iid, void** obj) override { return loop && FUnknownPrivate::iidEqual(iid, Linux::IRunLoop::iid) ? loop->queryInterface(iid, obj) : HostApplication::queryInterface(iid, obj); } };
struct Frame : IPlugFrame {
  Loop* loop = nullptr; Display* screen; ::Window window; Frame(Display* s, ::Window w) : screen(s), window(w) {}
  tresult PLUGIN_API resizeView(IPlugView* view, ViewRect* r) override { printf("plug-in asks for %d x %d\n", r->getWidth(), r->getHeight()); XResizeWindow(screen, window, r->getWidth(), r->getHeight()); XSync(screen, 0); view->onSize(r); return kResultTrue; }
  tresult PLUGIN_API queryInterface(const TUID iid, void** obj) override { if (loop && FUnknownPrivate::iidEqual(iid, Linux::IRunLoop::iid)) return loop->queryInterface(iid, obj); if (FUnknownPrivate::iidEqual(iid, IPlugFrame::iid) || FUnknownPrivate::iidEqual(iid, FUnknown::iid)) { *obj = this; return kResultOk; } *obj = nullptr; return kNoInterface; }
  uint32 PLUGIN_API addRef() override { return 1; }
  uint32 PLUGIN_API release() override { return 1; }
};
struct Track { Plug plug; Handler handler; explicit Track(VST3::Hosting::Module& m) : plug(m) { plug.controller->setComponentHandler(&handler); plug.start(48000, 480); } ~Track() { plug.stop(); plug.controller->setComponentHandler(nullptr); } };
static Loop loop; static std::vector<Track*> tracks;
static void wait(double s) {                               // the DAW goes on: one block of sound and one look at the clocks every 10 ms. Nothing else moves the window, as in a DAW that does not use GTK
  for (const double end = Loop::now() + s * 1000; Loop::now() < end;) {
    for (Track* t : tracks) { auto& p = t->plug; { std::lock_guard<std::mutex> l(t->handler.lock); for (auto& [id, v] : t->handler.todo) { int32 i; if (auto* q = p.changes.addParameterData(id, i)) q->addPoint(0, v, i); } t->handler.todo.clear(); } p.run(480); if (p.left.size() > 480000) { p.left.clear(); p.right.clear(); } }
    for (const double next = Loop::now() + 9; Loop::now() < next;) { loop.turn(); std::this_thread::sleep_for(std::chrono::milliseconds(2)); }
  }
}
static double lately(const Plug& p, double s) { double m = 0; for (size_t i = p.left.size() - std::min(p.left.size(), (size_t) (s * 48000)); i < p.left.size(); i++) m = std::max({m, (double) std::abs(p.left[i]), (double) std::abs(p.right[i])}); return m; }

struct Page {                                              // looks into the plug-in's window from outside. The plug-in has brought GTK and WebKit into this program, so they are only borrowed: a DAW does not have them either
  void* lib = dlopen("libwebkit2gtk-4.1.so.0", RTLD_LAZY | RTLD_NOLOAD); WebKitWebView* view = nullptr;
  ~Page() { if (lib) dlclose(lib); }
#define BORROW(f) reinterpret_cast<decltype(&f)>(dlsym(lib, #f))
  bool find(::Window inside) { if (!lib) return false; GList* all = BORROW(gtk_window_list_toplevels)(); for (GList* g = all; g; g = g->next) if (!strcmp(BORROW(g_type_name_from_instance)((GTypeInstance*) g->data), "GtkPlug") && BORROW(gtk_plug_get_id)((GtkPlug*) g->data) == inside) view = (WebKitWebView*) BORROW(gtk_bin_get_child)((GtkBin*) g->data); BORROW(g_list_free)(all); return view; }
  std::string ask(const std::string& what) {
    static bool done; static std::string got; done = false; static void* from; from = lib;
    BORROW(webkit_web_view_evaluate_javascript)(view, ("String(" + what + ")").c_str(), -1, nullptr, nullptr, nullptr, [](GObject* o, GAsyncResult* r, gpointer) { void* lib = from; GError* e = nullptr; JSCValue* v = BORROW(webkit_web_view_evaluate_javascript_finish)((WebKitWebView*) o, r, &e); if (v) { char* t = BORROW(jsc_value_to_string)(v); got = t; BORROW(g_free)(t); BORROW(g_object_unref)(v); } else { got = std::string("error: ") + e->message; BORROW(g_error_free)(e); } done = true; }, nullptr);
    for (int i = 0; i < 500 && !done; i++) wait(.01); return done ? got : "no answer";
  }
  int save(const char* file, XImage* m) {                  // returns how many colours are in the picture
    std::vector<guchar> rgb; std::set<unsigned long> colours; for (int y = 0; y < m->height; y++) for (int x = 0; x < m->width; x++) { const unsigned long c = XGetPixel(m, x, y); colours.insert(c); for (int s : {16, 8, 0}) rgb.push_back((guchar) (c >> s)); }
    GdkPixbuf* p = BORROW(gdk_pixbuf_new_from_data)(rgb.data(), GDK_COLORSPACE_RGB, FALSE, 8, m->width, m->height, 3 * m->width, nullptr, nullptr); BORROW(gdk_pixbuf_save)(p, file, "png", nullptr, nullptr); BORROW(g_object_unref)(p); return (int) colours.size();
  }
};

struct Editor {                                            // one open window
  Display* screen; ::Window window; Frame frame; IPtr<IPlugView> view; Page page; bool open = false; double enlarged = 1;                   // enlarged: with GDK_SCALE=2 one step of the page is two pixels
  Editor(Display* s, Plug& p, Loop* atFrame) : screen(s), window(XCreateSimpleWindow(s, DefaultRootWindow(s), 40, 40, 400, 300, 0, 0, 0x808080)), frame(s, window), view(owned(p.controller->createView(ViewType::kEditor))) {
    frame.loop = atFrame; view->setFrame(&frame); ViewRect r; view->getSize(&r); XResizeWindow(screen, window, r.getWidth(), r.getHeight()); XMapRaised(screen, window); XSync(screen, 0); XSetInputFocus(screen, window, RevertToParent, CurrentTime); XSync(screen, 0);
    open = view->isPlatformTypeSupported(kPlatformTypeX11EmbedWindowID) == kResultTrue && view->attached((void*) window, kPlatformTypeX11EmbedWindowID) == kResultTrue; if (open) view->onSize(&r);
    ::Window root, parent, *in = nullptr; unsigned n = 0; XQueryTree(screen, window, &root, &parent, &in, &n); for (unsigned i = 0; i < n && !page.view; i++) page.find(in[i]); if (in) XFree(in);
  }
  void close(bool frameFirst, bool windowFirst = false) {  // DAWs do this in every order
    page.view = nullptr; if (windowFirst) { XDestroyWindow(screen, window); XSync(screen, 0); }
    if (frameFirst) view->setFrame(nullptr); view->removed(); if (!frameFirst) view->setFrame(nullptr); view = nullptr; if (!windowFirst) { XDestroyWindow(screen, window); XSync(screen, 0); } wait(.3);
  }
  void mouse(double x, double y) { int a, b; ::Window child; XTranslateCoordinates(screen, window, DefaultRootWindow(screen), (int) (x * enlarged), (int) (y * enlarged), &a, &b, &child); XTestFakeMotionEvent(screen, -1, a, b, 0); XSync(screen, 0); wait(.03); }
  void button(bool down) { XTestFakeButtonEvent(screen, 1, down, 0); XSync(screen, 0); }
  bool ready() { std::string r; for (int i = 0; i < 80 && r != "true"; i++) { wait(.25); r = page.ask("document.readyState==='complete' && typeof piano==='object' && !!document.querySelector('#dials .dial')"); }
    for (int i = 0; i < 60 && r == "true" && atof(page.ask("(requestAnimationFrame(()=>{const t=performance.now();requestAnimationFrame(()=>globalThis.pace=performance.now()-t)}), globalThis.pace||999)").c_str()) > 80; i++) wait(.25);   // without a graphics card the first pictures take seconds: wait until they come quickly
    enlarged = atof(page.ask("devicePixelRatio").c_str()); return r == "true"; }
};
static std::string text(const char* form, double a = 0, double b = 0) { char t[200]; snprintf(t, sizeof t, form, a, b); return t; }

static void window(VST3::Hosting::Module& module, App& app, const char* picture) {
  Display* screen = XOpenDisplay(nullptr); if (!screen) return check(false, "there is a screen (DISPLAY)");
  auto first = std::make_unique<Track>(module); tracks = {first.get()}; Plug& p = first->plug;
  for (int time = 0; time < 2; time++) {                   // a DAW that has its loop only at the frame of the window
    Editor e(screen, p, &loop); check(e.open, time ? "the window opens a second time" : "the window opens"); if (!e.open) return;
    check(e.page.view, "the page is in it"); if (!e.page.view) return; const bool ready = e.ready(); auto ask = [&](const char* what) { return e.page.ask(what); };
    const std::string size = ready ? ask("innerWidth+' x '+innerHeight") : "not loaded"; check(size == "1200 x 680", "the page is ready (" + size + ")"); if (!ready) return;
    printf("      %s\n      WebGL2: %s, screen enlarged %s times\n", ask("navigator.userAgent").c_str(), ask("!!document.createElement('canvas').getContext('webgl2')").c_str(), ask("devicePixelRatio").c_str());
    ask("(globalThis.wrong=[], addEventListener('error',e=>wrong.push(e.message)), addEventListener('unhandledrejection',e=>wrong.push(e.reason)), ['SAMFD','SPVFD'].forEach(n=>{const f=globalThis[n];globalThis[n]=(...a)=>{try{f(...a)}catch(e){wrong.push(n+' '+a[0]+': '+e.message+' '+e.stack)}}}))");   // what the plug-in says to the page comes from outside, so the browser would only write "Script error"
    p.set(sg::kVolume, .35); wait(.6); std::string shown = ask("document.getElementById('vol').value"); check(std::abs(atof(shown.c_str()) - 35) < 1, "a setting changed in the DAW moves the knob in the window (" + shown + ")");
    double x = 0, y = 0; sscanf(ask("(r=>r.x+r.width/2+' '+(r.y+r.height/2))(document.getElementById('vol').closest('.dial').querySelector('svg').getBoundingClientRect())").c_str(), "%lf %lf", &x, &y);
    first->handler.turns = 0; e.mouse(x, y); e.button(true); for (int i = 1; i < 12; i++) e.mouse(x, y - 4 * i); e.button(false); wait(.6); shown = ask("document.getElementById('vol').value");
    check(first->handler.turns > 5 && p.controller->getParamNormalized(sg::kVolume) > .45 && std::abs(atof(shown.c_str()) - 100 * p.controller->getParamNormalized(sg::kVolume)) < 1, text("a knob turned with the mouse reaches the DAW (%.0f changes, now %.0f)", first->handler.turns, 100 * p.controller->getParamNormalized(sg::kVolume)));
    for (int k : {48, 55, 64, 71}) p.note(k, 95); wait(.6); const std::string lit = ask("document.querySelectorAll('#keys .d').length+' keys, '+(piano.stat?piano.stat.v:0)+' notes'"); check(lit == "4 keys, 4 notes", "the window shows what is played (" + lit + ")");
    XWindowAttributes now; XGetWindowAttributes(screen, e.window, &now); const double width = now.width / e.enlarged, height = now.height / e.enlarged;
    if (!time) { XImage* m = XGetImage(screen, DefaultRootWindow(screen), 40, 40, now.width, now.height, AllPlanes, ZPixmap); const int colours = m ? e.page.save(picture, m) : 0; if (m) XDestroyImage(m); check(colours > 500, text("it is really on the screen (a picture with %.0f colours)", colours)); }
    for (int k : {48, 55, 64, 71}) p.note(k, 0); wait(1.5); const double before = lately(p, .1); e.mouse(width * .455, height * .85); e.button(true); wait(.5); const double held = lately(p, .3); const std::string one = ask("document.querySelectorAll('#keys .d').length"); e.button(false); wait(1.5); const double after = lately(p, .1);
    check(held > .01 && held > 3 * before && after < held / 3 && one == "1", text("a key clicked with the mouse sounds (%.0f dB), letting go stops it (", db(held)) + text("%.0f dB)", db(after)));
    ::Window has; int how; XGetInputFocus(screen, &has, &how); check(has == e.window, "after the clicks the DAW still has the keyboard");
    if (time) { ViewRect r(0, 0, (int32) (1000 * e.enlarged), (int32) (600 * e.enlarged)); XResizeWindow(screen, e.window, r.right, r.bottom); XSync(screen, 0); e.view->checkSizeConstraint(&r); e.view->onSize(&r); wait(.6); shown = ask("innerWidth+' x '+innerHeight"); check(shown == "1000 x 600", "the page follows when the DAW makes the window smaller (" + shown + ")"); }
    const std::string wrong = ask("wrong.join(' | ')"); check(wrong.empty(), "no errors in the page " + wrong);
    e.close(time == 0); check(loop.clocks.empty() && loop.files.empty(), "closed, and nothing of it is left in the loop of the DAW");
  }
  p.note(60, 90); wait(.3); check(lately(p, .2) > .01, "it still plays after the window has been closed");
  {                                                        // a DAW that has its loop at the application, two tracks with both windows open, and a computer that writes 0,5 instead of 0.5
    app.loop = &loop; auto second = std::make_unique<Track>(module), third = std::make_unique<Track>(module); tracks = {second.get(), third.get()}; const char* was = setlocale(LC_NUMERIC, "de_DE.UTF-8"); if (!was) puts("      this computer has no German numbers (locale-gen de_DE.UTF-8), so that is not checked");
    Editor a(screen, second->plug, nullptr), b(screen, third->plug, nullptr); const bool ready = a.open && b.open && a.page.view && b.page.view && a.ready() && b.ready(); check(ready, "two windows at the same time, the loop at the application"); if (!ready) return;
    second->plug.set(sg::kVolume, .355); third->plug.set(sg::kVolume, .815); wait(.6); const std::string one = a.page.ask("document.getElementById('vol').value"), two = b.page.ask("document.getElementById('vol').value"); check(std::abs(std::stoi(one) - 35.5) < 1 && std::abs(std::stoi(two) - 81.5) < 1, std::string("each shows its own setting") + (was ? ", also when numbers have a decimal comma (" : " (") + one + ", " + two + ")");
    a.close(true, true); b.close(false); setlocale(LC_NUMERIC, "C"); tracks.clear(); second.reset(); third.reset(); check(loop.clocks.empty(), "both tracks deleted, nothing is left in the loop of the DAW"); app.loop = nullptr;
  }
  tracks.clear(); first.reset(); XCloseDisplay(screen);
}
#endif

int main(int argc, char** argv) {
  if (argc < 2) return puts("usage: host <SineGrand.vst3> [window <seconds> [times] [unaware]], on Linux [window <picture.png>]"), 1;
#ifdef _WIN32
  const bool show = argc > 3 && std::string(argv[2]) == "window"; if (show && !(argc > 5)) SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
#endif
#ifdef __linux__
  static App app; const bool show = argc > 3 && std::string(argv[2]) == "window";
#else
  static HostApplication app;
#endif
  PluginContextFactory::instance().setPluginContext(&app); std::string error; auto module = VST3::Hosting::Module::create(argv[1], error); if (!module) return printf("cannot load: %s\n", error.c_str()), 1;
#ifdef _WIN32
  if (show) window(*module, atof(argv[3]), argc > 4 ? atoi(argv[4]) : 1); else
#elif defined __linux__
  if (show) { window(*module, app, argv[3]); PluginContextFactory::instance().setPluginContext(nullptr); module.reset(); std::this_thread::sleep_for(std::chrono::seconds(1)); puts("pass  taken out of the program again"); printf("\nfailed: %d\n", failed); } else
#endif
  { sound(*module); printf("\nfailed: %d\n", failed); }
  module.reset(); return failed ? 1 : 0;
}
