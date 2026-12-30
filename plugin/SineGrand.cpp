#include "SineGrand.h"
#include "IPlug_include_in_plug_src.h"
#include "IPlugPaths.h"

#include <algorithm>
#include <cmath>
#include <filesystem>
#include <fstream>
#ifdef OS_MAC
#include <objc/message.h>
#endif
#ifdef OS_LINUX
#include <gdk/gdk.h>
#include <locale.h>
extern "C" void IPlugLinuxWebViewPump();                    // lets GTK do its work, in iPlug2's IPlugWebView_linux.cpp
#endif

namespace sinegrand { extern const unsigned char* const kPage; extern const size_t kPageSize; }   // the window: everything in ui/, as one HTML page
using namespace sinegrand;

static std::filesystem::path remembered(const char* name) {               // small files with the choices that belong to this computer
  WDL_String path; AppSupportPath(path); return std::filesystem::u8path(path.Get()) / "SineGrand" / name;
}
static void remember(const char* name, const std::string& what) {
  std::error_code ignored; const auto file = remembered(name); std::filesystem::create_directories(file.parent_path(), ignored); std::ofstream(file) << what;
}

SineGrand::SineGrand(const InstanceInfo& info) : Plugin(info, MakeConfig(kSettings, 1)) {
  static_assert(PLUG_LATENCY == kLatency, "tell the host the real latency");
  int flipped = 0; std::ifstream(remembered("pedal.txt")) >> flipped;    // a pedal belongs to the computer: a new track starts with the last choice, an opened project with its own
  for (int i = 0; i < kSettings; i++) {
    const Setting& s = kList[i];
    if (i == kUnused) GetParam(i)->InitBool(s.name, false, "", IParam::kFlagCannotAutomate);
    else if (i == kRoom || i == kFlip || i == kExact) GetParam(i)->InitBool(s.name, i == kFlip ? flipped == 1 : s.normal > 0);
    else if (i == kSpace) GetParam(i)->InitEnum(s.name, (int) s.normal, {"Room", "Chamber", "Hall", "Plate", "Cathedral", "Shimmer"});
    else if (i == kPiano) GetParam(i)->InitEnum(s.name, (int) s.normal, {kPianos[0], kPianos[1]});
    else GetParam(i)->InitDouble(s.name, s.normal, s.low, s.high, i == kPitch || i == kBass || i == kMid || i == kTreble || i == kDetune || i == kThreshold || i == kRatio || i == kMakeup ? .1 : 1, s.unit);
  }
  MakeDefaultPreset("Default");
  mEditorInitFunc = [this] { LoadHTML(Page().c_str()); EnableScroll(false); };
}

// -- sound

void SineGrand::OnReset() {
#ifdef AU_API
  if (mEngine && mEngine->rate() == GetSampleRate()) { mAgain = true; return; }   // an Audio Unit host may ask for this while another thread is in the middle of a block
#endif
  mMidi.Clear();
  for (auto& d : mDown) d = 0;
  mPedal = false; mFoot = -1;
  if (mEngine && mEngine->rate() == GetSampleRate()) return mEngine->reset();
  auto engine = std::make_unique<Engine>(bankFor(GetSampleRate()));
  { std::lock_guard<std::mutex> lock(mSwap); mEngine.swap(engine); }
  for (int i = 0; i < kSettings; i++) OnParamChange(i);
  mEngine->reset(); SetTailSize((int) (20 * GetSampleRate()));   // a long reverb goes on for a while
}

void SineGrand::OnParamChange(int index) {
  if (mEngine) mEngine->set[index] = (float) GetParam(index)->Value();
}

void SineGrand::MovePedal() {                              // some makers' pedals say 127 when they are up and 0 when they are down
  const bool down = mClicked || (mFoot >= 0 && (mFoot >= 64) != GetParam(kFlip)->Bool());
  if (down != mPedal) { mPedal = down; mEngine->pedal(down); }
}

void SineGrand::Play(const IMidiMsg& msg) {
  const int key = msg.NoteNumber(), velocity = msg.Velocity(), status = msg.StatusMsg(), i = key - kLowKey;
  const bool on = status == IMidiMsg::kNoteOn && velocity > 0, off = status == IMidiMsg::kNoteOff || (status == IMidiMsg::kNoteOn && velocity == 0);
  if (on && i >= 0 && i < kKeys) {
    mEngine->noteOn(key, velocity);
    mVelocity = velocity; mHits[i]++; mDown[i] = 1;
  } else if (off && i >= 0 && i < kKeys) {
    mEngine->noteOff(key); mDown[i] = 0;
  } else if (status == IMidiMsg::kControlChange) {
    const int what = msg.mData1;
    if (what == IMidiMsg::kSustainOnOff) { mFoot = msg.mData2; MovePedal(); }
    if (what == 121) { mFoot = -1; MovePedal(); }          // reset all controllers
    if (what == 120 || what == 123) { for (auto& d : mDown) d = 0; mFoot = -1; MovePedal(); }   // all sound off, all notes off
    if (what == 120) mEngine->silence();
    if (what == 123) for (int k = 0; k < kKeys; k++) mEngine->noteOff(kLowKey + k);
  }
}

