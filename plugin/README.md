# The plug-in

The same two pianos as a VST3 instrument for Windows, one file of about <!--plugin-->5.9 MB<!--/plugin-->. The engine is C++ (`engine.cpp`, `effects.cpp`, `numbers.cpp`, `kernel.h`), the window is the page in `../ui`, shown with Microsoft's WebView2, which Windows 11 and most Windows 10 computers already have. The shell is [iPlug2](https://github.com/iPlug2/iPlug2).

There is a test build for macOS 13 or later (Audio Unit and VST3, Apple Silicon and Intel). GitHub builds and checks it, see [below](#macos). It is not signed, and not released.

## Build

You need Visual Studio 2022 or its Build Tools with C++, CMake 3.18 or later, Git and Python 3.9 or later.

```
git clone --depth 1 https://github.com/iPlug2/iPlug2
cd iPlug2/Dependencies/IPlug && ./download-vst3-sdk.sh v3.8.1_build_84 && cd ../../..
cmake -S plugin -B build/plugin -DIPLUG2_DIR=<path to iPlug2> -DIPLUG_DEPLOY_PLUGINS=OFF
cmake --build build/plugin --config Release --target SineGrand-vst3
```

CMake also fetches Microsoft's WebView2 SDK and WIL. The result is `build/plugin/out/SineGrand.vst3`, a folder. Copy it to `C:\Program Files\Common Files\VST3`, or to `%LOCALAPPDATA%\Programs\Common\VST3` if you are not an administrator, and let the DAW look for new plug-ins.

### macOS

You need Xcode, CMake and Ninja. Get iPlug2 and the VST3 SDK as above, then:

```
git -C <path to iPlug2> apply $PWD/plugin/iplug2-mac.patch
cmake -S plugin -B build/plugin -G Ninja -DCMAKE_BUILD_TYPE=Release -DIPLUG2_DIR=<path to iPlug2> -DIPLUG2_UNIVERSAL=ON -DIPLUG_DEPLOY_PLUGINS=OFF
cmake --build build/plugin --target SineGrand-au SineGrand-vst3 host au vst3window render
python3 tools/package.py <path to iPlug2>
```

The patch mends four things in iPlug2 that matter in a Mac DAW: the Audio Unit follows the sample rate of the project, the window survives being closed in any order, the DAW keeps its keyboard shortcuts while the window is in front, and a preset may have a long name.

The zip in `dist/` holds `SineGrand.component` and `SineGrand.vst3`, and `INSTALL.txt` says where they go and how to open them although Apple has not checked them. `.github/workflows/mac.yml` does all this for every push to the branch `mac`, and then runs `tools/check_mac.sh` on an Apple Silicon and on an Intel Mac: Steinberg's `validator`, Apple's `auval`, the same `host` as on Windows, and `au` (`test/au.mm`), a small Audio Unit host that also opens the window, and `vst3window` (`test/vst3.mm`) for the window of the VST3. No DAW is among the checks.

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
