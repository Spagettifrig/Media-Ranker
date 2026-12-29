/**
 * The recap's soundtrack, written for it and played live.
 *
 * It works the way music in games does: one piece that never stops, made of
 * layers (pad, bass, arpeggio, tune, drums) that come and go with the scene.
 * Every mood shares a tempo and a key, so any scene can follow any other
 * without a seam. A song the user picked from their own files can take over
 * for a scene, and the score comes back underneath when it ends.
 */
const BPM = 104;
const STEP = 60 / BPM / 4; // a sixteenth note
const LOOKAHEAD = 0.14;

const hz = (note) => 440 * 2 ** ((note - 69) / 12);

/* Four bars each. `bass` is the root; `notes` the voicing the pad holds and the arpeggio walks. F major / D minor throughout. */
const F = { bass: 41, notes: [57, 60, 64, 65] };
const C = { bass: 36, notes: [55, 60, 64, 67] };
const Dm = { bass: 38, notes: [57, 60, 62, 65] };
const Bb = { bass: 34, notes: [58, 62, 65, 69] };
const Gm = { bass: 43, notes: [58, 62, 65, 67] };
const A = { bass: 33, notes: [57, 61, 64, 67] };
const CHORDS = { bright: [F, C, Dm, Bb], wistful: [Dm, Bb, F, C], dark: [Dm, Gm, Bb, A], lift: [Bb, C, Dm, F] };

/* The tune, as [sixteenth, note, length] per bar. Built to sit over `lift` and `bright`. */
const TUNE = [
  [[0, 77, 3], [3, 76, 3], [6, 72, 6]],
  [[0, 74, 3], [3, 72, 3], [6, 67, 6], [12, 69, 4]],
  [[0, 69, 3], [3, 72, 3], [6, 74, 8]],
  [[0, 77, 4], [4, 79, 4], [8, 81, 8]],
];

const MOODS = {
  open: { chords: 'wistful', pad: 1, arp: 0.5, bass: 0.35, tune: 0, kick: 0, snare: 0, hat: 0 },
  drive: { chords: 'bright', pad: 0.5, arp: 0.7, bass: 0.9, tune: 0, kick: 0.9, snare: 0.7, hat: 0.6 },
  stroll: { chords: 'bright', pad: 0.6, arp: 0.6, bass: 0.6, tune: 0, kick: 0.45, snare: 0, hat: 0.5 },
  dark: { chords: 'dark', pad: 1, arp: 0.25, bass: 0.8, tune: 0, kick: 0.6, snare: 0, hat: 0.15 },
  tense: { chords: 'dark', pad: 0.9, arp: 1.1, bass: 0, tune: 0, kick: 0, snare: 0, hat: 0.8 },
  build: { chords: 'lift', pad: 0.6, arp: 0.9, bass: 0.9, tune: 0, kick: 1, snare: 0.4, hat: 0.9, four: true },
  triumph: { chords: 'lift', pad: 0.8, arp: 0.8, bass: 1, tune: 0.9, kick: 1, snare: 0.9, hat: 0.8, four: true },
  calm: { chords: 'wistful', pad: 0.9, arp: 0.15, bass: 0.3, tune: 0.45, kick: 0, snare: 0, hat: 0 },
};
const LAYERS = ['pad', 'arp', 'bass', 'tune', 'kick', 'snare', 'hat'];
const LEVEL = { pad: 0.2, arp: 0.3, bass: 0.17, tune: 0.3, kick: 0.34, snare: 0.34, hat: 0.24 };

function noiseBuffer(ctx, seconds, shape) {
  const buffer = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * shape(i / data.length);
  }
  return buffer;
}

