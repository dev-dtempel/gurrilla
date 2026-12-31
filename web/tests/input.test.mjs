import { test } from "node:test";
import assert from "node:assert/strict";
import { keyFor, isPrintable, bindInput } from "../input.js";

function harness() {
  const calls = [];
  let textMode = 0;
  const api = {
    width: () => 1280,
    unlock: () => calls.push(["unlock"]),
    point: (x, y, t) => calls.push(["point", x, y, t]),
    press: (x, y, b, t) => calls.push(["press", x, y, b, t]),
    drag: (dx) => calls.push(["drag", dx]),
    key: (c, d) => calls.push(["key", c, d]),
    blur: () => calls.push(["blur"]),
    wantsText: () => textMode,
    fullscreen: () => calls.push(["fullscreen"]),
  };
  const bags = { canvas: {}, win: {}, doc: {}, field: {} };
  const on = (bag) => (type, fn) => { (bag[type] ??= []).push(fn); };
  const canvas = {
    addEventListener: on(bags.canvas),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    setPointerCapture: () => {},
  };
  const fire = (bag, type, ev) => (bags[bag][type] ?? []).forEach((fn) => fn(ev));
  const doc = { addEventListener: on(bags.doc), hidden: false, activeElement: null };
  const textField = {
    addEventListener: on(bags.field),
    value: "",
    focus() {
      calls.push(["focus"]);
      doc.activeElement = this;
    },
    blur() {
      if (doc.activeElement !== this) return;
      doc.activeElement = null;
      fire("field", "blur");
    },
  };
  const win = { addEventListener: on(bags.win), scrollTo: (x, y) => calls.push(["scrollTo", x, y]) };
  const eachFrame = bindInput(canvas, textField, api, win, doc);
  const only = (name) => calls.filter((c) => c[0] === name);
  return { calls, only, fire, eachFrame, setText: (v) => { textMode = v; }, textField, doc };
}

const ev = (extra) => ({ preventDefault() { this.prevented = true; }, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...extra });
const ptr = (extra) => ev({ pointerId: 1, pointerType: "mouse", clientX: 0, clientY: 0, button: 0, buttons: 0, ...extra });
const touch = (extra) => ptr({ pointerType: "touch", ...extra });
/** A finger that comes and goes at one place, as browsers report it. */
function tap(h) {
  h.fire("canvas", "pointerdown", touch({ clientX: 5, clientY: 5, buttons: 1 }));
  h.fire("canvas", "pointerup", touch({ clientX: 5, clientY: 5 }));
  h.fire("canvas", "click", ev({}));
}

test("key codes map as documented", () => {
  const pairs = [["ArrowLeft", 1], ["a", 1], ["A", 1], ["ArrowRight", 2], ["d", 2], ["r", 3], [" ", 3], ["Enter", 4], ["Escape", 5], ["p", 5], ["m", 6], ["Backspace", 7], ["x", 0]];
  for (const [key, code] of pairs) assert.equal(keyFor(key), code, key);
  assert.ok(isPrintable("ä"));
  assert.ok(!isPrintable("Enter"));
});

test("mouse move and press reach the game", () => {
  const h = harness();
  h.fire("canvas", "pointermove", ptr({ clientX: 640, clientY: 360, button: -1 }));
  h.fire("canvas", "pointerdown", ptr({ clientX: 100, clientY: 100, button: 2, buttons: 2 }));
  assert.deepEqual(h.only("point"), [["point", 640, 360, 0]]);
  assert.deepEqual(h.only("press"), [["press", 100, 100, 2, 0]]);
});

test("the right button reloads while the left one is still down", () => {
  const h = harness();
  h.fire("canvas", "pointerdown", ptr({ button: 0, buttons: 1 }));
  h.fire("canvas", "pointermove", ptr({ button: -1, buttons: 1 }));
  h.fire("canvas", "pointermove", ptr({ button: 2, buttons: 3 })); // pressed
  h.fire("canvas", "pointermove", ptr({ button: 0, buttons: 2 })); // the left one is released
  h.fire("canvas", "pointerup", ptr({ button: 2, buttons: 0 }));
  assert.deepEqual(h.only("press").map((c) => c[3]), [0, 2]);
});

