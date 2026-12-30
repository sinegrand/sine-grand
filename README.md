# Sine Grand

Two 88-key grand pianos with **no recordings inside**. Every note is calculated live from hundreds of decaying sine waves plus a little shaped noise. Both pianos, effects included, are one HTML file of about <!--page-->6.6 MB<!--/page-->. It also comes as a VST3 plug-in for Windows ([plugin/](plugin/README.md)).

[繁體中文](README.zh-TW.md)

[![A video of Sine Grand, 1 minute 50, on YouTube](docs/video.jpg)](https://www.youtube.com/watch?v=af-yaaZHm4U)

![Sine Grand playing a chord](docs/screenshot.png)

## Play it

**In a browser:** play it right now at **[sinegrand.github.io](https://sinegrand.github.io/)**. To keep it, get `sine-grand.html` from the [releases](../../releases) and open it in Chrome, Edge or Brave. Nothing to install, no network needed.

**In a DAW (Windows, VST®3):** get the `windows-vst3` zip from the same page, copy the folder `SineGrand.vst3` to `C:\Program Files\Common Files\VST3` and restart the DAW.

<picture><source media="(prefers-color-scheme: dark)" srcset="site/img/vst-compatible-negative.svg"><img src="site/img/vst-compatible.svg" width="116" height="108" alt="VST Compatible. VST is a registered trademark of Steinberg Media Technologies GmbH."></picture>

The two small pianos under the name switch between **Concert D**, which is there at first, and **Salamander**. Each has its own look. In the browser version:

- **MIDI keyboard:** click the round MIDI socket next to the pedals. Velocity and sustain pedal work. If the pedal works the wrong way round, click the arrows next to the pedals.
- **Computer keyboard:** two octaves starting at `Z` and `Q`. Arrows change octave and strength, the space bar is the pedal.
- **Mouse or touch:** the closer to the front edge of a key, the louder.

## Sounds and settings

The front page has volume, tone, reverb and a list of 18 sounds by style: classical, pop, jazz, film, lo-fi, ambient, rock, dance and vintage. One needle shows the output level, the louder of left and right. The sliders button at the bottom right opens the second page, with three pictures you can drag:

- **Velocity:** what a key press turns into.
- **Reverb:** how much, how late (pre-delay), how long, and how fast the highs die (dashed). Six kinds of space.
- **Compressor:** threshold and ratio, with the level and what is being taken away, live. Attack, release, make-up and mix are knobs.

**Microphones** is a small piano in the round: drag the microphones, or turn the piano. It moves you from close over the strings to 1.5 m away, in front of the open lid. Only Concert D was recorded with both pairs; the microphones of Salamander are fixed, and a line in the picture says so. The piano can still be turned. It is not a seat in the hall: use the reverb for that.

Also there: dynamic range, color, hammer noise, release, pedal resonance, bass, mid, treble, stereo width, warmth, chorus, lo-fi, tuning, transpose and unison detune.

![The second page](docs/settings.png)

English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch, Italiano.

## Where the sound comes from

Two sets of recordings were measured. None of them is included.

**Concert D** was measured from the **bitKlavier Grand Sample Library**, [Piano Bar](https://doi.org/10.34770/r75s-9j74) and [Stage Lid ORTF](https://doi.org/10.34770/csaa-6a71) Mic Images, by **Matthew Wang, Andrés Villalta, Jeffrey Gordon, Katie Chou, Christien Ayers and Daniel Trueman**, Princeton University, recordings of a Steinway D grand published under **[CC BY 4.0](licences/CC-BY-4.0.txt)**.

**Salamander** was measured from **[Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3) by Alexander Holm**, recordings of a Yamaha C5 grand published under **[CC BY 3.0](licences/CC-BY-3.0.txt)**.

Both licences allow using and changing the work, also commercially, as long as the authors are named. What was changed: 30 keys at eight velocities were analysed into numbers, every key was tuned again, and the two pianos were matched in loudness. The authors and the makers of the pianos are not connected with this project and do not endorse it. The same notice is inside the instrument under “Credits”. Where and when the licences were checked is written down in [THIRD_PARTY.md](THIRD_PARTY.md).

## How it works

1. 30 notes of each sampled grand (every third key, eight velocities each) were taken apart into numbers: for every partial, the frequency, level, phase and decay of each of the one to four modes that beat against each other. The knock of the hammer became about a hundred short sines, the rest became ten bands of noise over time.
2. Those numbers are the three files in `data/`, <!--data-->4.8 MB<!--/data--> together: one for Salamander, two for Concert D, near and far microphones. They hold no audio. Between near and far the levels are blended before the note starts, so the microphones cost no extra sines.
3. When a key goes down, the two nearest velocities are blended, and keys that were not measured are blended from their two measured neighbours. The audio thread then only adds up sines. The inner loop is a 518-byte WebAssembly SIMD kernel with a plain JavaScript fallback.
4. On release, high partials die faster than low ones, as under a real damper. The top 19 keys have no damper, like the real thing.

The strings on screen show the sound, not the mechanics. The struck string swings in the mix of its own partials, and the strings that sit at the pitch of those partials light up, so you can see what one note is made of. A slider on the second page makes them brighter or dimmer, or leaves only the strings you strike. In a real piano the dampers keep most of those other strings still unless the pedal is down. The knock of the hammer is left out of the picture: it has low pitches in it, and low strings flashing under a high note look wrong.

## How much processor it takes

Percent of **one** core, measured on a desktop processor from 2017 (Intel i7-8700), 48 kHz, buffer of 256 samples. None of them had a dropout.

| | One core |
| --- | --- |
| Both hands, with the pedal | 3% |
| Ten-finger chords, pedal held | 10% |
| Hammering at random, 80 notes ringing | 26% |

The strings on screen are drawn by the graphics card and come on top: about a third of one core while the window is open, next to nothing while no note sounds. The string button on the second page makes them lighter or switches them off, and a closed plug-in window takes nothing. The browser version needs about three times as much for the sound as the plug-in.

## Known limits

- Other strings ring along only while the pedal is down. That is a simplified model, and there is no half pedal.
- The mechanical noise of releasing a key or moving the pedal is missing.
- From C5 upwards it is less close to the original than in the middle.
- Eight velocities were measured, what lies between them is blended. “Variation” makes repeated notes differ a little, but it is not a set of separate recordings.

## Build

```
python tools/build.py
```

This writes `dist/sine-grand.html`. Python 3.9 or later, no packages. To run the checks in a real browser: `pip install playwright`, then `python tools/check_page.py <path to Chrome, Edge or Brave>`.

| Folder | What is in it |
| --- | --- |
| `engine/` | the sound: `numbers.js` (data to sines), `player.js` (audio thread), `effects.js` (reverb and the rest), `settings.js` (every setting, the two pianos and all 18 sounds), `kernel.wasm` |
| `ui/` | the page: keys, controls, the picture of the strings, the words in ten languages |
| `plugin/` | the same engine in C++, as a VST3 plug-in |
| `data/` | the measured numbers, one file for each piano and pair of microphones |
| `tools/` | build, checks, screenshots, packing the plug-in |

## Licence

Code: [MIT](LICENSE). Measured from **bitKlavier Grand Sample Library by Matthew Wang, Andrés Villalta, Jeffrey Gordon, Katie Chou, Christien Ayers and Daniel Trueman (CC BY 4.0)** and **Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0)**. Details in [THIRD_PARTY.md](THIRD_PARTY.md).

VST is a registered trademark of Steinberg Media Technologies GmbH.
