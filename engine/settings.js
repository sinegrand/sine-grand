// Sine Grand, part 0: every setting. plugin/settings.h holds the same list for the plug-in; tools/build.py stops when the two differ.
// id: [number in the plug-in, lowest, highest, normal]. The number is saved in projects: only add at the end.
const SETTINGS = {
  vol: [0, 0, 100, 70], touch: [1, -50, 50, 0], room: [2, 0, 1, 1],
  tone: [3, -50, 50, 0], reverb: [4, 0, 100, 18], space: [5, 0, 5, 2], length: [6, -50, 50, 0], predelay: [7, 0, 200, 0], air: [8, -50, 50, 0],
  low: [9, 0, 127, 0], high: [10, 0, 127, 127], range: [11, 0, 200, 100],
  color: [12, -50, 50, 0], knock: [13, 0, 200, 100], release: [14, -50, 50, 0], resonance: [15, 0, 100, 30], variation: [16, 0, 100, 30],
  bass: [17, -12, 12, 0], mid: [18, -12, 12, 0], treble: [19, -12, 12, 0], width: [20, 0, 200, 100],
  comp: [21, 0, 100, 0], warmth: [22, 0, 100, 0], chorus: [23, 0, 100, 0], lofi: [24, 0, 100, 0],
  pitch: [25, 415, 466, 440], transpose: [26, -12, 12, 0], detune: [27, 0, 50, 0],
  thresh: [28, -60, 0, -20], ratio: [29, 1, 10, 2], attack: [30, 1, 100, 15], recover: [31, 30, 1000, 200], makeup: [32, 0, 18, 3],      // the compressor. comp (21) is its mix, 0: off
  flip: [33, 0, 1, 0],                                                     // 1: the pedal that is plugged in works the wrong way round
                                                                           // 34 is not used: the plug-in keeps an empty place there, so that the numbers after it stay what they are in saved projects
  exact: [35, 0, 1, 0],                                                    // 1: every key exactly on its standard pitch. 0: tuned like a real piano, see SHARP
  piano: [36, 0, 1, 1],                                                    // which piano: see PIANOS. Projects from before there were two open with 0, the one they were made with
  mics: [37, 0, 100, 0],                                                   // from the microphones over the strings (0) to the ones out in front of the open lid (100). Only for a piano that was recorded with both
};
// The pianos, in the order of the setting "piano": what it is called here, the name people see, the files in data/ it is made of (near microphones, far microphones), and which MIDI velocity each of the
// eight measured strengths belongs to. The second one was played more softly at the same step, so its steps sit lower and closer together there: a light touch is as loud as on the first piano
const PIANOS = [["salamander", "Salamander", ["salamander"], [13.5, 30, 40, 53.5, 76.5, 92.5, 108.5, 124]], ["steinway", "Concert D", ["steinway-near", "steinway-far"], [10, 18, 30, 46, 67, 90, 108, 124]]];
// How far every key (A0 to C8) is from its standard pitch, in cents, as a real piano is tuned: the lowest a little flat, the highest a little sharp. Measured from the sound: the loud partials
// together up to C3, the first partial alone from C4, and where its energy lies from C7 up. "exact" takes it away again. One list for each piano, plugin/settings.h holds the same ones
const SHARP = [[
  -7.4, -7.7, -5.6, -5.1, -5.4, -5.6, -5.9, -6.3, -5.3, -5.5, -5.4, -5.5, -5.2, -5.1, -4.1, -4.2, -4.5, -4.7, -6.2, -6.4, -2.3, -2.1,
  -2.3, -3.6, -3.7, -2.9, 0.0, -0.2, -1.1, -1.0, -0.9, -0.8, -2.0, -1.1, -1.5, 0.4, 0.2, 0.1, 0.5, -0.5, 1.4, 1.6, 1.3, 1.3,
  -1.3, -1.4, -1.6, -1.8, -1.4, -1.7, 2.8, 0.6, 0.1, 1.2, 1.1, 1.1, 1.4, 1.4, 1.3, 2.9, 2.9, 3.2, 3.5, 3.7, 3.2, 2.3,
  3.4, 2.5, 4.5, 4.8, 5.2, 5.6, 6.2, 6.0, 11.2, 9.9, 11.3, 15.7, 13.7, 11.5, 21.8, 29.4, 27.4, 24.9, 25.4, 23.8, 28.0, 25.8], [
  -3.0, -2.6, -4.1, -4.1, -4.1, -3.6, -3.7, -3.9, -3.8, -4.1, -4.2, -4.4, -4.4, -4.5, -2.5, -2.2, -1.4, -2.4, -2.7, -2.7, -3.3, -3.1,
  -3.6, -1.9, -2.0, -1.9, -2.1, -1.7, -2.0, 0.9, 1.0, 1.6, -0.4, -1.1, -1.3, 1.6, 1.5, 1.3, -1.0, -1.2, -1.2, 1.7, 1.5, 1.3,
  -4.6, -4.6, -0.1, -0.5, -0.5, -0.5, 1.3, 0.9, 0.9, 0.9, 0.9, 0.9, 3.9, 3.9, 3.7, 4.0, 3.9, 3.8, 2.3, 2.3, 2.3, 5.1,
  5.5, 5.8, 7.1, 8.2, 8.9, 9.7, 9.8, 10.5, 12.6, 11.2, 13.3, 22.0, 17.5, 17.4, 25.9, 24.1, 22.8, 35.9, 34.2, 32.1, 39.0, 40.3]];
