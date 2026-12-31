// Pointer, touch and keyboard input mapped to the game's exports.
import { toStage } from "./stage.js";

const KEY_ERASE = 7;
const KEYS = {
  arrowleft: 1, a: 1,
  arrowright: 2, d: 2,
  r: 3, " ": 3,
  enter: 4,
  escape: 5, p: 5,
  m: 6,
  backspace: KEY_ERASE,
};
/** The mouse buttons of the game and their bits in `buttons`. */
const BUTTON_BITS = { 0: 1, 2: 2 };
const TAP_PX = 12;
const TAP_MS = 350;

/** Game key code for a KeyboardEvent.key, 0 when unbound. */
export function keyFor(key) {
  return KEYS[key.toLowerCase()] ?? 0;
}

/** True for a single printable character (typed text). */
export function isPrintable(key) {
  return key.length === 1;
}

/** Mouse, pen and fingers. Returns a function that forgets all fingers. */
function bindPointer(canvas, api) {
  const touches = new Map();
  const stagePos = (e) => toStage(e.clientX, e.clientY, canvas.getBoundingClientRect(), api.width());

  const onMouse = (e) => {
    const p = stagePos(e);
    if (e.buttons & BUTTON_BITS[e.button]) api.press(p.x, p.y, e.button, 0);
    else api.point(p.x, p.y, 0);
  };

  canvas.addEventListener("pointerdown", (e) => {
    api.unlock();
    canvas.setPointerCapture?.(e.pointerId);
    if (e.pointerType === "mouse") {
      onMouse(e);
      return;
    }
    // Otherwise browsers add mouse events to a tap, and those take the focus from the text field.
    e.preventDefault();
    touches.set(e.pointerId, {
      x0: e.clientX, y0: e.clientY, lastX: e.clientX,
      t0: performance.now(), moved: 0, drag: false,
    });
  });

  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") {
      onMouse(e); // with one button held, the other one is reported as a move
      return;
    }
    const t = touches.get(e.pointerId);
    if (!t) return;
    const dx = e.clientX - t.lastX;
    t.lastX = e.clientX;
    t.moved = Math.max(t.moved, Math.hypot(e.clientX - t.x0, e.clientY - t.y0));
    if (t.moved >= TAP_PX) t.drag = true;
    // Only the finger that came first moves the town.
    if (t.drag && dx !== 0 && e.pointerId === touches.keys().next().value) {
      api.drag((-dx / canvas.getBoundingClientRect().width) * api.width());
    }
  });

  canvas.addEventListener("pointerup", (e) => {
    // Browsers count a finger as a gesture only when it lifts.
    api.unlock();
    const t = touches.get(e.pointerId);
    if (!t) return;
    touches.delete(e.pointerId);
    if (!t.drag && performance.now() - t.t0 < TAP_MS) {
      const p = stagePos(e);
      api.press(p.x, p.y, 0, 1);
    }
  });

  canvas.addEventListener("pointercancel", (e) => touches.delete(e.pointerId));
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  return () => touches.clear();
}

/** Keys. Returns a function that lets go of all that are held. */
function bindKeys(api, win) {
  const held = new Set();
  const send = (code, down) => {
    api.key(code, down);
    if (down) held.add(code);
    else held.delete(code);
  };

  win.addEventListener("keydown", (e) => {
    const altGraph = e.getModifierState?.("AltGraph") ?? false; // some layouts need it for umlauts
    if (e.metaKey || ((e.ctrlKey || e.altKey) && !altGraph)) return;
    api.unlock();
    const typing = api.wantsText() === 1;
    if (typing && isPrintable(e.key)) {
      e.preventDefault();
      if (!e.repeat) send(e.key.codePointAt(0), 1);
      return;
    }
    const code = keyFor(e.key);
    if (code) {
      e.preventDefault();
      if (!e.repeat || code === KEY_ERASE) send(code, 1);
      return;
    }
    if (!typing && !e.repeat && e.key.toLowerCase() === "f") {
      e.preventDefault();
      api.fullscreen();
    }
  });

  win.addEventListener("keyup", (e) => {
    const candidates = [keyFor(e.key), isPrintable(e.key) ? e.key.codePointAt(0) : 0];
    for (const code of candidates) {
      if (code && held.has(code)) send(code, 0);
    }
  });

  return () => {
    for (const code of held) api.key(code, 0);
    held.clear();
  };
}

/**
 * The hidden field takes the text of on-screen keyboards, which often send no usable keys. They
 * also change what they wrote before, so the game gets the difference to the text it knows.
 */
function bindTextField(textField, api, win) {
  let known = [];
  textField.addEventListener("input", () => {
    const now = [...textField.value];
    let same = 0;
    while (same < known.length && known[same] === now[same]) same++;
    const gone = known.length - same;
    known = now;
    if (!api.wantsText()) return;
    for (let i = 0; i < gone; i++) api.key(KEY_ERASE, 1);
    for (const ch of now.slice(same)) api.key(ch.codePointAt(0), 1);
  });
  textField.addEventListener("blur", () => {
    textField.value = "";
    known = [];
    win.scrollTo?.(0, 0); // phones may have moved the page to show the field
  });
}

/**
 * Wires canvas pointer events and window keys to `api`
 * (point, press, drag, key, blur, wantsText, fullscreen, unlock, width).
 * Returns a function to call once per frame: it closes the keyboard when the name is done.
 */
export function bindInput(canvas, textField, api, win = window, doc = document) {
  const releaseTouches = bindPointer(canvas, api);
  const releaseKeys = bindKeys(api, win);
  bindTextField(textField, api, win);
  // A click follows every tap, and all phones let it open the keyboard.
  canvas.addEventListener("click", () => {
    if (!api.wantsText()) return;
    textField.blur(); // a field that kept the focus does not bring back a closed keyboard
    textField.focus();
  });

  const releaseAll = () => {
    releaseKeys();
    releaseTouches();
    api.blur();
  };
  win.addEventListener("blur", releaseAll);
  doc.addEventListener("visibilitychange", () => {
    if (doc.hidden) releaseAll();
  });
  return () => {
    if (doc.activeElement === textField && !api.wantsText()) textField.blur();
  };
}
