// Synthesises the placeholder sounds and the music loop as WAV files without any audio library.
// Existing files are kept, so replaced sounds are safe; pass --force to render everything again.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const force = process.argv.includes('--force');
const RATE = 22050;
const directory = new URL('../public/assets/sounds/', import.meta.url);
mkdirSync(directory, { recursive: true });

// Deterministic noise keeps the output identical between runs.
let seed = 1;
const noise = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed / 2147483647) * 2 - 1;
};
const square = (phase, duty = 0.5) => (phase % 1 < duty ? 1 : -1);
const triangle = (phase) => 4 * Math.abs((phase % 1) - 0.5) - 1;
const saw = (phase) => 2 * (phase % 1) - 1;
const sine = (phase) => Math.sin(phase * 2 * Math.PI);
const WAVES = { square, triangle, saw, sine, thin: (phase) => square(phase, 0.2) };

class Track {
  constructor(seconds) {
    this.data = new Float32Array(Math.round(seconds * RATE));
  }
  /** A note sliding from one frequency to another. Past the end it wraps, so loops have no seam. */
  tone({ at = 0, length, from, to = from, wave = 'square', volume = 0.4, attack = 0.005, decay = 1, vibrato = 0 }) {
    let phase = 0;
    const count = Math.round(length * RATE);
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const seconds = i / RATE;
      const pitch = from * (to / from) ** t * (1 + vibrato * Math.sin(seconds * 36));
      phase += pitch / RATE;
      const envelope = Math.min(1, seconds / attack) * (1 - t) ** decay;
      this.data[(Math.round(at * RATE) + i) % this.data.length] += WAVES[wave](phase) * volume * envelope;
    }
    return this;
  }
  /** Noise through a simple low-pass; smooth closer to 0 is brighter. */
  hiss({ at = 0, length, volume = 0.4, smooth = 0.5, attack = 0.005, decay = 1 }) {
    let value = 0;
    const count = Math.round(length * RATE);
    for (let i = 0; i < count; i++) {
      const t = i / count;
      value = value * smooth + noise() * (1 - smooth);
      const envelope = Math.min(1, i / RATE / attack) * (1 - t) ** decay;
      this.data[(Math.round(at * RATE) + i) % this.data.length] += value * volume * envelope;
    }
    return this;
  }
  notes(list, step, options) {
    list.forEach((frequency, index) => this.tone({ at: index * step, length: step * 1.6, from: frequency, ...options }));
    return this;
  }
  save(name, peak = 0.8, bytes = 2) {
    const url = new URL(`${name}.wav`, directory);
    if (existsSync(url) && !force) return;
    const loudest = this.data.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    const size = this.data.length * bytes;
    const out = Buffer.alloc(44 + size);
    out.write('RIFF', 0);
    out.writeUInt32LE(36 + size, 4);
    out.write('WAVEfmt ', 8);
    out.writeUInt32LE(16, 16);
    out.writeUInt16LE(1, 20);
    out.writeUInt16LE(1, 22);
    out.writeUInt32LE(RATE, 24);
    out.writeUInt32LE(RATE * bytes, 28);
    out.writeUInt16LE(bytes, 32);
    out.writeUInt16LE(bytes * 8, 34);
    out.write('data', 36);
    out.writeUInt32LE(size, 40);
    this.data.forEach((value, i) => {
      const sample = (value / loudest) * peak;
      if (bytes === 2) out.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
      else out.writeUInt8(Math.round(sample * 127) + 128, 44 + i);
    });
    writeFileSync(url, out);
  }
}

const hz = (semitones) => 293.66 * 2 ** (semitones / 12); // from D4