const tuned = (s, tone) => s.pitch / 440 * (s.exact > .5 ? 2 ** (-SHARP[s.piano > .5 ? 1 : 0][tone - 21] / 1200) : 1);      // what every frequency of this key is multiplied by
const normal = () => Object.fromEntries(Object.entries(SETTINGS).map(([k, v]) => [k, v[3]]));

// how hard a key really counts: the velocity curve. v: 0 to 127, what the keyboard sends
const strength = (v, s) => s.low + (s.high - s.low) * (v / 127) ** (2 ** (-s.touch / 50));

// how much the compressor takes away (dB) from something this loud (dB): nothing below the threshold, a soft corner 8 dB wide, then everything above it divided by the ratio
const pressed = (loud, s) => { const o = loud - s.thresh, q = 1 - 1 / s.ratio; return o <= -4 ? 0 : o >= 4 ? q * o : q * (o + 4) ** 2 / 16; };

const ROOMS = [["Room", .5, .6], ["Chamber", 1.2, .6], ["Hall", 2.5, .42], ["Plate", 2, .75], ["Cathedral", 6.5, .3], ["Shimmer", 5, .5]];      // the setting "space": name, seconds until it is gone, and how much of that is left at 6 kHz
const ringing = s => { const [, seconds, part] = ROOMS[Math.round(s.space)], all = seconds * 4 ** (s.length / 50); return [all, all * Math.min(.95, Math.max(.05, part * 2 ** (s.air / 25)))]; };      // seconds: the whole room, and its highs

