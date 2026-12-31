# Gurrilla host API

The game is a WebAssembly module built from Blood:

```
blood build gurrilla --target wasm32-unknown-unknown --emit cdylib -o dist/gurrilla.wasm
```

It has **no imports**. The host (`web/`) only paints display lists, plays sounds and passes input.

## Memory rules

- Call `exports.__wasm_call_ctors()` once after instantiation, if present.
- Handles and seeds are `u64` → JavaScript **BigInt**.
- A Blood slice parameter is **two i32 arguments**: pointer and element count
  (`[u32]`/`[f32]`: words/samples, `[u8]`: bytes).
- Allocate with `exports.blood_alloc(bytes, 16) >>> 0` (`0` = failure), free with
  `exports.blood_free(ptr, bytes)`.
- Re-create typed-array views whenever `memory.buffer` changed (any call may grow memory).
- After a trap (an exception leaving an export) the instance is **dead**: stop the loop
  and show a message; never call exports again.

## Exports

| Export | Signature | Meaning |
|---|---|---|
| `gurr_new` | `(seed: u64) -> u64` | Start a game; handle, `0` on OOM. |
| `gurr_resize` | `(h, view_w: f32)` | Stage width in units; height is always 720. |
| `gurr_calm` | `(h, on: u32)` | Reduced motion (from `prefers-reduced-motion`). |
| `gurr_point` | `(h, x: f32, y: f32, touch: u32)` | Pointer moved. |
| `gurr_press` | `(h, x, y, button: u32, touch: u32)` | Press: button 0 left/tap, 2 right. |
| `gurr_drag` | `(h, dx: f32)` | Finger dragged the town by `dx` stage units. |
| `gurr_key` | `(h, code: u32, down: u32)` | Key down (1) / up (0); see below. |
| `gurr_blur` | `(h)` | Page lost focus; a running round pauses. |
| `gurr_wants_text` | `(h) -> u32` | 1 while typed characters belong to the game; 0 again as soon as the name is done. |
| `gurr_layers` | `(h, out: [u32]) -> u32` | Display list of cached layers; length in words. |
| `gurr_frame` | `(h, dt: f32, out: [u32]) -> u32` | Advance `dt` seconds, write the picture. |
| `gurr_cues` | `(h, out: [u32]) -> u32` | Sound cues since the last call, words written; cues that do not fit are dropped. |
| `gurr_music_level` | `(h) -> f32` | Music volume 0..1 (0 when muted). |
| `gurr_muted` | `(h) -> u32` | 1 when sound is off. |
| `gurr_music_part` | `(h) -> u32` | 1 while a round runs (part 1), else 0. May be absent → treat as 0. |
| `gurr_song` | `(part: u32, out: [f32]) -> u32` | Render music part 0/1, 32000 Hz mono. Count 0 returns the needed samples. |
| `gurr_load` | `(h, data: [u8])` | Restore UTF-8 save text; damaged data ignored. |
| `gurr_save` | `(h, out: [u8]) -> u32` | UTF-8 settings/scores when changed, else 0. |

`gurr_layers`, `gurr_frame` and `gurr_save` return the needed count even when `out` is too
small (nothing is written then); grow the buffer and retry/skip.

## Key codes (`gurr_key`)

| Code | Keys |
|---|---|
| 1 | ArrowLeft, a (send up too) |
| 2 | ArrowRight, d (send up too) |
| 3 | r, Space |
| 4 | Enter |
| 5 | Escape, p |
| 6 | m |
| 7 | Backspace (auto-repeat allowed) |
| ≥ 32 | Unicode code point of a typed character (while `gurr_wants_text` = 1) |

## Display list

Words are `u32`; float arguments are `f32` bits (same memory, two views). Each opcode
consumes a fixed number of argument words. Colours are packed `0xRRGGBBAA`.

| Op | Name | Arguments (words) |
|---|---|---|
| 1 | save | – |
| 2 | restore | – |
| 3 | translate | x, y |
| 4 | rotate | angle (radians, clockwise) |
| 5 | scale | sx, sy |
| 6 | alpha | a (replaces, does not multiply) |
| 7 | begin path | – |
| 8 | moveTo | x, y |
| 9 | lineTo | x, y |
| 10 | quadraticCurveTo | cx, cy, x, y |
| 11 | bezierCurveTo | ax, ay, bx, by, x, y |
| 12 | closePath | – |
| 13 | ellipse | x, y, rx, ry, rot, a0, a1 |
| 14 | rect | x, y, w, h |
| 15 | roundRect | x, y, w, h, r |
| 16 | fill | colour |
| 17 | fill linear | x0, y0, x1, y1, n, then n × (offset f32, colour) |
| 18 | fill radial | x, y, r0, r1, n, then n × (offset f32, colour) |
| 19 | stroke | colour, width |
| 20 | blend | mode: 0 normal, 1 multiply, 2 screen, 3 lighter, 4 overlay, 5 soft-light |
| 21 | layer begin | id, w, h (paint into a cached picture until op 22) |
| 22 | layer end | – |
| 23 | layer draw | id, x, y |
| 24 | clip | – |

Unknown opcodes must throw. `web/player.js` is the reference player.

## Sound cues

`gurr_cues` writes groups of **four words**: sound number (`u32`), then volume,
pan (−1..1) and playback rate as `f32` bits. The sound number is the 0-based line
number in `sfx/sounds.txt`. Ignore unknown or missing sounds; cap concurrent voices (24).

## Packing

`blood run pack.main` writes a self-contained `dist/index.html` (inline style and
module script, wasm and sounds as base64 in `<script type="application/octet-stream">`
elements `gurr-wasm`, `gurr-sfx-N`), with a CSP meta tag hashing the exact inline texts and
all licence texts in a comment at the end. The packer joins the modules of `web/` line by
line: imports stay on one line, `export` stands in front of a declaration and top-level names
are unique across modules.
