// Saves and restores the game's UTF-8 state in localStorage, guarded everywhere.

/** localStorage key of the save text. */
export const SAVE_KEY = "gurrilla.v1";
const SAVE_CAP = 65536;

/** The saved text, or "" when storage is empty or blocked. */
export function readSave(storage) {
  try {
    return storage?.getItem(SAVE_KEY) ?? "";
  } catch {
    return "";
  }
}

/** Stores the text; blocked storage is silently ignored. */
export function writeSave(storage, text) {
  try {
    storage?.setItem(SAVE_KEY, text);
  } catch {
    /* storage blocked: the game still works */
  }
}

/** Feeds the saved text into gurr_load. */
export function loadGame(exports, memory, handle, storage) {
  const bytes = new TextEncoder().encode(readSave(storage));
  if (!bytes.length) return;
  const ptr = exports.blood_alloc(bytes.length, 16) >>> 0;
  if (!ptr) return;
  new Uint8Array(memory.buffer, ptr, bytes.length).set(bytes);
  exports.gurr_load(handle, ptr, bytes.length);
  exports.blood_free(ptr, bytes.length);
}

/** Writes gurr_save's text to storage when the game has changes. */
export function saveGame(exports, memory, handle, storage) {
  const ptr = exports.blood_alloc(SAVE_CAP, 16) >>> 0;
  if (!ptr) return;
  const n = exports.gurr_save(handle, ptr, SAVE_CAP) >>> 0;
  if (n > 0 && n <= SAVE_CAP) {
    writeSave(storage, new TextDecoder().decode(new Uint8Array(memory.buffer, ptr, n)));
  }
  exports.blood_free(ptr, SAVE_CAP);
}