// Ready-made sounds: [kind of music, name, what differs from normal]. They leave alone what belongs to the player and the room: volume, velocity curve, tuning, transposition, room noise.
const KEEP = ["vol", "touch", "low", "high", "room", "pitch", "transpose", "flip", "exact", "piano", "mics"];
const SOUNDS = [
  ["classical", "Concert Grand", {}],
  ["classical", "Recital Hall", { reverb: 34, length: 8, resonance: 40, tone: -5, width: 112, range: 110 }],
  ["classical", "Close & Dry", { reverb: 0, resonance: 20 }],
  ["pop", "Pop Bright", { color: 4, tone: 8, bass: -3, mid: -4, comp: 100, thresh: -16, ratio: 2, attack: 20, recover: 160, makeup: 1.5, reverb: 17, space: 3, length: -10, range: 90, width: 120, variation: 50 }],
  ["pop", "Slow Ballad", { color: -10, tone: -4, bass: -2, mid: -2, comp: 100, thresh: -14, ratio: 1.8, attack: 30, recover: 250, makeup: 1, reverb: 32, space: 3, length: 12, predelay: 30, chorus: 6, width: 115 }],
  ["jazz", "Jazz Club", { tone: -6, bass: 1, mid: -1, comp: 100, thresh: -16, ratio: 1.5, attack: 30, recover: 250, makeup: 0.5, warmth: 16, release: 6, reverb: 26, space: 0, length: 10, width: 80 }],
  ["jazz", "Late Trio", { color: -14, tone: -15, bass: 1, warmth: 20, reverb: 20, space: 1, width: 70, knock: 80 }],
  ["cinematic", "Soft Score", { color: -42, tone: -13, bass: -1, comp: 100, thresh: -19, ratio: 1.8, attack: 40, recover: 300, makeup: 1.5, range: 70, reverb: 38, length: 16, resonance: 45, knock: 80 }],
  ["cinematic", "Cathedral", { color: -12, bass: -2, reverb: 40, space: 4, width: 120 }],
  ["cinematic", "Deep Trailer", { color: 14, tone: -20, bass: 4, mid: -2, comp: 100, thresh: -17, ratio: 1.8, attack: 40, recover: 300, makeup: 1.5, warmth: 28, reverb: 32, space: 4, length: -12, width: 125 }],
  ["lofi", "Dusty Tape", { color: -20, mid: -3, lofi: 60, warmth: 34, comp: 100, thresh: -16, ratio: 2.2, attack: 15, recover: 200, makeup: 2.5, reverb: 16, space: 0, release: 8, width: 65, variation: 45 }],
  ["lofi", "Bedroom Beat", { color: -12, tone: -8, lofi: 34, chorus: 7, comp: 100, thresh: -16, ratio: 2, attack: 12, recover: 120, makeup: 2, warmth: 24, reverb: 18, space: 1, width: 85, variation: 45 }],
  ["ambient", "Slow Cloud", { color: -26, bass: -3, chorus: 14, release: 30, reverb: 46, space: 4, length: 14, resonance: 35, knock: 70, width: 130 }],
  ["ambient", "Glass Shimmer", { color: -22, bass: -4, mid: -1, release: 20, reverb: 43, space: 5, resonance: 35, knock: 60, width: 125 }],
  ["rock", "Rock Stage", { tone: 3, bass: -3, comp: 100, thresh: -13, ratio: 3, attack: 12, recover: 120, makeup: 1, warmth: 22, range: 95, reverb: 18, space: 0, width: 120, resonance: 20, variation: 100 }],
  ["rock", "House Keys", { tone: 8, bass: -5, comp: 100, thresh: -12, ratio: 3, attack: 10, recover: 90, makeup: 1, warmth: 12, range: 80, release: -10, reverb: 20, space: 3, length: -26, resonance: 15, variation: 100 }],
  ["vintage", "Honky-Tonk", { tone: 4, bass: -4, detune: 8, comp: 100, thresh: -16, ratio: 2.5, attack: 12, recover: 150, makeup: 2.5, width: 75, reverb: 20, space: 0, variation: 80 }],
  ["vintage", "Old Upright", { detune: 4, tone: -5, bass: -4, mid: 2, treble: -4, comp: 100, thresh: -13, ratio: 2.5, attack: 10, recover: 200, makeup: 1.5, warmth: 18, knock: 120, width: 60, reverb: 20, space: 0, resonance: 20, variation: 70 }],
];
const soundOf = i => ({ ...Object.fromEntries(Object.entries(normal()).filter(([k]) => !KEEP.includes(k))), ...SOUNDS[i][2] });
