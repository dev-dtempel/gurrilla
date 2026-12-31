import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { Sound, limiterCurve } from "../sound.js";

/** An audio parameter that remembers what was scheduled. */
function param() {
  const log = [];
  return {
    value: 0,
    log,
    cancelScheduledValues: () => {},
    setValueAtTime: (v) => log.push(["set", v]),
    linearRampToValueAtTime: (v) => log.push(["ramp", v]),
    setTargetAtTime: (v) => log.push(["target", v]),
  };
}

class FakeContext {
  constructor() {
    this.state = "running";
    this.currentTime = 0;
    this.destination = { name: "speakers" };
    this.sources = [];
    this.panners = [];
    this.resumed = 0;
    FakeContext.last = this;
  }
  node(extra) { return { to: null, connect(n) { this.to = n; }, ...extra }; }
  createGain() { return this.node({ gain: param() }); }
  createWaveShaper() { return this.node({ curve: null }); }
  createStereoPanner() { const p = this.node({ pan: param() }); this.panners.push(p); return p; }
  createBuffer(channels, length, rate) { return { length, rate, copyToChannel() {} }; }
  createBufferSource() {
    const s = this.node({ playbackRate: param(), started: false, start() { this.started = true; } });
    this.sources.push(s);
    return s;
  }
  async decodeAudioData(bytes) { if (!bytes.byteLength) throw new Error("empty"); return { bytes: bytes.byteLength }; }
  async resume() { this.resumed++; this.state = "running"; }
  async suspend() { this.state = "suspended"; }
}

/** A game that answers the sound host's questions. */
function game() {
  const memory = new WebAssembly.Memory({ initial: 1 });
  const g = {
    part: 0,
    level: 0.4,
    gurr_song: (part, ptr, cap) => {
      if (cap >= 8) new Float32Array(memory.buffer, ptr, 8).fill(0.5);
      return 8;
    },
    gurr_music_part: () => g.part,
    gurr_music_level: () => g.level,
    blood_alloc: () => 1024,
    blood_free: () => {},
  };
  return { g, memory };
}

beforeEach(() => {
  globalThis.window = { AudioContext: FakeContext, OfflineAudioContext: FakeContext };
});
afterEach(() => { delete globalThis.window; });

const settled = () => new Promise((done) => setImmediate(done));

async function ready() {
  const { g, memory } = game();
  const sound = new Sound(g, memory, () => 1n);
  sound.setPacked([new Uint8Array([1, 2]), new Uint8Array([])]);
  sound.unlock();
  await settled();
  return { sound, g, ctx: FakeContext.last };
}

test("the limiter leaves quiet samples alone and never exceeds 1", () => {
  const curve = limiterCurve();
  const at = (x) => curve[Math.round(((x + 2) / 4) * (curve.length - 1))];
  assert.equal(at(0), 0);
  assert.ok(Math.abs(at(0.5) - 0.5) < 0.001);
  assert.ok(Math.abs(at(-0.7) + 0.7) < 0.001);
  assert.ok(at(1) > 0.9 && at(1) < 1);
  assert.ok(curve.every((v, i) => Math.abs(v) <= 1 && (i === 0 || v >= curve[i - 1])));
});

test("a cue plays its sound with volume, pan and rate through the limiter", async () => {
  const { sound, ctx } = await ready();
  sound.cues(new Uint32Array([0, 0, 0, 0]), new Float32Array([0, 0.5, -0.25, 1.5]), 4);
  const [source] = ctx.sources;
  assert.ok(source.started);
  assert.equal(source.playbackRate.value, 1.5);
  assert.equal(source.to.gain.value, 0.5);
  assert.equal(ctx.panners[0].pan.value, -0.25);
  assert.equal(ctx.panners[0].to, sound.out);
  assert.ok(sound.out.to.curve.length > 0);
  assert.equal(sound.out.to.to, ctx.destination);
});

test("unknown and missing sounds are ignored", async () => {
  const { sound, ctx } = await ready();
  sound.cue(1, 1, 0, 1);
  sound.cue(99, 1, 0, 1);
  assert.equal(ctx.sources.length, 0);
});

test("at most 24 sounds play at once and finished ones make room", async () => {
  const { sound, ctx } = await ready();
  for (let i = 0; i < 30; i++) sound.cue(0, 1, 0, 1);
  assert.equal(ctx.sources.length, 24);
  ctx.sources[0].onended();
  sound.cue(0, 1, 0, 1);
  assert.equal(ctx.sources.length, 25);
});

test("the very first gesture is heard: sounds are decoded before it", async () => {
  const { g, memory } = game();
  const sound = new Sound(g, memory, () => 1n);
  sound.setPacked([new Uint8Array([1, 2])]);
  await settled();
  assert.equal(sound.ctx, null);
  sound.unlock();
  sound.cue(0, 1, 0, 1);
  assert.equal(sound.ctx.sources.length, 1);
});

test("sounds do not pile up while the phone keeps the audio stopped", async () => {
  const { sound, ctx } = await ready();
  ctx.state = "interrupted";
  for (let i = 0; i < 10; i++) sound.cue(0, 1, 0, 1);
  assert.equal(ctx.sources.length, 2);
});

test("a broken sound and missing audio hardware are reported, not thrown", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  class NoHardware { constructor() { throw new Error("no device"); } }
  class Undecodable extends FakeContext { async decodeAudioData() { throw new Error("broken"); } }
  globalThis.window = { AudioContext: NoHardware, OfflineAudioContext: Undecodable };
  const { g, memory } = game();
  const sound = new Sound(g, memory, () => 1n);
  sound.setPacked([new Uint8Array([1])]);
  await settled();
  sound.unlock();
  sound.cue(0, 1, 0, 1);
  sound.update();
  assert.equal(sound.ctx, null);
  assert.equal(warn.mock.callCount(), 2);
});

test("both pieces loop and the game picks which one is heard", async () => {
  const { sound, g, ctx } = await ready();
  sound.renderSongs();
  assert.equal(ctx.sources.filter((s) => s.loop && s.started).length, 2);
  sound.update();
  const ramps = () => sound.music.map((m) => m.gain.gain.log.filter((e) => e[0] === "ramp").at(-1)[1]);
  assert.deepEqual(ramps(), [1, 0]);
  g.part = 1;
  sound.update();
  assert.deepEqual(ramps(), [0, 1]);
  assert.deepEqual(sound.musicGain.gain.log, [["target", 0.4]]);
});

test("a hidden page is silent and resumes afterwards", async () => {
  const { sound, ctx } = await ready();
  sound.setHidden(true);
  sound.cue(0, 1, 0, 1);
  assert.equal(ctx.sources.length, 0);
  assert.equal(ctx.state, "suspended");
  sound.unlock();
  assert.equal(ctx.resumed, 0);
  sound.setHidden(false);
  assert.equal(ctx.state, "running");
});

test("a context the phone interrupted is resumed by the next gesture", async () => {
  const { sound, ctx } = await ready();
  ctx.state = "interrupted";
  sound.unlock();
  assert.equal(ctx.resumed, 1);
});

test("without audio support nothing breaks", () => {
  globalThis.window = {};
  const { g, memory } = game();
  const sound = new Sound(g, memory, () => 1n);
  sound.setPacked([new Uint8Array([1])]);
  sound.unlock();
  sound.cue(0, 1, 0, 1);
  sound.update();
  sound.setHidden(true);
  assert.equal(sound.ctx, null);
});