new Track(0.2).tone({ length: 0.18, from: 260, to: 620 }).save('jump', 0.4);
new Track(0.3).tone({ length: 0.12, from: 320, to: 70, volume: 0.6 }).hiss({ at: 0.03, length: 0.25, volume: 0.9, smooth: 0.3, decay: 2 }).save('stomp', 0.7);
new Track(1.6).hiss({ length: 1.5, volume: 1, smooth: 0.85, attack: 0.25 }).hiss({ length: 1.4, volume: 0.15, smooth: 0.2, attack: 0.4 }).save('breath', 0.6);
new Track(0.22).notes([hz(21), hz(26)], 0.06, { wave: 'thin' }).save('brush', 0.45);
new Track(0.6).notes([hz(0), hz(4), hz(7), hz(12)], 0.08, { wave: 'triangle' }).hiss({ at: 0.05, length: 0.08, smooth: 0.2, volume: 0.2 }).save('garlic', 0.7);
new Track(0.8).notes([hz(7), hz(12), hz(16), hz(19), hz(24)], 0.09, { wave: 'thin', vibrato: 0.01 }).save('onion', 0.55);
new Track(0.35).tone({ length: 0.3, from: 420, to: 130, wave: 'saw' }).save('hurt', 0.6);
new Track(0.6).hiss({ at: 0.15, length: 0.06, smooth: 0.1, volume: 0.8 }).tone({ at: 0.17, length: 0.4, from: 220, to: 60, wave: 'saw', vibrato: 0.04 }).save('bite', 0.7);
new Track(0.7).tone({ length: 0.65, from: 700, to: 90, wave: 'triangle' }).save('fall', 0.6);
new Track(0.7).notes([hz(7), hz(11), hz(14), hz(19)], 0.1, { wave: 'triangle' }).notes([hz(19), hz(23), hz(26), hz(31)], 0.1, { wave: 'sine', volume: 0.15 }).save('checkpoint', 0.7);
new Track(0.6).tone({ length: 0.55, from: 200, to: 900, wave: 'sine', vibrato: 0.06 }).tone({ length: 0.55, from: 300, to: 1350, wave: 'sine', vibrato: 0.06, volume: 0.25 }).save('portal', 0.6);
new Track(1.6).notes([hz(0), hz(4), hz(7), hz(12), hz(13), hz(12), hz(16), hz(19)], 0.13, { wave: 'thin' }).notes([hz(-12), hz(-12), hz(-5), hz(-5), hz(-11), hz(-11), hz(-12), hz(-12)], 0.13, { wave: 'triangle', volume: 0.5 }).save('finish', 0.65);
new Track(1.6).notes([hz(12), hz(11), hz(8), hz(7), hz(4), hz(1), hz(0)], 0.18, { wave: 'triangle', vibrato: 0.01 }).save('gameOver', 0.7);
const bat = new Track(0.5);
for (let flap = 0; flap < 5; flap++) bat.hiss({ at: flap * 0.09, length: 0.07, smooth: 0.75, volume: 0.8, attack: 0.02 });
bat.tone({ length: 0.12, from: 1500, to: 2100, wave: 'sine', volume: 0.15 }).save('bat', 0.4);
new Track(0.25).tone({ length: 0.22, from: 150, to: 420, wave: 'triangle', vibrato: 0.05 }).save('spawn', 0.4);
new Track(0.5).hiss({ length: 0.3, volume: 1, smooth: 0.6, decay: 2 }).tone({ length: 0.4, from: 95, to: 45, wave: 'triangle', volume: 0.9, decay: 2 }).save('slam', 0.9);
new Track(0.25).hiss({ length: 0.04, volume: 0.8, smooth: 0.1, decay: 2 }).hiss({ at: 0.09, length: 0.06, volume: 0.6, smooth: 0.3, decay: 2 }).save('shutter', 0.5);
new Track(1.6).notes([hz(0), hz(4), hz(7), hz(11), hz(12), hz(16), hz(19), hz(24)], 0.12, { wave: 'sine', vibrato: 0.004 }).notes([hz(12), hz(16), hz(19), hz(24)], 0.2, { wave: 'thin', volume: 0.06 }).save('bloom', 0.65);
new Track(0.25).hiss({ length: 0.2, volume: 0.8, smooth: 0.35, attack: 0.08 }).save('page', 0.45);
const laugh = new Track(1.4);
for (let i = 0; i < 6; i++) laugh.tone({ at: i * 0.2, length: 0.16, from: 640 - i * 35, to: 470 - i * 30, wave: 'thin', volume: 0.5, vibrato: 0.03 });
laugh.save('laugh', 0.6);
const crunch = new Track(0.3);
for (const at of [0, 0.05, 0.11]) crunch.hiss({ at, length: 0.06, smooth: 0.25, volume: 1 - at * 4, decay: 1.5 });
crunch.save('crunch', 0.5);
new Track(0.3).hiss({ length: 0.22, volume: 0.9, smooth: 0.55, attack: 0.01, decay: 2.5 }).tone({ length: 0.16, from: 180, to: 520, wave: 'saw', volume: 0.25 }).save('dash', 0.55);
const crack = new Track(0.45);
for (const at of [0, 0.04, 0.1, 0.17]) crack.hiss({ at, length: 0.07, smooth: 0.15, volume: 1 - at * 3, decay: 2 });
crack.tone({ length: 0.3, from: 160, to: 50, wave: 'triangle', volume: 0.7, decay: 2 }).save('crack', 0.75);
new Track(0.5).hiss({ length: 0.35, volume: 1, smooth: 0.7, attack: 0.01, decay: 2 }).tone({ length: 0.2, from: 600, to: 180, wave: 'sine', volume: 0.4 }).save('splash', 0.5);
new Track(0.6).tone({ length: 0.5, from: 880, to: 300, wave: 'sine', vibrato: 0.08 }).hiss({ length: 0.3, volume: 0.3, smooth: 0.4 }).save('light', 0.45);
new Track(0.08).tone({ length: 0.07, from: 520, to: 660 }).save('button', 0.3);

