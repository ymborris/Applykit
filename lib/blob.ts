export function blobFromBytes(bytes: Uint8Array, type = 'application/pdf'): Blob {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type });
}
