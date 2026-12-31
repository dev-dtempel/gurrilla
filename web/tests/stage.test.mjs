import { test } from "node:test";
import assert from "node:assert/strict";
import { STAGE_H, stageWidth, displaySize, backingScale, backingPixels, toStage, Pace } from "../stage.js";

test("stage width follows the aspect and clamps", () => {
  assert.equal(stageWidth(1280, 720), 1280);
  assert.equal(stageWidth(3000, 720), 1680);
  assert.equal(stageWidth(400, 720), 960);
  assert.equal(stageWidth(1600, 1000), 720 * 1.6);
  assert.equal(stageWidth(0, 0), 1280);
});

test("display size letterboxes inside the window", () => {
  const tall = displaySize(800, 1200, 1280);
  assert.equal(tall.w, 800);
  assert.equal(tall.h, (800 / 1280) * STAGE_H);
  const wide = displaySize(2000, 600, 1280);
  assert.equal(wide.h, 600);
  assert.equal(wide.w, (600 / STAGE_H) * 1280);
});

test("backing scale stays within 0.5 and 1.5", () => {
  assert.equal(backingScale(720, 1), 1);
  assert.equal(backingScale(720, 3), 1.5);
  assert.equal(backingScale(100, 1), 0.5);
  assert.equal(backingScale(360, 2), 1);
});

test("backing pixels are whole numbers", () => {
  const px = backingPixels(1280.5, 1.234);
  assert.equal(px.w, Math.round(1280.5 * 1.234));
  assert.equal(px.h, Math.round(720 * 1.234));
  assert.ok(Number.isInteger(px.w) && Number.isInteger(px.h));
  assert.ok(backingPixels(1, 0.001).w >= 1);
});

test("client coordinates map to stage coordinates", () => {
  const rect = { left: 100, top: 50, width: 640, height: 360 };
  const p = toStage(420, 230, rect, 1280);
  assert.equal(p.x, 640);
  assert.equal(p.y, 360);
  const zero = toStage(1, 1, { left: 0, top: 0, width: 0, height: 0 }, 1280);
  assert.deepEqual(zero, { x: 0, y: 0 });
});

/** Runs `seconds` of pictures on a device whose picture time depends on the quality. */
function watch(pace, seconds, pictureTime) {
  let changes = 0;
  for (let t = 0; t < seconds; ) {
    const gap = pictureTime(pace.quality);
    if (pace.frame(gap)) changes++;
    t += gap;
  }
  return changes;
}

test("a fast device keeps the full resolution", () => {
  const pace = new Pace();
  assert.equal(watch(pace, 20, () => 1 / 60), 0);
  assert.equal(pace.quality, 1);
});

test("a slow device gets fewer pixels until it keeps up", () => {
  const pace = new Pace();
  assert.equal(watch(pace, 20, (q) => 0.036 * q * q), 1);
  assert.equal(pace.quality, 0.75);
});

test("after a busy moment the full resolution comes back once", () => {
  const busy = (q) => (q === 1 ? 1 / 25 : 1 / 50);
  const pace = new Pace();
  assert.equal(watch(pace, 6, busy), 1);
  assert.equal(pace.quality, 0.75);
  assert.equal(watch(pace, 60, () => 1 / 60), 1);
  assert.equal(pace.quality, 1);
  assert.equal(watch(pace, 6, busy), 1);
  assert.equal(watch(pace, 60, () => 1 / 60), 0);
  assert.equal(pace.quality, 0.75);
});

test("the resolution never falls below half", () => {
  const pace = new Pace();
  watch(pace, 60, (q) => 0.5 * q * q);
  assert.ok(pace.quality >= 0.5 && pace.quality < 0.75);
});

test("a 30 Hz screen gets its pixels back because fewer do not help", () => {
  const pace = new Pace();
  assert.equal(watch(pace, 30, () => 1 / 30), 2);
  assert.equal(pace.quality, 1);
  assert.ok(pace.settled);
});

test("one long interruption is not slowness", () => {
  const pace = new Pace();
  watch(pace, 1, () => 1 / 60);
  pace.frame(30);
  assert.equal(watch(pace, 5, () => 1 / 60), 0);
  assert.equal(pace.quality, 1);
});
