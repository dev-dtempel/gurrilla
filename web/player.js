// Replays a Gurrilla display list on a 2D canvas context.
// The opcodes and their arguments are defined in pkg/draw/list.blood.

const BLEND = ["source-over", "multiply", "screen", "lighter", "overlay", "soft-light"];

const colorCache = new Map();

/** CSS colour for a packed 0xRRGGBBAA word. */
export function css(word) {
  let text = colorCache.get(word);
  if (text === undefined) {
    const alpha = (word & 255) / 255;
    text = `rgba(${word >>> 24},${(word >>> 16) & 255},${(word >>> 8) & 255},${alpha})`;
    if (colorCache.size > 4096) colorCache.clear();
    colorCache.set(word, text);
  }
  return text;
}

/** Keeps the cached pictures of the scenery. `createCanvas(w, h)` returns a canvas. */
export class Layers {
  constructor(createCanvas) {
    this.createCanvas = createCanvas;
    this.pictures = new Map();
  }

  /** Starts picture `id` over. Its canvas is used again: phones allow only so many pixels in all. */
  open(id, width, height, scale) {
    const w = Math.ceil(width * scale);
    const h = Math.ceil(height * scale);
    const canvas = this.pictures.get(id)?.canvas ?? this.createCanvas(w, h);
    canvas.width = w; // clears it, too
    canvas.height = h;
    this.pictures.set(id, { canvas, width, height });
    const context = canvas.getContext("2d");
    context.setTransform(scale, 0, 0, scale, 0, 0);
    return context;
  }

  get(id) {
    return this.pictures.get(id);
  }
}

function addStops(gradient, u32, f32, at, count) {
  for (let i = 0; i < count; i++) {
    const offset = Math.min(1, Math.max(0, f32[at + i * 2]));
    gradient.addColorStop(offset, css(u32[at + i * 2 + 1]));
  }
  return gradient;
}

/**
 * Draws `count` words. `u32` and `f32` are two views of the same memory; `scale` is the number of
 * canvas pixels per stage unit and is used for cached layers.
 */
export function play(target, u32, f32, count, layers, scale) {
  let ctx = target;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  let i = 0;
  while (i < count) {
    const op = u32[i++];
    switch (op) {
      case 1: ctx.save(); break;
      case 2: ctx.restore(); break;
      case 3: ctx.translate(f32[i], f32[i + 1]); i += 2; break;
      case 4: ctx.rotate(f32[i]); i += 1; break;
      case 5: ctx.scale(f32[i], f32[i + 1]); i += 2; break;
      case 6: ctx.globalAlpha = f32[i]; i += 1; break;
      case 7: ctx.beginPath(); break;
      case 8: ctx.moveTo(f32[i], f32[i + 1]); i += 2; break;
      case 9: ctx.lineTo(f32[i], f32[i + 1]); i += 2; break;
      case 10: ctx.quadraticCurveTo(f32[i], f32[i + 1], f32[i + 2], f32[i + 3]); i += 4; break;
      case 11:
        ctx.bezierCurveTo(f32[i], f32[i + 1], f32[i + 2], f32[i + 3], f32[i + 4], f32[i + 5]);
        i += 6;
        break;
      case 12: ctx.closePath(); break;
      case 13:
        ctx.ellipse(f32[i], f32[i + 1], f32[i + 2], f32[i + 3], f32[i + 4], f32[i + 5], f32[i + 6]);
        i += 7;
        break;
      case 14: ctx.rect(f32[i], f32[i + 1], f32[i + 2], f32[i + 3]); i += 4; break;
      case 15:
        ctx.roundRect(f32[i], f32[i + 1], f32[i + 2], f32[i + 3], f32[i + 4]);
        i += 5;
        break;
      case 16: ctx.fillStyle = css(u32[i]); ctx.fill(); i += 1; break;
      case 17: {
        const n = u32[i + 4];
        const g = ctx.createLinearGradient(f32[i], f32[i + 1], f32[i + 2], f32[i + 3]);
        ctx.fillStyle = addStops(g, u32, f32, i + 5, n);
        ctx.fill();
        i += 5 + n * 2;
        break;
      }
      case 18: {
        const n = u32[i + 4];
        const g = ctx.createRadialGradient(f32[i], f32[i + 1], f32[i + 2], f32[i], f32[i + 1], f32[i + 3]);
        ctx.fillStyle = addStops(g, u32, f32, i + 5, n);
        ctx.fill();
        i += 5 + n * 2;
        break;
      }
      case 19:
        ctx.strokeStyle = css(u32[i]);
        ctx.lineWidth = f32[i + 1];
        ctx.stroke();
        i += 2;
        break;
      case 20: ctx.globalCompositeOperation = BLEND[u32[i]] ?? "source-over"; i += 1; break;
      case 21:
        ctx = layers.open(u32[i], f32[i + 1], f32[i + 2], scale);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        i += 3;
        break;
      case 22: ctx = target; break;
      case 23: {
        const picture = layers.get(u32[i]);
        if (picture) ctx.drawImage(picture.canvas, f32[i + 1], f32[i + 2], picture.width, picture.height);
        i += 3;
        break;
      }
      case 24: ctx.clip(); break;
      default:
        throw new Error(`display list: unknown opcode ${op} at word ${i - 1}`);
    }
  }
}
