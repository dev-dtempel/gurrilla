// Startup and main loop: wasm in, pictures and sounds out.
import { Layers, play } from "./player.js";
import { stageWidth, displaySize, backingScale, backingPixels, Pace } from "./stage.js";
import { assetBytes, packedSounds } from "./data.js";
import { loadGame, saveGame } from "./store.js";
import { Sound } from "./sound.js";
import { bindInput } from "./input.js";

const FRAME_WORDS = 262144; // 1 MiB
const LAYER_WORDS = 2000000;
const CUE_WORDS = 4096;
const DEAD_MSG = "Das Spiel ist leider abgestürzt. Bitte lade die Seite neu.";

const canvas = document.getElementById("stage");
const errorBox = document.getElementById("error");
const textField = document.getElementById("text-field");
const ctx = canvas.getContext("2d");

let exports = null;
let memory = null;
let handle = 0n;
let storage = null;
let width = 1280;
let scale = 1;
const pace = new Pace();
let layers = null;
let sound = null;
let framePtr = 0;
let frameCap = 0;
let cuePtr = 0;
let running = false;
let dead = false;
let last = 0;
let raf = 0;
let layerTimer = 0;
let firstPicture = false;
let closeKeyboard = () => {};

/** Ends the game with a message for the player and the reason for developers. */
function fail(message, reason) {
  if (dead) return;
  dead = true;
  running = false;
  cancelAnimationFrame(raf);
  sound?.setHidden(true);
  console.error(message, reason);
  errorBox.textContent = message;
  errorBox.hidden = false;
}

/** Wraps what calls the game. After a trap the module is dead and must not be called again. */
function guard(fn) {
  return (...args) => {
    if (dead) return 0;
    try {
      return fn(...args);
    } catch (reason) {
      fail(DEAD_MSG, reason);
      return 0;
    }
  };
}

function allocWords(words) {
  const ptr = exports.blood_alloc(words * 4, 16) >>> 0;
  if (!ptr) throw new Error("out of memory");
  return ptr;
}

/** Fresh views; memory.buffer may have changed during a call. */
function views(ptr, words) {
  return [new Uint32Array(memory.buffer, ptr, words), new Float32Array(memory.buffer, ptr, words)];
}

function recordLayers() {
  let cap = LAYER_WORDS;
  let ptr = allocWords(cap);
  let n = exports.gurr_layers(handle, ptr, cap) >>> 0;
  if (n > cap) {
    exports.blood_free(ptr, cap * 4);
    cap = n;
    ptr = allocWords(cap);
    n = exports.gurr_layers(handle, ptr, cap) >>> 0;
  }
  const count = Math.min(n, cap);
  const [u32, f32] = views(ptr, count);
  play(ctx, u32, f32, count, layers, scale);
  exports.blood_free(ptr, cap * 4);
}

function resize() {
  const cssW = window.innerWidth;
  const cssH = window.innerHeight;
  width = stageWidth(cssW, cssH);
  const shown = displaySize(cssW, cssH, width);
  canvas.style.width = `${shown.w}px`;
  canvas.style.height = `${shown.h}px`;
  const px = backingPixels(width, backingScale(shown.h, window.devicePixelRatio || 1) * pace.quality);
  const changed = canvas.width !== px.w || canvas.height !== px.h;
  if (changed) {
    canvas.width = px.w;
    canvas.height = px.h;
  }
  scale = canvas.width / width;
  exports.gurr_resize(handle, width);
  if (changed) {
    clearTimeout(layerTimer);
    layerTimer = setTimeout(guard(recordLayers), 150);
  }
}

function scheduleMusic() {
  const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 200));
  idle(guard(() => sound.renderSongs()));
}

function step(dt) {
  const n = exports.gurr_frame(handle, dt, framePtr, frameCap) >>> 0;
  if (n > frameCap) {
    exports.blood_free(framePtr, frameCap * 4);
    frameCap = n;
    framePtr = allocWords(frameCap);
    return; // buffer grew: skip this picture
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const [u32, f32] = views(framePtr, n);
  play(ctx, u32, f32, n, layers, scale);
  const cn = Math.min(exports.gurr_cues(handle, cuePtr, CUE_WORDS) >>> 0, CUE_WORDS);
  if (cn) {
    const [cu, cf] = views(cuePtr, cn);
    sound.cues(cu, cf, cn);
  }
  sound.update();
  closeKeyboard();
  if (!firstPicture) {
    firstPicture = true;
    scheduleMusic();
  }
}

const advance = guard((gap) => {
  if (pace.frame(gap)) resize();
  step(Math.min(0.1, gap));
});

function tick(now) {
  if (!running) return;
  raf = requestAnimationFrame(tick);
  const gap = Math.max(0, (now - last) / 1000);
  last = now;
  advance(gap);
}

const persist = guard(() => saveGame(exports, memory, handle, storage));

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

function wireInput() {
  const api = {
    width: () => width,
    unlock: guard(() => sound.unlock()),
    point: guard((x, y, touch) => exports.gurr_point(handle, x, y, touch)),
    press: guard((x, y, button, touch) => exports.gurr_press(handle, x, y, button, touch)),
    drag: guard((dx) => exports.gurr_drag(handle, dx)),
    key: guard((code, down) => exports.gurr_key(handle, code, down)),
    blur: guard(() => exports.gurr_blur(handle)),
    wantsText: guard(() => exports.gurr_wants_text(handle) >>> 0),
    fullscreen: toggleFullscreen,
  };
  closeKeyboard = bindInput(canvas, textField, api);
}

function onVisibility() {
  if (document.hidden) {
    running = false;
    cancelAnimationFrame(raf);
    sound.setHidden(true);
    persist(); // phones may drop a hidden page without another word
  } else if (!dead && !running) {
    sound.setHidden(false);
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
}

async function start() {
  const bytes = await assetBytes("gurr-wasm", "../dist/gurrilla.wasm");
  const { instance } = await WebAssembly.instantiate(bytes, {});
  exports = instance.exports;
  memory = exports.memory;
  if (exports.__wasm_call_ctors) exports.__wasm_call_ctors();
  const seed = crypto.getRandomValues(new BigUint64Array(1))[0];
  handle = exports.gurr_new(seed);
  if (handle === 0n) {
    fail("Das Spiel konnte nicht gestartet werden (zu wenig Speicher).", "gurr_new returned 0");
    return;
  }
  window.gurrilla = { exports, handle };
  try {
    storage = window.localStorage;
  } catch {
    storage = null;
  }
  layers = new Layers((w, h) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  });
  sound = new Sound(exports, memory, () => handle);
  sound.setPacked(packedSounds());
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const applyCalm = guard(() => exports.gurr_calm(handle, calm.matches ? 1 : 0));
  applyCalm();
  calm.addEventListener("change", applyCalm);
  loadGame(exports, memory, handle, storage);
  frameCap = FRAME_WORDS;
  framePtr = allocWords(frameCap);
  cuePtr = allocWords(CUE_WORDS);
  wireInput();
  resize();
  // Phones and tablets get the hints for fingers before the first tap.
  if (window.matchMedia("(pointer: coarse)").matches) exports.gurr_point(handle, width / 2, 560, 1);
  recordLayers();
  window.addEventListener("resize", guard(resize));
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", persist);
  setInterval(persist, 1000);
  running = true;
  last = performance.now();
  raf = requestAnimationFrame(tick);
}

start().catch((reason) => fail("Das Spiel konnte nicht geladen werden. Bitte lade die Seite neu.", reason));
