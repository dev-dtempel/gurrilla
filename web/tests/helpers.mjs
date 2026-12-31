// Shared fakes for the player and wasm tests: a context that records calls.

/** A fake 2D context recording every method call and property set. */
export function fakeCtx() {
  const calls = [];
  const store = {};
  const gradient = { addColorStop: (...a) => calls.push(["addColorStop", ...a]) };
  return new Proxy(store, {
    get(t, prop) {
      if (prop === "calls") return calls;
      if (typeof prop === "symbol") return undefined;
      if (prop === "createLinearGradient" || prop === "createRadialGradient") {
        return (...a) => { calls.push([prop, ...a]); return gradient; };
      }
      if (typeof t[prop] !== "function") {
        t[prop] = (...a) => { calls.push([prop, ...a]); };
      }
      return t[prop];
    },
    set(t, prop, v) {
      calls.push([`set:${String(prop)}`, v]);
      t[prop] = v;
      return true;
    },
  });
}

/** A fake canvas whose 2D context is a fresh fakeCtx. */
export function fakeCanvas(w, h) {
  return { width: w, height: h, getContext: () => fakeCtx() };
}

/** Packs numbers into words: {u32} integers, {f32} floats as bits. */
export function words(items) {
  const out = [];
  const dv = new DataView(new ArrayBuffer(4));
  for (const [kind, value] of items) {
    if (kind === "u32") out.push(value >>> 0);
    else {
      dv.setFloat32(0, value, true);
      out.push(dv.getUint32(0, true));
    }
  }
  return out;
}
