// Checks dist/index.html, the file people actually play.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const pagePath = new URL("dist/index.html", root);
const page = existsSync(pagePath) ? readFileSync(pagePath, "utf8") : "";
const skip = !page && "not packed yet";

const inside = (open, close) => {
  const from = page.indexOf(open) + open.length;
  assert.ok(from >= open.length, open);
  return page.slice(from, page.indexOf(close, from));
};
const script = () => inside('<script type="module">', "</script>");
const style = () => inside("<style>", "</style>");
const hash = (text) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

test("the joined script is valid JavaScript", { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), "gurrilla-"));
  try {
    const file = join(dir, "page.mjs");
    writeFileSync(file, script());
    const check = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    assert.equal(check.status, 0, check.stderr);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("the page is packed from the current sources", { skip }, () => {
  const packed = script();
  for (const name of ["player", "data", "stage", "store", "sound", "input", "main"]) {
    const lines = read(`web/${name}.js`).split("\n").filter((line) => !line.startsWith("import "));
    const joined = lines.map((line) => line.replace(/^export /, "")).join("\n").trim();
    assert.ok(packed.includes(joined), `web/${name}.js changed: run blood run pack.main`);
  }
  assert.equal(style(), read("web/style.css"), "web/style.css changed: run blood run pack.main");
});

test("the security policy allows this script and this style only", { skip }, () => {
  assert.deepEqual(inside('<meta http-equiv="Content-Security-Policy" content="', '">').split("; "), [
    "default-src 'none'",
    `script-src ${hash(script())} 'wasm-unsafe-eval'`,
    `style-src ${hash(style())}`,
    "img-src data:",
    "base-uri 'none'",
    "form-action 'none'",
  ]);
});

test("the page tells its encoding early, needs no other file and carries all licences", { skip }, () => {
  // Browsers look for the encoding in the first 1024 bytes.
  assert.ok(Buffer.from(page).subarray(0, 1024).includes('<meta charset="utf-8">'));
  assert.doesNotMatch(page, /pack:|(src|href)="(?!data:)/);
  assert.match(page, /Copyright \(c\) \d+ Gurrilla contributors/);
  assert.match(page, /Copyright \(c\) \d+ Anomaly/);
});
