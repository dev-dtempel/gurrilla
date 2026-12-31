import { test } from "node:test";
import assert from "node:assert/strict";
import { SAVE_KEY, readSave, writeSave, loadGame, saveGame } from "../store.js";

function fakeStorage(initial) {
  const items = new Map(Object.entries(initial ?? {}));
  return {
    items,
    getItem: (k) => (items.has(k) ? items.get(k) : null),
    setItem: (k, v) => items.set(k, v),
  };
}

const blocked = {
  getItem() { throw new Error("blocked"); },
  setItem() { throw new Error("blocked"); },
};

test("read and write use the gurrilla.v1 key", () => {
  const s = fakeStorage({ [SAVE_KEY]: "x=1" });
  assert.equal(readSave(s), "x=1");
  writeSave(s, "x=2");
  assert.equal(s.items.get(SAVE_KEY), "x=2");
  assert.equal(readSave(fakeStorage()), "");
});

test("blocked or missing storage never throws", () => {
  assert.equal(readSave(blocked), "");
  writeSave(blocked, "x");
  assert.equal(readSave(null), "");
  writeSave(null, "x");
});

test("loadGame copies UTF-8 bytes into wasm and frees them", () => {
  const calls = [];
  const memory = { buffer: new ArrayBuffer(1024) };
  const exports = {
    blood_alloc: (n) => { calls.push(["alloc", n]); return 100; },
    blood_free: (p, n) => calls.push(["free", p, n]),
    gurr_load: (h, p, n) => calls.push(["load", h, p, n]),
  };
  loadGame(exports, memory, 7n, fakeStorage({ [SAVE_KEY]: "hé" }));
  assert.deepEqual(calls, [["alloc", 3], ["load", 7n, 100, 3], ["free", 100, 3]]);
  assert.deepEqual([...new Uint8Array(memory.buffer, 100, 3)], [0x68, 0xc3, 0xa9]);
});

test("loadGame skips empty saves and failed allocations", () => {
  const calls = [];
  const exports = {
    blood_alloc: () => { calls.push("alloc"); return 0; },
    blood_free: () => calls.push("free"),
    gurr_load: () => calls.push("load"),
  };
  loadGame(exports, { buffer: new ArrayBuffer(8) }, 1n, fakeStorage());
  loadGame(exports, { buffer: new ArrayBuffer(8) }, 1n, fakeStorage({ [SAVE_KEY]: "x" }));
  assert.deepEqual(calls, ["alloc"]);
});

test("saveGame stores decoded text and frees the buffer", () => {
  const calls = [];
  const memory = { buffer: new ArrayBuffer(70000) };
  const s = fakeStorage();
  const exports = {
    blood_alloc: (n) => { calls.push(["alloc", n]); return 64; },
    blood_free: (p, n) => calls.push(["free", p, n]),
    gurr_save: (h, p, cap) => {
      calls.push(["save", h, p, cap]);
      new Uint8Array(memory.buffer, p, 3).set([0x68, 0xc3, 0xa9]);
      return 3;
    },
  };
  saveGame(exports, memory, 9n, s);
  assert.equal(s.items.get(SAVE_KEY), "hé");
  assert.deepEqual(calls, [["alloc", 65536], ["save", 9n, 64, 65536], ["free", 64, 65536]]);
});

test("saveGame writes nothing when the game has no changes", () => {
  const s = fakeStorage({ [SAVE_KEY]: "old" });
  const exports = {
    blood_alloc: () => 64,
    blood_free: () => {},
    gurr_save: () => 0,
  };
  saveGame(exports, { buffer: new ArrayBuffer(70000) }, 1n, s);
  assert.equal(s.items.get(SAVE_KEY), "old");
});