/** Works on a live or an offline context, so the score can be rendered and measured. */
export function createScore(ctx) {
  const master = ctx.createGain();
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -16;
  squash.ratio.value = 4;
  const meter = ctx.createAnalyser();
  meter.fftSize = 256;
  const ceiling = ctx.createDynamicsCompressor(); // nothing gets past this, whatever the layers add up to
  ceiling.threshold.value = -5;
  ceiling.knee.value = 0;
  ceiling.ratio.value = 20;
  ceiling.attack.value = 0.002;
  ceiling.release.value = 0.08;
  const out = ctx.createGain();
  out.gain.value = 0.8;
  master.connect(squash).connect(ceiling).connect(out).connect(meter).connect(ctx.destination);
  master.gain.value = 0.9;

  const score = ctx.createGain(); // everything written here; ducks under a user's song
  score.connect(master);
  const songs = ctx.createGain();
  songs.connect(master);

  const reverb = ctx.createConvolver();
  reverb.buffer = noiseBuffer(ctx, 2.6, (t) => (1 - t) ** 3);
  const wet = ctx.createGain();
  wet.gain.value = 0.32;
  reverb.connect(wet).connect(score);

  const echo = ctx.createDelay(1);
  echo.delayTime.value = STEP * 3;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.34;
  echo.connect(feedback).connect(echo);
  echo.connect(score);
  echo.connect(reverb);

  const layer = Object.fromEntries(LAYERS.map((name) => {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(score);
    if (name === 'pad' || name === 'tune' || name === 'snare') gain.connect(reverb);
    if (name === 'arp' || name === 'tune') gain.connect(echo);
    return [name, gain];
  }));
  const hiss = noiseBuffer(ctx, 0.4, () => 1);

  let mood = MOODS.open;
  let step = 0;
  let due = 0;
  let timer = null;
  let playing = null;

  function voice(type, note, at, length, out, { gain = 1, attack = 0.005, release = 0.08, cutoff = 0, detune = 0 }) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = hz(note);
    osc.detune.value = detune;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(gain, at + attack);
    env.gain.setValueAtTime(gain, Math.max(at + attack, at + length - release));
    env.gain.linearRampToValueAtTime(0.0001, at + length + release);
    if (cutoff) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, at);
      osc.connect(filter).connect(env);
    } else osc.connect(env);
    env.connect(out);
    osc.start(at);
    osc.stop(at + length + release + 0.05);
  }

  function burst(at, length, out, type, frequency, gain) {
    const source = ctx.createBufferSource();
    source.buffer = hiss;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, at);
    env.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(env).connect(out);
    source.start(at, 0, length + 0.02);
  }

  function kick(at, gain = 1) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.frequency.setValueAtTime(140, at);
    osc.frequency.exponentialRampToValueAtTime(44, at + 0.12);
    env.gain.setValueAtTime(gain, at);
    env.gain.exponentialRampToValueAtTime(0.0001, at + 0.34);
    osc.connect(env).connect(layer.kick);
    osc.start(at);
    osc.stop(at + 0.36);
  }

  function schedule(at) {
    const sixteenth = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const chord = CHORDS[mood.chords][bar];

    if (sixteenth === 0) {
      for (const note of chord.notes) {
        voice('sawtooth', note, at, STEP * 16, layer.pad, { gain: 0.3, attack: 0.35, release: 0.45, cutoff: 1100, detune: -7 });
        voice('triangle', note, at, STEP * 16, layer.pad, { gain: 0.5, attack: 0.35, release: 0.45, cutoff: 1800, detune: 6 });
      }
      for (const [offset, note, length] of TUNE[bar]) {
        if (mood.tune) voice('triangle', note, at + offset * STEP, length * STEP * 0.95, layer.tune, { gain: 0.8, attack: 0.02, release: 0.12 });
      }
    }
    if (mood.arp && [0, 2, 3, 6, 8, 10, 11, 14].includes(sixteenth)) {
      const climb = [0, 1, 2, 3, 2, 1, 3, 2][[0, 2, 3, 6, 8, 10, 11, 14].indexOf(sixteenth)];
      voice('square', chord.notes[climb] + 12, at, STEP * 1.1, layer.arp, { gain: sixteenth % 8 === 0 ? 0.6 : 0.42, release: 0.1, cutoff: 1900 });
    }
    if (mood.bass && [0, 3, 6, 8, 11, 14].includes(sixteenth)) {
      const note = chord.bass + (sixteenth === 14 ? 12 : 0);
      voice('triangle', note, at, STEP * 2, layer.bass, { gain: 0.9, release: 0.05 });
      voice('sine', note, at, STEP * 2, layer.bass, { gain: 0.5, release: 0.05 });
    }
    if (mood.kick && (mood.four ? sixteenth % 4 === 0 : [0, 7, 8].includes(sixteenth))) kick(at, sixteenth === 7 ? 0.6 : 1);
    if (mood.snare && (sixteenth === 4 || sixteenth === 12)) {
      burst(at, 0.17, layer.snare, 'bandpass', 1900, 1);
      voice('triangle', 55, at, 0.05, layer.snare, { gain: 0.7 });
    }
    if (mood.hat && sixteenth % 2 === 0) burst(at, sixteenth % 4 === 2 ? 0.09 : 0.035, layer.hat, 'highpass', 7800, sixteenth % 4 === 2 ? 1 : 0.6);
    step += 1;
  }

  function pump(until = ctx.currentTime + LOOKAHEAD) {
    // A throttled or suspended window can fall behind; skip ahead instead of catching up in a burst.
    if (due < ctx.currentTime - 0.5) due = ctx.currentTime + 0.05;
    while (due < until) { schedule(due); due += STEP; }
  }

  function setMood(name, at = ctx.currentTime, over = 0.9) {
    mood = MOODS[name] ?? MOODS.stroll;
    for (const key of LAYERS) {
      const { gain } = layer[key];
      gain.cancelScheduledValues(at);
      gain.setTargetAtTime(mood[key] * LEVEL[key], at, over / 3);
    }
  }

  function dropSong(over = 0.8) {
    if (!playing) return;
    const { source, gain } = playing;
    playing = null;
    gain.gain.setTargetAtTime(0, ctx.currentTime, over / 3);
    source.stop(ctx.currentTime + over + 0.4);
    score.gain.setTargetAtTime(1, ctx.currentTime, over / 2);
  }

  return {
    start() {
      due = ctx.currentTime + 0.06;
      setMood('open', ctx.currentTime, 1.5);
      if (typeof window !== 'undefined' && !timer) timer = setInterval(() => pump(), 40);
    },
    pump,
    setMood,
    /** A user's own song, from the part most likely to be recognised. */
    playSong(buffer) {
      dropSong(0.5);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.85, ctx.currentTime + 0.7);
      source.connect(gain).connect(songs);
      source.start(ctx.currentTime, loudestPart(buffer));
      const mine = { source, gain };
      playing = mine;
      source.onended = () => { if (playing === mine) { playing = null; score.gain.setTargetAtTime(1, ctx.currentTime, 0.4); } };
      score.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
    },
    dropSong,
    /** A short swell for a reveal. Silent under a user's song. */
    hit() {
      const at = ctx.currentTime + 0.01;
      kick(at, 1);
      [65, 69, 72, 77].forEach((note, i) => voice('triangle', note, at + i * 0.03, 0.7, layer.pad, { gain: 1.4, release: 0.5 }));
      burst(at, 0.4, layer.snare, 'highpass', 5000, 0.8);
    },
    mute(on) { master.gain.setTargetAtTime(on ? 0 : 0.9, ctx.currentTime, 0.05); },
    /** 0 to 1, for things that move with the music. */
    level() {
      const data = new Uint8Array(meter.frequencyBinCount);
      meter.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < 12; i += 1) sum += data[i];
      return sum / (12 * 255);
    },
    stop() {
      clearInterval(timer);
      timer = null;
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    },
  };
}

/** Where to drop into a song: the loudest 25 seconds, a second early. Usually the chorus. */
export function loudestPart(buffer, seconds = 25) {
  if (buffer.duration <= seconds + 5) return 0;
  const data = buffer.getChannelData(0);
  const energy = [];
  for (let second = 0; second < Math.floor(buffer.duration); second += 1) {
    let sum = 0;
    const from = second * buffer.sampleRate;
    for (let i = 0; i < buffer.sampleRate; i += 50) sum += data[from + i] ** 2;
    energy.push(sum);
  }
  let best = 0;
  let total = energy.slice(0, seconds).reduce((a, b) => a + b, 0);
  let most = total;
  for (let from = 1; from + seconds <= energy.length; from += 1) {
    total += energy[from + seconds - 1] - energy[from - 1];
    if (total > most) { most = total; best = from; }
  }
  return Math.max(0, best - 1);
}