void SineGrand::ProcessBlock(sample**, sample** outputs, int nFrames) {
  float left[kBlock], right[kBlock]; if (mAgain.exchange(false) && mEngine) { for (auto& d : mDown) d = 0; mPedal = false; mFoot = -1; mEngine->reset(); }
  if (mEngine) MovePedal();
  for (int at = 0; at < nFrames;) {
    while (!mMidi.Empty() && mMidi.Peek().mOffset <= at) { if (mEngine) Play(mMidi.Peek()); mMidi.Remove(); }
    int n = std::min(kBlock, nFrames - at);
    if (!mMidi.Empty()) n = std::min(n, mMidi.Peek().mOffset - at);   // stop where the next note starts
    if (mEngine) mEngine->process(left, right, n); else { std::fill_n(left, n, 0.f); std::fill_n(right, n, 0.f); }
    for (int i = 0; i < n; i++) { outputs[0][at + i] = left[i]; outputs[1][at + i] = right[i]; }
    at += n;
  }
  mMidi.Flush(nFrames);
}

// Projects from an older version end where the newer settings begin, see restored() in settings.h
int SineGrand::UnserializeState(const IByteChunk& chunk, int at) {
  const int saved = std::min((int) kSettings, (chunk.Size() - at) / (int) sizeof(double));
  for (int i = 0; i < kSettings; i++) { double value = 0; if (i < saved) at = chunk.Get(&value, at); GetParam(i)->Set(restored(i, saved, value)); }
  OnParamReset(kPresetRecall); return at;
}

// -- window

static const std::string kLanguages[] = {"en", "zh", "zhs", "ja", "ko", "es", "pt", "fr", "de", "it"};   // same order as LANGS in ui/words.js

#if defined _WIN32
// Where the window keeps its browser files: one folder for each program, so that two DAWs can have it open at the same time. CMakeLists.txt puts this in the place of WebViewCachePath
BEGIN_IPLUG_NAMESPACE
void SineGrandWindowFolder(WDL_String& path) {
  wchar_t program[1024] = {}; GetModuleFileNameW(nullptr, program, 1023);
  AppSupportPath(path); path.Append("\\SineGrand\\window\\"); path.Append(std::filesystem::path(program).stem().u8string().c_str());
}
END_IPLUG_NAMESPACE
#endif

std::string SineGrand::Page() const {
  std::string page(reinterpret_cast<const char*>(kPage), kPageSize), language;
  std::ifstream(remembered("language.txt")) >> language;
  if (std::find(std::begin(kLanguages), std::end(kLanguages), language) != std::end(kLanguages)) page.insert(page.find("<head>") + 6, "<script>var LANGUAGE=\"" + language + "\"</script>");
  int motion = 0; std::ifstream(remembered("motion.txt")) >> motion; if (motion == 1 || motion == 2) page.insert(page.find("<head>") + 6, "<script>var MOTION=" + std::to_string(motion) + "</script>");
  int glow = 100; std::ifstream(remembered("glow.txt")) >> glow; if (glow >= 0 && glow <= 200 && glow != 100) page.insert(page.find("<head>") + 6, "<script>var GLOW=" + std::to_string(glow) + "</script>");
  return page;
}

bool SineGrand::OnMessage(int tag, int value, int, const void*) {
  if (tag == kMsgLanguage) {
    if (value < 0 || value >= (int) std::size(kLanguages)) return true;
    remember("language.txt", kLanguages[value]); return true;
  }
  if (tag == kMsgPedal) { mClicked = value > 0; return true; }
  if (tag == kMsgMotion) { if (value >= 0 && value < 3) remember("motion.txt", std::to_string(value)); return true; }
  if (tag == kMsgGlow) { if (value >= 0 && value <= 200) remember("glow.txt", std::to_string(value)); return true; }
  if (tag == kMsgFlip) { remember("pedal.txt", value > 0 ? "1" : "0"); return true; }
#ifdef OS_WIN
  if (tag == kMsgLetGo) {                                  // a click gives the page the keyboard; hand it back, or the space bar no longer starts the host
    if (mParent) SetFocus(static_cast<HWND>(mParent));
    return true;
  }
#elif defined OS_MAC
  if (tag == kMsgLetGo) {                                  // the same on a Mac: [[view window] makeFirstResponder:nil]
    if (mShown) if (id window = reinterpret_cast<id (*)(id, SEL)>(objc_msgSend)(static_cast<id>(mShown), sel_registerName("window"))) reinterpret_cast<bool (*)(id, SEL, id)>(objc_msgSend)(window, sel_registerName("makeFirstResponder:"), nullptr);
    return true;
  }
#endif
  return false;
}

