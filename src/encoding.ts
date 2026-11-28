/** Encodes raw bytes as base64 without overflowing the call stack on large buffers. */
export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/** Decodes a standard or URL-safe base64 string into raw bytes. */
export function base64ToBytes(b64: string): Uint8Array {
  let normalized = b64
    .replace(/\s+/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const mod = normalized.length % 4;
  if (mod === 2) normalized += '==';
  else if (mod === 3) normalized += '=';
  const binary = atob(normalized);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/** Encodes a UTF-8 string into base64 without deprecated escape/unescape helpers. */
export function encodeUtf8Base64(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text));
}

/** Decodes base64-encoded UTF-8 bytes back into a string. */
export function decodeUtf8Base64(b64: string): string {
  return new TextDecoder('utf-8', {fatal: true}).decode(base64ToBytes(b64));
}
