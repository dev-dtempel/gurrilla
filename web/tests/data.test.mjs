import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { decodeBase64, assetBytes, packedSounds } from "../data.js";

afterEach(() => {
  delete globalThis.document;
  delete globalThis.fetch;
});

/** A document that only knows the packed elements in `texts`. */
function page(texts) {
  globalThis.document = {
    getElementById: (id) => (id in texts ? { textContent: texts[id] } : null),
  };
}

test("base64 text becomes its bytes", () => {
  assert.deepEqual([...decodeBase64("AAEC/w==")], [0, 1, 2, 255]);
  assert.equal(decodeBase64("").length, 0);
});

test("a packed asset is read from the page, whitespace around it is ignored", async () => {
  page({ "gurr-wasm": "\n AAEC \n" });
  assert.deepEqual([...(await assetBytes("gurr-wasm", "x"))], [0, 1, 2]);
});

test("without a packed element the file is fetched", async () => {
  page({});
  globalThis.fetch = async (url) => ({ ok: url === "a.wasm", status: 404, arrayBuffer: async () => new Uint8Array([7]).buffer });
  assert.deepEqual([...(await assetBytes("gurr-wasm", "a.wasm"))], [7]);
  await assert.rejects(assetBytes("gurr-wasm", "b.wasm"), /b\.wasm: HTTP 404/);
});

test("packed sounds are read in order until one is missing", () => {
  page({ "gurr-sfx-0": "AQ==", "gurr-sfx-1": "", "gurr-sfx-3": "Aw==" });
  assert.deepEqual(packedSounds().map((b) => [...b]), [[1], []]);
});
