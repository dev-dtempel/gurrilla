// Plays the built game without a browser and takes pictures of its screens:
//   node tools/preview/shots.mjs dist/gurrilla.wasm OUTDIR [stage width]
import { createCanvas } from "@napi-rs/canvas";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Layers, play } from "../../web/player.js";

const [file, dir, widthText = "1280"] = process.argv.slice(2);
if (!file || !dir) {
  console.error("usage: node tools/preview/shots.mjs GAME.wasm OUTDIR [stage width]");
  process.exit(2);
}
const KEY_ENTER = 4;
const KEY_PAUSE = 5;
const BAG = 7;
const OP_FILL = 16;
const TOMATO = 0xe5484dff;

const width = Number(widthText);
const { instance } = await WebAssembly.instantiate(readFileSync(file), {});
const game = instance.exports;
const words = 4_000_000;
const list = game.blood_alloc(words * 4, 16) >>> 0;
const handle = game.gurr_new(7n);
const layers = new Layers((w, h) => createCanvas(w, h));
const canvas = createCanvas(width, 720);
const context = canvas.getContext("2d");
const view = (count) => new Uint32Array(game.memory.buffer, list, count);
const replay = (count) =>
  play(context, view(count), new Float32Array(game.memory.buffer, list, count), count, layers, 1);

mkdirSync(dir, { recursive: true });
game.gurr_resize(handle, width);
const layerWords = game.gurr_layers(handle, list, words);
replay(layerWords);

let longest = 0;
let total = 0;
let frames = 0;
let count = 0;
/** Runs `seconds` of game time; `each` may act before every frame. */
function run(seconds, each = () => {}) {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    each();
    const t = performance.now();
    count = game.gurr_frame(handle, 1 / 60, list, words);
    const ms = performance.now() - t;
    longest = Math.max(longest, ms);
    total += ms;
    frames++;
    game.gurr_cues(handle, list + words * 4 - 16384, 4096);
  }
}
function shot(name) {
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, 720);
  replay(count);
  writeFileSync(join(dir, `${name}.png`), canvas.toBuffer("image/png"));
}

/** Whether the sight at (x, y) shows its red dot. It is painted last: fill, then restore. */
function isOnTarget(x, y) {
  game.gurr_point(handle, x, y, 0);
  const n = game.gurr_frame(handle, 0, list, words);
  const picture = view(n);
  return picture[n - 3] === OP_FILL && picture[n - 2] === TOMATO;
}
/** The middle of the widest target on a coarse grid. Stays away from borders and buttons. */
function findTarget() {
  let best = null;
  for (let y = 100; y <= 560; y += 20) {
    for (let x = 150; x <= width - 150; x += 20) {
      if (!isOnTarget(x, y)) continue;
      const from = x;
      while (x <= width - 150 && isOnTarget(x, y)) x += 6;
      if (!best || x - from > best.size) best = { x: (from + x) / 2, y, size: x - from };
    }
  }
  return best;
}
let rolls = BAG;
let wait = 40;
/** A steady player: aims by the sight, throws twice a second and reloads when the bag is empty. */
function aim() {
  if (--wait > 0 || game.gurr_wants_text(handle)) return;
  if (rolls === 0) {
    game.gurr_press(handle, width / 2, 330, 2, 0);
    rolls = BAG;
    wait = 75;
    return;
  }
  const target = findTarget();
  wait = 26;
  if (!target) return;
  game.gurr_press(handle, target.x, target.y, 0, 0);
  rolls--;
}

run(2);
shot("1-title");
game.gurr_point(handle, width / 2, 330, 0);
game.gurr_press(handle, width / 2, 330, 0, 0);
run(1.2);
shot("2-start");
for (let i = 1; i <= 6; i++) {
  run(3, aim);
  shot(`3-early-${i}`);
}
run(34, aim);
shot("4-late");
run(17, aim);
shot("5-night");
game.gurr_key(handle, KEY_PAUSE, 1);
run(0.5);
shot("6-pause");
game.gurr_key(handle, KEY_PAUSE, 1);
// The round runs on, courier pigeons may make it longer; then the name screen opens.
for (let i = 0; i < 90 && !game.gurr_wants_text(handle); i++) run(1, aim);
run(1);
for (const c of "Tom") game.gurr_key(handle, c.codePointAt(0), 1);
run(0.4);
shot("7-name");
game.gurr_key(handle, KEY_ENTER, 1);
run(1.5);
shot("8-result");
game.gurr_press(handle, width / 2 + 146, 596, 0, 0);
run(1.5);
shot("9-title-again");
console.log(`layers ${layerWords} words, last picture ${count} words, ${frames} pictures, mean ${(total / frames).toFixed(2)} ms, longest ${longest.toFixed(1)} ms`);
