import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { Layers, play } from "../player.js";
import { fakeCtx, fakeCanvas } from "./helpers.mjs";

const wasmPath = new URL("../../dist/gurrilla.wasm", import.meta.url);

// Key codes from docs/host-api.md.
const KEY_LEFT = 1;
const KEY_MUTE = 6;

test("the built game paints, sounds, saves, loads and plays its music", { skip: !existsSync(wasmPath) }, () => {
  const inst = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasmPath)), {});
  const e = inst.exports;
  if (e.__wasm_call_ctors) e.__wasm_call_ctors();
  const h = e.gurr_new(12345n);
  assert.notEqual(h, 0n);
  e.gurr_resize(h, 1280);
  e.gurr_calm(h, 1);

  const layers = new Layers(fakeCanvas);
  const lw = 2000000;
  const lp = e.blood_alloc(lw * 4, 16) >>> 0;
  assert.notEqual(lp, 0);
  const ln = e.gurr_layers(h, lp, lw) >>> 0;
  assert.ok(ln > 0 && ln <= lw);
  play(fakeCtx(), new Uint32Array(e.memory.buffer, lp, ln), new Float32Array(e.memory.buffer, lp, ln), ln, layers, 1);
  e.blood_free(lp, lw * 4);

  const cap = 262144;
  const fp = e.blood_alloc(cap * 4, 16) >>> 0;
  const cp = e.blood_alloc(4096 * 4, 16) >>> 0;
  assert.notEqual(fp, 0);
  assert.notEqual(cp, 0);
  const ctx = fakeCtx();
  let cueWords = 0;
  for (let i = 0; i < 120; i++) {
    if (i % 10 === 0) e.gurr_press(h, 640, 360, 0, 0);
    if (i % 15 === 0) e.gurr_key(h, KEY_LEFT, 1);
    if (i % 15 === 5) e.gurr_key(h, KEY_LEFT, 0);
    const n = e.gurr_frame(h, 1 / 60, fp, cap) >>> 0;
    assert.ok(n > 0 && n <= cap, `frame ${i}`);
    const buf = e.memory.buffer;
    play(ctx, new Uint32Array(buf, fp, n), new Float32Array(buf, fp, n), n, layers, 1);
    const cn = e.gurr_cues(h, cp, 4096) >>> 0;
    assert.equal(cn % 4, 0);
    cueWords += cn;
  }
  assert.ok(cueWords > 0, "presses produced cues");
  assert.ok(ctx.calls.length > 0);

  const sp = e.blood_alloc(65536, 16) >>> 0;
  assert.equal(e.gurr_save(h, sp, 65536) >>> 0, 0, "nothing changed, nothing to save");
  e.gurr_key(h, KEY_MUTE, 1);
  assert.equal(e.gurr_muted(h), 1);
  const needed = e.gurr_save(h, sp, 4) >>> 0;
  assert.ok(needed > 4, "too little room: the needed size comes back and the change is kept");
  const sn = e.gurr_save(h, sp, 65536) >>> 0;
  assert.equal(sn, needed);
  const text = new TextDecoder().decode(new Uint8Array(e.memory.buffer, sp, sn));
  assert.match(text, /^gurrilla 1\nmuted 1\n/);
  const next = e.gurr_new(1n);
  assert.equal(e.gurr_muted(next), 0);
  e.gurr_load(next, sp, sn);
  assert.equal(e.gurr_muted(next), 1, "settings survive a reload");
  e.blood_free(sp, 65536);

  for (const part of [0, 1]) {
    const need = e.gurr_song(part, 0, 0) >>> 0;
    if (!need) continue;
    const mp = e.blood_alloc(need * 4, 16) >>> 0;
    assert.notEqual(mp, 0);
    assert.equal(e.gurr_song(part, mp, need) >>> 0, need);
    const samples = new Float32Array(e.memory.buffer, mp, need);
    assert.ok(samples.some((v) => v !== 0), `part ${part} is audible`);
    e.blood_free(mp, need * 4);
  }
  e.blood_free(fp, cap * 4);
  e.blood_free(cp, 4096 * 4);
});
