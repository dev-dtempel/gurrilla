// Pure stage geometry: 720 units high, width follows the window aspect.

/** Stage height in game units. */
export const STAGE_H = 720;
export const MIN_W = 960;
export const MAX_W = 1680;

/** Stage width for a window size, clamped to 960..1680 units. */
export function stageWidth(cssW, cssH) {
  const aspect = cssH > 0 ? cssW / cssH : 16 / 9;
  return Math.min(MAX_W, Math.max(MIN_W, STAGE_H * aspect));
}

/** CSS size of the canvas, letterboxed inside the window. */
export function displaySize(cssW, cssH, width) {
  const fit = Math.min(cssW / width, cssH / STAGE_H);
  return { w: width * fit, h: STAGE_H * fit };
}

/** Backing-store scale: canvas pixels per stage unit, 0.5..1.5. */
export function backingScale(cssH, dpr) {
  return Math.max(0.5, Math.min(1.5, (dpr * cssH) / STAGE_H));
}

const QUALITY_STEP = 0.75;
const LOWEST_QUALITY = 0.5;
const WARM_UP_S = 0.7;
const WATCH_S = 1.5;
/** Fewer than 45 pictures a second count as slow, more than 55 as fluent. */
const SLOW_S = 1 / 45;
const FLUENT_S = 1 / 55;
/** Fluent watches in a row before the resolution goes up again. */
const FLUENT_WATCHES = 4;
/** Longer gaps are interruptions, not slowness. */
const STALL_S = 1;

/**
 * Watches the time between pictures and lowers the resolution when a device cannot keep up. Once
 * it may go up again, in case something else had kept the device busy.
 */
export class Pace {
  constructor() {
    /** Factor for the backing scale. */
    this.quality = 1;
    this.settled = false;
    this.before = 0;
    this.fluent = 0;
    this.mayRise = true;
    this.restart();
  }

  restart() {
    this.time = 0;
    this.pictures = 0;
  }

  /** Takes the seconds since the last picture. True when `quality` changed. */
  frame(seconds) {
    if (this.settled || seconds > STALL_S) return false;
    this.time += seconds;
    if (this.time < WARM_UP_S) return false;
    this.pictures++;
    if (this.time < WARM_UP_S + WATCH_S) return false;
    const mean = (this.time - WARM_UP_S) / this.pictures;
    this.restart();
    if (this.before > 0 && mean > this.before * 0.9) {
      // Fewer pixels did not help, for example on a 30 Hz screen: take the last step back.
      this.quality /= QUALITY_STEP;
      this.settled = true;
      return true;
    }
    this.before = 0;
    this.fluent = mean <= FLUENT_S ? this.fluent + 1 : 0;
    if (this.quality < 1 && this.mayRise && this.fluent >= FLUENT_WATCHES) {
      this.mayRise = false;
      this.quality /= QUALITY_STEP;
      return true;
    }
    if (mean <= SLOW_S || this.quality * QUALITY_STEP < LOWEST_QUALITY) return false;
    this.before = mean;
    this.quality *= QUALITY_STEP;
    return true;
  }
}

/** Whole backing-store pixels for a stage width and scale. */
export function backingPixels(width, scale) {
  return {
    w: Math.max(1, Math.round(width * scale)),
    h: Math.max(1, Math.round(STAGE_H * scale)),
  };
}

/** Client (mouse/touch) coordinates to stage coordinates. */
export function toStage(clientX, clientY, rect, width) {
  if (!(rect.width > 0) || !(rect.height > 0)) return { x: 0, y: 0 };
  return {
    x: ((clientX - rect.left) / rect.width) * width,
    y: ((clientY - rect.top) / rect.height) * STAGE_H,
  };
}