test("the middle button does nothing", () => {
  const h = harness();
  h.fire("canvas", "pointerdown", ptr({ button: 1, buttons: 4 }));
  assert.equal(h.only("press").length, 0);
});

test("context menu is suppressed", () => {
  const h = harness();
  const e = ev({});
  h.fire("canvas", "contextmenu", e);
  assert.ok(e.prevented);
});

test("a quick touch tap presses with touch=1", () => {
  const h = harness();
  h.fire("canvas", "pointerdown", ptr({ pointerType: "touch", clientX: 100, clientY: 100 }));
  h.fire("canvas", "pointerup", ptr({ pointerType: "touch", clientX: 103, clientY: 102 }));
  assert.deepEqual(h.calls.filter((c) => c[0] === "press"), [["press", 103, 102, 0, 1]]);
});

test("a tap asks the browser not to add mouse events, a click does not", () => {
  const h = harness();
  const finger = touch({});
  h.fire("canvas", "pointerdown", finger);
  assert.ok(finger.prevented);
  const mouse = ptr({ buttons: 1 });
  h.fire("canvas", "pointerdown", mouse);
  assert.ok(!mouse.prevented);
});

test("only the first finger drags, a second one may throw meanwhile", () => {
  const h = harness();
  h.fire("canvas", "pointerdown", touch({ pointerId: 1, clientX: 100 }));
  h.fire("canvas", "pointerdown", touch({ pointerId: 2, clientX: 600 }));
  h.fire("canvas", "pointermove", touch({ pointerId: 1, clientX: 150 }));
  h.fire("canvas", "pointermove", touch({ pointerId: 2, clientX: 650 }));
  assert.deepEqual(h.only("drag"), [["drag", -50]]);
  h.fire("canvas", "pointerup", touch({ pointerId: 2, clientX: 650 }));
  h.fire("canvas", "pointerdown", touch({ pointerId: 3, clientX: 700 }));
  h.fire("canvas", "pointerup", touch({ pointerId: 3, clientX: 700 }));
  assert.deepEqual(h.only("press"), [["press", 700, 0, 0, 1]]);
});

test("sound is unlocked when a finger lifts, because only that counts as a gesture", () => {
  const h = harness();
  h.fire("canvas", "pointerdown", ptr({ pointerType: "touch" }));
  h.calls.length = 0;
  h.fire("canvas", "pointerup", ptr({ pointerType: "touch" }));
  assert.deepEqual(h.calls[0], ["unlock"]);
});

test("a sideways finger drags the town the other way", () => {
  const h = harness();
  h.fire("canvas", "pointerdown", ptr({ pointerType: "touch", clientX: 100, clientY: 100 }));
  h.fire("canvas", "pointermove", ptr({ pointerType: "touch", clientX: 200, clientY: 100 }));
  h.fire("canvas", "pointerup", ptr({ pointerType: "touch", clientX: 200, clientY: 100 }));
  assert.deepEqual(h.calls.filter((c) => c[0] === "drag"), [["drag", -100]]);
  assert.equal(h.calls.filter((c) => c[0] === "press").length, 0);
});

test("keys send down and up, repeat is ignored except Backspace", () => {
  const h = harness();
  h.fire("win", "keydown", ev({ key: "a" }));
  h.fire("win", "keydown", ev({ key: "a", repeat: true }));
  h.fire("win", "keyup", ev({ key: "a" }));
  h.fire("win", "keydown", ev({ key: "Backspace", repeat: true }));
  assert.deepEqual(h.calls.filter((c) => c[0] === "key"), [["key", 1, 1], ["key", 1, 0], ["key", 7, 1]]);
});

