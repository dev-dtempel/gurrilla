// WebAudio output: decoded sound cues and two looping music parts.

const MAX_VOICES = 24;
/** Sounds that may wait for a context that is still waking up. */
const MAX_WAITING = 2;
/** Sample rate most devices play at. */
const DECODE_RATE = 48000;
const FADE_S = 0.6;
const SONG_RATE = 32000;
/** Samples up to this level pass the limiter unchanged. */
const KNEE = 0.7;

/**
 * Curve of the limiter for inputs from -2 to 2: quiet samples stay as they are, loud ones bend
 * softly and never reach more than 1.
 */
export function limiterCurve(points = 4097) {
  const curve = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 4 - 2;
    const loud = Math.abs(x);
    const bent = KNEE + (1 - KNEE) * Math.tanh((loud - KNEE) / (1 - KNEE));
    curve[i] = loud <= KNEE ? x : Math.sign(x) * bent;
  }
  return curve;
}

/** Plays cues and music for one game instance. */
export class Sound {
  constructor(exports, memory, getHandle) {
    this.exports = exports;
    this.memory = memory;
    this.getHandle = getHandle;
    this.ctx = null;
    this.out = null;
    this.voices = 0;
    this.buffers = [];
    this.songs = [null, null];
    this.music = [null, null];
    this.musicGain = null;
    this.part = -1;
    this.level = -1;
    this.rendered = false;
    this.hidden = false;
  }

  /** Creates or resumes the context; call on every user gesture (phones may interrupt it). */
  unlock() {
    if (!this.ctx && !this.open()) return;
    // A refusal is no error: the next gesture asks again.
    if (!this.hidden && this.ctx.state !== "running") this.ctx.resume().catch(() => {});
  }

  /** Creates the context and everything that stays connected. False when there is no audio. */
  open() {
    if (!window.AudioContext) return false;
    try {
      this.ctx = new window.AudioContext();
    } catch (error) {
      console.warn("The game stays silent.", error);
      return false;
    }
    this.out = this.limitedOutput();
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0;
    this.musicGain.connect(this.out);
    this.startMusic();
    return true;
  }

  /** Where everything ends up. One hit starts up to six sounds at once, so the sum is limited. */
  limitedOutput() {
    const limiter = this.ctx.createWaveShaper();
    limiter.curve = limiterCurve();
    limiter.connect(this.ctx.destination);
    const input = this.ctx.createGain();
    input.gain.value = 0.5; // the shaper reads -1..1, the curve spans -2..2
    input.connect(limiter);
    return input;
  }

  /**
   * Decodes the packed cue sounds. An offline context may do that before the first gesture, so
   * the first throw is already heard.
   */
  setPacked(list) {
    this.buffers = list.map(() => null);
    if (!window.OfflineAudioContext) return;
    const decoder = new window.OfflineAudioContext(1, 1, DECODE_RATE);
    list.forEach((bytes, i) => {
      if (!bytes.length) return;
      const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      decoder.decodeAudioData(copy)
        .then((buffer) => { this.buffers[i] = buffer; })
        .catch((error) => console.warn(`Sound ${i} cannot be decoded.`, error));
    });
  }

  /** Plays one cue; unknown or missing sounds and overflow are ignored. */
  cue(number, volume, pan, rate) {
    const buf = this.buffers[number];
    if (!this.ctx || !buf || this.hidden) return;
    if (this.voices >= (this.ctx.state === "running" ? MAX_VOICES : MAX_WAITING)) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.max(0.05, rate || 1);
    const gain = this.ctx.createGain();
    gain.gain.value = Math.min(1, Math.max(0, volume));
    src.connect(gain);
    let out = gain;
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.min(1, Math.max(-1, pan));
      gain.connect(panner);
      out = panner;
    }
    out.connect(this.out);
    this.voices++;
    src.onended = () => { this.voices--; };
    src.start();
  }

  /** Plays cue words: sound number, volume, pan, rate, four words each. */
  cues(u32, f32, count) {
    for (let i = 0; i + 3 < count; i += 4) this.cue(u32[i], f32[i + 1], f32[i + 2], f32[i + 3]);
  }

  /** Renders both music parts from the game; run in idle time. */
  renderSongs() {
    if (this.rendered) return;
    for (let part = 0; part < 2; part++) {
      const need = this.exports.gurr_song(part, 0, 0) >>> 0;
      if (!need) continue;
      const ptr = this.exports.blood_alloc(need * 4, 16) >>> 0;
      if (!ptr) continue;
      this.exports.gurr_song(part, ptr, need);
      this.songs[part] = new Float32Array(new Float32Array(this.memory.buffer, ptr, need));
      this.exports.blood_free(ptr, need * 4);
    }
    this.rendered = true;
    this.startMusic();
  }

  startMusic() {
    if (!this.ctx || !this.rendered || this.music[0] || this.music[1]) return;
    for (let part = 0; part < 2; part++) {
      const samples = this.songs[part];
      if (!samples) continue;
      const buf = this.ctx.createBuffer(1, samples.length, SONG_RATE);
      buf.copyToChannel(samples, 0);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      gain.connect(this.musicGain);
      src.start();
      this.music[part] = { source: src, gain };
    }
    this.part = -1;
  }

  /** Follows the game's music part and volume; call once per frame. */
  update() {
    if (!this.ctx || !this.musicGain) return;
    const h = this.getHandle();
    const want = this.exports.gurr_music_part ? this.exports.gurr_music_part(h) >>> 0 : 0;
    const part = want === 1 && this.music[1] ? 1 : 0;
    if (part !== this.part && this.music[part]) {
      const t = this.ctx.currentTime;
      for (let i = 0; i < 2; i++) {
        const m = this.music[i];
        if (!m) continue;
        m.gain.gain.cancelScheduledValues(t);
        m.gain.gain.setValueAtTime(m.gain.gain.value, t);
        m.gain.gain.linearRampToValueAtTime(i === part ? 1 : 0, t + FADE_S);
      }
      this.part = part;
    }
    const level = Math.min(1, Math.max(0, this.exports.gurr_music_level(h)));
    if (level !== this.level) {
      this.musicGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.05);
      this.level = level;
    }
  }

  /** Suspends audio while the page is hidden. */
  setHidden(hidden) {
    this.hidden = hidden;
    if (!this.ctx) return;
    if (hidden) this.ctx.suspend().catch(() => {});
    else this.ctx.resume().catch(() => {});
  }
}