// The music: a sitar-like lead in the Bhairav scale (D Eb F# G A Bb C#) over a drone, bass and tabla.
const BEAT = 60 / 126;
const BARS = 16;
const song = new Track(BARS * 4 * BEAT);
const A = [0, null, 4, 5, 7, null, 8, 7, 5, 4, 5, null, 4, 1, 0, null];
const A_END = [0, null, 4, 5, 7, null, 11, 12, 13, 12, 11, 8, 7, null, 7, null];
const B = [12, null, 12, 13, 16, null, 13, 12, 11, 12, 13, 11, 8, null, 7, null];
const B_END = [8, null, 8, 7, 5, 7, 8, 5, 4, 5, 4, 1, 0, null, 0, null];
[A, A_END, A, B_END, B, B, A_END, B_END].forEach((phrase, index) => {
  phrase.forEach((note, eighth) => {
    if (note === null) return;
    const at = (index * 8 + eighth / 2) * BEAT;
    const held = phrase[eighth + 1] === null;
    const length = BEAT * (held ? 1.15 : 0.6);
    // A short slide into the note, as a pulled sitar string.
    song.tone({ at, length, from: hz(note) * 0.97, to: hz(note), wave: 'saw', volume: 0.2, decay: 1.6, vibrato: held ? 0.006 : 0 });
    song.tone({ at, length: length * 0.6, from: hz(note + 12), wave: 'thin', volume: 0.07, decay: 3 });
  });
});
const BASS = [0, 0, 5, 0, 0, 0, 8, 7, 0, 0, 5, 0, 1, 1, 0, 0];
BASS.forEach((root, bar) => {
  for (const [beat, offset] of [[0, 0], [1.5, 0], [2, 7], [3, 0]]) {
    song.tone({ at: (bar * 4 + beat) * BEAT, length: BEAT * 0.8, from: hz(root + offset - 24), wave: 'triangle', volume: 0.34 });
  }
  for (const note of [-12, -5]) {
    song.tone({ at: bar * 4 * BEAT, length: 4.4 * BEAT, from: hz(note), wave: 'saw', volume: 0.035, attack: 0.4, vibrato: 0.003 });
  }
  // Keherwa, an eight-beat folk rhythm: dha ge na ti na ka dhi na.
  ['dha', 'ge', 'na', 'ti', 'na', 'ka', 'dha', 'na'].forEach((stroke, eighth) => {
    const at = (bar * 4 + eighth / 2) * BEAT;
    if (stroke === 'dha' || stroke === 'ge') song.tone({ at, length: 0.22, from: 130, to: 62, wave: 'sine', volume: 0.5, decay: 2 });
    if (stroke === 'dha' || stroke === 'na') song.tone({ at, length: 0.09, from: 440, to: 390, wave: 'sine', volume: 0.24, decay: 2 });
    if (stroke !== 'ge') song.hiss({ at, length: 0.035, smooth: 0.15, volume: stroke === 'ka' ? 0.3 : 0.16, decay: 2 });
  });
});
song.save('music', 0.75, 1);