test("shortcuts of the browser stay with the browser, AltGr characters do not", () => {
  const h = harness();
  h.setText(1);
  h.fire("win", "keydown", ev({ key: "r", ctrlKey: true }));
  h.fire("win", "keydown", ev({ key: "r", metaKey: true }));
  h.fire("win", "keydown", ev({ key: "d", altKey: true }));
  assert.equal(h.only("key").length, 0);
  const altGraph = { ctrlKey: true, altKey: true, getModifierState: (name) => name === "AltGraph" };
  h.fire("win", "keydown", ev({ key: "\u00f6", ...altGraph }));
  assert.deepEqual(h.only("key"), [["key", 0xf6, 1]]);
});

test("f toggles full screen once, but not in text mode", () => {
  const h = harness();
  h.fire("win", "keydown", ev({ key: "f" }));
  h.fire("win", "keydown", ev({ key: "f", repeat: true }));
  h.setText(1);
  h.fire("win", "keydown", ev({ key: "f" }));
  assert.equal(h.calls.filter((c) => c[0] === "fullscreen").length, 1);
});

test("text mode sends code points and keeps Enter, Escape, Backspace", () => {
  const h = harness();
  h.setText(1);
  const e = ev({ key: "ä" });
  h.fire("win", "keydown", e);
  h.fire("win", "keydown", ev({ key: "Enter" }));
  h.fire("win", "keydown", ev({ key: "Escape" }));
  h.fire("win", "keydown", ev({ key: "Backspace" }));
  assert.ok(e.prevented);
  assert.deepEqual(h.calls.filter((c) => c[0] === "key"), [["key", 228, 1], ["key", 4, 1], ["key", 5, 1], ["key", 7, 1]]);
});

test("a tap opens the on-screen keyboard only while a name is wanted", () => {
  const h = harness();
  tap(h);
  assert.equal(h.only("focus").length, 0);
  h.setText(1);
  tap(h);
  assert.equal(h.doc.activeElement, h.textField);
  assert.equal(h.only("focus").length, 1);
  tap(h);
  assert.equal(h.only("focus").length, 2, "a keyboard that was closed comes back");
});

test("on-screen keyboards may add, change and remove text", () => {
  const h = harness();
  h.setText(1);
  tap(h);
  for (const text of ["t", "to", "tim", "ti", "ti", "\u{1f54a}ti"]) {
    h.textField.value = text;
    h.fire("field", "input", ev({}));
  }
  const E = 7;
  const [t, o, i, m, dove] = ["t", "o", "i", "m", "\u{1f54a}"].map((c) => c.codePointAt(0));
  assert.deepEqual(h.only("key").map((c) => c[1]), [t, o, E, i, m, E, E, E, dove, t, i]);
});

test("the keyboard closes when the name is done and forgets its text", () => {
  const h = harness();
  h.setText(1);
  tap(h);
  h.textField.value = "tom";
  h.fire("field", "input", ev({}));
  h.eachFrame();
  assert.equal(h.doc.activeElement, h.textField, "still typing");
  h.setText(0);
  h.eachFrame();
  assert.equal(h.doc.activeElement, null);
  assert.equal(h.textField.value, "");
  assert.deepEqual(h.only("scrollTo"), [["scrollTo", 0, 0]]);
  h.calls.length = 0;
  h.setText(1);
  h.textField.value = "ida";
  h.fire("field", "input", ev({}));
  assert.equal(h.only("key").length, 3, "no letters of the last name are erased");
});

test("blur releases held keys and notifies the game", () => {
  const h = harness();
  h.fire("win", "keydown", ev({ key: "ArrowLeft" }));
  h.fire("win", "blur", ev({}));
  assert.deepEqual(h.calls.filter((c) => c[0] === "key" || c[0] === "blur"), [["key", 1, 1], ["key", 1, 0], ["blur"]]);
  h.doc.hidden = true;
  h.fire("doc", "visibilitychange", ev({}));
  assert.equal(h.calls.filter((c) => c[0] === "blur").length, 2);
});
