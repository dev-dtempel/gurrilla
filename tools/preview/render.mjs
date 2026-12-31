// Renders a Blood program that calls `preview.save` to a PNG:
//   node tools/preview/render.mjs preview.letters.main out.png [width] [height]
// The optional crop "x,y,w,h" as 5th argument enlarges a detail to the full picture size.
// A name ending in .svg gives a vector picture instead.
import { createCanvas, SvgExportFlag } from "@napi-rs/canvas";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Layers, play } from "../../web/player.js";

const [entry, out = "preview.png", width = "1280", height = "720", crop] = process.argv.slice(2);
if (!entry) {
  console.error("usage: node tools/preview/render.mjs ENTRY OUT.png [width] [height] [x,y,w,h]");
  process.exit(2);
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const work = mkdtempSync(join(tmpdir(), "gurrilla-"));
try {
  const list = join(work, "list.bin");
  execFileSync("blood", ["run", entry, "--", list], { cwd: root, stdio: ["ignore", "inherit", "inherit"] });
  const bytes = readFileSync(list);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const vector = out.endsWith(".svg");
  const canvas = vector
    ? createCanvas(Number(width), Number(height), SvgExportFlag.RelativePathEncoding)
    : createCanvas(Number(width), Number(height));
  const context = canvas.getContext("2d");
  let scale = 1;
  if (crop) {
    const [x, y, w] = crop.split(",").map(Number);
    scale = canvas.width / w;
    context.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
  }
  const layers = new Layers((w, h) => createCanvas(w, h));
  play(context, new Uint32Array(buffer), new Float32Array(buffer), buffer.byteLength / 4, layers, scale);
  writeFileSync(resolve(out), vector ? canvas.getContent() : canvas.toBuffer("image/png"));
  console.log(`${out}: ${buffer.byteLength / 4} words`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
