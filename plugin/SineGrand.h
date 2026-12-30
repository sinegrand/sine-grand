// The plug-in: hands MIDI and settings to the engine, and shows ui/ as its window.
#pragma once
#include "IPlug_include_in_plug_hdr.h"
#include "IPlugMidi.h"
#include "engine.h"

#include <mutex>
#include <string>

using namespace iplug;

enum EMessages { kMsgPicture = 1, kMsgLanguage = 2, kMsgLetGo = 3, kMsgPedal = 4, kMsgFlip = 5, kMsgMotion = 6, kMsgGlow = 7 };

class SineGrand final : public Plugin {
public:
  explicit SineGrand(const InstanceInfo& info);

  void ProcessBlock(sample** inputs, sample** outputs, int nFrames) override;
  void ProcessMidiMsg(const IMidiMsg& msg) override { mMidi.Add(msg); }
  void OnReset() override;
  void OnParamChange(int index) override;
  int UnserializeState(const IByteChunk& chunk, int at) override;

  void OnIdle() override;
  bool OnMessage(int tag, int value, int size, const void* data) override;
  void OnUIOpen() override;
  void CloseWindow() override;
  void* OpenWindow(void* parent) override;
#ifdef OS_WIN
  void OnParentWindowResize(int width, int height) override;
  void SetScreenScale(float scale) override;
#elif defined OS_LINUX
  void SendParameterValueFromDelegate(int index, double value, bool normalized) override;
  void OnWebContentLoaded() override;
#endif

private:
  void Play(const IMidiMsg& msg);
  void MovePedal();
  std::string Page() const;

  std::unique_ptr<sinegrand::Engine> mEngine;
  std::atomic<bool> mAgain {false};                        // an Audio Unit host wants silence: the next block sees to it
  std::mutex mSwap;                                        // held only while the sample rate changes, so the window never looks at an engine that is being replaced
  IMidiQueue mMidi;
  std::array<std::atomic<uint8_t>, sinegrand::kKeys> mHits {}, mDown {};   // for the picture: how often each key was struck, and which are held
  std::atomic<bool> mPedal {false}, mClicked {false};      // down for the engine; held with the mouse in the window
  int mFoot = -1;                                          // the last thing the real pedal said, 0 to 127. -1: nothing yet
  std::atomic<int> mVelocity {0};                          // of the last key, for the velocity curve
  void *mParent = nullptr, *mShown = nullptr;              // the host's window and ours, while it is open
  bool mOpen = false, mFresh = false, mQuiet = false;
  float mScale = 1;
#ifdef OS_LINUX
  void StartClock();
  Steinberg::IPtr<IPlugVST3Timer> mClock;                  // only while the window is open
#endif
};