void SineGrand::OnUIOpen() { Plugin::OnUIOpen(); mOpen = mFresh = true; }
void SineGrand::CloseWindow() {
#ifdef OS_LINUX
  // The DAW destroys the window around ours right after this, or has already done it. Whatever GDK still has to say to the screen about ours must be said now, and must not matter: GDK ends the whole program for a window that is gone
  const bool shown = mShown; mOpen = mClicked = false; mParent = mShown = nullptr;
  if (mClock) mClock->Stop();
  if (shown) gdk_error_trap_push();
  Plugin::CloseWindow();
  if (shown) { if (GdkDisplay* screen = gdk_display_get_default()) gdk_display_sync(screen); gdk_error_trap_pop_ignored(); }
#else
  mOpen = mClicked = false; mParent = mShown = nullptr; Plugin::CloseWindow();
#endif
}
void* SineGrand::OpenWindow(void* parent) {
#ifdef OS_LINUX
  StartClock();
#endif
  mParent = parent; void* view = mShown = Plugin::OpenWindow(parent);
#ifdef OS_WIN
  OnParentWindowResize(GetEditorWidth(), GetEditorHeight());
#elif defined OS_LINUX
  if (!view && mClock) mClock->Stop();
#endif
  return view;
}

void SineGrand::OnIdle() {
  if (!mOpen) return;
  struct { float bins[kBins], keys[kKeys], heard, rings, peak[2]; int32_t sines, notes, pedal, velocity; uint8_t hits[kKeys], down[kKeys]; } p;   // ui/sound-plugin.js reads this
  static_assert(sizeof(p) == 1968, "ui/sound-plugin.js expects this size");
  {
    std::lock_guard<std::mutex> lock(mSwap); if (!mEngine) return;
    p.notes = mEngine->notes(); p.sines = mEngine->sines(); mEngine->shine(p.bins, p.keys); p.heard = mEngine->heard(); p.rings = mEngine->rings(); for (int side : {0, 1}) p.peak[side] = mEngine->peak(side);
  }
  p.pedal = mPedal; p.velocity = mVelocity; bool still = p.notes == 0 && !p.pedal && p.rings < 1e-4f && p.heard < 1e-3f;
  for (int i = 0; i < kKeys; i++) { p.hits[i] = mHits[i]; p.down[i] = mDown[i]; still = still && !p.down[i]; }
  if (still && mQuiet && !mFresh) return;                  // nothing has changed since the last look
  mQuiet = still; mFresh = false; SendArbitraryMsgFromDelegate(kMsgPicture, sizeof(p), &p);
}

#ifdef OS_WIN
// A VST3 host counts in real pixels and says how much the screen is enlarged. iPlug2's web view wants the size before enlargement.
void SineGrand::OnParentWindowResize(int width, int height) {
  if (!mParent) return SetEditorSize(width, height);
  const float s = GetScaleForHWND(static_cast<HWND>(mParent));
  SetWebViewBounds(0, 0, width / s, height / s); SetEditorSize(width, height);
}
void SineGrand::SetScreenScale(float scale) {
  if (!(scale > .5f && scale < 8) || scale == mScale) return;
  const int width = (int) std::lround(GetEditorWidth() / mScale * scale), height = (int) std::lround(GetEditorHeight() / mScale * scale); mScale = scale;
  if (mParent) EditorResizeFromUI(width, height, true); else SetEditorSize(width, height);
}
#endif

#ifdef OS_LINUX
// A plug-in on Linux has no clock of its own, the DAW has to call it (VST3 names this IRunLoop). iPlug2 asks for it only at the application, but the frame of the window
// is the first place the VST3 SDK names. Without this the window stays empty in a DAW that has it only there.
void SineGrand::StartClock() {
  using namespace Steinberg; struct View : CPluginView { static auto frame() { return &View::plugFrame; } };
  if (FUnknownPtr<Linux::IRunLoop>(getHostContext()) || !GetView()) return;
  if (!mClock) mClock = owned(new IPlugVST3Timer([this] { OnIdle(); IPlugLinuxWebViewPump(); }));
  mClock->Start(GetView()->*View::frame());
}
// iPlug2 writes numbers for the page the way the DAW's language does. In "0,5" the page would see two numbers, and the list of settings would stop the DAW.
struct Points { locale_t plain = newlocale(LC_NUMERIC_MASK, "C", nullptr), was = uselocale(plain); ~Points() { uselocale(was); freelocale(plain); } };
void SineGrand::SendParameterValueFromDelegate(int index, double value, bool normalized) { Points here; Plugin::SendParameterValueFromDelegate(index, value, normalized); }
void SineGrand::OnWebContentLoaded() {
  Points here; Plugin::OnWebContentLoaded();
  // On a screen that GTK enlarges twice, 1200 real pixels are only 600 for the page: ask the DAW for more, once
  const auto screen = gdk_display_get_monitor(gdk_display_get_default(), 0); const float scale = screen ? gdk_monitor_get_scale_factor(screen) : 1;
  if (scale != mScale) { const float more = scale / mScale; mScale = scale; SetSizeConstraints((int) (PLUG_MIN_WIDTH * scale), (int) (PLUG_MAX_WIDTH * scale), (int) (PLUG_MIN_HEIGHT * scale), (int) (PLUG_MAX_HEIGHT * scale)); EditorResizeFromUI((int) (GetEditorWidth() * more), (int) (GetEditorHeight() * more), true); }
}
#endif
