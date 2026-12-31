// Reads packed assets (base64 script elements) or local files in development.

/** Decodes standard base64 text into bytes. */
export function decodeBase64(text) {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Bytes of a packed element, or of a local file when the element is absent. */
export async function assetBytes(id, url) {
  const el = document.getElementById(id);
  if (el) return decodeBase64(el.textContent.trim());
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** All packed sound slots as byte arrays; empty slots stay empty. */
export function packedSounds() {
  const out = [];
  for (let i = 0; ; i++) {
    const el = document.getElementById(`gurr-sfx-${i}`);
    if (!el) break;
    out.push(decodeBase64(el.textContent.trim()));
  }
  return out;
}
