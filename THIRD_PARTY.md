# Third-party material

| What | Used for | Licence |
| --- | --- | --- |
| [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3), Alexander Holm | `data/salamander.bin` was measured from these recordings. The recordings themselves are not included. | CC BY 3.0, full text in [licences/CC-BY-3.0.txt](licences/CC-BY-3.0.txt). Changes: see below. |
| bitKlavier Grand Sample Library, [Piano Bar Mic Image](https://doi.org/10.34770/r75s-9j74) and [Stage Lid ORTF Mic Image](https://doi.org/10.34770/csaa-6a71), Matthew Wang, Andrés Villalta, Jeffrey Gordon, Katie Chou, Christien Ayers, Daniel Trueman, Princeton University | `data/steinway-near.bin` and `data/steinway-far.bin` were measured from these recordings. The recordings themselves are not included. | CC BY 4.0, full text in [licences/CC-BY-4.0.txt](licences/CC-BY-4.0.txt). Changes: see below. |
| [Lato](https://www.latofonts.com/), Łukasz Dziedzic | The word “Sine Grand” in the page header is drawn from Lato outlines. The font file is not included. | SIL Open Font License 1.1 |

## What was changed

The same for both pianos: 30 notes at eight velocities were analysed into frequencies, levels, phases, decay times and noise levels, every note was tuned again and the pianos were matched in loudness (`tools/tuning.py`). No recording, and no part of one, is included.

## Where Salamander comes from

- Work: **Salamander Grand Piano V3**, a Yamaha C5 recorded at 48 kHz, 24 bit, 16 velocity layers, by **Alexander Holm**.
- Source: <https://archive.org/details/SalamanderGrandPianoV3>. The licence field of that page (checked on 28 December 2026) says `http://creativecommons.org/licenses/by/3.0/`, creator “Alexander Holm”, date 2011-08-12.
- On his own page, <https://rytmenpinne.wordpress.com/sounds-and-such/salamander-grandpiano/>, the author says that since 4 March 2022 the recordings are in the public domain ([copy of the page from 12 December 2026](https://web.archive.org/web/20261212044650/https://rytmenpinne.wordpress.com/sounds-and-such/salamander-grandpiano/)). Sine Grand follows the stricter terms anyway and names him.
- What CC BY 3.0 asks for, and where it is done: author, title, source address, licence address and a note of what was changed are in the instrument itself (“Credits”), in the first lines of `sine-grand.html`, in both README files and here. The full licence text is in this repository and in the plug-in zip.

## Where Concert D comes from

- Work: **bitKlavier Grand Sample Library**, a Steinway D recorded at Princeton University at 16 velocities with several pairs of microphones at once. Two of them are used: **Piano Bar Mic Image** (2021), close over the strings, and **Stage Lid ORTF Mic Image** (2022), about 1.5 m from the strings in front of the open lid.
- Authors: **Matthew Wang, Andrés Villalta, Jeffrey Gordon, Katie Chou, Christien Ayers, Daniel Trueman**. Publisher: Princeton University.
- Source: <https://doi.org/10.34770/r75s-9j74> and <https://doi.org/10.34770/csaa-6a71>. Princeton's catalogue entries for both ([one](https://datacommons.princeton.edu/discovery/catalog/doi-10-34770-r75s-9j74), [two](https://datacommons.princeton.edu/discovery/catalog/doi-10-34770-csaa-6a71), checked on 29 December 2026) give the licence as Creative Commons Attribution 4.0 International.
- What CC BY 4.0 asks for (authors, title, source, licence, a note of what was changed, no suggestion that the authors endorse it) is done in the same places as above.
- The licence does not cover trademarks (section 2(b)(2)). That is why the piano is called “Concert D” here. The maker of the recorded piano is named only to say what was recorded. Steinway is a trademark of its owner, who is not connected with this project and does not endorse it.

## Only in the plug-in

The build fetches all of this code; the only things from it in the repository are `plugin/config.h` and the two `Info.plist` files, which follow an iPlug2 example:

| What | Used for | Licence |
| --- | --- | --- |
| [iPlug2](https://github.com/iPlug2/iPlug2), the iPlug 2 developers, with [WDL](https://www.cockos.com/wdl/), Cockos Incorporated | the shell around the engine | zlib-style |
| [VST3 SDK](https://github.com/steinbergmedia/vst3sdk), Steinberg Media Technologies GmbH | the VST3 format | MIT |
| [WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2), Microsoft Corporation | shows the window on Windows | BSD 3-Clause |
| [WIL](https://github.com/microsoft/wil), Microsoft Corporation | helper code for WebView2 | MIT |
| [JSON for Modern C++](https://github.com/nlohmann/json), Niels Lohmann | messages between engine and window | MIT |
| [Destroy FX AU Utilities](http://destroyfx.org/), Sophia Poirier, in the form that comes with iPlug2 | presets in the Audio Unit, only on a Mac | BSD 3-Clause |

Anyone who passes on the built plug-in has to pass on their licence texts as well. `tools/package.py` puts them all into the zip.

Licence texts: [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), [SIL OFL 1.1](https://openfontlicense.org/).

VST is a registered trademark of Steinberg Media Technologies GmbH. The VST Compatible logo is theirs too. It is shown the way their usage guidelines ask for and is not covered by the licence of this project. No piano maker, and none of the companies above, is connected with this project or endorses it.