/** Plays lists of eighth notes, eight to a bar; null is silence or a held note. */
function melody(track, beat, start, notes, options) {
  notes.forEach((note, eighth) => {
    if (note === null) return;
    const held = notes[eighth + 1] === null;
    track.tone({ at: start + (eighth / 2) * beat, length: beat * (held ? 1.2 : 0.6), from: hz(note), ...options });
  });
}

// The bazaar: quick and bright, in Kafi (D E F G A B C) with a bansuri-like flute over a dholak.
{
  const beat = 60 / 138;
  const bars = 16;
  const track = new Track(bars * 4 * beat);
  const one = [7, null, 9, 10, 9, 7, 5, 7, 3, null, 5, 7, 5, 3, 2, 0];
  const two = [0, 2, 3, 5, 7, null, 7, 9, 10, 9, 7, 5, 7, null, null, null];
  const three = [12, null, 14, 15, 14, 12, 10, 12, 9, 10, 9, 7, 9, null, 7, null];
  const four = [5, 7, 5, 3, 2, 3, 2, 0, -2, 0, 2, 3, 0, null, null, null];
  [one, two, one, four, three, four, three, two].forEach((phrase, index) => {
    const start = index * 8 * beat;
    melody(track, beat, start, phrase, { wave: 'sine', volume: 0.3, decay: 1.1, vibrato: 0.006 });
    melody(track, beat, start, phrase.map((note) => (note === null ? null : note + 12)), { wave: 'thin', volume: 0.05, decay: 2 });
  });
  [0, 0, 5, 0, 3, 5, 7, 0, 10, 5, 10, 5, 3, 5, 7, 0].forEach((root, bar) => {
    const at = bar * 4 * beat;
    for (const [eighth, offset] of [[0, 0], [3, 7], [4, 0], [6, 7]]) track.tone({ at: at + (eighth / 2) * beat, length: beat * 0.7, from: hz(root + offset - 24), wave: 'triangle', volume: 0.34 });
    for (const eighth of [2, 5, 7]) track.tone({ at: at + (eighth / 2) * beat, length: 0.16, from: hz(root + 7), wave: 'saw', volume: 0.07, decay: 2 });
    'b.sbs.bs'.split('').forEach((stroke, eighth) => {
      const t = at + (eighth / 2) * beat;
      if (stroke === 'b') track.tone({ at: t, length: 0.2, from: 140, to: 58, wave: 'sine', volume: 0.55, decay: 2 });
      if (stroke === 's') track.hiss({ at: t, length: 0.05, smooth: 0.2, volume: 0.35, decay: 2 }).tone({ at: t, length: 0.07, from: 520, to: 420, wave: 'sine', volume: 0.16, decay: 2 });
      track.hiss({ at: t, length: 0.025, smooth: 0.05, volume: 0.1, decay: 2 });
    });
  });
  track.save('music-bazar', 0.75, 1);
}

