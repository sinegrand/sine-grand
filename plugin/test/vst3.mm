// The window of the VST3 on a Mac: opens it twice, checks that it and the plug-in hear each other, and saves a picture of it. Build the target "vst3window", see ../README.md.
//   vst3window <SineGrand.vst3> <picture.png>
#define main soundMain                                     // the host itself, with everything it can do but start
#include "host.cpp"
#undef main
#define ColorSpec QuickdrawColorSpec                       // the VST3 SDK has a ColorSpec too, and the headers of macOS would not know which one is meant
#include "mac.h"
#undef ColorSpec

struct Listener : IComponentHandler {                      // a knob turned in the window: a DAW writes it down as automation and sends it back with the next block
  std::vector<std::pair<ParamID, double>> todo;
  tresult PLUGIN_API beginEdit(ParamID) override { return kResultOk; }
  tresult PLUGIN_API performEdit(ParamID id, ParamValue v) override { todo.push_back({id, v}); return kResultOk; }
  tresult PLUGIN_API endEdit(ParamID) override { return kResultOk; }
  tresult PLUGIN_API restartComponent(int32) override { return kResultOk; }
  tresult PLUGIN_API queryInterface(const TUID iid, void** obj) override { if (FUnknownPrivate::iidEqual(iid, IComponentHandler::iid) || FUnknownPrivate::iidEqual(iid, FUnknown::iid)) { *obj = this; return kResultOk; } *obj = nullptr; return kNoInterface; }
  uint32 PLUGIN_API addRef() override { return 1; }
  uint32 PLUGIN_API release() override { return 1; }
};

static void look(VST3::Hosting::Module& module, const char* file) {
  Plug p(module); Listener ear; p.controller->setComponentHandler(&ear); p.start(48000, 480);
  const auto sound = [&] { for (auto& [id, v] : ear.todo) { int32 i; if (auto* q = p.changes.addParameterData(id, i)) q->addPoint(0, v, i); } ear.todo.clear(); p.run(480); if (p.left.size() > 480000) { p.left.clear(); p.right.clear(); } };
  const auto lately = [&](double s) { double m = 0; for (size_t i = p.left.size() - std::min(p.left.size(), (size_t) (s * 48000)); i < p.left.size(); i++) m = std::max({m, (double) std::abs(p.left[i]), (double) std::abs(p.right[i])}); return m; };
  for (int time = 0; time < 2; time++) {
    IPtr<IPlugView> view = owned(p.controller->createView(ViewType::kEditor)); ViewRect r; view->getSize(&r); NSWindow* w = frameFor(r.getWidth(), r.getHeight());
    const bool open = view->attached((__bridge void*) w.contentView, kPlatformTypeNSView) == kResultTrue; check(open, time ? "the window opens a second time" : "the window opens"); if (!open) return; view->onSize(&r);
    WKWebView* page = pageIn(w.contentView); const bool up = page && ready(page, sound); check(up, "the page is ready"); if (!up) return;
    p.set(sg::kVolume, .35); wait(.6, sound); std::string shown = ask(page, @"document.getElementById('vol').value", sound); check(std::abs(atof(shown.c_str()) - 35) < 1, "a setting changed in the DAW moves the knob in the window (" + shown + ")");
    ask(page, @"(()=>{const e=document.getElementById('vol');e.value=80;e.dispatchEvent(new Event('input',{bubbles:true}))})()", sound); wait(.6, sound); const double v = p.controller->getParamNormalized(sg::kVolume); check(std::abs(v - .8) < .01, "a knob turned in the window reaches the DAW (" + std::to_string(v) + ")");
    for (int k : {48, 55, 64, 71}) p.note(k, 95); wait(.5, sound); const std::string lit = ask(page, @"document.querySelectorAll('#keys .d').length+' keys, '+(piano.stat?piano.stat.v:0)+' notes'", sound); check(lit == "4 keys, 4 notes", "the window shows what is played (" + lit + ")"); if (!time) picture(page, file, sound);
    for (int k : {48, 55, 64, 71}) p.note(k, 0); wait(1.5, sound); const double before = lately(.1); ask(page, @"(piano.on(60,100),0)", sound); wait(.4, sound); const double click = lately(.3); ask(page, @"(piano.off(60),0)", sound); wait(.3, sound); check(click > .01 && click > 3 * before, "a key played in the window sounds (" + std::to_string((int) db(click)) + " dB)");
    page = nil; view->removed(); view = nullptr; [w close]; w = nil; wait(.5, sound);
  }
  p.note(60, 90); wait(.3, sound); check(lately(.2) > .01, "it still plays after the window has been closed"); p.stop(); p.controller->setComponentHandler(nullptr);
}

int main(int argc, char** argv) {
  if (argc < 3) return puts("usage: vst3window <SineGrand.vst3> <picture.png>"), 1;
  @autoreleasepool {
    beginProgram(); static HostApplication app; PluginContextFactory::instance().setPluginContext(&app); std::string error; auto module = VST3::Hosting::Module::create(argv[1], error); if (!module) return printf("cannot load: %s\n", error.c_str()), 1;
    look(*module, argv[2]); printf("\nfailed: %d\n", failed);
  }
  return failed ? 1 : 0;
}
