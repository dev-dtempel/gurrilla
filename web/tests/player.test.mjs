import { test } from "node:test";
import assert from "node:assert/strict";
import { css, Layers, play } from "../player.js";
import { fakeCtx, fakeCanvas, words } from "./helpers.mjs";

// Words each opcode consumes after the opcode word itself.
const ARGS = {
  1: 0, 2: 0, 3: 2, 4: 1, 5: 2, 6: 1, 7: 0, 8: 2, 9: 2, 10: 4,
  11: 6, 12: 0, 13: 7, 14: 4, 15: 5, 16: 1, 19: 2, 20: 1, 21: 3, 22: 0, 23: 3, 24: 0,
};

function listFor(op) {
  if (op === 17 || op === 18) {
    // four coordinates, stop count 2, then two (offset, colour) pairs
    return [op, ...words([["f32", 0], ["f32", 0], ["f32", 1], ["f32", 1]]), 2,
      ...words([["f32", 0]]), 0xff0000ff, ...words([["f32", 1]]), 0x00ff00ff];
  }
  const n = ARGS[op];
  const args = [];
  for (let i = 0; i < n; i++) {
    if (op === 16 || op === 20 || (op === 21 && i === 0) || (op === 23 && i === 0)) args.push(["u32", 1]);
    else args.push(["f32", i + 0.5]);
  }
  return [op, ...words(args)];
}

test("css converts packed colour words", () => {
  assert.equal(css(0xff8040ff), "rgba(255,128,64,1)");
  assert.equal(css(0x00000000), "rgba(0,0,0,0)");
  assert.equal(css(0x10203080), "rgba(16,32,48,0.5019607843137255)");
});

test("every opcode consumes its documented words", () => {
  const ops = [...Object.keys(ARGS).map(Number), 17, 18];
  for (const op of ops) {
    const list = listFor(op);
    const consumed = list.length; // opcode + args
    const u32 = new Uint32Array([...list, 999]);
    const f32 = new Float32Array(u32.buffer);
    const layers = new Layers(fakeCanvas);
    assert.throws(
      () => play(fakeCtx(), u32, f32, u32.length, layers, 1),
      (err) => err.message === `display list: unknown opcode 999 at word ${consumed}`,
      `opcode ${op}`,
    );
  }
});

test("unknown opcode throws", () => {
  const u32 = new Uint32Array([0]);
  assert.throws(
    () => play(fakeCtx(), u32, new Float32Array(u32.buffer), 1, new Layers(fakeCanvas), 1),
    /unknown opcode 0 at word 0/,
  );
});

test("a full picture plays and records calls", () => {
  const list = [
    ...listFor(1), ...listFor(3), ...listFor(7), ...listFor(14),
    ...listFor(16), ...listFor(19), ...listFor(2),
    ...listFor(21), ...listFor(14), ...listFor(16), ...listFor(22), ...listFor(23),
  ];
  const u32 = new Uint32Array(list);
  const f32 = new Float32Array(u32.buffer);
  const ctx = fakeCtx();
  const layers = new Layers(fakeCanvas);
  play(ctx, u32, f32, u32.length, layers, 2);
  const names = ctx.calls.map((c) => c[0]);
  assert.ok(names.includes("save") && names.includes("restore"));
  assert.ok(names.includes("fill") && names.includes("stroke"));
  assert.ok(names.includes("drawImage"));
  assert.ok(layers.get(1), "layer 1 was cached");
});

test("scenery that is painted again keeps its canvas and takes the new size", () => {
  let made = 0;
  const layers = new Layers((w, h) => { made++; return fakeCanvas(w, h); });
  layers.open(3, 100, 50, 1);
  const { canvas } = layers.get(3);
  layers.open(3, 100, 50, 1.5);
  assert.equal(made, 1);
  assert.equal(layers.get(3).canvas, canvas);
  assert.deepEqual([canvas.width, canvas.height], [150, 75]);
  assert.deepEqual([layers.get(3).width, layers.get(3).height], [100, 50]);
});

test("gradients add their stops", () => {
  for (const op of [17, 18]) {
    const u32 = new Uint32Array(listFor(op));
    const ctx = fakeCtx();
    play(ctx, u32, new Float32Array(u32.buffer), u32.length, new Layers(fakeCanvas), 1);
    const stops = ctx.calls.filter((c) => c[0] === "addColorStop");
    assert.equal(stops.length, 2);
    assert.equal(stops[0][1], 0);
    assert.equal(stops[1][1], 1);
  }
});