// City (Kraków): slow and tired, a few low piano-like notes over a drone.
{
  const beat = 60 / 72;
  const bars = 8;
  const track = new Track(bars * 4 * beat);
  const lines = [
    [0, null, null, null, 3, null, 2, null, 0, null, null, null, -5, null, null, null],
    [-4, null, null, null, 0, null, -2, null, -5, null, null, null, null, null, null, null],
    [0, null, null, null, 3, null, 7, null, 5, null, 3, null, 2, null, null, null],
    [-4, null, 0, null, -2, null, -5, null, 0, null, null, null, null, null, null, null],
  ];
  lines.forEach((notes, index) => {
    notes.forEach((note, eighth) => {
      if (note === null) return;
      const at = (index * 8 + eighth / 2) * beat;
      track.tone({ at, length: 2.2, from: hz(note), wave: 'triangle', volume: 0.3, decay: 2.5 });
      track.tone({ at, length: 1.2, from: hz(note + 12), wave: 'sine', volume: 0.08, decay: 3 });
    });
  });
  [0, -5, -4, -5, 0, -2, -4, 0].forEach((root, bar) => {
    for (const offset of [-24, -17, -12]) track.tone({ at: bar * 4 * beat, length: 4.4 * beat, from: hz(root + offset), wave: 'triangle', volume: 0.12, attack: 0.5, decay: 0.6 });
  });
  track.save('music-city', 0.6, 1);
}

// The ghats: calm and wide, in Bhoopali (D E F# A B), a flute over bells and a soft drone.
{
  const beat = 60 / 88;
  const bars = 16;
  const track = new Track(bars * 4 * beat);
  const one = [7, null, 9, null, 12, null, 9, 7, 4, null, 2, 4, 7, null, null, null];
  const two = [4, null, 7, null, 9, 7, 4, 2, 0, null, 2, null, 4, null, null, null];
  const three = [12, null, 14, 16, 14, null, 12, 9, 7, null, 9, 12, 9, null, 7, null];
  const four = [9, 7, 4, null, 2, 4, 2, null, 0, null, -3, null, 0, null, null, null];
  [one, two, one, four, three, two, three, four].forEach((phrase, index) => {
    melody(track, beat, index * 8 * beat, phrase, { wave: 'sine', volume: 0.32, decay: 0.9, vibrato: 0.008, attack: 0.04 });
  });
  [0, 0, 9, 7, 0, 4, 9, 0, 5, 0, 9, 7, 5, 0, 7, 0].forEach((root, bar) => {
    const at = bar * 4 * beat;
    for (const offset of [-24, -12, -5]) track.tone({ at, length: 4.6 * beat, from: hz(offset === -24 ? root - 24 : offset), wave: 'triangle', volume: offset === -24 ? 0.22 : 0.07, attack: 0.3, decay: 0.7 });
    [0, 7, 12, 7].forEach((offset, step) => track.tone({ at: at + (step + 0.5) * beat, length: 0.9, from: hz(root + offset), wave: 'sine', volume: 0.08, decay: 3 }));
    track.tone({ at, length: 0.25, from: 110, to: 60, wave: 'sine', volume: 0.35, decay: 2 });
    track.tone({ at: at + 2.5 * beat, length: 0.12, from: 330, to: 290, wave: 'sine', volume: 0.14, decay: 2 });
    track.tone({ at: at + 3 * beat, length: 0.12, from: 330, to: 290, wave: 'sine', volume: 0.1, decay: 2 });
  });
  track.save('music-ghaty', 0.7, 1);
}

