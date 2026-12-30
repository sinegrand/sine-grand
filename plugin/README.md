# The plug-in

The same two pianos as a VST3 instrument for Windows, one file of about <!--plugin-->5.9 MB<!--/plugin-->. The engine is C++ (`engine.cpp`, `effects.cpp`, `numbers.cpp`, `kernel.h`), the window is the page in `../ui`, shown with Microsoft's WebView2, which Windows 11 and most Windows 10 computers already have. The shell is [iPlug2](https://github.com/iPlug2/iPlug2).

macOS (VST3 and Audio Unit) is prepared in `CMakeLists.txt` and `resources/`, but has not been built or tested yet.

## Build

You need Visual Studio 2022 or its Build Tools with C++, CMake 3.18 or later, Git and Python 3.9 or later.

```
git clone --depth 1 https://github.com/iPlug2/iPlug2
cd iPlug2/Dependencies/IPlug && ./download-vst3-sdk.sh v3.8.1_build_84 && cd ../../..
cmake -S plugin -B build/plugin -DIPLUG2_DIR=<path to iPlug2> -DIPLUG_DEPLOY_PLUGINS=OFF
cmake --build build/plugin --config Release --target SineGrand-vst3
```

CMake also fetches Microsoft's WebView2 SDK and WIL. The result is `build/plugin/out/SineGrand.vst3`, a folder. Copy it to `C:\Program Files\Common Files\VST3`, or to `%LOCALAPPDATA%\Programs\Common\VST3` if you are not an administrator, and let the DAW look for new plug-ins.

## Settings

There are 37, listed with their ranges in `settings.h`. All of them can be automated and are saved in the project. New ones are only ever added at the end, and one that is taken out leaves an empty place, so projects from older versions open. A project from before version 1.1.0 knew only one piano and opens with Salamander, a new one starts with Concert D. The list of 18 sounds in the window only sets these same settings, so a sound can be changed freely afterwards. The piano, the microphones, volume, room noise, tuning and transpose stay as they are when another sound is chosen. Notes and the sustain pedal are followed on every MIDI channel. The plug-in reports 64 samples of delay, which the limiter needs.

## Checks

```
cmake --build build/plugin --config Release --target render host
render --kernels                         do the two inner loops agree?
render --speed                           can it keep up with every effect on?
node tools/same_sound.mjs build/plugin/render.exe     does the plug-in sound like the browser version, also when it is tuned?
python tools/tuning.py                   are all keys of both pianos in tune and equally loud?
host <SineGrand.vst3>                    sound, timing, pedal, saved settings, older projects, speed
python plugin/test/window.py <host.exe> <SineGrand.vst3>     mouse, knobs, sounds, credits and language in the real window
```

Steinberg's `validator` from the VST3 SDK passes as well.

## Known limits

- With a buffer of 64 samples, ten keys hit at the very same moment come close to the time limit on a slower computer. 128 or more is safer.
- The computer keyboard does not play notes in a DAW. It belongs to the DAW.