// Rang Mahal: a worn out filmi dance, in a minor key with a disco bass and a wailing synthesiser.
{
  const beat = 60 / 118;
  const bars = 16;
  const track = new Track(bars * 4 * beat);
  const one = [0, null, 3, 5, 7, null, 8, 7, 5, 3, 5, null, 3, 2, 0, null];
  const two = [7, null, 7, 8, 10, null, 12, 10, 8, 7, 8, 5, 7, null, null, null];
  const three = [12, 15, 14, 12, 11, 12, 8, null, 7, 8, 7, 5, 3, null, 2, null];
  const four = [3, 5, 3, 2, 0, 2, 0, -1, 0, null, 7, null, 0, null, null, null];
  [one, two, one, four, three, two, three, four].forEach((phrase, index) => {
    const start = index * 8 * beat;
    melody(track, beat, start, phrase, { wave: 'saw', volume: 0.16, decay: 1.2, vibrato: 0.012 });
    melody(track, beat, start, phrase.map((note) => (note === null ? null : note + 12)), { wave: 'sine', volume: 0.12, decay: 1.5, vibrato: 0.015 });
  });
  [0, 0, 8, 7, 0, 0, 5, 7, 8, 8, 3, 7, 5, 5, 7, 0].forEach((root, bar) => {
    const at = bar * 4 * beat;
    for (let eighth = 0; eighth < 8; eighth++) track.tone({ at: at + (eighth / 2) * beat, length: beat * 0.4, from: hz(root - 24 + (eighth % 2) * 12), wave: 'triangle', volume: 0.3 });
    for (const offset of [0, 3, 7]) for (const eighth of [1, 3, 5, 7]) track.tone({ at: at + (eighth / 2) * beat, length: 0.12, from: hz(root + offset), wave: 'thin', volume: 0.05, decay: 2 });
    for (let step = 0; step < 4; step++) {
      const t = at + step * beat;
      track.tone({ at: t, length: 0.18, from: 130, to: 50, wave: 'sine', volume: 0.5, decay: 2 });
      if (step % 2) track.hiss({ at: t, length: 0.12, smooth: 0.3, volume: 0.45, decay: 2 });
      track.hiss({ at: t + beat / 2, length: 0.04, smooth: 0.05, volume: 0.2, decay: 2 });
    }
  });
  track.save('music-rangmahal', 0.72, 1);
}

// The palace gardens: a stately, uneasy march in a minor mode, with a harmonium and plucked strings.
{
  const beat = 60 / 96;
  const bars = 16;
  const track = new Track(bars * 4 * beat);
  const one = [0, null, null, 0, 3, null, 2, 0, -1, null, null, 0, 2, null, null, null];
  const two = [3, null, null, 3, 7, null, 5, 3, 2, null, 3, 5, 3, null, 2, null];
  const three = [8, null, 7, null, 5, null, 3, 2, 3, null, 5, 3, 2, null, null, null];
  const four = [7, null, 5, 3, 2, null, 0, null, -1, null, 2, -1, 0, null, null, null];
  [one, two, one, four, three, two, three, four].forEach((phrase, index) => {
    const start = index * 8 * beat;
    melody(track, beat, start, phrase, { wave: 'triangle', volume: 0.3, decay: 1.6 });
    if (index > 1) melody(track, beat, start, phrase.map((note) => (note === null ? null : note + 12)), { wave: 'thin', volume: 0.07, decay: 2.5 });
  });
  [0, 0, 8, 7, 0, 5, 7, 0, 8, 3, 5, 7, 8, 5, 7, 0].forEach((root, bar) => {
    const at = bar * 4 * beat;
    for (const offset of [-24, -12, -5]) track.tone({ at, length: 4.3 * beat, from: hz(root + offset), wave: 'saw', volume: offset === -24 ? 0.1 : 0.045, attack: 0.25, decay: 0.5, vibrato: 0.002 });
    for (let step = 0; step < 4; step++) {
      const t = at + step * beat;
      track.tone({ at: t, length: 0.5, from: hz(root + [-12, -5, 0, -5][step]), wave: 'triangle', volume: 0.16, decay: 2.5 });
      if (step % 2 === 0) track.tone({ at: t, length: 0.22, from: 100, to: 52, wave: 'sine', volume: 0.4, decay: 2 });
      if (step === 3) for (const extra of [0, 0.25, 0.5]) track.hiss({ at: t + extra * beat, length: 0.06, smooth: 0.35, volume: 0.22, decay: 2 });
    }
  });
  track.save('music-ogrody', 0.7, 1);
}

// The throne room: a fast, insistent chase with a drone and drums.
{
  const beat = 60 / 138;
  const bars = 16;
  const track = new Track(bars * 4 * beat);
  const one = [0, 0, 1, 0, 4, 1, 0, null, 0, 0, 1, 4, 5, 4, 1, 0];
  const two = [7, 7, 8, 7, 5, 4, 5, null, 4, 5, 4, 1, 0, null, 1, null];
  const three = [12, null, 11, 8, 7, null, 8, 7, 5, 4, 5, 7, 8, 7, 5, 4];
  const four = [1, 4, 5, 4, 1, 0, 1, 4, 5, 7, 8, 11, 12, null, null, null];
  [one, two, one, four, three, two, three, four].forEach((phrase, index) => {
    const start = index * 8 * beat;
    melody(track, beat, start, phrase, { wave: 'thin', volume: 0.12, decay: 2 });
    melody(track, beat, start, phrase.map((note) => (note === null ? null : note - 12)), { wave: 'saw', volume: 0.1, decay: 1.5 });
  });
  for (let bar = 0; bar < bars; bar++) {
    const at = bar * 4 * beat;
    const root = [0, 0, 1, 0, 5, 4, 1, 0][bar % 8];
    track.tone({ at, length: 4.2 * beat, from: hz(root - 24), wave: 'saw', volume: 0.1, attack: 0.1, decay: 0.4 });
    for (let step = 0; step < 8; step++) {
      const t = at + (step * beat) / 2;
      track.tone({ at: t, length: 0.2, from: hz(root - 12), wave: 'triangle', volume: step % 2 ? 0.1 : 0.2, decay: 3 });
      if (step % 4 === 0 || step === 3) track.tone({ at: t, length: 0.2, from: 110, to: 48, wave: 'sine', volume: 0.5, decay: 2 });
      if (step % 4 === 2) track.hiss({ at: t, length: 0.12, smooth: 0.5, volume: 0.4, decay: 2 });
      track.hiss({ at: t, length: 0.04, smooth: 0.2, volume: 0.14, decay: 2 });
    }
  }
  track.save('music-tron', 0.7, 1);
}

// Holi: a joyful dance with claps.
{
  const beat = 60 / 128;
  const bars = 16;
  const track = new Track(bars * 4 * beat);
  const one = [0, 4, 7, 4, 9, 7, 4, null, 5, 7, 9, 7, 4, 2, 0, null];
  const two = [12, null, 9, 7, 9, 12, 9, 7, 5, 4, 5, 7, 4, null, 2, null];
  const three = [4, 4, 7, 7, 9, 9, 12, null, 14, 12, 9, 7, 9, null, 7, null];
  const four = [12, 14, 16, 14, 12, 9, 7, 9, 7, 5, 4, 2, 0, null, 0, null];
  [one, two, one, four, three, two, three, four].forEach((phrase, index) => {
    const start = index * 8 * beat;
    melody(track, beat, start, phrase, { wave: 'triangle', volume: 0.3, decay: 1.8 });
    melody(track, beat, start, phrase.map((note) => (note === null ? null : note + 12)), { wave: 'thin', volume: 0.09, decay: 2.5 });
  });
  [0, 0, 5, 0, 9, 5, 7, 7, 0, 9, 5, 7, 0, 9, 7, 0].forEach((root, bar) => {
    const at = bar * 4 * beat;
    for (const offset of [-24, -12, -8, -5]) track.tone({ at, length: 4.1 * beat, from: hz(root + offset), wave: 'saw', volume: offset === -24 ? 0.09 : 0.035, attack: 0.1, decay: 0.5 });
    for (let step = 0; step < 8; step++) {
      const t = at + (step * beat) / 2;
      if ([0, 3, 4, 6].includes(step)) track.tone({ at: t, length: 0.22, from: step % 4 ? 170 : 110, to: step % 4 ? 90 : 52, wave: 'sine', volume: 0.5, decay: 2 });
      if (step % 4 === 2) track.hiss({ at: t, length: 0.1, smooth: 0.45, volume: 0.45, decay: 2 });
      if (step % 2) track.hiss({ at: t, length: 0.05, smooth: 0.15, volume: 0.2, decay: 2 });
    }
  });
  track.save('music-holi', 0.7, 1);
}
